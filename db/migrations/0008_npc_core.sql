-- 0008_npc_core.sql
-- Base persistente de NPC: estado determinista y registro de decisiones.
--
-- El estado completo (necesidades, metas, memoria y cooldowns) vive en jsonb
-- porque el motor puro `@nemesis/npc` es la autoridad de su forma. La tabla
-- conserva identidad, ubicación, política y versión para concurrencia.
--
-- Las decisiones son inmutables y auditables. Aplicar una acción actualiza el
-- estado con bloqueo optimista; nunca se ejecuta una acción privilegiada.

CREATE TABLE IF NOT EXISTS npc_agent (
  world_id        text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  npc_id          text        NOT NULL CHECK (length(npc_id) BETWEEN 1 AND 128),
  display_name    text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  location_id     text        NOT NULL CHECK (length(location_id) BETWEEN 1 AND 128),
  state           jsonb       NOT NULL,
  policy_version  text        NOT NULL DEFAULT 'npc-v1' CHECK (length(policy_version) BETWEEN 1 AND 32),
  active          boolean     NOT NULL DEFAULT true,
  version         bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, npc_id)
);

CREATE INDEX IF NOT EXISTS npc_agent_location_idx
  ON npc_agent (world_id, location_id)
  WHERE active;

CREATE TABLE IF NOT EXISTS npc_decision_log (
  world_id        text        NOT NULL,
  id              uuid        PRIMARY KEY,
  npc_id          text        NOT NULL,
  decision        jsonb       NOT NULL,
  perception      jsonb       NOT NULL,
  policy_version  text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS npc_decision_log_recent_idx
  ON npc_decision_log (world_id, npc_id, created_at DESC);
