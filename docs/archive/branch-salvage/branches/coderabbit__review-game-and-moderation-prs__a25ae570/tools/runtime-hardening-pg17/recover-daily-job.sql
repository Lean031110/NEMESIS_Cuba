-- Operator-only, with the scheduler and publishers fenced. Bind: world, id,
-- original cycle, dedupe key, observed attempts and current retry tick. Require exactly one row.
UPDATE runtime_jobs AS j
   SET status = 'pending', max_attempts = attempts + 1, updated_at = now()
 WHERE j.world_id = $1 AND j.id = $2 AND j.payload->'cycle' = to_jsonb($3::bigint) AND j.run_at_tick = $6
   AND j.dedupe_key = $4 AND j.handler = 'economy.world.daily'
   AND j.status = 'dead' AND j.attempts = $5 AND j.attempts = j.max_attempts
   AND j.lease_owner IS NULL AND j.lease_until_ms IS NULL
   AND NOT EXISTS (
     SELECT 1 FROM runtime_events AS e
      WHERE e.world_id=j.world_id AND (e.subject=j.id OR e.idempotency_key=j.dedupe_key || ':event')
   )
   AND NOT EXISTS (
     SELECT 1 FROM runtime_outbox AS o
      WHERE o.world_id = j.world_id AND o.dedupe_key = j.dedupe_key || ':apply'
   )
 RETURNING id, run_at_tick, dedupe_key, attempts, max_attempts;
