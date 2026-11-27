-- Order numbers (RO-100001, RO-100002, ...) come from a Postgres sequence.
-- nextval() hands every caller a different number, even when two orders are created at the
-- same moment, so the UNIQUE order_number can't collide. (Reading MAX()+1 in code would race.)
CREATE SEQUENCE IF NOT EXISTS order_number_seq START WITH 100001;

-- Continue after any orders that already exist.
SELECT setval(
  'order_number_seq',
  GREATEST(
    (SELECT COALESCE(MAX(substring(order_number FROM 4)::int), 100000) FROM orders WHERE order_number ~ '^RO-[0-9]+$'),
    100000
  )
);
