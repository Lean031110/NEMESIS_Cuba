-- 0012_character_time_offset.sql
-- Conserva el tiempo excluido por las siestas completadas. Sin este acumulado,
-- el reloj individual vuelve a contar la ventana de 30 s al borrar la siesta.

ALTER TABLE game_character_life
  ADD COLUMN IF NOT EXISTS time_offset_ms bigint NOT NULL DEFAULT 0
    CHECK (time_offset_ms >= 0),
  ADD COLUMN IF NOT EXISTS siesta_world_start_ms bigint
    CHECK (siesta_world_start_ms IS NULL OR siesta_world_start_ms >= 0);

ALTER TABLE game_character_life
  ADD CONSTRAINT game_character_life_siesta_world_start_chk
  CHECK (siesta_world_start_ms IS NULL OR siesta_started_ms IS NOT NULL);
