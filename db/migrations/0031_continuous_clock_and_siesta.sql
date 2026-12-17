-- 0031_continuous_clock_and_siesta.sql
-- NC-101 / NC-102: el reloj mundial es continuo 1:1 y la siesta es una
-- actividad del personaje, no una pausa del tiempo.
--
-- Aditiva y sin reescritura de migraciones publicadas. No borra datos:
-- - Normaliza filas antiguas con pausa abierta. Se conservan epoch_ms y
--   last_real_ms, de modo que el tiempo real transcurrido durante la pausa
--   pasa a contar (el reloj nunca retrocede).
-- - Cierra el historial de pausas abierto en el corte.
-- - Inicializa el máximo publicado con el instante continuo vigente.
-- - Retira la segunda línea temporal del personaje (time_offset_ms y
--   siesta_world_start_ms). La actividad de siesta en curso se conserva tal
--   cual; su recuperación se liquida una sola vez al vencer.
--
-- Sin BEGIN/COMMIT: la transacción y el checksum los controla runMigrations().

ALTER TABLE game_world_clock
  ADD COLUMN IF NOT EXISTS max_published_ms bigint
    CHECK (max_published_ms IS NULL OR max_published_ms >= 0);

-- Cierra el historial de pausas abierto en el instante del corte.
UPDATE game_clock_pause
   SET end_ms = GREATEST(start_ms, (extract(epoch FROM now()) * 1000)::bigint)
 WHERE end_ms IS NULL;

-- Normaliza pausas abiertas: el reloj vuelve a ser continuo desde las anclas
-- existentes y el tiempo transcurrido durante la pausa se cuenta una sola vez.
UPDATE game_world_clock
   SET paused_at_ms = NULL,
       pause_reason = NULL
 WHERE paused_at_ms IS NOT NULL OR pause_reason IS NOT NULL;

UPDATE game_world_clock
   SET max_published_ms = GREATEST(
         epoch_ms,
         epoch_ms + GREATEST(
           0,
           (extract(epoch FROM now()) * 1000)::bigint - last_real_ms
         )
       )
 WHERE max_published_ms IS NULL;

ALTER TABLE game_world_clock
  ALTER COLUMN max_published_ms SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'game_world_clock_continuous_clock_chk'
       AND conrelid = 'game_world_clock'::regclass
  ) THEN
    ALTER TABLE game_world_clock
      ADD CONSTRAINT game_world_clock_continuous_clock_chk
      CHECK (paused_at_ms IS NULL AND pause_reason IS NULL);
  END IF;
END
$$;

-- La siesta no altera el tiempo del personaje: no hay compensación posterior.
UPDATE game_character_life
   SET time_offset_ms = 0,
       siesta_world_start_ms = NULL
 WHERE time_offset_ms <> 0 OR siesta_world_start_ms IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'game_character_life_no_time_offset_chk'
       AND conrelid = 'game_character_life'::regclass
  ) THEN
    ALTER TABLE game_character_life
      ADD CONSTRAINT game_character_life_no_time_offset_chk
      CHECK (time_offset_ms = 0 AND siesta_world_start_ms IS NULL);
  END IF;
END
$$;
