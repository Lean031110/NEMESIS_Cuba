-- 0031_player_destination_route.sql
-- Movimiento por destino (NC-103): ruta canónica persistente y progreso durable.
--
-- La ruta se calcula y se avanza en el servidor con el reloj del servidor. El
-- índice único parcial garantiza que un personaje solo tenga una ruta activa:
-- un destino nuevo marca la anterior como `replaced` en la misma transacción.
-- Los destinos anteriores se conservan como historial auditable.

CREATE TABLE IF NOT EXISTS player_movement_route (
  world_id              text        NOT NULL,
  player_id             text        NOT NULL,
  route_id              text        NOT NULL CHECK (length(route_id) BETWEEN 1 AND 128),
  status                text        NOT NULL CHECK (status IN ('active', 'arrived', 'cancelled', 'replaced')),
  destination_x_milli   bigint      NOT NULL CHECK (destination_x_milli >= 0),
  destination_y_milli   bigint      NOT NULL CHECK (destination_y_milli >= 0),
  path                  jsonb       NOT NULL CHECK (jsonb_typeof(path) = 'array'),
  route_length_milli    bigint      NOT NULL CHECK (route_length_milli >= 0),
  -- El progreso nunca puede pasar de la longitud: la posición se deriva de
  -- estas dos columnas y un valor imposible dejaría la ruta en un estado
  -- inconsistente.
  travelled_milli       bigint      NOT NULL CHECK (travelled_milli >= 0
                                    AND travelled_milli <= route_length_milli),
  started_at_ms         bigint      NOT NULL CHECK (started_at_ms >= 0),
  last_advanced_at_ms   bigint      NOT NULL CHECK (last_advanced_at_ms >= 0),
  arrived_at_ms         bigint,
  ended_at_ms           bigint,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, player_id, route_id),
  FOREIGN KEY (world_id, player_id)
    REFERENCES world_player_state (world_id, player_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS player_movement_route_one_active_idx
  ON player_movement_route (world_id, player_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS player_movement_route_recent_idx
  ON player_movement_route (world_id, player_id, created_at DESC);

ALTER TABLE player_movement_event
  ADD COLUMN IF NOT EXISTS route_id text;
