-- 0003_kernel_event_deliveries.sql
-- Persistencia expand-only para el Event Bus del World Kernel.
--
-- Mantiene separado el envelope del Kernel del log de eventos del runtime:
-- el adaptador durable podrá guardar causalidad y visibilidad sin reinterpretar
-- las columnas históricas de runtime_events.
--
-- Sin BEGIN/COMMIT: la transacción y el checksum los controla runMigrations().

CREATE TABLE IF NOT EXISTS kernel_events (
  world_id          text        NOT NULL REFERENCES runtime_world (id) ON DELETE CASCADE,
  event_id          text        NOT NULL,
  type              text        NOT NULL CHECK (length(type) > 0),
  version           integer     NOT NULL CHECK (version >= 1),
  aggregate_id      text        NOT NULL CHECK (length(aggregate_id) > 0),
  aggregate_version integer     NOT NULL CHECK (aggregate_version >= 1),
  occurred_at       timestamptz NOT NULL,
  correlation_id    text        NOT NULL CHECK (length(correlation_id) > 0),
  causation_id      text,
  producer          text        NOT NULL CHECK (length(producer) > 0),
  visibility        text        NOT NULL CHECK (visibility IN ('public', 'player', 'admin', 'internal')),
  payload           jsonb       NOT NULL,
  recorded_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, event_id)
);

CREATE INDEX IF NOT EXISTS kernel_events_causal_idx
  ON kernel_events (world_id, correlation_id, occurred_at, event_id);

CREATE TABLE IF NOT EXISTS kernel_event_deliveries (
  world_id     text        NOT NULL,
  event_id     text        NOT NULL,
  consumer     text        NOT NULL CHECK (length(consumer) > 0),
  state        text        NOT NULL CHECK (state IN ('PENDING', 'CLAIMED', 'PROCESSED', 'FAILED', 'DEAD_LETTER')),
  attempts     integer     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  claimed_at   timestamptz,
  processed_at timestamptz,
  last_error   text,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, event_id, consumer),
  FOREIGN KEY (world_id, event_id)
    REFERENCES kernel_events (world_id, event_id) ON DELETE CASCADE,
  CHECK (state <> 'PROCESSED' OR processed_at IS NOT NULL),
  CHECK (state <> 'CLAIMED' OR claimed_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS kernel_event_deliveries_retry_idx
  ON kernel_event_deliveries (world_id, state, updated_at, event_id, consumer)
  WHERE state IN ('PENDING', 'FAILED');
