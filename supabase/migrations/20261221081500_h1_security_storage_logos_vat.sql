-- H1: Critical security hardening (Storage bucket limits, tenant photo path RLS,
-- logo & signature CHECK constraints, cross-tenant FK RLS on logs) + business_settings.default_vat_rate

-- 1. Add missing default_vat_rate to business_settings (fixes B2B fleet VAT drop bug)
ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS default_vat_rate numeric(5, 2) NOT NULL DEFAULT 21;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.business_settings'::regclass
      AND conname = 'business_settings_default_vat_rate_range'
  ) THEN
    ALTER TABLE public.business_settings
      ADD CONSTRAINT business_settings_default_vat_rate_range
      CHECK (default_vat_rate >= 0 AND default_vat_rate <= 50);
  END IF;
END $$;

-- 2. Restrict work-order-photos Storage bucket to safe raster images and 5 MB max file size
UPDATE storage.buckets
SET
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
WHERE id = 'work-order-photos';

-- 3. Enforce raster-only base64 logo & PNG signature constraints at DB level (blocks SSRF/file-read/SVG XSS)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND conname = 'profiles_service_logo_data_url_safe'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_service_logo_data_url_safe
      CHECK (
        service_logo_data_url IS NULL
        OR btrim(service_logo_data_url) = ''
        OR (
          octet_length(service_logo_data_url) <= 750000
          AND service_logo_data_url ~ '^data:image/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.business_settings'::regclass
      AND conname = 'business_settings_logo_data_url_safe'
  ) THEN
    ALTER TABLE public.business_settings
      ADD CONSTRAINT business_settings_logo_data_url_safe
      CHECK (
        logo_data_url IS NULL
        OR btrim(logo_data_url) = ''
        OR (
          octet_length(logo_data_url) <= 750000
          AND logo_data_url ~ '^data:image/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.work_orders'::regclass
      AND conname = 'work_orders_customer_signature_data_url_safe'
  ) THEN
    ALTER TABLE public.work_orders
      ADD CONSTRAINT work_orders_customer_signature_data_url_safe
      CHECK (
        customer_signature_data_url IS NULL
        OR btrim(customer_signature_data_url) = ''
        OR (
          octet_length(customer_signature_data_url) <= 350000
          AND customer_signature_data_url ~ '^data:image/png;base64,[A-Za-z0-9+/=]+$'
        )
      );
  END IF;
END $$;

-- 4. Prevent cross-tenant Storage path references in work_order_photos & work_order_inspections
DROP POLICY IF EXISTS "work_order_photos_own_data" ON public.work_order_photos;
CREATE POLICY "work_order_photos_own_data"
  ON public.work_order_photos
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_photos.work_order_id
        AND w.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_photos.work_order_id
        AND w.user_id = (SELECT auth.uid())
    )
    AND (
      storage_path IS NULL
      OR (
        storage_path LIKE ((SELECT auth.uid())::text || '/%')
        AND storage_path NOT LIKE '%..%'
      )
    )
  );

DROP POLICY IF EXISTS "work_order_inspections_own_data" ON public.work_order_inspections;
CREATE POLICY "work_order_inspections_own_data"
  ON public.work_order_inspections
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1 FROM public.work_orders w
      WHERE w.id = work_order_inspections.work_order_id
        AND w.user_id = (SELECT auth.uid())
    )
    AND (
      photo_url IS NULL
      OR btrim(photo_url) = ''
      OR (
        photo_url NOT LIKE '%..%'
        AND (
          photo_url LIKE ((SELECT auth.uid())::text || '/%')
          OR photo_url LIKE ('%/work-order-photos/' || (SELECT auth.uid())::text || '/%')
        )
      )
    )
  );

-- 5. Enforce cross-tenant FK ownership on service_reminders_log and sms_log
DROP POLICY IF EXISTS "service_reminders_log_own_data" ON public.service_reminders_log;
CREATE POLICY "service_reminders_log_own_data"
  ON public.service_reminders_log
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customers c
        WHERE c.id = service_reminders_log.customer_id AND c.user_id = (SELECT auth.uid())
      )
    )
    AND (
      vehicle_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.vehicles v
        WHERE v.id = service_reminders_log.vehicle_id AND v.user_id = (SELECT auth.uid())
      )
    )
    AND (
      work_order_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.work_orders w
        WHERE w.id = service_reminders_log.work_order_id AND w.user_id = (SELECT auth.uid())
      )
    )
    AND (
      appointment_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.appointments a
        WHERE a.id = service_reminders_log.appointment_id AND a.user_id = (SELECT auth.uid())
      )
    )
    AND (
      invoice_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.invoices i
        WHERE i.id = service_reminders_log.invoice_id AND i.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "sms_log_own_data" ON public.sms_log;
CREATE POLICY "sms_log_own_data"
  ON public.sms_log
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND (
      customer_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.customers c
        WHERE c.id = sms_log.customer_id AND c.user_id = (SELECT auth.uid())
      )
    )
    AND (
      work_order_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.work_orders w
        WHERE w.id = sms_log.work_order_id AND w.user_id = (SELECT auth.uid())
      )
    )
  );
