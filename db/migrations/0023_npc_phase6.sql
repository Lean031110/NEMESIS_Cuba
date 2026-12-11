-- 0023_npc_phase6.sql
--
-- Fase 6: percepción persistida, carga selectiva agregada, producción NPC y
-- propuestas de gobierno con autorización. Aditiva sobre 0020–0022; no edita
-- migraciones históricas.
--
-- Ninguna tabla de esta migración concede autoridad al cliente: las propuestas
-- nacen en servidor y solo un administrador puede aprobarlas. La producción
-- física se audita y no crea un ledger paralelo.

-- ---------------------------------------------------------------------------
-- 1. Percepción y memoria: instantánea auditable por NPC/ciclo.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS npc_perception_snapshot (
  world_id        text        NOT NULL,
  snapshot_id     uuid        NOT NULL,
  npc_id          text        NOT NULL,
  cycle_key       text        NOT NULL CHECK (length(cycle_key) BETWEEN 1 AND 160),
  observed_at_ms  bigint      NOT NULL CHECK (observed_at_ms >= 0),
  perception      jsonb       NOT NULL,
  memory          jsonb       NOT NULL DEFAULT '[]'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, snapshot_id),
  UNIQUE (world_id, npc_id, cycle_key),
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS npc_perception_recent_idx
  ON npc_perception_snapshot (world_id, npc_id, observed_at_ms DESC);

-- Nivel configurado (visible/lote/agregado) separado del nivel efectivo del
-- ciclo. El planner puede degradar un NPC por presupuesto sin borrar su nivel
-- base; el siguiente ciclo puede volver a promoverlo.
ALTER TABLE npc_agent
  ADD COLUMN IF NOT EXISTS base_simulation_level text;

UPDATE npc_agent
   SET base_simulation_level = simulation_level
 WHERE base_simulation_level IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'npc_agent'::regclass
       AND conname = 'npc_agent_base_simulation_level_check'
  ) THEN
    ALTER TABLE npc_agent
      ADD CONSTRAINT npc_agent_base_simulation_level_check
      CHECK (base_simulation_level IS NULL OR base_simulation_level IN ('detailed', 'batch', 'aggregate'));
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Población agregada por región: no crea NPC individuales ni posiciones.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS npc_region_population (
  world_id              text        NOT NULL,
  region_id             text        NOT NULL CHECK (length(region_id) BETWEEN 1 AND 128),
  display_name          text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  kind                  text        NOT NULL DEFAULT 'municipio'
    CHECK (kind IN ('municipio', 'provincia', 'sector')),
  population            integer     NOT NULL CHECK (population >= 0),
  needs                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
  food_units            numeric(18,3) NOT NULL DEFAULT 0 CHECK (food_units >= 0),
  unrest                numeric(5,3) NOT NULL DEFAULT 0 CHECK (unrest >= 0 AND unrest <= 100),
  infrastructure        numeric(5,3) NOT NULL DEFAULT 50
    CHECK (infrastructure >= 0 AND infrastructure <= 100),
  last_simulated_at_ms  bigint      NOT NULL DEFAULT 0 CHECK (last_simulated_at_ms >= 0),
  version               integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  metadata              jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, region_id)
);

