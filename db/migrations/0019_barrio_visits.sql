-- 0019_barrio_visits.sql
-- Interacciones del primer barrio jugable.
--
-- Registra visitas validadas por el servidor: la posición sale de
-- world_player_state y la distancia se comprueba contra el radio de la
-- ubicación. La clave de idempotencia evita duplicar una misma visita.
--
-- Contenido de prototipo: las ubicaciones viven en
-- `packages/domain/src/barrio.ts` y están marcadas PENDING_SOURCE_VALIDATION.
-- Sin FK a character para no atar el registro de contenido a una migración de
-- identidad; el jugador se valida en la capa de servicio.

CREATE TABLE IF NOT EXISTS world_location_visit (
  visit_id         uuid        PRIMARY KEY,
  world_id         text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  player_id        uuid        NOT NULL,
  barrio_id        text        NOT NULL CHECK (length(barrio_id) BETWEEN 1 AND 64),
  location_id      text        NOT NULL CHECK (length(location_id) BETWEEN 1 AND 64),
  idempotency_key  text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  distance_milli   integer     NOT NULL CHECK (distance_milli >= 0),
  player_x_milli   integer     NOT NULL,
  player_y_milli   integer     NOT NULL,
  visited_at_ms    bigint      NOT NULL CHECK (visited_at_ms >= 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT world_location_visit_idempotency_key
    UNIQUE (world_id, player_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS world_location_visit_recent_idx
  ON world_location_visit (world_id, player_id, visited_at_ms DESC);

CREATE INDEX IF NOT EXISTS world_location_visit_location_idx
  ON world_location_visit (world_id, barrio_id, location_id, visited_at_ms DESC);
