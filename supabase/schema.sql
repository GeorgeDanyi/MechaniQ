-- Enable UUID generation
create extension if not exists pgcrypto;

-- Profiles (extension of auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  business_name text,
  phone text,
  plan text not null default 'free',
  created_at timestamptz not null default now()
);

-- Customers
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  full_name text not null,
  phone text,
  email text,
  address text,
  notes text,
  created_at timestamptz not null default now()
);

-- Vehicles
create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  license_plate text not null,
  make text,
  model text,
  year integer,
  vin text,
  mileage integer,
  stk_due_date date,
  oil_change_km integer,
  oil_change_date date,
  tyre_change_month integer check (tyre_change_month between 1 and 12),
  notes text,
  created_at timestamptz not null default now()
);

-- Keep compatibility with already-created databases
alter table public.vehicles add column if not exists stk_due_date date;
alter table public.vehicles add column if not exists oil_change_km integer;
alter table public.vehicles add column if not exists oil_change_date date;
alter table public.vehicles add column if not exists tyre_change_month integer;

-- Work orders
create table if not exists public.work_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete restrict,
  vehicle_id uuid not null references public.vehicles (id) on delete restrict,
  order_number text,
  title text not null,
  description text,
  status text not null default 'received' check (
    status in ('received', 'diagnosis', 'waiting_parts', 'waiting_customer', 'in_progress', 'done', 'delivered', 'odlozeno', 'pozastaveno', 'zruseno')
  ),
  assigned_to text,
  estimated_completion date,
  scheduled_date timestamptz,
  postponed_at timestamptz,
  total_price numeric(12, 2),
  notes text,
  pause_reason text,
  pause_note text,
  invoice_pending boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, order_number)
);

alter table public.work_orders add column if not exists pause_reason text;
alter table public.work_orders add column if not exists pause_note text;
alter table public.work_orders add column if not exists invoice_pending boolean not null default false;
alter table public.work_orders add column if not exists scheduled_date timestamptz;
alter table public.work_orders add column if not exists postponed_at timestamptz;

-- Work order items
create table if not exists public.work_order_items (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders (id) on delete cascade,
  item_type text not null check (item_type in ('labor', 'part')),
  name text not null,
  quantity numeric(10, 2) not null default 1,
  unit_price numeric(12, 2),
  total_price numeric(12, 2)
);

-- Work order status timeline logs
create table if not exists public.work_order_status_logs (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  from_status text,
  to_status text not null,
  created_at timestamptz not null default now()
);

-- Work order notes and customer communication log
create table if not exists public.work_order_notes (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  content text not null,
  note_type text not null default 'internal' check (note_type in ('internal', 'customer', 'status_change')),
  created_at timestamptz not null default now()
);

-- Per-user read marker for work order notes
create table if not exists public.work_order_note_reads (
  work_order_id uuid not null references public.work_orders (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (work_order_id, user_id)
);

-- Work order photo documentation
create table if not exists public.work_order_photos (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.work_orders (id) on delete cascade,
  storage_path text not null,
  filename text not null,
  description text,
  taken_at timestamptz not null default now(),
  photo_type text not null check (photo_type in ('before', 'during', 'after'))
);

-- Calendar appointments
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete set null,
  vehicle_id uuid references public.vehicles (id) on delete set null,
  work_order_id uuid references public.work_orders (id) on delete set null,
  appointment_type text not null default 'intake' check (
    appointment_type in ('intake', 'diagnosis', 'pickup', 'blocked', 'other')
  ),
  title text not null,
  start_time timestamptz not null,
  end_time timestamptz not null,
  notes text,
  created_at timestamptz not null default now(),
  constraint appointments_time_check check (end_time > start_time)
);

