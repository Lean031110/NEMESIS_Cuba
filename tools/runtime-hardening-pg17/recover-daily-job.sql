-- Operator-only, with the scheduler and publishers fenced. Bind: world, id,
-- scheduled tick, dedupe key and observed attempt count. Require exactly one row.
UPDATE runtime_jobs AS j
   SET status = 'pending', max_attempts = attempts + 1, updated_at = now()
 WHERE j.world_id = $1 AND j.id = $2 AND j.run_at_tick = $3
   AND j.dedupe_key = $4 AND j.handler = 'economy.world.daily'
   AND j.status = 'dead' AND j.attempts = $5 AND j.attempts = j.max_attempts
   AND j.lease_owner IS NULL AND j.lease_until_ms IS NULL
   AND NOT EXISTS (
     SELECT 1 FROM runtime_outbox AS o
      WHERE o.world_id = j.world_id AND o.dedupe_key = j.dedupe_key || ':apply'
   )
 RETURNING id, run_at_tick, dedupe_key, attempts, max_attempts;
