-- 0016_chat.sql
-- Chat multinivel: conversaciones privadas, canales territoriales y avisos
-- oficiales. La base es la fuente de verdad; el WebSocket solo notifica
-- mensajes ya confirmados.
--
-- Reglas:
--   * el cliente nunca decide remitente, mundo ni secuencia;
--   * `(conversation_id, sender_id, idempotency_key)` evita duplicados;
--   * `(conversation_id, seq)` da orden total y permite reanudar por cursor;
--   * los canales públicos territoriales nacen deshabilitados (`test_only`) y
--     requieren una fuente de territorio antes de abrirse;
--   * el canal nacional es de solo lectura; los avisos se publican por
--     administración autorizada, nunca por un NPC o LLM sin validación.
--
-- Sin BEGIN/COMMIT: la transacción y el checksum los controla runMigrations().

CREATE TABLE IF NOT EXISTS chat_conversation (
  conversation_id uuid        PRIMARY KEY,
  world_id        text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  kind            text        NOT NULL
                  CHECK (kind IN ('private', 'municipality', 'province', 'country', 'group', 'event')),
  scope_id        text        NOT NULL CHECK (length(scope_id) BETWEEN 1 AND 128),
  title           text        CHECK (title IS NULL OR length(title) BETWEEN 1 AND 120),
  status          text        NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active', 'read_only', 'disabled', 'test_only')),
  created_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (world_id, kind, scope_id),
  UNIQUE (conversation_id, world_id),
  FOREIGN KEY (created_by) REFERENCES character (character_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS chat_conversation_world_kind_idx
  ON chat_conversation (world_id, kind, status);

CREATE TABLE IF NOT EXISTS chat_conversation_member (
  conversation_id uuid        NOT NULL,
  world_id        text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  character_id    uuid        NOT NULL,
  role            text        NOT NULL DEFAULT 'member'
                  CHECK (role IN ('owner', 'member', 'moderator')),
  joined_at       timestamptz NOT NULL DEFAULT now(),
  muted_until     timestamptz,
  last_read_seq   bigint      NOT NULL DEFAULT 0 CHECK (last_read_seq >= 0),
  PRIMARY KEY (conversation_id, character_id),
  FOREIGN KEY (conversation_id, world_id)
    REFERENCES chat_conversation (conversation_id, world_id) ON DELETE CASCADE,
  FOREIGN KEY (character_id, world_id)
    REFERENCES character (character_id, world_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS chat_member_character_idx
  ON chat_conversation_member (world_id, character_id);

CREATE TABLE IF NOT EXISTS chat_message (
  message_id       uuid        PRIMARY KEY,
  conversation_id  uuid        NOT NULL,
  world_id         text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  sender_id        uuid        NOT NULL,
  seq              bigint      NOT NULL CHECK (seq > 0),
  body             text        NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  idempotency_key  text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  created_at       timestamptz NOT NULL DEFAULT now(),
  edited_at        timestamptz,
  deleted_at       timestamptz,
  UNIQUE (conversation_id, seq),
  UNIQUE (conversation_id, sender_id, idempotency_key),
  FOREIGN KEY (conversation_id, world_id)
    REFERENCES chat_conversation (conversation_id, world_id) ON DELETE CASCADE,
  FOREIGN KEY (sender_id, world_id)
    REFERENCES character (character_id, world_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS chat_message_conversation_seq_idx
  ON chat_message (conversation_id, seq DESC);

CREATE TABLE IF NOT EXISTS chat_report (
  report_id        uuid        PRIMARY KEY,
  world_id         text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  conversation_id  uuid        NOT NULL,
  message_id       uuid        NOT NULL,
  reporter_id      uuid        NOT NULL,
  reason           text        NOT NULL CHECK (length(reason) BETWEEN 3 AND 280),
  status           text        NOT NULL DEFAULT 'open'
                   CHECK (status IN ('open', 'reviewed', 'dismissed', 'actioned')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  reviewed_at      timestamptz,
  reviewed_by      text,
  resolution       text,
  UNIQUE (world_id, message_id, reporter_id),
  FOREIGN KEY (conversation_id, world_id)
    REFERENCES chat_conversation (conversation_id, world_id) ON DELETE CASCADE,
  FOREIGN KEY (message_id) REFERENCES chat_message (message_id) ON DELETE CASCADE,
  FOREIGN KEY (reporter_id, world_id)
    REFERENCES character (character_id, world_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS chat_report_open_idx
  ON chat_report (world_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS chat_moderation_action (
  action_id           uuid        PRIMARY KEY,
  world_id            text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  conversation_id     uuid,
  target_character_id uuid,
  admin_id            text        NOT NULL CHECK (length(admin_id) BETWEEN 1 AND 128),
  action              text        NOT NULL
                      CHECK (action IN ('mute', 'unmute', 'remove_message', 'disable_conversation', 'warn')),
  reason              text        NOT NULL CHECK (length(reason) BETWEEN 3 AND 280),
  created_at          timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (conversation_id, world_id)
    REFERENCES chat_conversation (conversation_id, world_id) ON DELETE CASCADE,
  FOREIGN KEY (target_character_id, world_id)
    REFERENCES character (character_id, world_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS chat_moderation_recent_idx
  ON chat_moderation_action (world_id, created_at DESC);
