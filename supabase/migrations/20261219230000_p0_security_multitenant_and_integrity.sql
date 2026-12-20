-- P0: Multi-tenant numbering, billing column protection, cross-tenant RLS ownership,
-- private photo storage, total_price sync trigger, and missing schema columns.

-- 1. Ensure columns referenced by application code exist in migrations
alter table public.work_orders
  add column if not exists pause_note text,
  add column if not exists invoice_pending boolean not null default false;

-- 2. Replace global UNIQUE constraints on order_number and invoice_number with per-tenant composite UNIQUE
alter table public.work_orders drop constraint if exists work_orders_order_number_key;
drop index if exists public.work_orders_order_number_key;
create unique index if not exists idx_work_orders_user_order_number_unique
  on public.work_orders (user_id, order_number)
  where order_number is not null;

alter table public.invoices drop constraint if exists invoices_invoice_number_key;
drop index if exists public.invoices_invoice_number_key;
create unique index if not exists idx_invoices_user_invoice_number_unique
  on public.invoices (user_id, invoice_number);

-- 3. Atomic per-tenant sequence table (internal, managed exclusively by SECURITY DEFINER triggers)
create table if not exists public.tenant_sequences (
  user_id uuid not null references public.profiles(id) on delete cascade,
  seq_type text not null check (seq_type in ('work_order', 'invoice')),
  period text not null,
  last_value integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, seq_type, period)
);

alter table public.tenant_sequences enable row level security;
revoke all on table public.tenant_sequences from public, anon, authenticated;

-- 4. Atomic per-tenant work order numbering trigger (format: YY-NNNN)
create or replace function public.generate_work_order_number()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_yy text;
  v_period text;
  v_existing_max integer;
  v_next_val integer;
begin
  if new.order_number is not null and btrim(new.order_number) <> '' then
    return new;
  end if;

  v_yy := to_char(coalesce(new.created_at, now()), 'YY');
  v_period := to_char(coalesce(new.created_at, now()), 'YYYY');

  select coalesce(
    max(
      case
        when order_number ~ ('^' || v_yy || '-[0-9]+$')
          then nullif(substring(order_number from '-([0-9]+)$'), '')::integer
        else null
      end
    ),
    0
  )
  into v_existing_max
  from public.work_orders
  where user_id = new.user_id;

  insert into public.tenant_sequences (user_id, seq_type, period, last_value, updated_at)
  values (new.user_id, 'work_order', v_period, v_existing_max + 1, now())
  on conflict (user_id, seq_type, period)
  do update set
    last_value = greatest(public.tenant_sequences.last_value, v_existing_max) + 1,
    updated_at = now()
  returning last_value into v_next_val;

  new.order_number := v_yy || '-' || lpad(v_next_val::text, 4, '0');
  return new;
end;
$$;

revoke all on function public.generate_work_order_number() from public, anon, authenticated;

drop trigger if exists trg_generate_work_order_number on public.work_orders;
create trigger trg_generate_work_order_number
before insert on public.work_orders
for each row execute procedure public.generate_work_order_number();

-- 5. Atomic per-tenant invoice numbering trigger (format: FAK-YYYYMM-NNNN)
create or replace function public.generate_invoice_number()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ym text;
  v_existing_max integer;
  v_next_val integer;
begin
  if new.invoice_number is not null and btrim(new.invoice_number) <> '' then
    return new;
  end if;

  v_ym := to_char(coalesce(new.issue_date, current_date), 'YYYYMM');

  select coalesce(
    max(
      case
        when invoice_number ~ ('^FAK-' || v_ym || '-[0-9]+$')
          then nullif(substring(invoice_number from '-([0-9]+)$'), '')::integer
        else null
      end
    ),
    0
  )
  into v_existing_max
  from public.invoices
  where user_id = new.user_id;

  insert into public.tenant_sequences (user_id, seq_type, period, last_value, updated_at)
  values (new.user_id, 'invoice', v_ym, v_existing_max + 1, now())
  on conflict (user_id, seq_type, period)
  do update set
    last_value = greatest(public.tenant_sequences.last_value, v_existing_max) + 1,
    updated_at = now()
  returning last_value into v_next_val;

  new.invoice_number := 'FAK-' || v_ym || '-' || lpad(v_next_val::text, 4, '0');
  return new;
end;
$$;

revoke all on function public.generate_invoice_number() from public, anon, authenticated;

drop trigger if exists trg_generate_invoice_number on public.invoices;
create trigger trg_generate_invoice_number
before insert on public.invoices
for each row execute procedure public.generate_invoice_number();

-- 6. Automatically recalculate work_orders.total_price when work_order_items change
create or replace function public.sync_work_order_total_price()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order_id uuid;
  v_sum numeric(12, 2);
  v_count integer;
begin
  v_order_id := coalesce(new.work_order_id, old.work_order_id);
  if v_order_id is null then
    return null;
  end if;

  select
    count(*),
    coalesce(sum(coalesce(total_price, round(quantity * coalesce(unit_price, 0), 2))), 0)
  into v_count, v_sum
  from public.work_order_items
  where work_order_id = v_order_id;

  update public.work_orders
  set total_price = v_sum,
      updated_at = now()
  where id = v_order_id;

  return null;
end;
$$;

revoke all on function public.sync_work_order_total_price() from public, anon, authenticated;

