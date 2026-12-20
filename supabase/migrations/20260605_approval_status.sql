-- Přidání enum typu pro stav schvalování
CREATE TYPE approval_status AS ENUM ('not_required', 'pending_approval', 'approved', 'rejected');

-- Přidání sloupce do tabulky work_orders
ALTER TABLE work_orders
  ADD COLUMN approval_status approval_status NOT NULL DEFAULT 'not_required';
