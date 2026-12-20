-- Přidání pole pro naplánovaný čas vyzvednutí vozidla
ALTER TABLE work_orders
  ADD COLUMN IF NOT EXISTS pickup_scheduled_at TIMESTAMPTZ DEFAULT NULL;

COMMENT ON COLUMN work_orders.pickup_scheduled_at IS 'Naplánovaný čas vyzvednutí vozidla zákazníkem';