CREATE TABLE IF NOT EXISTS npc_aggregate_run (
  world_id      text        NOT NULL,
  run_id        uuid        NOT NULL,
  region_id     text        NOT NULL,
  cycle_key     text        NOT NULL CHECK (length(cycle_key) BETWEEN 1 AND 160),
  status        text        NOT NULL DEFAULT 'done'
    CHECK (status IN ('done', 'failed')),
  input         jsonb       NOT NULL,
  output        jsonb       NOT NULL,
  error         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, run_id),
  UNIQUE (world_id, region_id, cycle_key),
  FOREIGN KEY (world_id, region_id)
    REFERENCES npc_region_population (world_id, region_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS npc_aggregate_recent_idx
  ON npc_aggregate_run (world_id, created_at DESC, region_id);

-- ---------------------------------------------------------------------------
-- 3. Producción y empresas NPC: inventario físico separado del ledger.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS npc_enterprise (
  world_id          text        NOT NULL,
  enterprise_id     text        NOT NULL CHECK (length(enterprise_id) BETWEEN 1 AND 128),
  owner_npc_id      text        NOT NULL,
  place_id          text        NOT NULL CHECK (length(place_id) BETWEEN 1 AND 128),
  name              text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  product_id        text        NOT NULL CHECK (length(product_id) BETWEEN 1 AND 64),
  input_product_id  text        NOT NULL CHECK (length(input_product_id) BETWEEN 1 AND 64),
  input_units       integer     NOT NULL CHECK (input_units >= 1),
  output_units      integer     NOT NULL CHECK (output_units >= 1),
  capacity_per_cycle integer    NOT NULL CHECK (capacity_per_cycle >= 1),
  active            boolean     NOT NULL DEFAULT true,
  metadata          jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, enterprise_id),
  FOREIGN KEY (world_id, owner_npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS npc_inventory (
  world_id      text        NOT NULL,
  owner_kind    text        NOT NULL CHECK (owner_kind IN ('npc', 'enterprise')),
  owner_id      text        NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 128),
  product_id    text        NOT NULL CHECK (length(product_id) BETWEEN 1 AND 64),
  units         integer     NOT NULL DEFAULT 0 CHECK (units >= 0),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, owner_kind, owner_id, product_id)
);

CREATE TABLE IF NOT EXISTS npc_production_run (
  world_id       text        NOT NULL,
  run_id         uuid        NOT NULL,
  enterprise_id  text        NOT NULL,
  cycle_key      text        NOT NULL CHECK (length(cycle_key) BETWEEN 1 AND 160),
  status         text        NOT NULL CHECK (status IN ('done', 'skipped', 'failed')),
  input          jsonb       NOT NULL,
  output         jsonb       NOT NULL,
  error          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, run_id),
  UNIQUE (world_id, enterprise_id, cycle_key),
  FOREIGN KEY (world_id, enterprise_id)
    REFERENCES npc_enterprise (world_id, enterprise_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS npc_production_recent_idx
  ON npc_production_run (world_id, created_at DESC, enterprise_id);

-- ---------------------------------------------------------------------------
-- 4. Gobierno: propuestas, decisiones y aplicación autorizada.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS government_proposal (
  world_id        text        NOT NULL,
  proposal_id     uuid        NOT NULL,
  kind            text        NOT NULL CHECK (kind IN ('food_subsidy', 'public_works')),
  title           text        NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  summary         text        NOT NULL CHECK (length(summary) BETWEEN 1 AND 500),
  source          text        NOT NULL CHECK (source IN ('rule', 'advisor')),
  status          text        NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed', 'approved', 'rejected', 'applied')),
  region_id       text        NOT NULL,
  evidence        jsonb       NOT NULL DEFAULT '{}'::jsonb,
  effects         jsonb       NOT NULL,
  idempotency_key text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 160),
  proposed_by     text        NOT NULL DEFAULT 'npc-government',
  approved_by     text,
  decision_reason text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  decided_at      timestamptz,
  applied_at      timestamptz,
  PRIMARY KEY (world_id, proposal_id),
  UNIQUE (world_id, idempotency_key),
  FOREIGN KEY (world_id, region_id)
    REFERENCES npc_region_population (world_id, region_id) ON DELETE RESTRICT,
  CHECK (status <> 'applied' OR approved_by IS NOT NULL),
  CHECK (status <> 'rejected' OR decision_reason IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS government_proposal_status_idx
  ON government_proposal (world_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS government_decision (
  world_id      text        NOT NULL,
  decision_id   uuid        NOT NULL,
  proposal_id   uuid        NOT NULL,
  actor_id      text        NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 128),
  decision      text        NOT NULL CHECK (decision IN ('approve', 'reject', 'apply')),
  reason        text        NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, decision_id),
  FOREIGN KEY (world_id, proposal_id)
    REFERENCES government_proposal (world_id, proposal_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS government_decision_proposal_idx
  ON government_decision (world_id, proposal_id, created_at DESC);