-- Invoices
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  work_order_id uuid references public.work_orders (id) on delete set null,
  customer_id uuid not null references public.customers (id) on delete restrict,
  invoice_number text not null check (invoice_number ~ '^FAK-[0-9]{6}-[0-9]{4}$'),
  issue_date date not null default current_date,
  due_date date not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'overdue')),
  subtotal numeric(12, 2) not null default 0,
  tax_rate numeric(5, 2) not null default 21,
  tax_amount numeric(12, 2) not null default 0,
  total numeric(12, 2) not null default 0,
  notes text,
  payment_method text check (payment_method in ('cash', 'card', 'transfer')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invoices_due_date_check check (due_date >= issue_date)
);

-- Invoice items
create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  description text not null,
  quantity numeric(10, 2) not null default 1,
  unit_price numeric(12, 2) not null default 0,
  total_price numeric(12, 2) not null default 0
);

-- Billing/business settings for invoices
create table if not exists public.business_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  company_name text,
  address text,
  ico text,
  dic text,
  is_vat_payer boolean not null default false,
  default_due_days integer not null default 14 check (default_due_days between 1 and 365),
  bank_account text,
  invoice_footer text,
  logo_data_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Service mechanics
create table if not exists public.mechanics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

-- Working hours per weekday (1=Mon ... 7=Sun)
create table if not exists public.working_hours (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  is_closed boolean not null default false,
  opens_at time,
  closes_at time,
  constraint working_hours_time_check check (
    is_closed = true or (opens_at is not null and closes_at is not null and closes_at > opens_at)
  ),
  unique (user_id, weekday)
);

-- Price list items for quick work order lines
create table if not exists public.price_list_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_type text not null check (item_type in ('labor', 'part')),
  name text not null,
  default_price numeric(12, 2) not null default 0,
  created_at timestamptz not null default now()
);

-- SMS delivery logs
create table if not exists public.sms_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  work_order_id uuid references public.work_orders (id) on delete set null,
  customer_id uuid references public.customers (id) on delete set null,
  phone text not null,
  message text not null,
  status text not null check (status in ('sent', 'failed', 'pending')),
  provider_message_id text,
  created_at timestamptz not null default now()
);

-- SMS templates
create table if not exists public.sms_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  trigger text not null check (
    trigger in (
      'order_received',
      'order_diagnosis',
      'order_waiting_parts',
      'order_in_progress',
      'order_done',
      'order_delivered',
      'appointment_reminder',
      'feedback_request',
      'custom'
    )
  ),
  message text not null,
  is_active boolean not null default true,
  unique (user_id, trigger)
);

alter table public.appointments
  add column if not exists appointment_type text not null default 'intake';
alter table public.profiles add column if not exists service_address text;
alter table public.profiles add column if not exists service_website text;
alter table public.profiles add column if not exists service_logo_data_url text;
alter table public.profiles add column if not exists plan_renewal_date date;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'appointments_appointment_type_check'
      and conrelid = 'public.appointments'::regclass
  ) then
    alter table public.appointments
      add constraint appointments_appointment_type_check
      check (appointment_type in ('intake', 'diagnosis', 'pickup', 'blocked', 'other'));
  end if;
end $$;

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'work_order_notes_note_type_check'
      and conrelid = 'public.work_order_notes'::regclass
  ) then
    alter table public.work_order_notes
      drop constraint work_order_notes_note_type_check;
  end if;

  alter table public.work_order_notes
    add constraint work_order_notes_note_type_check
    check (note_type in ('internal', 'customer', 'status_change'));
end $$;

