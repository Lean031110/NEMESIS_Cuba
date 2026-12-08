-- 0010_social_core.sql
-- Relaciones sociales unidireccionales y explícitas. La amistad "mutua" se
-- representa con dos filas; no se infiere ni se acepta del cliente.

CREATE TABLE IF NOT EXISTS game_relationship (
  world_id   text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  owner_id   text        NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 128),
  target_id  text        NOT NULL CHECK (length(target_id) BETWEEN 1 AND 128),
  kind       text        NOT NULL CHECK (kind IN ('friend', 'neighbor', 'blocked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version    bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  PRIMARY KEY (world_id, owner_id, target_id, kind),
  CHECK (owner_id <> target_id)
);

CREATE INDEX IF NOT EXISTS game_relationship_target_idx
  ON game_relationship (world_id, target_id, kind);
