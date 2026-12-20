-- Phase 0: Security hardening, RLS isolation, function search_path, canonical statuses, and missing columns

-- 1. Close permissive RLS hole on public.work_order_photos
drop policy if exists "Authenticated users can manage photos" on public.work_order_photos;
drop policy if exists "work_order_photos_own_data" on public.work_order_photos;

create policy "work_order_photos_own_data"
on public.work_order_photos
for all
to authenticated
using (
  exists (
    select 1
    from public.work_orders wo
    where wo.id = work_order_photos.work_order_id
      and wo.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.work_orders wo
    where wo.id = work_order_photos.work_order_id
      and wo.user_id = (select auth.uid())
  )
);

-- 2. Restrict storage.objects writes for work-order-photos to the user's own prefix
drop policy if exists "Authenticated users can upload photos" on storage.objects;
drop policy if exists "work_order_photos_insert_own" on storage.objects;
drop policy if exists "work_order_photos_update_own" on storage.objects;
drop policy if exists "work_order_photos_delete_own" on storage.objects;

create policy "work_order_photos_insert_own"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'work-order-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "work_order_photos_update_own"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'work-order-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'work-order-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "work_order_photos_delete_own"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'work-order-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- 3. Lock down SECURITY DEFINER trigger function from RPC execution
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 4. Pin search_path on all public functions
alter function public.set_updated_at() set search_path = public, pg_temp;
alter function public.generate_work_order_number() set search_path = public, pg_temp;
alter function public.generate_invoice_number() set search_path = public, pg_temp;
alter function public.dashboard_status_overview(uuid, timestamp with time zone, timestamp with time zone) set search_path = public, pg_temp;
alter function public.dashboard_top_customers(uuid, timestamp with time zone, timestamp with time zone, integer) set search_path = public, pg_temp;
alter function public.dashboard_orders_last_30_days(uuid) set search_path = public, pg_temp;
alter function public.dashboard_revenue_last_6_months(uuid) set search_path = public, pg_temp;

-- 5. Ensure missing schema columns exist
alter table public.appointments add column if not exists assigned_to text;
alter table public.customers add column if not exists dic text;

-- 6. Normalize work_orders statuses to canonical values
update public.work_orders set status = 'received' where status = 'ceka_na_prijem';
update public.work_orders set status = 'in_progress' where status = 'probiha';
update public.work_orders set status = 'waiting_parts' where status = 'ceka_na_dil';
update public.work_orders set status = 'done' where status = 'dokonceno';

alter table public.work_orders drop constraint if exists work_orders_status_check;
alter table public.work_orders
  add constraint work_orders_status_check
  check (
    status = any (
      array[
        'received'::text,
        'diagnosis'::text,
        'waiting_parts'::text,
        'waiting_customer'::text,
        'in_progress'::text,
        'done'::text,
        'delivered'::text,
        'odlozeno'::text,
        'pozastaveno'::text,
        'zruseno'::text
      ]
    )
  );
