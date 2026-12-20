alter table public.work_orders
  add column if not exists pause_reason text,
  add column if not exists scheduled_date timestamptz,
  add column if not exists postponed_at timestamptz;

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conname = 'work_orders_status_check'
      and conrelid = 'public.work_orders'::regclass
  ) then
    alter table public.work_orders
      drop constraint work_orders_status_check;
  end if;

  alter table public.work_orders
    add constraint work_orders_status_check
    check (
      status in (
        'received',
        'ceka_na_prijem',
        'probiha',
        'diagnosis',
        'waiting_parts',
        'ceka_na_dil',
        'waiting_customer',
        'in_progress',
        'done',
        'dokonceno',
        'delivered',
        'odlozeno',
        'pozastaveno',
        'zruseno'
      )
    );
end $$;