-- Auto-create profile row when a new auth user is created
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;

  insert into public.working_hours (user_id, weekday, is_closed, opens_at, closes_at)
  values
    (new.id, 1, false, '07:00', '18:00'),
    (new.id, 2, false, '07:00', '18:00'),
    (new.id, 3, false, '07:00', '18:00'),
    (new.id, 4, false, '07:00', '18:00'),
    (new.id, 5, false, '07:00', '18:00'),
    (new.id, 6, false, '08:00', '12:00'),
    (new.id, 7, true, null, null)
  on conflict (user_id, weekday) do nothing;

  insert into public.sms_templates (user_id, name, trigger, message, is_active)
  values
    (
      new.id,
      'Přijato',
      'order_received',
      'Vaše vozidlo {spz} jsme přijali do servisu. Zakázka č. {cislo_zakazky}. O průběhu opravy Vás budeme informovat. {nazev_servisu}',
      true
    ),
    (
      new.id,
      'Diagnostika',
      'order_diagnosis',
      'Vaše vozidlo {spz} právě diagnostikujeme. O výsledku Vás budeme neprodleně informovat. {nazev_servisu}',
      true
    ),
    (
      new.id,
      'Čekající na díly',
      'order_waiting_parts',
      'Na opravu vozidla {spz} čekáme na dodání dílů. Jakmile dorazí, ihned začínáme. {nazev_servisu}',
      true
    ),
    (
      new.id,
      'Opravuje se',
      'order_in_progress',
      'Oprava vozidla {spz} právě probíhá. O dokončení Vás budeme informovat. {nazev_servisu}',
      true
    ),
    (
      new.id,
      'Hotovo',
      'order_done',
      'Vozidlo {spz} je opraveno a připraveno k vyzvednutí. Cena opravy: {cena} Kč. Těšíme se na Vás! {nazev_servisu}',
      true
    ),
    (
      new.id,
      'Vydáno',
      'order_delivered',
      'Děkujeme za návštěvu. Přejeme příjemné jízdy s vozidlem {spz}. Na shledanou! {nazev_servisu}',
      true
    )
  on conflict (user_id, trigger) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Generate order number automatically (example: WO-2026-000001)
create sequence if not exists public.work_order_number_seq;

create or replace function public.generate_work_order_number()
returns trigger
language plpgsql
as $$
begin
  if new.order_number is null or btrim(new.order_number) = '' then
    new.order_number :=
      'WO-' || to_char(now(), 'YYYY') || '-' ||
      lpad(nextval('public.work_order_number_seq')::text, 6, '0');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_generate_work_order_number on public.work_orders;
create trigger trg_generate_work_order_number
before insert on public.work_orders
for each row execute procedure public.generate_work_order_number();

-- Generate invoice number automatically (format: FAK-YYYYMM-XXXX)
create or replace function public.generate_invoice_number()
returns trigger
language plpgsql
as $$
declare
  invoice_month date;
  sequence_no integer;
begin
  if new.invoice_number is not null and btrim(new.invoice_number) <> '' then
    return new;
  end if;

  invoice_month := date_trunc('month', coalesce(new.issue_date, current_date))::date;

  select count(*) + 1
  into sequence_no
  from public.invoices inv
  where date_trunc('month', inv.issue_date)::date = invoice_month;

  new.invoice_number :=
    'FAK-' || to_char(coalesce(new.issue_date, current_date), 'YYYYMM') || '-' ||
    lpad(sequence_no::text, 4, '0');

  return new;
end;
$$;

drop trigger if exists trg_generate_invoice_number on public.invoices;
create trigger trg_generate_invoice_number
before insert on public.invoices
for each row execute procedure public.generate_invoice_number();

-- Keep updated_at fresh on updates
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_work_orders_updated_at on public.work_orders;
create trigger trg_work_orders_updated_at
before update on public.work_orders
for each row execute procedure public.set_updated_at();

drop trigger if exists trg_invoices_updated_at on public.invoices;
create trigger trg_invoices_updated_at
before update on public.invoices
for each row execute procedure public.set_updated_at();

drop trigger if exists trg_business_settings_updated_at on public.business_settings;
create trigger trg_business_settings_updated_at
before update on public.business_settings
for each row execute procedure public.set_updated_at();

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.vehicles enable row level security;
alter table public.work_orders enable row level security;
alter table public.work_order_items enable row level security;
alter table public.work_order_status_logs enable row level security;
alter table public.work_order_notes enable row level security;
alter table public.work_order_note_reads enable row level security;
alter table public.work_order_photos enable row level security;
alter table public.appointments enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.business_settings enable row level security;
alter table public.sms_log enable row level security;
alter table public.sms_templates enable row level security;
alter table public.mechanics enable row level security;
alter table public.working_hours enable row level security;
alter table public.price_list_items enable row level security;