drop trigger if exists trg_sync_work_order_total_price on public.work_order_items;
create trigger trg_sync_work_order_total_price
after insert or update or delete on public.work_order_items
for each row execute procedure public.sync_work_order_total_price();

-- Backfill work_orders.total_price for existing orders that already have items
update public.work_orders wo
set total_price = agg.items_total
from (
  select
    work_order_id,
    coalesce(sum(coalesce(total_price, round(quantity * coalesce(unit_price, 0), 2))), 0) as items_total
  from public.work_order_items
  group by work_order_id
) agg
where wo.id = agg.work_order_id
  and (wo.total_price is null or wo.total_price <> agg.items_total);

-- 7. Prevent self-upgrade of subscription billing columns by authenticated/anon users
create or replace function public.protect_profile_billing_columns()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_jwt_role text;
begin
  v_jwt_role := coalesce(current_setting('request.jwt.claim.role', true), '');
  if v_jwt_role in ('authenticated', 'anon') then
    if new.plan is distinct from old.plan
       or new.plan_renewal_date is distinct from old.plan_renewal_date then
      raise exception 'Změna tarifu je povolena pouze přes platební bránu.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_billing_columns on public.profiles;
create trigger trg_protect_profile_billing_columns
before update on public.profiles
for each row execute procedure public.protect_profile_billing_columns();

-- 8. Harden RLS policies on child tables to enforce parent ownership (prevent cross-tenant FK injection)
drop policy if exists "vehicles_own_data" on public.vehicles;
create policy "vehicles_own_data"
on public.vehicles
for all
to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.customers c
    where c.id = vehicles.customer_id
      and c.user_id = (select auth.uid())
  )
);

drop policy if exists "work_orders_own_data" on public.work_orders;
create policy "work_orders_own_data"
on public.work_orders
for all
to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.customers c
    where c.id = work_orders.customer_id
      and c.user_id = (select auth.uid())
  )
  and exists (
    select 1 from public.vehicles v
    where v.id = work_orders.vehicle_id
      and v.user_id = (select auth.uid())
  )
);

drop policy if exists "work_order_inspections_own_data" on public.work_order_inspections;
create policy "work_order_inspections_own_data"
on public.work_order_inspections
for all
to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.work_orders wo
    where wo.id = work_order_inspections.work_order_id
      and wo.user_id = (select auth.uid())
  )
);

drop policy if exists "work_order_status_logs_own_data" on public.work_order_status_logs;
create policy "work_order_status_logs_own_data"
on public.work_order_status_logs
for all
to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.work_orders wo
    where wo.id = work_order_status_logs.work_order_id
      and wo.user_id = (select auth.uid())
  )
);

drop policy if exists "work_order_notes_own_data" on public.work_order_notes;
create policy "work_order_notes_own_data"
on public.work_order_notes
for all
to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.work_orders wo
    where wo.id = work_order_notes.work_order_id
      and wo.user_id = (select auth.uid())
  )
);

drop policy if exists "appointments_own_data" on public.appointments;
create policy "appointments_own_data"
on public.appointments
for all
to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and (
    appointments.customer_id is null
    or exists (
      select 1 from public.customers c
      where c.id = appointments.customer_id
        and c.user_id = (select auth.uid())
    )
  )
  and (
    appointments.vehicle_id is null
    or exists (
      select 1 from public.vehicles v
      where v.id = appointments.vehicle_id
        and v.user_id = (select auth.uid())
    )
  )
  and (
    appointments.work_order_id is null
    or exists (
      select 1 from public.work_orders wo
      where wo.id = appointments.work_order_id
        and wo.user_id = (select auth.uid())
    )
  )
);

drop policy if exists "invoices_own_data" on public.invoices;
create policy "invoices_own_data"
on public.invoices
for all
to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.customers c
    where c.id = invoices.customer_id
      and c.user_id = (select auth.uid())
  )
  and (
    invoices.work_order_id is null
    or exists (
      select 1 from public.work_orders wo
      where wo.id = invoices.work_order_id
        and wo.user_id = (select auth.uid())
    )
  )
);

drop policy if exists inventory_movements_own_data on public.inventory_movements;
create policy "inventory_movements_own_data"
on public.inventory_movements
for all
to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.inventory_items ii
    where ii.id = inventory_movements.inventory_item_id
      and ii.user_id = (select auth.uid())
  )
  and (
    inventory_movements.work_order_id is null
    or exists (
      select 1 from public.work_orders wo
      where wo.id = inventory_movements.work_order_id
        and wo.user_id = (select auth.uid())
    )
  )
);

drop policy if exists tyre_sets_own_data on public.tyre_sets;
create policy "tyre_sets_own_data"
on public.tyre_sets
for all
to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.customers c
    where c.id = tyre_sets.customer_id
      and c.user_id = (select auth.uid())
  )
  and (
    tyre_sets.vehicle_id is null
    or exists (
      select 1 from public.vehicles v
      where v.id = tyre_sets.vehicle_id
        and v.user_id = (select auth.uid())
    )
  )
);

-- 9. Make work-order-photos bucket private and remove cross-tenant SELECT enumeration
update storage.buckets
set public = false
where id = 'work-order-photos';

drop policy if exists "Public can view photos" on storage.objects;
drop policy if exists "work_order_photos_select" on storage.objects;
drop policy if exists "work_order_photos_select_own" on storage.objects;

create policy "work_order_photos_select_own"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'work-order-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
