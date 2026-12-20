-- Přidání nových sloupců
ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS first_name TEXT,
  ADD COLUMN IF NOT EXISTS last_name  TEXT;

-- Migrace existujících dat: poslední slovo = příjmení, zbytek = jméno
UPDATE customers
SET
  last_name  = TRIM(SPLIT_PART(full_name, ' ', -1)),
  first_name = TRIM(
    CASE
      WHEN POSITION(' ' IN full_name) > 0
        THEN LEFT(full_name, LENGTH(full_name) - LENGTH(SPLIT_PART(full_name, ' ', -1)) - 1)
      ELSE full_name
    END
  )
WHERE full_name IS NOT NULL;

-- Výchozí hodnoty pro případné NULL řádky
UPDATE customers SET first_name = '' WHERE first_name IS NULL;
UPDATE customers SET last_name  = '' WHERE last_name  IS NULL;

-- Nastavení NOT NULL
ALTER TABLE customers
  ALTER COLUMN first_name SET NOT NULL,
  ALTER COLUMN last_name  SET NOT NULL,
  ALTER COLUMN first_name SET DEFAULT '',
  ALTER COLUMN last_name  SET DEFAULT '';
