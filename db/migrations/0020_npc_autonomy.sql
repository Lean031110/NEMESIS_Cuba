-- 0020_npc_autonomy.sql
--
-- Simulación autónoma de NPC. Aditiva sobre `npc_agent` (0008): no altera
-- migraciones históricas ni reemplaza el motor puro `@nemesis/npc`.
--
-- - `npc_routine`: agendas versionadas por NPC.
-- - `npc_provision`: alimentos disponibles para decisiones de hambre.
-- - `npc_simulation_run`: cola durable e idempotente por mundo/NPC/ciclo, con
--   lease, reintentos y traza de percepción, decisión y resultado.
--
-- La ejecución vive en PostgreSQL. Un reinicio del worker continúa desde la
-- cola; dos workers no reclaman el mismo ciclo gracias a FOR UPDATE SKIP LOCKED.

ALTER TABLE npc_agent
  ADD COLUMN IF NOT EXISTS position_x integer NOT NULL DEFAULT 2000 CHECK (position_x >= 0),
  ADD COLUMN IF NOT EXISTS position_y integer NOT NULL DEFAULT 2000 CHECK (position_y >= 0),
  ADD COLUMN IF NOT EXISTS activity_kind text NOT NULL DEFAULT 'idle'
    CHECK (activity_kind IN (
      'idle', 'waking', 'preparing', 'commuting', 'working', 'eating',
      'visiting', 'socializing', 'returning', 'resting'
    )),
  ADD COLUMN IF NOT EXISTS activity_label text NOT NULL DEFAULT 'Sin actividad'
    CHECK (length(activity_label) BETWEEN 1 AND 160),
  ADD COLUMN IF NOT EXISTS activity_started_ms bigint,
  ADD COLUMN IF NOT EXISTS activity_ends_ms bigint,
  ADD COLUMN IF NOT EXISTS routine_id text,
  ADD COLUMN IF NOT EXISTS routine_version integer,
  ADD COLUMN IF NOT EXISTS last_simulated_tick bigint NOT NULL DEFAULT 0
    CHECK (last_simulated_tick >= 0),
  ADD COLUMN IF NOT EXISTS simulation_level text NOT NULL DEFAULT 'detailed'
    CHECK (simulation_level IN ('detailed', 'batch', 'aggregate')),
  ADD COLUMN IF NOT EXISTS visible boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS npc_agent_visible_idx
  ON npc_agent (world_id, visible, simulation_level)
  WHERE active;

CREATE TABLE IF NOT EXISTS npc_routine (
  world_id       text        NOT NULL,
  npc_id         text        NOT NULL,
  routine_id     text        NOT NULL CHECK (length(routine_id) BETWEEN 1 AND 128),
  version        integer     NOT NULL CHECK (version >= 1),
  timezone       text        NOT NULL DEFAULT 'America/Havana'
    CHECK (timezone = 'America/Havana'),
  definition     jsonb       NOT NULL,
  active         boolean     NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, npc_id, routine_id, version),
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS npc_routine_active_idx
  ON npc_routine (world_id, npc_id, active, version DESC);

CREATE TABLE IF NOT EXISTS npc_provision (
  world_id    text        NOT NULL,
  npc_id      text        NOT NULL,
  product_id  text        NOT NULL CHECK (length(product_id) BETWEEN 1 AND 64),
  units       integer     NOT NULL DEFAULT 0 CHECK (units >= 0),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, npc_id, product_id),
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS npc_simulation_run (
  world_id          text        NOT NULL,
  run_id            uuid        NOT NULL,
  npc_id            text        NOT NULL,
  cycle_key         text        NOT NULL CHECK (length(cycle_key) BETWEEN 1 AND 160),
  scheduled_for_ms  bigint      NOT NULL CHECK (scheduled_for_ms >= 0),
  status            text        NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'done', 'failed', 'dead')),
  attempts          integer     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts      integer     NOT NULL DEFAULT 3 CHECK (max_attempts >= 1),
  lease_owner       text,
  lease_until_ms    bigint,
  routine_id        text,
  routine_version   integer,
  perception        jsonb,
  decision          jsonb,
  action            jsonb,
  result            jsonb,
  correlation_id    uuid,
  error             text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  started_at        timestamptz,
  finished_at       timestamptz,
  PRIMARY KEY (world_id, run_id),
  UNIQUE (world_id, npc_id, cycle_key),
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE,
  CHECK (attempts <= max_attempts),
  CHECK (status <> 'processing' OR (lease_owner IS NOT NULL AND lease_until_ms IS NOT NULL)),
  CHECK (status <> 'dead' OR error IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS npc_simulation_due_idx
  ON npc_simulation_run (world_id, status, scheduled_for_ms, npc_id);

CREATE INDEX IF NOT EXISTS npc_simulation_lease_idx
  ON npc_simulation_run (world_id, status, lease_until_ms);

CREATE INDEX IF NOT EXISTS npc_simulation_recent_idx
  ON npc_simulation_run (world_id, finished_at DESC, created_at DESC);

-- Evento durable de actividad. Es una secuencia propia del dominio NPC: NO se
-- inserta en `runtime_events`, cuyo checkpoint pertenece al motor de mundo y
-- exige avanzar `runtime_world`. El outbox existente puede publicar estos
-- eventos sin romper la cadena del runtime.
CREATE TABLE IF NOT EXISTS npc_activity_event (
  world_id        text        NOT NULL,
  event_id        text        NOT NULL CHECK (length(event_id) BETWEEN 1 AND 96),
  npc_id          text        NOT NULL,
  cycle_key       text        NOT NULL CHECK (length(cycle_key) BETWEEN 1 AND 160),
  event_type      text        NOT NULL CHECK (event_type = 'npc.activity.executed'),
  payload         jsonb       NOT NULL,
  correlation_id  uuid,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, event_id),
  UNIQUE (world_id, npc_id, cycle_key),
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS npc_activity_event_recent_idx
  ON npc_activity_event (world_id, occurred_at DESC, npc_id);
