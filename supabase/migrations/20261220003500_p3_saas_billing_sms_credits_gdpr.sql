-- P3: Commercial SaaS billing (Stripe), atomic SMS credit ledger, onboarding & GDPR consent

-- 1. Extend profiles with Stripe subscription, trial, SMS credits, GDPR & onboarding columns
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS stripe_customer_id text,
  ADD COLUMN IF NOT EXISTS stripe_subscription_id text,
  ADD COLUMN IF NOT EXISTS stripe_price_id text,
  ADD COLUMN IF NOT EXISTS subscription_status text NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS billing_interval text NOT NULL DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS sms_credits integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz,
  ADD COLUMN IF NOT EXISTS onboarding_dismissed boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_sms_credits_non_negative'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_sms_credits_non_negative CHECK (sms_credits >= 0);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_stripe_customer_id
  ON public.profiles (stripe_customer_id)
  WHERE stripe_customer_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_stripe_subscription_id
  ON public.profiles (stripe_subscription_id)
  WHERE stripe_subscription_id IS NOT NULL;

-- 2. Extend protect_profile_billing_columns trigger so authenticated/anon clients cannot tamper with any billing or credit columns
CREATE OR REPLACE FUNCTION public.protect_profile_billing_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_jwt_role text;
BEGIN
  v_jwt_role := coalesce(current_setting('request.jwt.claim.role', true), '');
  IF v_jwt_role IN ('authenticated', 'anon') THEN
    IF new.plan IS DISTINCT FROM old.plan
       OR new.plan_renewal_date IS DISTINCT FROM old.plan_renewal_date
       OR new.stripe_customer_id IS DISTINCT FROM old.stripe_customer_id
       OR new.stripe_subscription_id IS DISTINCT FROM old.stripe_subscription_id
       OR new.stripe_price_id IS DISTINCT FROM old.stripe_price_id
       OR new.subscription_status IS DISTINCT FROM old.subscription_status
       OR new.billing_interval IS DISTINCT FROM old.billing_interval
       OR new.trial_ends_at IS DISTINCT FROM old.trial_ends_at
       OR new.sms_credits IS DISTINCT FROM old.sms_credits THEN
      RAISE EXCEPTION 'Změna tarifu nebo SMS kreditů je povolena pouze přes platební bránu.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN new;
END;
$$;

-- 3. SMS credit ledger table (append-only via service_role RPC)
CREATE TABLE IF NOT EXISTS public.sms_credit_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  delta integer NOT NULL,
  balance_after integer NOT NULL,
  reason text NOT NULL,
  reference_id text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sms_credit_transactions_user_created
  ON public.sms_credit_transactions (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sms_credit_transactions_reason_ref
  ON public.sms_credit_transactions (reason, reference_id)
  WHERE reference_id IS NOT NULL;

ALTER TABLE public.sms_credit_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sms_credit_transactions_select_own" ON public.sms_credit_transactions;
CREATE POLICY "sms_credit_transactions_select_own"
  ON public.sms_credit_transactions
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 4. Atomic SMS credit adjustment RPC (service_role only, idempotent on (reason, reference_id))
CREATE OR REPLACE FUNCTION public.adjust_sms_credits_atomic(
  p_user_id uuid,
  p_delta integer,
  p_reason text,
  p_reference_id text DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current integer;
  v_next integer;
  v_existing_balance integer;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'USER_ID_REQUIRED';
  END IF;

  IF p_delta = 0 THEN
    SELECT sms_credits INTO v_current FROM public.profiles WHERE id = p_user_id;
    RETURN coalesce(v_current, 0);
  END IF;

  IF p_reference_id IS NOT NULL THEN
    SELECT balance_after INTO v_existing_balance
    FROM public.sms_credit_transactions
    WHERE reason = p_reason AND reference_id = p_reference_id
    LIMIT 1;

    IF FOUND THEN
      RETURN v_existing_balance;
    END IF;
  END IF;

  SELECT sms_credits INTO v_current
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  v_next := coalesce(v_current, 0) + p_delta;
  IF v_next < 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_SMS_CREDITS';
  END IF;

  UPDATE public.profiles
  SET sms_credits = v_next
  WHERE id = p_user_id;

  INSERT INTO public.sms_credit_transactions (
    user_id,
    delta,
    balance_after,
    reason,
    reference_id,
    note
  ) VALUES (
    p_user_id,
    p_delta,
    v_next,
    p_reason,
    p_reference_id,
    p_note
  );

  RETURN v_next;
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_sms_credits_atomic(uuid, integer, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_sms_credits_atomic(uuid, integer, text, text, text) FROM anon;
REVOKE ALL ON FUNCTION public.adjust_sms_credits_atomic(uuid, integer, text, text, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_sms_credits_atomic(uuid, integer, text, text, text) TO service_role;

-- 5. Stripe webhook idempotency table (service_role only)
CREATE TABLE IF NOT EXISTS public.stripe_webhook_events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.stripe_webhook_events ENABLE ROW LEVEL SECURITY;