-- RLS: profiles (users can only access their own profile)
drop policy if exists "profiles_own_data" on public.profiles;
create policy "profiles_own_data"
on public.profiles
for all
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

-- RLS: customers
drop policy if exists "customers_own_data" on public.customers;
create policy "customers_own_data"
on public.customers
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: vehicles
drop policy if exists "vehicles_own_data" on public.vehicles;
create policy "vehicles_own_data"
on public.vehicles
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: work_orders
drop policy if exists "work_orders_own_data" on public.work_orders;
create policy "work_orders_own_data"
on public.work_orders
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: work_order_items (via parent work_order ownership)
drop policy if exists "work_order_items_own_data" on public.work_order_items;
create policy "work_order_items_own_data"
on public.work_order_items
for all
to authenticated
using (
  exists (
    select 1
    from public.work_orders wo
    where wo.id = work_order_items.work_order_id
      and wo.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.work_orders wo
    where wo.id = work_order_items.work_order_id
      and wo.user_id = auth.uid()
  )
);

-- RLS: appointments
drop policy if exists "appointments_own_data" on public.appointments;
create policy "appointments_own_data"
on public.appointments
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: invoices
drop policy if exists "invoices_own_data" on public.invoices;
create policy "invoices_own_data"
on public.invoices
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: invoice_items (ownership inherited from parent invoice)
drop policy if exists "invoice_items_own_data" on public.invoice_items;
create policy "invoice_items_own_data"
on public.invoice_items
for all
to authenticated
using (
  exists (
    select 1
    from public.invoices i
    where i.id = invoice_items.invoice_id
      and i.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.invoices i
    where i.id = invoice_items.invoice_id
      and i.user_id = auth.uid()
  )
);

-- RLS: business_settings
drop policy if exists "business_settings_own_data" on public.business_settings;
create policy "business_settings_own_data"
on public.business_settings
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: sms_log
drop policy if exists "sms_log_own_data" on public.sms_log;
create policy "sms_log_own_data"
on public.sms_log
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: sms_templates
drop policy if exists "sms_templates_own_data" on public.sms_templates;
create policy "sms_templates_own_data"
on public.sms_templates
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: mechanics
drop policy if exists "mechanics_own_data" on public.mechanics;
create policy "mechanics_own_data"
on public.mechanics
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: working_hours
drop policy if exists "working_hours_own_data" on public.working_hours;
create policy "working_hours_own_data"
on public.working_hours
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: price_list_items
drop policy if exists "price_list_items_own_data" on public.price_list_items;
create policy "price_list_items_own_data"
on public.price_list_items
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: work_order_status_logs
drop policy if exists "work_order_status_logs_own_data" on public.work_order_status_logs;
create policy "work_order_status_logs_own_data"
on public.work_order_status_logs
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- RLS: work_order_photos (ownership inherited from parent work_order)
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
      and wo.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.work_orders wo
    where wo.id = work_order_photos.work_order_id
      and wo.user_id = auth.uid()
  )
);

-- RLS: work_order_notes (ownership inherited from parent work_order)
drop policy if exists "work_order_notes_own_data" on public.work_order_notes;
create policy "work_order_notes_own_data"
on public.work_order_notes
for all
to authenticated
using (
  exists (
    select 1
    from public.work_orders wo
    where wo.id = work_order_notes.work_order_id
      and wo.user_id = auth.uid()
  )
)
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.work_orders wo
    where wo.id = work_order_notes.work_order_id
      and wo.user_id = auth.uid()
  )
);

