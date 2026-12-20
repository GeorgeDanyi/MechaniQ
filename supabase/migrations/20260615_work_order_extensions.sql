alter table public.work_orders
  add column if not exists internal_notes text,
  add column if not exists customer_notes text,
  add column if not exists timer_started_at timestamptz,
  add column if not exists timer_total_seconds integer default 0,
  add column if not exists timer_is_running boolean default false;

create table if not exists public.work_order_photos (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid references public.work_orders(id) on delete cascade,
  url text not null,
  caption text,
  phase text check (phase in ('prijem', 'oprava', 'vydej')),
  created_at timestamptz default now()
);

-- Keep compatibility with already existing work_order_photos shape.
alter table public.work_order_photos
  add column if not exists url text,
  add column if not exists caption text,
  add column if not exists phase text,
  add column if not exists created_at timestamptz default now();

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'work_order_photos_phase_check'
      and conrelid = 'public.work_order_photos'::regclass
  ) then
    alter table public.work_order_photos
      add constraint work_order_photos_phase_check
      check (phase in ('prijem', 'oprava', 'vydej'));
  end if;
end $$;

alter table public.work_order_photos enable row level security;
drop policy if exists "Authenticated users can manage photos" on public.work_order_photos;
create policy "Authenticated users can manage photos"
  on public.work_order_photos for all
  to authenticated using (true) with check (true);

create table if not exists public.work_order_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  description text,
  items jsonb default '[]',
  created_at timestamptz default now()
);

alter table public.work_order_templates enable row level security;
drop policy if exists "Users manage own templates" on public.work_order_templates;
create policy "Users manage own templates"
  on public.work_order_templates for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public)
values ('work-order-photos', 'work-order-photos', true)
on conflict (id) do nothing;

drop policy if exists "Authenticated users can upload photos" on storage.objects;
create policy "Authenticated users can upload photos"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'work-order-photos');

drop policy if exists "Public can view photos" on storage.objects;
create policy "Public can view photos"
  on storage.objects for select
  using (bucket_id = 'work-order-photos');
