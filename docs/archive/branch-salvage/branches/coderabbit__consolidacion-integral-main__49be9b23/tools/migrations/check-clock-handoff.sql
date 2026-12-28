-- Run only at a fenced writer transition from a runtime without pause history.
-- A current schema cannot prove that legacy writers recorded closed pauses.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM game_character_life WHERE siesta_started_ms IS NOT NULL) THEN
    RAISE EXCEPTION 'clock handoff: unsettled siestas; verify writer history before settlement';
  END IF;
  IF EXISTS (
    SELECT 1 FROM game_world_clock c
    LEFT JOIN game_clock_pause p ON p.world_id = c.world_id AND p.end_ms IS NULL
    WHERE c.paused_at_ms IS DISTINCT FROM p.start_ms
       OR (p.start_ms IS NOT NULL AND p.clock_version IS DISTINCT FROM c.version)
  ) THEN
    RAISE EXCEPTION 'clock handoff: inconsistent open pause';
  END IF;
END
$$;
