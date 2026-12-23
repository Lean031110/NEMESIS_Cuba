-- Additive candidate, applied only by the migrator in a disposable database.
CREATE TABLE runtime_event_deliveries (
  world_id text NOT NULL,
  event_id text NOT NULL,
  consumer_id text NOT NULL CHECK (btrim(consumer_id) <> ''),
  state text NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','CLAIMED','PROCESSED','FAILED','DEAD_LETTER')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  fence bigint NOT NULL DEFAULT 0 CHECK (fence >= 0),
  lease_until timestamptz,
  available_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  PRIMARY KEY(world_id,event_id,consumer_id),
  FOREIGN KEY(world_id,event_id) REFERENCES runtime_events(world_id,id) ON DELETE RESTRICT,
  CHECK ((state='CLAIMED') = (lease_until IS NOT NULL)),
  CHECK ((state='PROCESSED') = (processed_at IS NOT NULL))
);
CREATE INDEX runtime_delivery_due ON runtime_event_deliveries(world_id,consumer_id,available_at)
  WHERE state IN ('PENDING','FAILED','CLAIMED');

-- Manual recovery receipt, never an event log or an automatic retry loop.
CREATE TABLE runtime_delivery_recovery (
  world_id text NOT NULL, event_id text NOT NULL, consumer_id text NOT NULL,
  dead_fence bigint NOT NULL,
  operator_name text NOT NULL DEFAULT session_user,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  recovered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (world_id,event_id,consumer_id,dead_fence),
  FOREIGN KEY (world_id,event_id,consumer_id)
    REFERENCES runtime_event_deliveries(world_id,event_id,consumer_id)
);
