ALTER TABLE vehicles
  ADD COLUMN IF NOT EXISTS mileage_updated_at TIMESTAMPTZ;

UPDATE vehicles
SET mileage_updated_at = created_at
WHERE mileage IS NOT NULL AND mileage_updated_at IS NULL;