-- RLS: work_order_note_reads (per-user read marker)
drop policy if exists "work_order_note_reads_own_data" on public.work_order_note_reads;
create policy "work_order_note_reads_own_data"
on public.work_order_note_reads
for all
to authenticated
using (
  auth.uid() = user_id
  and exists (
    select 1
    from public.work_orders wo
    where wo.id = work_order_note_reads.work_order_id
      and wo.user_id = auth.uid()
  )
)
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.work_orders wo
    where wo.id = work_order_note_reads.work_order_id
      and wo.user_id = auth.uid()
  )
);

-- Dashboard analytics: orders line chart (received vs completed)
create or replace function public.dashboard_orders_last_30_days(p_user_id uuid)
returns table (
  day date,
  received_count bigint,
  completed_count bigint
)
language sql
as $$
  with days as (
    select generate_series(current_date - interval '29 day', current_date, interval '1 day')::date as day
  )
  select
    days.day,
    coalesce((
      select count(*)
      from public.work_orders wo
      where wo.user_id = p_user_id
        and wo.created_at >= days.day::timestamptz
        and wo.created_at < (days.day + interval '1 day')::timestamptz
    ), 0) as received_count,
    coalesce((
      select count(*)
      from public.work_orders wo
      where wo.user_id = p_user_id
        and wo.status in ('done', 'delivered')
        and wo.updated_at >= days.day::timestamptz
        and wo.updated_at < (days.day + interval '1 day')::timestamptz
    ), 0) as completed_count
  from days
  order by days.day;
$$;

-- Dashboard analytics: monthly revenue bar chart
create or replace function public.dashboard_revenue_last_6_months(p_user_id uuid)
returns table (
  month_start date,
  revenue numeric
)
language sql
as $$
  with months as (
    select generate_series(
      date_trunc('month', current_date) - interval '5 months',
      date_trunc('month', current_date),
      interval '1 month'
    )::date as month_start
  )
  select
    months.month_start,
    coalesce((
      select sum(coalesce(wo.total_price, 0))
      from public.work_orders wo
      where wo.user_id = p_user_id
        and wo.status in ('done', 'delivered')
        and wo.updated_at >= months.month_start::timestamptz
        and wo.updated_at < (months.month_start + interval '1 month')::timestamptz
    ), 0)::numeric as revenue
  from months
  order by months.month_start;
$$;

-- Dashboard analytics: status breakdown in selected period
create or replace function public.dashboard_status_overview(
  p_user_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  status text,
  orders_count bigint
)
language sql
as $$
  select
    wo.status,
    count(*) as orders_count
  from public.work_orders wo
  where wo.user_id = p_user_id
    and wo.created_at >= p_from
    and wo.created_at < p_to
  group by wo.status
  order by count(*) desc;
$$;

-- Dashboard analytics: top customers table in selected period
create or replace function public.dashboard_top_customers(
  p_user_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_limit integer default 10
)
returns table (
  customer_id uuid,
  customer_name text,
  orders_count bigint,
  total_spent numeric
)
language sql
as $$
  select
    c.id as customer_id,
    c.full_name as customer_name,
    count(wo.id) as orders_count,
    coalesce(sum(case when wo.status in ('done', 'delivered') then coalesce(wo.total_price, 0) else 0 end), 0)::numeric as total_spent
  from public.work_orders wo
  join public.customers c on c.id = wo.customer_id
  where wo.user_id = p_user_id
    and wo.created_at >= p_from
    and wo.created_at < p_to
  group by c.id, c.full_name
  order by total_spent desc, orders_count desc
  limit greatest(coalesce(p_limit, 10), 1);
$$;

