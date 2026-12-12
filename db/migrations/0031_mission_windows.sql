-- 0031_mission_windows.sql
--
-- Ventanas temporales de misión. Aditiva sobre 0030: no altera filas existentes.
--
-- `starts_at_ms` y `expires_at_ms` son milisegundos epoch del servidor. NULL
-- significa sin límite. Una misión continua (ambos NULL) no caduca por
-- desconexión, conforme al documento 29. La disponibilidad se evalúa en el
-- servidor; el cliente solo recibe los instantes para mostrarlos.
--
-- Sin BEGIN/COMMIT: la transacción y el checksum los controla runMigrations().

ALTER TABLE game_mission
  ADD COLUMN IF NOT EXISTS starts_at_ms bigint,
  ADD COLUMN IF NOT EXISTS expires_at_ms bigint;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'game_mission_starts_at_ms_check'
       AND conrelid = 'game_mission'::regclass
  ) THEN
    ALTER TABLE game_mission
      ADD CONSTRAINT game_mission_starts_at_ms_check
      CHECK (starts_at_ms IS NULL OR starts_at_ms BETWEEN 0 AND 9007199254740991);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'game_mission_expires_at_ms_check'
       AND conrelid = 'game_mission'::regclass
  ) THEN
    ALTER TABLE game_mission
      ADD CONSTRAINT game_mission_expires_at_ms_check
      CHECK (expires_at_ms IS NULL OR expires_at_ms BETWEEN 0 AND 9007199254740991);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'game_mission_window_order_check'
       AND conrelid = 'game_mission'::regclass
  ) THEN
    ALTER TABLE game_mission
      ADD CONSTRAINT game_mission_window_order_check
      CHECK (
        starts_at_ms IS NULL
        OR expires_at_ms IS NULL
        OR expires_at_ms > starts_at_ms
      );
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS game_mission_expiry_idx
  ON game_mission (world_id, expires_at_ms)
  WHERE active AND expires_at_ms IS NOT NULL;
