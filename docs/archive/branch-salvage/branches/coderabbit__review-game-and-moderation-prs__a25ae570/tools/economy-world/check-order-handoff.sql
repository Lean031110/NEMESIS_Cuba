-- Solo antes de sustituir escritores de ciclos fijos (1440 ticks) por UTC.
-- Un historial sin calendario verificable también exige conciliación manual.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM (
      SELECT world_id FROM economy_production_order
      UNION ALL
      SELECT world_id FROM economy_foreign_trade_order
    ) orders
    LEFT JOIN runtime_world w ON w.id = orders.world_id
    WHERE w.id IS NULL OR w.tick_ms <> 60000 OR mod(w.epoch_ms,86400000) <> 0
  ) THEN
    RAISE EXCEPTION 'Conciliar órdenes históricas con calendario UTC antes del relevo';
  END IF;
END
$$;
