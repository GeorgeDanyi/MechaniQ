-- H2: True multi-user RBAC tenant sharing (get_my_tenant_id), role-gated financial RLS,
-- Storage tenant folder access, invite expiration (7 days), and atomic inventory RPC team support.

-- 1. Add invite expiration to workshop_members
ALTER TABLE public.workshop_members
  ADD COLUMN IF NOT EXISTS invite_expires_at timestamptz DEFAULT (now() + interval '7 days');

UPDATE public.workshop_members
SET invite_expires_at = created_at + interval '7 days'
WHERE status = 'invited' AND invite_expires_at IS NULL;

-- 2. Deterministic SECURITY INVOKER helpers for effective workshop tenant and role
CREATE OR REPLACE FUNCTION public.get_my_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT wm.owner_id
      FROM public.workshop_members wm
      WHERE wm.user_id = (SELECT auth.uid())
        AND wm.status = 'active'
      ORDER BY
        CASE wm.role WHEN 'owner' THEN 1 WHEN 'advisor' THEN 2 ELSE 3 END,
        wm.created_at ASC
      LIMIT 1
    ),
    (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.get_my_tenant_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_tenant_id() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_my_tenant_id() TO authenticated, service_role;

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
      ORDER BY
        CASE wm.role WHEN 'owner' THEN 1 WHEN 'advisor' THEN 2 ELSE 3 END,
        wm.created_at ASC
      LIMIT 1
    ),
    'owner'
  );
$$;

REVOKE ALL ON FUNCTION public.get_my_workshop_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_workshop_role() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_my_workshop_role() TO authenticated, service_role;

-- 3. Update adjust_inventory_stock_atomic to resolve effective workshop tenant
CREATE OR REPLACE FUNCTION public.adjust_inventory_stock_atomic(
  p_item_id uuid,
  p_delta numeric,
  p_reason text DEFAULT 'Ruční pohyb',
  p_work_order_id uuid DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tenant_id uuid;
  v_next_qty numeric(10, 2);
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Uživatel není přihlášen.' USING ERRCODE = '42501';
  END IF;

  v_tenant_id := public.get_my_tenant_id();

  IF p_delta IS NULL OR p_delta = 0 THEN
    SELECT quantity INTO v_next_qty
    FROM public.inventory_items
    WHERE id = p_item_id AND user_id = v_tenant_id;
    RETURN coalesce(v_next_qty, 0);
  END IF;

  UPDATE public.inventory_items
  SET quantity = round((quantity + p_delta)::numeric, 2),
      updated_at = now()
  WHERE id = p_item_id
    AND user_id = v_tenant_id
  RETURNING quantity INTO v_next_qty;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Skladová položka nebyla nalezena.' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.inventory_movements (
    user_id,
    inventory_item_id,
    work_order_id,
    delta,
    reason
  ) VALUES (
    v_tenant_id,
    p_item_id,
    p_work_order_id,
    round(p_delta::numeric, 2),
    coalesce(nullif(btrim(p_reason), ''), 'Ruční pohyb')
  );

  RETURN v_next_qty;
END;
$$;

-- 4. Profiles & Business Settings RLS (team members can read workshop profile/settings; only owner edits)
DROP POLICY IF EXISTS "profiles_own_data" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_self_or_tenant" ON public.profiles;
DROP POLICY IF EXISTS "profiles_write_self" ON public.profiles;

CREATE POLICY "profiles_select_self_or_tenant"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = (SELECT auth.uid()) OR id = public.get_my_tenant_id());

CREATE POLICY "profiles_write_self"
  ON public.profiles
  FOR ALL
  TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "business_settings_own_data" ON public.business_settings;
DROP POLICY IF EXISTS "business_settings_select_tenant" ON public.business_settings;
DROP POLICY IF EXISTS "business_settings_write_owner" ON public.business_settings;

CREATE POLICY "business_settings_select_tenant"
  ON public.business_settings
  FOR SELECT
  TO authenticated
  USING (user_id = public.get_my_tenant_id());

CREATE POLICY "business_settings_write_owner"
  ON public.business_settings
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id() AND public.get_my_workshop_role() = 'owner')
  WITH CHECK (user_id = public.get_my_tenant_id() AND public.get_my_workshop_role() = 'owner');

