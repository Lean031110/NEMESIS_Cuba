-- 0011_policy_engine.sql
-- Políticas versionadas y auditables. Una política activa por identificador.
-- La evaluación es pura y explicable; activar una política no ejecuta acciones
-- económicas ni administrativas por sí solo.

CREATE TABLE IF NOT EXISTS game_policy (
  world_id       text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  policy_id      text        NOT NULL CHECK (policy_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  version        integer     NOT NULL CHECK (version >= 1),
  status         text        NOT NULL CHECK (status IN ('draft', 'active', 'retired')),
  priority       integer     NOT NULL DEFAULT 0 CHECK (priority BETWEEN -1000 AND 1000),
  scope          text        NOT NULL CHECK (scope ~ '^[a-z0-9][a-z0-9_.-]{1,63}$'),
  conditions     jsonb       NOT NULL,
  actions        jsonb       NOT NULL,
  effective_from timestamptz NOT NULL DEFAULT now(),
  created_by     text        NOT NULL CHECK (length(created_by) BETWEEN 1 AND 128),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, policy_id, version)
);

CREATE UNIQUE INDEX IF NOT EXISTS game_policy_one_active_idx
  ON game_policy (world_id, policy_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS game_policy_eval_idx
  ON game_policy (world_id, scope, status, priority DESC);
