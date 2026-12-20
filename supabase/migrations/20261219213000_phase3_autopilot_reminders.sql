-- Phase 3: Service Autopilot (STK, oil, tyre, appointment, aftercare reviews, overdue invoices)

alter table public.profiles
  add column if not exists google_review_url text,
  add column if not exists autopilot_stk_enabled boolean not null default true,
  add column if not exists autopilot_oil_enabled boolean not null default true,
  add column if not exists autopilot_appointment_enabled boolean not null default true,
  add column if not exists autopilot_review_enabled boolean not null default true,
  add column if not exists autopilot_channel text not null default 'email';

create table if not exists public.service_reminders_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  work_order_id uuid references public.work_orders(id) on delete set null,
  appointment_id uuid references public.appointments(id) on delete set null,
  reminder_type text not null check (reminder_type in ('stk_30d', 'stk_7d', 'stk_expired', 'oil_change', 'tyre_change', 'appointment_24h', 'review_aftercare', 'invoice_overdue')),
  channel text not null check (channel in ('whatsapp', 'email', 'sms', 'phone', 'dismissed')),
  recipient text,
  message text,
  status text not null default 'sent' check (status in ('sent', 'failed', 'dismissed')),
  target_date date,
  created_at timestamp with time zone not null default now()
);

create index if not exists idx_service_reminders_log_user_created
  on public.service_reminders_log (user_id, created_at desc);

create index if not exists idx_service_reminders_log_dedup
  on public.service_reminders_log (user_id, reminder_type, vehicle_id, work_order_id, appointment_id);

alter table public.service_reminders_log enable row level security;

create policy service_reminders_log_own_data
on public.service_reminders_log
for all
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