-- 5. Core Operational Tables RLS (shared across active workshop members via get_my_tenant_id())
DROP POLICY IF EXISTS "customers_own_data" ON public.customers;
CREATE POLICY "customers_own_data"
  ON public.customers
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (user_id = public.get_my_tenant_id());

DROP POLICY IF EXISTS "vehicles_own_data" ON public.vehicles;
CREATE POLICY "vehicles_own_data"
  ON public.vehicles
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (
    user_id = public.get_my_tenant_id()
    AND EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = vehicles.customer_id AND c.user_id = public.get_my_tenant_id()
    )
  );

DROP POLICY IF EXISTS "work_orders_own_data" ON public.work_orders;
CREATE POLICY "work_orders_own_data"
  ON public.work_orders
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (
    user_id = public.get_my_tenant_id()
    AND EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = work_orders.customer_id AND c.user_id = public.get_my_tenant_id()
    )
    AND EXISTS (
      SELECT 1 FROM public.vehicles v
      WHERE v.id = work_orders.vehicle_id AND v.user_id = public.get_my_tenant_id()
    )
  );

DROP POLICY IF EXISTS "work_order_items_own_data" ON public.work_order_items;
CREATE POLICY "work_order_items_own_data"
  ON public.work_order_items
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_items.work_order_id AND w.user_id = public.get_my_tenant_id()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_items.work_order_id AND w.user_id = public.get_my_tenant_id()
    )
    AND (
      inventory_item_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.inventory_items i
        WHERE i.id = work_order_items.inventory_item_id AND i.user_id = public.get_my_tenant_id()
      )
    )
  );

DROP POLICY IF EXISTS "work_order_notes_own_data" ON public.work_order_notes;
CREATE POLICY "work_order_notes_own_data"
  ON public.work_order_notes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_notes.work_order_id AND w.user_id = public.get_my_tenant_id()
    )
  )
  WITH CHECK (
    (user_id = (SELECT auth.uid()) OR user_id = public.get_my_tenant_id())
    AND EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_notes.work_order_id AND w.user_id = public.get_my_tenant_id()
    )
  );

DROP POLICY IF EXISTS "work_order_status_logs_own_data" ON public.work_order_status_logs;
CREATE POLICY "work_order_status_logs_own_data"
  ON public.work_order_status_logs
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_status_logs.work_order_id AND w.user_id = public.get_my_tenant_id()
    )
  )
  WITH CHECK (
    (user_id = (SELECT auth.uid()) OR user_id = public.get_my_tenant_id())
    AND EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_status_logs.work_order_id AND w.user_id = public.get_my_tenant_id()
    )
  );

DROP POLICY IF EXISTS "work_order_photos_own_data" ON public.work_order_photos;
CREATE POLICY "work_order_photos_own_data"
  ON public.work_order_photos
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_photos.work_order_id AND w.user_id = public.get_my_tenant_id()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_photos.work_order_id AND w.user_id = public.get_my_tenant_id()
    )
    AND (
      storage_path IS NULL
      OR (
        storage_path LIKE (public.get_my_tenant_id()::text || '/%')
        AND storage_path NOT LIKE '%..%'
      )
    )
  );

DROP POLICY IF EXISTS "work_order_inspections_own_data" ON public.work_order_inspections;
CREATE POLICY "work_order_inspections_own_data"
  ON public.work_order_inspections
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (
    user_id = public.get_my_tenant_id()
    AND EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_inspections.work_order_id AND w.user_id = public.get_my_tenant_id()
    )
    AND (
      photo_url IS NULL
      OR btrim(photo_url) = ''
      OR (
        photo_url NOT LIKE '%..%'
        AND (
          photo_url LIKE (public.get_my_tenant_id()::text || '/%')
          OR photo_url LIKE ('%/work-order-photos/' || public.get_my_tenant_id()::text || '/%')
        )
      )
    )
  );

DROP POLICY IF EXISTS "Users manage own templates" ON public.work_order_templates;
CREATE POLICY "Users manage own templates"
  ON public.work_order_templates
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (user_id = public.get_my_tenant_id());

