-- 0038_state_intelligence.sql
--
-- Estado virtual observable: solicitudes de servicio, decisiones de cola,
-- carteras de política y snapshots de legitimidad. No ejecuta sanciones ni
-- debita el ledger; los servicios dueños conservan la autoridad de ejecutar.

CREATE TABLE IF NOT EXISTS state_service_request (
  world_id          text        NOT NULL,
  request_id        uuid        NOT NULL,
  citizen_id        text        NOT NULL CHECK (length(citizen_id) BETWEEN 1 AND 128),
  service_id        text        NOT NULL CHECK (length(service_id) BETWEEN 1 AND 64),
  submitted_at_ms   bigint      NOT NULL CHECK (submitted_at_ms >= 0),
  residency_days    integer     NOT NULL CHECK (residency_days >= 0),
  urgency           numeric(4, 3) NOT NULL CHECK (urgency >= 0 AND urgency <= 1),
  vulnerability     numeric(4, 3) NOT NULL CHECK (vulnerability >= 0 AND vulnerability <= 1),
  documents         jsonb       NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(documents) = 'array'),
  status            text        NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'served', 'rejected')),
  decision          text        NOT NULL DEFAULT 'pending'
    CHECK (decision IN ('approved', 'pending', 'rejected')),
  priority_score    numeric(8, 3) NOT NULL DEFAULT 0 CHECK (priority_score >= 0),
  wait_days         numeric(8, 3) NOT NULL DEFAULT 0 CHECK (wait_days >= 0),
  missing_documents jsonb       NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(missing_documents) = 'array'),
  legal_basis       jsonb       NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(legal_basis) = 'array'),
  reasons           jsonb       NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(reasons) = 'array'),
  decided_at_ms     bigint      CHECK (decided_at_ms IS NULL OR decided_at_ms >= 0),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, request_id)
);

CREATE INDEX IF NOT EXISTS state_service_request_queue_idx
  ON state_service_request (world_id, status, submitted_at_ms);

CREATE TABLE IF NOT EXISTS state_policy_cycle (
  world_id          text        NOT NULL,
  cycle_key         text        NOT NULL CHECK (length(cycle_key) BETWEEN 1 AND 160),
  policy_version    text        NOT NULL CHECK (length(policy_version) BETWEEN 1 AND 64),
  budget_minor      bigint      NOT NULL CHECK (budget_minor >= 0),
  spent_minor       bigint      NOT NULL CHECK (spent_minor >= 0),
  coverage_people   integer     NOT NULL CHECK (coverage_people >= 0),
  funded            jsonb       NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(funded) = 'array'),
  not_funded        jsonb       NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(not_funded) = 'array'),
  created_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, cycle_key)
);

CREATE TABLE IF NOT EXISTS state_legitimacy_snapshot (
  world_id        text        NOT NULL,
  snapshot_id     uuid        NOT NULL,
  score           numeric(6, 3) NOT NULL CHECK (score >= 0 AND score <= 100),
  band            text        NOT NULL
    CHECK (band IN ('solida', 'estable', 'fragil', 'en_riesgo')),
  components      jsonb       NOT NULL CHECK (jsonb_typeof(components) = 'object'),
  reasons         jsonb       NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(reasons) = 'array'),
  measured_at_ms  bigint      NOT NULL CHECK (measured_at_ms >= 0),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, snapshot_id)
);

CREATE INDEX IF NOT EXISTS state_legitimacy_recent_idx
  ON state_legitimacy_snapshot (world_id, measured_at_ms DESC);
