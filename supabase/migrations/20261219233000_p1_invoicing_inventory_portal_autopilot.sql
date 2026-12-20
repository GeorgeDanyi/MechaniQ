-- P1: Czech invoicing compliance (DUZP, customer DIČ, line item ordering),
-- atomic inventory stock RPC, portal token expiry, and Autopilot GDPR opt-out + invoice dedup.

-- 1. Invoicing columns (DUZP, customer DIČ snapshot, item ordering)
alter table public.invoices
  add column if not exists tax_point_date date,
  add column if not exists customer_dic text;

update public.invoices
set tax_point_date = issue_date
where tax_point_date is null;

alter table public.invoice_items
  add column if not exists sort_order integer not null default 0;

-- 2. Customer portal token expiration
alter table public.work_orders
  add column if not exists public_token_expires_at timestamptz;

-- 3. GDPR / Czech law 480/2004 Sb. customer opt-out support
alter table public.customers
  add column if not exists marketing_opt_out boolean not null default false,
  add column if not exists opt_out_token text;

update public.customers
set opt_out_token = encode(gen_random_bytes(16), 'hex')
where opt_out_token is null;

create unique index if not exists idx_customers_opt_out_token
  on public.customers (opt_out_token)
  where opt_out_token is not null;

create or replace function public.ensure_customer_opt_out_token()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.opt_out_token is null or btrim(new.opt_out_token) = '' then
    new.opt_out_token := encode(gen_random_bytes(16), 'hex');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ensure_customer_opt_out_token on public.customers;
create trigger trg_ensure_customer_opt_out_token
before insert on public.customers
for each row execute procedure public.ensure_customer_opt_out_token();

-- 4. Autopilot reminder log invoice_id & dedup index
alter table public.service_reminders_log
  add column if not exists invoice_id uuid references public.invoices(id) on delete set null;

create index if not exists idx_service_reminders_log_dedup
  on public.service_reminders_log (user_id, reminder_type, target_date);

-- 5. Missing updated_at triggers on inventory_items and tyre_sets
drop trigger if exists trg_inventory_items_updated_at on public.inventory_items;
create trigger trg_inventory_items_updated_at
before update on public.inventory_items
for each row execute procedure public.set_updated_at();

drop trigger if exists trg_tyre_sets_updated_at on public.tyre_sets;
create trigger trg_tyre_sets_updated_at
before update on public.tyre_sets
for each row execute procedure public.set_updated_at();

-- 6. Atomic inventory stock adjustment RPC (SECURITY INVOKER — respects RLS)
create or replace function public.adjust_inventory_stock_atomic(
  p_item_id uuid,
  p_delta numeric,
  p_reason text default 'Ruční pohyb',
  p_work_order_id uuid default null
)
returns numeric
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
  v_next_qty numeric(10, 2);
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Uživatel není přihlášen.' using errcode = '42501';
  end if;

  if p_delta is null or p_delta = 0 then
    select quantity into v_next_qty
    from public.inventory_items
    where id = p_item_id and user_id = v_user_id;
    return coalesce(v_next_qty, 0);
  end if;

  update public.inventory_items
  set quantity = round((quantity + p_delta)::numeric, 2),
      updated_at = now()
  where id = p_item_id
    and user_id = v_user_id
  returning quantity into v_next_qty;

  if not found then
    raise exception 'Skladová položka nebyla nalezena.' using errcode = 'P0002';
  end if;

  insert into public.inventory_movements (
    user_id,
    inventory_item_id,
    work_order_id,
    delta,
    reason
  ) values (
    v_user_id,
    p_item_id,
    p_work_order_id,
    round(p_delta::numeric, 2),
    coalesce(nullif(btrim(p_reason), ''), 'Ruční pohyb')
  );

  return v_next_qty;
end;
$$;

revoke all on function public.adjust_inventory_stock_atomic(uuid, numeric, text, uuid) from public, anon;
grant execute on function public.adjust_inventory_stock_atomic(uuid, numeric, text, uuid) to authenticated;
