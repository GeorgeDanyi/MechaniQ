-- H3: Legal acceptances audit log, § 435 OZ registry note, immutable invoice snapshots,
-- intake signature integrity hash, customer GDPR anonymization, and Autopilot opt-in defaults.

-- 1. Immutable audit trail of VOP / DPA / Privacy Policy acceptances
CREATE TABLE IF NOT EXISTS public.legal_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('vop', 'dpa', 'privacy')),
  document_version text NOT NULL CHECK (char_length(document_version) BETWEEN 1 AND 32),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  ip_address text,
  user_agent text
);

CREATE INDEX IF NOT EXISTS idx_legal_acceptances_user_accepted
  ON public.legal_acceptances (user_id, accepted_at DESC);

ALTER TABLE public.legal_acceptances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS legal_acceptances_select_own ON public.legal_acceptances;
CREATE POLICY legal_acceptances_select_own ON public.legal_acceptances
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS legal_acceptances_insert_own ON public.legal_acceptances;
CREATE POLICY legal_acceptances_insert_own ON public.legal_acceptances
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

-- Intentionally NO UPDATE or DELETE policies: legal acceptance records are append-only.

-- 2. § 435 OZ registry note on business_settings (Obchodní / Živnostenský rejstřík)
ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS registry_note text;

-- 3. Immutable supplier & customer snapshots on invoices (tax document integrity under § 29 & § 35 ZDPH)
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS supplier_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS customer_snapshot jsonb;

-- 4. Server-computed SHA-256 integrity hash for signed intake protocols
ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS customer_signature_hash text;

-- 5. GDPR customer anonymization marker
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS anonymized_at timestamptz;

-- 6. Default Autopilot reminders to OFF (opt-in) for newly registered workshops (§ 7 zák. 480/2004 Sb.)
ALTER TABLE public.profiles
  ALTER COLUMN autopilot_stk_enabled SET DEFAULT false,
  ALTER COLUMN autopilot_oil_enabled SET DEFAULT false,
  ALTER COLUMN autopilot_appointment_enabled SET DEFAULT false,
  ALTER COLUMN autopilot_review_enabled SET DEFAULT false;
