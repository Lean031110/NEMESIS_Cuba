-- Zona geográfica jugable del personaje.
--
-- La zona piloto conserva el barrio histórico. Al viajar, la fila cambia de
-- municipio y de escena en la misma transacción que la versión del estado.
-- Las coordenadas siguen en miliunidades y las valida el servidor con la
-- geometría del paquete municipal.

ALTER TABLE world_player_state
  ADD COLUMN IF NOT EXISTS municipality_code text,
  ADD COLUMN IF NOT EXISTS scene_id text;

UPDATE world_player_state
   SET municipality_code = COALESCE(municipality_code, '2301'),
       scene_id = COALESCE(scene_id, 'barrio-primer-encuentro')
 WHERE municipality_code IS NULL OR scene_id IS NULL;

ALTER TABLE world_player_state
  ALTER COLUMN municipality_code SET DEFAULT '2301',
  ALTER COLUMN municipality_code SET NOT NULL,
  ALTER COLUMN scene_id SET DEFAULT 'barrio-primer-encuentro',
  ALTER COLUMN scene_id SET NOT NULL;

ALTER TABLE world_player_state
  DROP CONSTRAINT IF EXISTS world_player_state_municipality_code_check,
  ADD CONSTRAINT world_player_state_municipality_code_check
    CHECK (municipality_code ~ '^[0-9]{4}$'),
  DROP CONSTRAINT IF EXISTS world_player_state_scene_id_check,
  ADD CONSTRAINT world_player_state_scene_id_check
    CHECK (length(scene_id) BETWEEN 1 AND 96);

CREATE INDEX IF NOT EXISTS world_player_state_municipality_idx
  ON world_player_state (municipality_code);

CREATE TABLE IF NOT EXISTS player_geography_travel (
  world_id               text        NOT NULL,
  player_id              text        NOT NULL,
  travel_id              uuid        NOT NULL,
  sequence               bigint      NOT NULL CHECK (sequence >= 1),
  state_version          bigint      NOT NULL CHECK (state_version >= 1),
  from_municipality_code text        NOT NULL CHECK (from_municipality_code ~ '^[0-9]{4}$'),
  to_municipality_code   text        NOT NULL CHECK (to_municipality_code ~ '^[0-9]{4}$'),
  mode                   text        NOT NULL,
  distance_units         bigint      NOT NULL CHECK (distance_units >= 0),
  duration_minutes       integer     NOT NULL CHECK (duration_minutes >= 0),
  transport_kinds        text[]      NOT NULL DEFAULT '{}',
  created_at             timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, player_id, travel_id),
  UNIQUE (world_id, player_id, sequence),
  FOREIGN KEY (world_id, player_id)
    REFERENCES world_player_state (world_id, player_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS player_geography_travel_recent_idx
  ON player_geography_travel (world_id, player_id, created_at DESC);
