-- 0013_policy_gate.sql
-- Vigencia explícita y traza durable de las decisiones de política aplicadas
-- dentro de operaciones económicas.

ALTER TABLE game_policy
  ADD COLUMN IF NOT EXISTS effective_to timestamptz;

ALTER TABLE game_policy DROP CONSTRAINT IF EXISTS game_policy_effective_window_chk;
ALTER TABLE game_policy ADD CONSTRAINT game_policy_effective_window_chk
  CHECK (effective_to IS NULL OR effective_to > effective_from);

CREATE TABLE IF NOT EXISTS game_policy_decision (
  id             uuid        PRIMARY KEY,
  world_id       text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  policy_id      text        NOT NULL CHECK (length(policy_id) BETWEEN 1 AND 64),
  policy_version integer     NOT NULL CHECK (policy_version >= 1),
  scope          text        NOT NULL CHECK (length(scope) BETWEEN 1 AND 64),
  decision       text        NOT NULL CHECK (decision IN ('allow', 'deny', 'abstain')),
  reason         text,
  context        jsonb       NOT NULL,
  actor_id       text        CHECK (actor_id IS NULL OR length(actor_id) BETWEEN 1 AND 128),
  operation      text        CHECK (operation IS NULL OR length(operation) BETWEEN 1 AND 80),
  correlation_id text        CHECK (correlation_id IS NULL OR length(correlation_id) BETWEEN 1 AND 128),
  tick           bigint      CHECK (tick IS NULL OR tick >= 0),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS game_policy_decision_recent_idx
  ON game_policy_decision (world_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS game_policy_decision_policy_idx
  ON game_policy_decision (world_id, policy_id, policy_version, created_at DESC);
