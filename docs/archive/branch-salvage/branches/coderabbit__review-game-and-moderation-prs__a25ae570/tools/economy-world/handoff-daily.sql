-- Solo en transacción de mantenimiento con escritores excluidos y tablas bloqueadas.
-- $1 mundo, $2 ciclo original, $3 tick observado. Exigir una fila; si no, ROLLBACK.
UPDATE runtime_jobs j SET run_at_tick = ceil((1440::numeric * 60000 * $2::bigint
    - mod(w.epoch_ms,86400000)) / w.tick_ms)::bigint, updated_at = now()
FROM runtime_world w
WHERE w.id = $1 AND w.id = j.world_id AND $2::bigint > 0
  AND w.tick_ms BETWEEN 1 AND 86400000
  AND j.subsystem = 'economy' AND j.handler = 'economy.world.daily'
  AND j.id = 'economy-world-daily-' || $2::bigint
  AND j.dedupe_key = 'economy.world.daily:' || $2::bigint
  AND j.payload = jsonb_build_object('cycle', $2::bigint)
  AND j.status = 'pending' AND j.attempts = 0 AND j.last_error IS NULL
  AND j.lease_owner IS NULL AND j.lease_until_ms IS NULL
  AND j.run_at_tick = 1440 * $2::bigint AND w.tick = $3::bigint
  AND w.state->'clock'->'tick' = to_jsonb(w.tick)
  AND w.state->'clock'->'epochMs' = to_jsonb(w.epoch_ms)
  AND w.state->'clock'->'tickMs' = to_jsonb(w.tick_ms)
  AND j.run_at_tick <> ceil((86400000::numeric * $2::bigint
      - mod(w.epoch_ms,86400000)) / w.tick_ms)::bigint
  AND NOT EXISTS (SELECT 1 FROM economy_cycle_run c WHERE c.world_id=w.id
    AND c.cycle_no >= $2::bigint)
  AND NOT EXISTS (SELECT 1 FROM economy_indicator_snapshot i WHERE i.world_id=w.id
    AND i.cycle_no >= $2::bigint)
  AND NOT EXISTS (SELECT 1 FROM economy_payroll_run p WHERE p.world_id=w.id
    AND p.day >= DATE '1970-01-01' + (w.epoch_ms / 86400000 + $2::bigint)::integer)
  AND NOT EXISTS (SELECT 1 FROM runtime_outbox o WHERE o.world_id=w.id
    AND (o.dedupe_key=j.dedupe_key || ':apply' OR (o.topic=j.handler AND o.payload->'cycle'=j.payload->'cycle')))
  AND NOT EXISTS (SELECT 1 FROM runtime_events e WHERE e.world_id=w.id
    AND (e.subject=j.id OR e.idempotency_key=j.dedupe_key || ':event'))
RETURNING j.world_id, j.id, j.run_at_tick;
