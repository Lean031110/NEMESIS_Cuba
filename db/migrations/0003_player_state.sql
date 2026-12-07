-- 0003_player_state.sql
-- Estado de posición del jugador para el movimiento autoritativo (P2).
--
-- Aislamiento por mundo: la misma identidad de jugador en dos mundos son filas
-- distintas. No hay foreign key a una tabla de usuarios: la identidad real
-- todavía no existe (ver docs/status/69_P2_AUTHORITATIVE_MOVEMENT.md).
--
-- Unidades: miliunidades enteras (`*_milli`). Evita coma flotante en la
-- posición, la velocidad y las comparaciones de colisión.
--
-- Concurrencia: `version` es la versión optimista que exige `If-Match`;
-- `last_sequence` impide aplicar intenciones desordenadas o repetidas.
--
-- Idempotencia: `player_movement_command` guarda la clave del cliente con el
-- hash de la intención y la respuesta confirmada, dentro de la misma
-- transacción que el movimiento. Una repetición idéntica devuelve la misma
-- respuesta sin mover otra vez; la misma clave con otro contenido es conflicto.
--
-- Sin BEGIN/COMMIT: la transacción y el registro del checksum los controla
-- `runMigrations()`.

CREATE TABLE IF NOT EXISTS world_player_state (
  world_id         text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  player_id        text        NOT NULL CHECK (length(player_id) BETWEEN 1 AND 128),
  x_milli          bigint      NOT NULL CHECK (x_milli >= 0),
  y_milli          bigint      NOT NULL CHECK (y_milli >= 0),
  facing           text        NOT NULL CHECK (facing IN ('north', 'south', 'east', 'west')),
  version          bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  last_sequence    bigint      NOT NULL DEFAULT 0 CHECK (last_sequence >= 0),
  last_move_at_ms  bigint      NOT NULL CHECK (last_move_at_ms >= 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, player_id)
);

CREATE TABLE IF NOT EXISTS player_movement_command (
  world_id        text        NOT NULL,
  player_id       text        NOT NULL,
  idempotency_key text        NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 128),
  request_hash    char(64)    NOT NULL,
  result          jsonb       NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, player_id, idempotency_key),
  FOREIGN KEY (world_id, player_id)
    REFERENCES world_player_state (world_id, player_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_movement_event (
  world_id        text        NOT NULL,
  player_id       text        NOT NULL,
  sequence        bigint      NOT NULL CHECK (sequence >= 1),
  state_version   bigint      NOT NULL CHECK (state_version >= 1),
  direction       text        NOT NULL CHECK (direction IN ('north', 'south', 'east', 'west')),
  from_x_milli    bigint      NOT NULL,
  from_y_milli    bigint      NOT NULL,
  to_x_milli      bigint      NOT NULL,
  to_y_milli      bigint      NOT NULL,
  distance_milli  bigint      NOT NULL CHECK (distance_milli >= 0),
  elapsed_ms      integer     NOT NULL CHECK (elapsed_ms >= 0),
  recorded_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, player_id, sequence),
  FOREIGN KEY (world_id, player_id)
    REFERENCES world_player_state (world_id, player_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS player_movement_event_recent_idx
  ON player_movement_event (world_id, player_id, recorded_at DESC);
