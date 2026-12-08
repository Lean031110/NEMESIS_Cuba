-- 0003_kernel_event_deliveries.sql
-- Entregas durables del World Kernel. Aditiva: no modifica ni elimina datos
-- históricos de runtime_events/runtime_inbox.
--
-- runtime_events sigue siendo el historial canónico. Esta tabla solo registra
-- el estado independiente de cada entrega por mundo, evento y consumidor.

BEGIN;

ALTER TABLE runtime_events
  ADD COLUMN IF NOT EXISTS aggregate_id text,
  ADD COLUMN IF NOT EXISTS aggregate_version bigint,
  ADD COLUMN IF NOT EXISTS occurred_at timestamptz,
  ADD COLUMN IF NOT EXISTS correlation_id text,
  ADD COLUMN IF NOT EXISTS causation_id text,
  ADD COLUMN IF NOT EXISTS visibility text;

ALTER TABLE runtime_events DROP CONSTRAINT IF EXISTS runtime_events_kernel_metadata_chk;
ALTER TABLE runtime_events ADD CONSTRAINT runtime_events_kernel_metadata_chk
  CHECK (
    aggregate_version IS NULL OR aggregate_version >= 1
  );

CREATE TABLE IF NOT EXISTS runtime_event_deliveries (
  world_id          text        NOT NULL,
  event_id          text        NOT NULL,
  consumer_id       text        NOT NULL CHECK (length(consumer_id) > 0),
  state             text        NOT NULL CHECK (state IN ('PENDING', 'CLAIMED', 'PROCESSED', 'FAILED', 'DEAD_LETTER')),
  attempts          integer     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  lease_owner       text,
  lease_token       text,
  lease_until_ms    bigint,
  next_attempt_ms   bigint      NOT NULL DEFAULT 0 CHECK (next_attempt_ms >= 0),
  last_error        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  processed_at      timestamptz,
  PRIMARY KEY (world_id, event_id, consumer_id),
  FOREIGN KEY (world_id, event_id) REFERENCES runtime_events (world_id, id) ON DELETE CASCADE,
  CHECK (
    (state = 'CLAIMED' AND lease_owner IS NOT NULL AND lease_token IS NOT NULL AND lease_until_ms IS NOT NULL)
    OR (state <> 'CLAIMED' AND lease_owner IS NULL AND lease_token IS NULL AND lease_until_ms IS NULL)
  ),
  CHECK (state <> 'PROCESSED' OR processed_at IS NOT NULL),
  CHECK (state <> 'DEAD_LETTER' OR last_error IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS runtime_event_deliveries_claim_idx
  ON runtime_event_deliveries (world_id, state, next_attempt_ms, lease_until_ms, updated_at, event_id, consumer_id);

CREATE INDEX IF NOT EXISTS runtime_event_deliveries_event_idx
  ON runtime_event_deliveries (world_id, event_id, consumer_id);

COMMIT;
