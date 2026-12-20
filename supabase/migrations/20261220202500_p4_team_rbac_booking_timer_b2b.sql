-- P4: Multi-user / RBAC (workshops + workshop_members), online booking (/objednat/[slug]),
-- default hourly rate for mechanic time tracker, and B2B fleet batch invoicing link table.

-- 1. Extend profiles with workshop hourly rate & public online booking settings
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS default_hourly_rate numeric(10, 2) NOT NULL DEFAULT 950,
  ADD COLUMN IF NOT EXISTS booking_slug text,
  ADD COLUMN IF NOT EXISTS booking_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS booking_intro text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_default_hourly_rate_non_negative'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_default_hourly_rate_non_negative CHECK (default_hourly_rate >= 0);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_booking_slug_unique
  ON public.profiles (lower(booking_slug))
  WHERE booking_slug IS NOT NULL AND btrim(booking_slug) <> '';

-- 2. Workshops & multi-user team members (RBAC: owner / advisor / mechanic)
CREATE TABLE IF NOT EXISTS public.workshops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workshop_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id uuid NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  email text NOT NULL,
  full_name text,
  role text NOT NULL CHECK (role IN ('owner', 'advisor', 'mechanic')),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'disabled')),
  invite_token text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_workshop_members_workshop_email_unique
  ON public.workshop_members (workshop_id, lower(email));

CREATE INDEX IF NOT EXISTS idx_workshop_members_owner_id
  ON public.workshop_members (owner_id);

CREATE INDEX IF NOT EXISTS idx_workshop_members_user_id
  ON public.workshop_members (user_id)
  WHERE user_id IS NOT NULL;

ALTER TABLE public.workshops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workshop_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workshops_owner_all" ON public.workshops;
CREATE POLICY "workshops_owner_all"
  ON public.workshops
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

DROP POLICY IF EXISTS "workshops_member_select" ON public.workshops;
CREATE POLICY "workshops_member_select"
  ON public.workshops
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workshop_members wm
      WHERE wm.workshop_id = workshops.id
        AND wm.user_id = (SELECT auth.uid())
        AND wm.status = 'active'
    )
  );

DROP POLICY IF EXISTS "workshop_members_owner_all" ON public.workshop_members;
CREATE POLICY "workshop_members_owner_all"
  ON public.workshop_members
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

DROP POLICY IF EXISTS "workshop_members_self_select" ON public.workshop_members;
CREATE POLICY "workshop_members_self_select"
  ON public.workshop_members
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- Security-definer helpers to resolve current user's effective tenant & RBAC role cleanly
CREATE OR REPLACE FUNCTION public.get_my_workshop_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT wm.role
      FROM public.workshop_members wm
      WHERE wm.user_id = (SELECT auth.uid())
        AND wm.status = 'active'
      ORDER BY CASE wm.role WHEN 'owner' THEN 1 WHEN 'advisor' THEN 2 ELSE 3 END
      LIMIT 1
    ),
    'owner'
  );
$$;

REVOKE ALL ON FUNCTION public.get_my_workshop_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_workshop_role() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_my_workshop_role() TO authenticated, service_role;

-- 3. Public online booking requests (/objednat/[slug])
CREATE TABLE IF NOT EXISTS public.booking_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  customer_email text,
  license_plate text NOT NULL,
  vehicle_info text,
  service_type text NOT NULL,
  preferred_date date NOT NULL,
  preferred_time text NOT NULL,
  note text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'converted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_booking_requests_user_created
  ON public.booking_requests (user_id, created_at DESC);

ALTER TABLE public.booking_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "booking_requests_owner_all" ON public.booking_requests;
CREATE POLICY "booking_requests_owner_all"
  ON public.booking_requests
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- 4. B2B Fleet batch invoicing link table (1 invoice -> N work_orders)
CREATE TABLE IF NOT EXISTS public.invoice_work_orders (
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  work_order_id uuid NOT NULL UNIQUE REFERENCES public.work_orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (invoice_id, work_order_id)
);

CREATE INDEX IF NOT EXISTS idx_invoice_work_orders_user_invoice
  ON public.invoice_work_orders (user_id, invoice_id);

ALTER TABLE public.invoice_work_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invoice_work_orders_owner_all" ON public.invoice_work_orders;
CREATE POLICY "invoice_work_orders_owner_all"
  ON public.invoice_work_orders
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.invoices i
      WHERE i.id = invoice_id AND i.user_id = (SELECT auth.uid())
    )
    AND EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_id AND w.user_id = (SELECT auth.uid())
    )
  );
