-- Phase 1: Czech RSV (dataovozidlech.cz) vehicle technical fields and visual intake inspection / signature

-- 1. Extend vehicles with Czech RSV technical data
alter table public.vehicles
  add column if not exists fuel_type text,
  add column if not exists engine_volume integer,
  add column if not exists engine_power_kw integer,
  add column if not exists color text,
  add column if not exists orv_number text,
  add column if not exists rsv_synced_at timestamp with time zone;

-- 2. Extend work_orders with visual intake inspection & digital customer signature
alter table public.work_orders
  add column if not exists intake_damage_markers jsonb not null default '[]'::jsonb,
  add column if not exists intake_fuel_level smallint,
  add column if not exists intake_mileage integer,
  add column if not exists customer_signature_data_url text,
  add column if not exists customer_signed_at timestamp with time zone;

alter table public.work_orders drop constraint if exists work_orders_intake_fuel_level_check;
alter table public.work_orders
  add constraint work_orders_intake_fuel_level_check
  check (intake_fuel_level is null or (intake_fuel_level >= 0 and intake_fuel_level <= 100));
