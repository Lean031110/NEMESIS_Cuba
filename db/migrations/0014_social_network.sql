-- 0014_social_network.sql
-- Perfiles públicos, solicitudes de amistad bilaterales y visitas.
--
-- La amistad real exige dos filas en game_relationship (ida y vuelta). Una
-- solicitud aceptada crea ambas filas en la misma transacción. Los perfiles
-- públicos solo exponen los campos que el propietario autoriza; nunca saldos,
-- correo, teléfono, nombre real ni ubicación exacta.
--
-- Sin BEGIN/COMMIT: la transacción y el checksum los controla runMigrations().

CREATE TABLE IF NOT EXISTS game_profile (
  world_id        text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  character_id    uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  bio             text        CHECK (bio IS NULL OR length(bio) BETWEEN 1 AND 280),
  city            text        CHECK (city IS NULL OR length(city) BETWEEN 1 AND 80),
  province        text        CHECK (province IS NULL OR length(province) BETWEEN 1 AND 80),
  occupation      text        CHECK (occupation IS NULL OR length(occupation) BETWEEN 1 AND 80),
  avatar_key      text        CHECK (avatar_key IS NULL OR avatar_key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  show_bio        boolean     NOT NULL DEFAULT true,
  show_city       boolean     NOT NULL DEFAULT true,
  show_occupation boolean     NOT NULL DEFAULT true,
  show_avatar     boolean     NOT NULL DEFAULT true,
  version         bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, character_id)
);

CREATE TABLE IF NOT EXISTS game_friend_request (
  request_id   uuid        PRIMARY KEY,
  world_id     text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  from_id      uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  to_id        uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  status       text        NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  message      text        CHECK (message IS NULL OR length(message) BETWEEN 1 AND 280),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  version      bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  CHECK (from_id <> to_id),
  CHECK ((status = 'pending') = (responded_at IS NULL))
);

-- Solo puede haber una solicitud pendiente por pareja, en cualquier dirección.
CREATE UNIQUE INDEX IF NOT EXISTS game_friend_request_pending_pair_idx
  ON game_friend_request (world_id, LEAST(from_id, to_id), GREATEST(from_id, to_id))
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS game_friend_request_incoming_idx
  ON game_friend_request (world_id, to_id, created_at DESC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS game_friend_request_outgoing_idx
  ON game_friend_request (world_id, from_id, created_at DESC)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS game_profile_visit (
  visit_id    uuid        PRIMARY KEY,
  world_id    text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  visitor_id  uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  host_id     uuid        NOT NULL REFERENCES character (character_id) ON DELETE CASCADE,
  visited_at  timestamptz NOT NULL DEFAULT now(),
  visited_on  date        NOT NULL,
  CHECK (visitor_id <> host_id)
);

-- Una visita por visitante, anfitrión y día UTC. Repetir no infla métricas.
CREATE UNIQUE INDEX IF NOT EXISTS game_profile_visit_daily_idx
  ON game_profile_visit (world_id, visitor_id, host_id, visited_on);

CREATE INDEX IF NOT EXISTS game_profile_visit_host_idx
  ON game_profile_visit (world_id, host_id, visited_at DESC);
