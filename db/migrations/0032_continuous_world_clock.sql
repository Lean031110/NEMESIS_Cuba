-- 0032_continuous_world_clock.sql
-- NC-101 / NC-102: reloj mundial continuo y siesta como actividad.
--
-- El reloj no se pausa, ni global ni individualmente. Esta migración es
-- aditiva: no elimina columnas históricas, las normaliza y deja de permitir
-- nuevas pausas. Tampoco reescribe migraciones anteriores.
--
-- 1. Una pausa abierta se cierra en `paused_at_ms`: el tiempo real transcurrido
--    desde entonces pasa a contar. No se descuenta nada del mundo.
-- 2. `paused_at_ms` y `pause_reason` quedan vacíos y una restricción impide
--    nuevas pausas (cualquier escritor antiguo falla en vez de congelar).
-- 3. La compensación de tiempo personal (`time_offset_ms`) y
--    `siesta_world_start_ms` se ponen a cero. Las columnas se conservan como
--    histórico obsoleto; ya no producen una segunda hora.

UPDATE game_world_clock
   SET last_real_ms = paused_at_ms
 WHERE paused_at_ms IS NOT NULL;

UPDATE game_world_clock
   SET paused_at_ms = NULL,
       pause_reason = NULL
 WHERE paused_at_ms IS NOT NULL
    OR pause_reason IS NOT NULL;

ALTER TABLE game_world_clock
  DROP CONSTRAINT IF EXISTS game_world_clock_never_paused;

ALTER TABLE game_world_clock
  ADD CONSTRAINT game_world_clock_never_paused
  CHECK (paused_at_ms IS NULL AND pause_reason IS NULL);

UPDATE game_character_life
   SET time_offset_ms = 0
 WHERE time_offset_ms <> 0;

UPDATE game_character_life
   SET siesta_world_start_ms = NULL
 WHERE siesta_world_start_ms IS NOT NULL;

ALTER TABLE game_character_life
  DROP CONSTRAINT IF EXISTS game_character_life_no_time_offset;

ALTER TABLE game_character_life
  ADD CONSTRAINT game_character_life_no_time_offset
  CHECK (time_offset_ms = 0 AND siesta_world_start_ms IS NULL);
