-- 0001_runtime_core.sql
-- Núcleo de ejecución (doc 57 Fase 1): mundo, eventos, trabajos, outbox e inbox.
-- Expand-only: no elimina ni renombra nada existente.

BEGIN;

CREATE TABLE IF NOT EXISTS runtime_world (
  id            text        PRIMARY KEY,
  version       bigint      NOT NULL DEFAULT 1 CHECK (version > 0),
  tick          bigint      NOT NULL CHECK (tick >= 0),
  epoch_ms      bigint      NOT NULL CHECK (epoch_ms >= 0),
  tick_ms       bigint      NOT NULL CHECK (tick_ms > 0),
  seed          text        NOT NULL CHECK (length(seed) > 0),
  state_hash    char(64)    NOT NULL,
  state         jsonb       NOT NULL,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS runtime_events (
  sequence        bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id              text        NOT NULL UNIQUE,
  world_id        text        NOT NULL REFERENCES runtime_world (id) ON DELETE RESTRICT,
  type            text        NOT NULL CHECK (length(type) > 0),
  version         integer     NOT NULL CHECK (version >= 1),
  producer        text        NOT NULL CHECK (length(producer) > 0),
  subject         text,
  tick            bigint      NOT NULL CHECK (tick >= 0),
  payload         jsonb       NOT NULL,
  idempotency_key text        NOT NULL UNIQUE,
  previous_hash   char(64)    NOT NULL,
  hash            char(64)    NOT NULL,
  recorded_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS runtime_events_world_tick_idx
  ON runtime_events (world_id, tick, sequence);

CREATE TABLE IF NOT EXISTS runtime_jobs (
  id             text        PRIMARY KEY,
  world_id       text        NOT NULL REFERENCES runtime_world (id) ON DELETE CASCADE,
  subsystem      text        NOT NULL CHECK (length(subsystem) > 0),
  handler        text        NOT NULL CHECK (length(handler) > 0),
  run_at_tick    bigint      NOT NULL CHECK (run_at_tick >= 0),
  priority       integer     NOT NULL DEFAULT 0,
  payload        jsonb       NOT NULL,
  dedupe_key     text        NOT NULL,
  status         text        NOT NULL CHECK (status IN ('pending', 'leased', 'done', 'dead')),
  attempts       integer     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts   integer     NOT NULL DEFAULT 3 CHECK (max_attempts >= 1),
  lease_owner    text,
  lease_until_ms bigint,
  last_error     text,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'leased' OR (lease_owner IS NOT NULL AND lease_until_ms IS NOT NULL))
);

-- Clave viva única por mundo: impide programar dos veces el mismo trabajo.
CREATE UNIQUE INDEX IF NOT EXISTS runtime_jobs_live_dedupe_idx
  ON runtime_jobs (world_id, dedupe_key)
  WHERE status IN ('pending', 'leased');

CREATE INDEX IF NOT EXISTS runtime_jobs_due_idx
  ON runtime_jobs (world_id, status, run_at_tick, priority DESC, id);

CREATE TABLE IF NOT EXISTS runtime_outbox (
  id              text        PRIMARY KEY,
  world_id        text        NOT NULL REFERENCES runtime_world (id) ON DELETE CASCADE,
  topic           text        NOT NULL CHECK (length(topic) > 0),
  payload         jsonb       NOT NULL,
  dedupe_key      text        NOT NULL,
  created_at_ms   bigint      NOT NULL CHECK (created_at_ms >= 0),
  attempts        integer     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  published_at_ms bigint,
  UNIQUE (world_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS runtime_outbox_pending_idx
  ON runtime_outbox (world_id, published_at_ms, created_at_ms)
  WHERE published_at_ms IS NULL;

CREATE TABLE IF NOT EXISTS runtime_inbox (
  message_id  text        PRIMARY KEY,
  world_id    text        NOT NULL REFERENCES runtime_world (id) ON DELETE CASCADE,
  consumed_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
