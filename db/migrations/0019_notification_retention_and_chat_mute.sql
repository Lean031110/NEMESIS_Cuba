-- 0019_notification_retention_and_chat_mute.sql
-- Retención operable de la cola de notificaciones y silencio por conversación.
--
-- Invariantes:
--   * `pending` y `processing` nunca se archivan ni se purgan.
--   * `done` se archiva tras una retención configurable y acotada.
--   * `dead` solo se archiva después de una revisión administrativa explícita.
--   * El archivo conserva la trazabilidad y descarta el payload, que puede
--     contener datos privados que ya no son necesarios.
--   * El silencio de notificaciones de una conversación es independiente del
--     silencio de moderación (`muted_until`), que impide escribir.

ALTER TABLE chat_conversation_member
  ADD COLUMN IF NOT EXISTS notify_muted_until timestamptz;

CREATE INDEX IF NOT EXISTS chat_conversation_member_notify_mute_idx
  ON chat_conversation_member (world_id, character_id, notify_muted_until)
  WHERE notify_muted_until IS NOT NULL;

ALTER TABLE notification_event
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by text;

ALTER TABLE notification_event
  DROP CONSTRAINT IF EXISTS notification_event_reviewed_by_check;
ALTER TABLE notification_event
  ADD CONSTRAINT notification_event_reviewed_by_check
  CHECK (reviewed_by IS NULL OR length(reviewed_by) BETWEEN 1 AND 128);

CREATE INDEX IF NOT EXISTS notification_event_review_idx
  ON notification_event (world_id, status, reviewed_at, created_at)
  WHERE status = 'dead';

CREATE TABLE IF NOT EXISTS notification_event_archive (
  archive_id     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id       uuid        NOT NULL UNIQUE,
  world_id       text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  event_type     text        NOT NULL CHECK (length(event_type) BETWEEN 1 AND 80),
  actor_id       text,
  aggregate_id   text,
  dedupe_key     text        NOT NULL CHECK (length(dedupe_key) BETWEEN 1 AND 200),
  occurred_at    timestamptz NOT NULL,
  status         text        NOT NULL CHECK (status IN ('done', 'dead')),
  attempts       integer     NOT NULL CHECK (attempts >= 0),
  last_error     text,
  reviewed_at    timestamptz,
  reviewed_by    text,
  archive_reason text        NOT NULL
                 CHECK (archive_reason IN ('done_retention', 'dead_reviewed_retention')),
  archived_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'dead' OR reviewed_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS notification_event_archive_world_idx
  ON notification_event_archive (world_id, archived_at DESC, archive_id DESC);

CREATE INDEX IF NOT EXISTS notification_event_archive_dedupe_idx
  ON notification_event_archive (world_id, dedupe_key);
