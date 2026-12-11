-- 0018_notifications.sql
-- Centro de notificaciones persistente (NC-022) y cola durable de despacho.
--
-- Capas separadas:
--   * `notification_event` es la cola durable que escribe el dominio dentro de
--     su propia transacción. El worker la reclama con lease, resuelve los
--     destinatarios autorizados e inserta notificaciones de forma idempotente.
--   * `notification` es la bandeja persistente por personaje y mundo.
--   * `notification_preference` guarda silencios y preferencias por tema.
--
-- Invariantes:
--   * El destinatario se determina en el servidor. Ninguna columna acepta un
--     `character_id` del cliente como autoridad.
--   * `(world_id, character_id, dedupe_key)` impide duplicados por reintento.
--   * La retención ordinaria es de 24 horas (NC-022). La fila expirada no
--     sustituye recibos, diarios ni registros de transacciones.
--   * Un evento de dominio puede referenciar un mensaje, institución,
--     transacción, misión o evento; no duplica el contenido del origen.
--
-- Sin BEGIN/COMMIT: la transacción y el checksum los controla runMigrations().

CREATE TABLE IF NOT EXISTS notification_event (
  event_id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  world_id         text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  event_type       text        NOT NULL CHECK (length(event_type) BETWEEN 1 AND 80),
  actor_id         text,
  aggregate_id     text,
  dedupe_key       text        NOT NULL CHECK (length(dedupe_key) BETWEEN 1 AND 200),
  payload          jsonb       NOT NULL DEFAULT '{}'::jsonb,
  occurred_at      timestamptz NOT NULL DEFAULT now(),
  status           text        NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'processing', 'done', 'dead')),
  attempts         integer     NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts     integer     NOT NULL DEFAULT 10 CHECK (max_attempts >= 1),
  next_attempt_ms  bigint      NOT NULL DEFAULT 0 CHECK (next_attempt_ms >= 0),
  lease_owner      text,
  lease_token      text,
  lease_until_ms   bigint,
  last_error       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  processed_at     timestamptz,
  UNIQUE (world_id, dedupe_key),
  CHECK (attempts <= max_attempts),
  CHECK (
    (lease_owner IS NULL AND lease_token IS NULL AND lease_until_ms IS NULL)
    OR (lease_owner IS NOT NULL AND lease_token IS NOT NULL AND lease_until_ms IS NOT NULL)
  ),
  CHECK (status <> 'processing' OR lease_token IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS notification_event_claim_idx
  ON notification_event (world_id, next_attempt_ms, created_at, event_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS notification_event_lease_idx
  ON notification_event (status, lease_until_ms)
  WHERE status = 'processing';

CREATE INDEX IF NOT EXISTS notification_event_dead_idx
  ON notification_event (world_id, created_at DESC)
  WHERE status = 'dead';

CREATE TABLE IF NOT EXISTS notification (
  notification_id  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence         bigint      GENERATED ALWAYS AS IDENTITY,
  world_id         text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  character_id     uuid        NOT NULL,
  category         text        NOT NULL
                   CHECK (category IN ('social', 'chat', 'economy', 'mission',
                                       'world', 'institution', 'admin', 'system')),
  topic            text        NOT NULL
                   CHECK (topic IN ('chat_private', 'chat_channels', 'institutions',
                                    'economy', 'social', 'missions', 'events',
                                    'official', 'system')),
  kind             text        NOT NULL CHECK (length(kind) BETWEEN 1 AND 80),
  priority         text        NOT NULL DEFAULT 'normal'
                   CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  title            text        NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
  body             text        NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
  payload          jsonb       NOT NULL DEFAULT '{}'::jsonb,
  origin_type      text        NOT NULL
                   CHECK (origin_type IN ('chat_message', 'conversation', 'institution',
                                          'economy_transaction', 'mission', 'world_event',
                                          'social_request', 'social_relationship',
                                          'admin', 'system')),
  origin_id        text        NOT NULL CHECK (length(origin_id) BETWEEN 1 AND 200),
  action_url       text        CHECK (
                     action_url IS NULL
                     OR (length(action_url) BETWEEN 1 AND 300
                         AND action_url LIKE '/%'
                         AND action_url NOT LIKE '//%'
                         AND action_url !~ '[[:cntrl:]]')
                   ),
  dedupe_key       text        NOT NULL CHECK (length(dedupe_key) BETWEEN 1 AND 240),
  popup            boolean     NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  read_at          timestamptz,
  archived_at      timestamptz,
  expires_at       timestamptz NOT NULL,
  UNIQUE (world_id, character_id, dedupe_key),
  FOREIGN KEY (character_id, world_id)
    REFERENCES character (character_id, world_id) ON DELETE CASCADE,
  CHECK (expires_at > created_at),
  CHECK (read_at IS NULL OR read_at >= created_at),
  CHECK (archived_at IS NULL OR archived_at >= created_at)
);

-- Bandeja: orden estable por secuencia y filtro por personaje/mundo.
CREATE INDEX IF NOT EXISTS notification_inbox_idx
  ON notification (world_id, character_id, sequence DESC)
  WHERE archived_at IS NULL;

-- Contador y filtro de no leídas.
CREATE INDEX IF NOT EXISTS notification_unread_idx
  ON notification (world_id, character_id, sequence DESC)
  WHERE read_at IS NULL AND archived_at IS NULL;

CREATE INDEX IF NOT EXISTS notification_category_idx
  ON notification (world_id, character_id, category, sequence DESC)
  WHERE archived_at IS NULL;

-- Barrido de expiración y limpieza de retención.
CREATE INDEX IF NOT EXISTS notification_expiry_idx
  ON notification (expires_at);

-- Sincronización incremental tras desconexión (sequence > cursor).
CREATE INDEX IF NOT EXISTS notification_sync_idx
  ON notification (world_id, character_id, sequence)
  WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS notification_preference (
  world_id     text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  character_id uuid        NOT NULL,
  topic        text        NOT NULL
               CHECK (topic IN ('chat_private', 'chat_channels', 'institutions',
                                'economy', 'social', 'missions', 'events',
                                'official', 'system')),
  enabled      boolean     NOT NULL DEFAULT true,
  popup        boolean     NOT NULL DEFAULT true,
  mode         text        NOT NULL DEFAULT 'all'
               CHECK (mode IN ('all', 'mentions', 'none')),
  muted_until  timestamptz,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, character_id, topic),
  FOREIGN KEY (character_id, world_id)
    REFERENCES character (character_id, world_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS notification_preference_character_idx
  ON notification_preference (world_id, character_id);
