-- Phase 4: Inventory (Sklad), Pneuhotel (Tyre storage), and Part Margin Tracking

-- 1. Inventory items table
create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sku text,
  name text not null,
  category text not null default 'other'
    check (category in ('oil', 'filter', 'brake', 'bulb', 'fluid', 'tyre', 'other')),
  unit text not null default 'ks',
  quantity numeric(10,2) not null default 0,
  min_quantity numeric(10,2) not null default 0,
  purchase_price numeric(10,2) not null default 0,
  sale_price numeric(10,2) not null default 0,
  supplier text,
  location text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_inventory_items_user_name
  on public.inventory_items (user_id, name);

create index if not exists idx_inventory_items_user_low_stock
  on public.inventory_items (user_id, quantity, min_quantity);

alter table public.inventory_items enable row level security;

create policy inventory_items_own_data
  on public.inventory_items
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2. Inventory stock movements log
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  work_order_id uuid references public.work_orders(id) on delete set null,
  delta numeric(10,2) not null,
  reason text not null default 'manual',
  created_at timestamptz not null default now()
);

create index if not exists idx_inventory_movements_item_created
  on public.inventory_movements (inventory_item_id, created_at desc);

create index if not exists idx_inventory_movements_user_created
  on public.inventory_movements (user_id, created_at desc);

alter table public.inventory_movements enable row level security;

create policy inventory_movements_own_data
  on public.inventory_movements
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3. Pneuhotel (Tyre sets storage)
create table if not exists public.tyre_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  season text not null default 'winter'
    check (season in ('summer', 'winter', 'all_season')),
  storage_location text not null,
  tyre_size text,
  brand_model text,
  dot_code text,
  tread_fl_mm numeric(4,1),
  tread_fr_mm numeric(4,1),
  tread_rl_mm numeric(4,1),
  tread_rr_mm numeric(4,1),
  has_rims boolean not null default true,
  rim_type text not null default 'alu'
    check (rim_type in ('alu', 'steel', 'none')),
  condition_notes text,
  status text not null default 'stored'
    check (status in ('stored', 'mounted', 'returned')),
  stored_at timestamptz not null default now(),
  returned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tyre_sets_user_status
  on public.tyre_sets (user_id, status);

create index if not exists idx_tyre_sets_vehicle
  on public.tyre_sets (vehicle_id);

alter table public.tyre_sets enable row level security;

create policy tyre_sets_own_data
  on public.tyre_sets
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4. Link work_order_items to inventory and store cost_price for real margin analytics
alter table public.work_order_items
  add column if not exists inventory_item_id uuid references public.inventory_items(id) on delete set null,
  add column if not exists cost_price numeric(10,2);

create index if not exists idx_work_order_items_inventory_item
  on public.work_order_items (inventory_item_id)
  where inventory_item_id is not null;
