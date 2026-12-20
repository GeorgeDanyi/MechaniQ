-- Phase 2: Digital Vehicle Inspection (DVI) and public customer portal with 1-click estimate approval

-- 1. Digital Vehicle Inspection (DVI) table
create table if not exists public.work_order_inspections (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null default 'Ostatní',
  item_name text not null,
  severity text not null default 'ok' check (severity in ('ok', 'recommended', 'urgent')),
  note text,
  photo_url text,
  estimated_price numeric,
  sort_order integer not null default 0,
  created_at timestamp with time zone not null default now()
);

create index if not exists idx_work_order_inspections_order_sort
  on public.work_order_inspections (work_order_id, sort_order, created_at);

create index if not exists idx_work_order_inspections_user_id
  on public.work_order_inspections (user_id);

alter table public.work_order_inspections enable row level security;

drop policy if exists "work_order_inspections_own_data" on public.work_order_inspections;
create policy "work_order_inspections_own_data"
on public.work_order_inspections
for all
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

-- 2. Public customer portal & approval metadata on work_orders
alter table public.work_orders
  add column if not exists public_token text,
  add column if not exists approval_requested_at timestamp with time zone,
  add column if not exists approval_responded_at timestamp with time zone,
  add column if not exists approval_customer_note text,
  add column if not exists approval_approved_item_ids jsonb;

create unique index if not exists idx_work_orders_public_token
  on public.work_orders (public_token)
  where public_token is not null;
