-- 0033_npc_dialogue.sql
-- Sesión de conversación NPC por mundo/jugador/NPC.
--
-- Se guarda SOLO memoria estructurada: IDs de intención/nodo/variante, temas,
-- banderas, contadores y opciones ofrecidas. Nunca la transcripción ni el texto
-- libre del jugador. `content_version` permite detectar cambios de catálogo.
--
-- El turno se registra aparte para auditoría y explicabilidad, también sin
-- texto. Las claves foráneas impiden conversaciones con NPC inexistentes.

CREATE TABLE IF NOT EXISTS npc_dialogue_session (
  world_id         text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  player_id        text        NOT NULL CHECK (length(player_id) BETWEEN 1 AND 128),
  npc_id           text        NOT NULL CHECK (length(npc_id) BETWEEN 1 AND 128),
  content_version  text        NOT NULL CHECK (content_version ~ '^[a-f0-9]{16}$'),
  memory           jsonb       NOT NULL,
  turn_index       integer     NOT NULL DEFAULT 0 CHECK (turn_index >= 0),
  last_turn_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, player_id, npc_id),
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS npc_dialogue_session_recent_idx
  ON npc_dialogue_session (world_id, npc_id, last_turn_at DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS npc_dialogue_turn (
  world_id         text        NOT NULL,
  turn_id          uuid        PRIMARY KEY,
  player_id        text        NOT NULL,
  npc_id           text        NOT NULL,
  turn_index       integer     NOT NULL CHECK (turn_index >= 1),
  source           text        NOT NULL CHECK (source IN ('text', 'option', 'fallback', 'clarify')),
  intent_id        text        CHECK (intent_id IS NULL OR length(intent_id) BETWEEN 1 AND 96),
  node_id          text        CHECK (node_id IS NULL OR length(node_id) BETWEEN 1 AND 96),
  variant_id       text        CHECK (variant_id IS NULL OR length(variant_id) BETWEEN 1 AND 96),
  content_version  text        NOT NULL CHECK (content_version ~ '^[a-f0-9]{16}$'),
  created_at       timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (world_id, player_id, npc_id)
    REFERENCES npc_dialogue_session (world_id, player_id, npc_id) ON DELETE CASCADE,
  UNIQUE (world_id, player_id, npc_id, turn_index)
);

CREATE INDEX IF NOT EXISTS npc_dialogue_turn_recent_idx
  ON npc_dialogue_turn (world_id, npc_id, created_at DESC);

COMMENT ON TABLE npc_dialogue_session IS
  'Memoria estructurada de conversación; no contiene transcripciones.';
COMMENT ON TABLE npc_dialogue_turn IS
  'Auditoría de selección: solo IDs y versión de contenido.';
