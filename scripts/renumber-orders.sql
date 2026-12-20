-- Jednorázový skript: spusť v Supabase SQL editoru
WITH renumbered AS (
  SELECT
    id,
    RIGHT(EXTRACT(YEAR FROM created_at)::text, 2)
      || '-'
      || LPAD(
        ROW_NUMBER() OVER (
          PARTITION BY user_id, EXTRACT(YEAR FROM created_at)
          ORDER BY created_at ASC
        )::text,
        4,
        '0'
      ) AS new_order_number
  FROM work_orders
)
UPDATE work_orders AS wo
SET order_number = r.new_order_number
FROM renumbered AS r
WHERE wo.id = r.id;

SELECT id, order_number, created_at FROM work_orders ORDER BY created_at;