DROP POLICY IF EXISTS "appointments_own_data" ON public.appointments;
CREATE POLICY "appointments_own_data"
  ON public.appointments
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (
    user_id = public.get_my_tenant_id()
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customers c
        WHERE c.id = appointments.customer_id AND c.user_id = public.get_my_tenant_id()
      )
    )
    AND (
      vehicle_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.vehicles v
        WHERE v.id = appointments.vehicle_id AND v.user_id = public.get_my_tenant_id()
      )
    )
    AND (
      work_order_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.work_orders w
        WHERE w.id = appointments.work_order_id AND w.user_id = public.get_my_tenant_id()
      )
    )
  );

DROP POLICY IF EXISTS "booking_requests_owner_all" ON public.booking_requests;
CREATE POLICY "booking_requests_owner_all"
  ON public.booking_requests
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (user_id = public.get_my_tenant_id());

DROP POLICY IF EXISTS "inventory_items_own_data" ON public.inventory_items;
CREATE POLICY "inventory_items_own_data"
  ON public.inventory_items
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (user_id = public.get_my_tenant_id());

DROP POLICY IF EXISTS "inventory_movements_own_data" ON public.inventory_movements;
CREATE POLICY "inventory_movements_own_data"
  ON public.inventory_movements
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (
    user_id = public.get_my_tenant_id()
    AND EXISTS (
      SELECT 1 FROM public.inventory_items i
      WHERE i.id = inventory_movements.inventory_item_id AND i.user_id = public.get_my_tenant_id()
    )
  );

DROP POLICY IF EXISTS "tyre_sets_own_data" ON public.tyre_sets;
CREATE POLICY "tyre_sets_own_data"
  ON public.tyre_sets
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (
    user_id = public.get_my_tenant_id()
    AND EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = tyre_sets.customer_id AND c.user_id = public.get_my_tenant_id()
    )
    AND (
      vehicle_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.vehicles v
        WHERE v.id = tyre_sets.vehicle_id AND v.user_id = public.get_my_tenant_id()
      )
    )
  );

DROP POLICY IF EXISTS "mechanics_own_data" ON public.mechanics;
CREATE POLICY "mechanics_own_data"
  ON public.mechanics
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (user_id = public.get_my_tenant_id());

DROP POLICY IF EXISTS "price_list_items_own_data" ON public.price_list_items;
CREATE POLICY "price_list_items_own_data"
  ON public.price_list_items
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (user_id = public.get_my_tenant_id());

DROP POLICY IF EXISTS "working_hours_own_data" ON public.working_hours;
CREATE POLICY "working_hours_own_data"
  ON public.working_hours
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (user_id = public.get_my_tenant_id());

DROP POLICY IF EXISTS "service_reminders_log_own_data" ON public.service_reminders_log;
CREATE POLICY "service_reminders_log_own_data"
  ON public.service_reminders_log
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (
    user_id = public.get_my_tenant_id()
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customers c
        WHERE c.id = service_reminders_log.customer_id AND c.user_id = public.get_my_tenant_id()
      )
    )
    AND (
      vehicle_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.vehicles v
        WHERE v.id = service_reminders_log.vehicle_id AND v.user_id = public.get_my_tenant_id()
      )
    )
    AND (
      work_order_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.work_orders w
        WHERE w.id = service_reminders_log.work_order_id AND w.user_id = public.get_my_tenant_id()
      )
    )
    AND (
      appointment_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.appointments a
        WHERE a.id = service_reminders_log.appointment_id AND a.user_id = public.get_my_tenant_id()
      )
    )
    AND (
      invoice_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.invoices i
        WHERE i.id = service_reminders_log.invoice_id AND i.user_id = public.get_my_tenant_id()
      )
    )
  );

DROP POLICY IF EXISTS "sms_templates_own_data" ON public.sms_templates;
CREATE POLICY "sms_templates_own_data"
  ON public.sms_templates
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (user_id = public.get_my_tenant_id());

DROP POLICY IF EXISTS "sms_log_own_data" ON public.sms_log;
CREATE POLICY "sms_log_own_data"
  ON public.sms_log
  FOR ALL
  TO authenticated
  USING (user_id = public.get_my_tenant_id())
  WITH CHECK (
    user_id = public.get_my_tenant_id()
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customers c
        WHERE c.id = sms_log.customer_id AND c.user_id = public.get_my_tenant_id()
      )
    )
    AND (
      work_order_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.work_orders w
        WHERE w.id = sms_log.work_order_id AND w.user_id = public.get_my_tenant_id()
      )
    )
  );