grant execute on function public.dashboard_orders_last_30_days(uuid) to authenticated, service_role;
grant execute on function public.dashboard_revenue_last_6_months(uuid) to authenticated, service_role;
grant execute on function public.dashboard_status_overview(uuid, timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.dashboard_top_customers(uuid, timestamptz, timestamptz, integer) to authenticated, service_role;

-- Indexes for common filtering/search
create index if not exists idx_customers_user_id on public.customers (user_id);
create index if not exists idx_vehicles_user_id on public.vehicles (user_id);
create index if not exists idx_work_orders_user_id on public.work_orders (user_id);
create index if not exists idx_appointments_user_id on public.appointments (user_id);

create index if not exists idx_vehicles_customer_id on public.vehicles (customer_id);
create index if not exists idx_work_orders_customer_id on public.work_orders (customer_id);
create index if not exists idx_appointments_customer_id on public.appointments (customer_id);
create index if not exists idx_work_order_status_logs_order_id on public.work_order_status_logs (work_order_id);
create index if not exists idx_work_order_notes_order_id on public.work_order_notes (work_order_id, created_at);
create index if not exists idx_work_order_note_reads_user_id on public.work_order_note_reads (user_id);
create index if not exists idx_work_order_photos_order_id on public.work_order_photos (work_order_id);
create index if not exists idx_invoices_user_id on public.invoices (user_id);
create index if not exists idx_invoices_customer_id on public.invoices (customer_id);
create index if not exists idx_invoices_work_order_id on public.invoices (work_order_id);
create index if not exists idx_invoices_status on public.invoices (status);
create index if not exists idx_invoice_items_invoice_id on public.invoice_items (invoice_id);
create index if not exists idx_business_settings_user_id on public.business_settings (user_id);
create index if not exists idx_sms_log_user_id on public.sms_log (user_id);
create index if not exists idx_sms_log_work_order_id on public.sms_log (work_order_id);
create index if not exists idx_sms_log_customer_id on public.sms_log (customer_id);
create index if not exists idx_sms_templates_user_id on public.sms_templates (user_id);
create index if not exists idx_work_orders_created_at on public.work_orders (created_at);
create index if not exists idx_work_orders_updated_at on public.work_orders (updated_at);
create index if not exists idx_mechanics_user_id on public.mechanics (user_id);
create index if not exists idx_working_hours_user_id on public.working_hours (user_id);
create index if not exists idx_price_list_items_user_id on public.price_list_items (user_id);

create index if not exists idx_vehicles_license_plate on public.vehicles (license_plate);

-- SMS šablony aktualizace v1.1
-- Spusť v Supabase SQL editoru po nasazení:
--
-- UPDATE sms_templates SET message = 'Vaše vozidlo {spz} jsme přijali do servisu. Zakázka č. {cislo_zakazky}. O průběhu opravy Vás budeme informovat. {nazev_servisu}' WHERE trigger = 'order_received';
--
-- UPDATE sms_templates SET message = 'Vaše vozidlo {spz} právě diagnostikujeme. O výsledku Vás budeme neprodleně informovat. {nazev_servisu}', name = 'Diagnostika' WHERE trigger = 'order_diagnosis';
--
-- UPDATE sms_templates SET message = 'Na opravu vozidla {spz} čekáme na dodání dílů. Jakmile dorazí, ihned začínáme. {nazev_servisu}', name = 'Čekající na díly' WHERE trigger = 'order_waiting_parts';
--
-- UPDATE sms_templates SET message = 'Oprava vozidla {spz} právě probíhá. O dokončení Vás budeme informovat. {nazev_servisu}', name = 'Opravuje se' WHERE trigger = 'order_in_progress';
--
-- UPDATE sms_templates SET message = 'Vozidlo {spz} je opraveno a připraveno k vyzvednutí. Cena opravy: {cena} Kč. Těšíme se na Vás! {nazev_servisu}', name = 'Hotovo' WHERE trigger = 'order_done';
--
-- INSERT INTO sms_templates (user_id, trigger, name, message, is_active)
-- SELECT id, 'order_delivered', 'Vydáno', 'Děkujeme za návštěvu. Přejeme příjemné jízdy s vozidlem {spz}. Na shledanou! {nazev_servisu}', true
-- FROM profiles
-- ON CONFLICT (user_id, trigger) DO UPDATE SET message = EXCLUDED.message, name = EXCLUDED.name;
