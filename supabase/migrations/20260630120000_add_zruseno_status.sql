ALTER TABLE work_orders
  DROP CONSTRAINT IF EXISTS work_orders_status_check;

ALTER TABLE work_orders
  ADD CONSTRAINT work_orders_status_check
  CHECK (status IN (
    'received', 'ceka_na_prijem',
    'in_progress', 'probiha',
    'diagnosis',
    'waiting_parts', 'ceka_na_dil',
    'waiting_customer',
    'done', 'dokonceno',
    'delivered',
    'odlozeno',
    'pozastaveno',
    'zruseno'
  ));

COMMENT ON COLUMN work_orders.status IS 'Přidán stav zruseno pro stornované zakázky';