-- 6. Financial Tables RLS (strictly owner & advisor; mechanic is blocked at DB layer)
DROP POLICY IF EXISTS "invoices_own_data" ON public.invoices;
CREATE POLICY "invoices_own_data"
  ON public.invoices
  FOR ALL
  TO authenticated
  USING (
    user_id = public.get_my_tenant_id()
    AND public.get_my_workshop_role() IN ('owner', 'advisor')
  )
  WITH CHECK (
    user_id = public.get_my_tenant_id()
    AND public.get_my_workshop_role() IN ('owner', 'advisor')
    AND EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = invoices.customer_id AND c.user_id = public.get_my_tenant_id()
    )
    AND (
      work_order_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.work_orders w
        WHERE w.id = invoices.work_order_id AND w.user_id = public.get_my_tenant_id()
      )
    )
  );

DROP POLICY IF EXISTS "invoice_items_own_data" ON public.invoice_items;
CREATE POLICY "invoice_items_own_data"
  ON public.invoice_items
  FOR ALL
  TO authenticated
  USING (
    public.get_my_workshop_role() IN ('owner', 'advisor')
    AND EXISTS (
      SELECT 1 FROM public.invoices i
      WHERE i.id = invoice_items.invoice_id AND i.user_id = public.get_my_tenant_id()
    )
  )
  WITH CHECK (
    public.get_my_workshop_role() IN ('owner', 'advisor')
    AND EXISTS (
      SELECT 1 FROM public.invoices i
      WHERE i.id = invoice_items.invoice_id AND i.user_id = public.get_my_tenant_id()
    )
  );

DROP POLICY IF EXISTS "invoice_work_orders_owner_all" ON public.invoice_work_orders;
CREATE POLICY "invoice_work_orders_owner_all"
  ON public.invoice_work_orders
  FOR ALL
  TO authenticated
  USING (
    user_id = public.get_my_tenant_id()
    AND public.get_my_workshop_role() IN ('owner', 'advisor')
  )
  WITH CHECK (
    user_id = public.get_my_tenant_id()
    AND public.get_my_workshop_role() IN ('owner', 'advisor')
    AND EXISTS (
      SELECT 1 FROM public.invoices i
      WHERE i.id = invoice_work_orders.invoice_id AND i.user_id = public.get_my_tenant_id()
    )
    AND EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = invoice_work_orders.work_order_id AND w.user_id = public.get_my_tenant_id()
    )
  );

DROP POLICY IF EXISTS "sms_credit_transactions_select_own" ON public.sms_credit_transactions;
CREATE POLICY "sms_credit_transactions_select_own"
  ON public.sms_credit_transactions
  FOR SELECT
  TO authenticated
  USING (
    user_id = public.get_my_tenant_id()
    AND public.get_my_workshop_role() = 'owner'
  );

-- 7. Storage bucket policies for work-order-photos (tenant folder accessible by workshop members)
DROP POLICY IF EXISTS "work_order_photos_select_own" ON storage.objects;
CREATE POLICY "work_order_photos_select_own"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'work-order-photos'
    AND (storage.foldername(name))[1] = public.get_my_tenant_id()::text
  );

DROP POLICY IF EXISTS "work_order_photos_insert_own" ON storage.objects;
CREATE POLICY "work_order_photos_insert_own"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'work-order-photos'
    AND (storage.foldername(name))[1] = public.get_my_tenant_id()::text
  );

DROP POLICY IF EXISTS "work_order_photos_update_own" ON storage.objects;
CREATE POLICY "work_order_photos_update_own"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'work-order-photos'
    AND (storage.foldername(name))[1] = public.get_my_tenant_id()::text
  )
  WITH CHECK (
    bucket_id = 'work-order-photos'
    AND (storage.foldername(name))[1] = public.get_my_tenant_id()::text
  );

DROP POLICY IF EXISTS "work_order_photos_delete_own" ON storage.objects;
CREATE POLICY "work_order_photos_delete_own"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'work-order-photos'
    AND (storage.foldername(name))[1] = public.get_my_tenant_id()::text
  );
