-- 0017_chat_admin_announcements.sql
-- Avisos oficiales del canal nacional con identidad administrativa separada
-- de los personajes. Un aviso nunca se atribuye a un personaje ni permite que
-- un jugador escriba en el canal. No modifica 0016.

ALTER TABLE chat_message ALTER COLUMN sender_id DROP NOT NULL;
ALTER TABLE chat_message ADD COLUMN IF NOT EXISTS sender_kind text NOT NULL DEFAULT 'player';
ALTER TABLE chat_message ADD COLUMN IF NOT EXISTS admin_id text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chat_message_sender_kind_check'
  ) THEN
    ALTER TABLE chat_message
      ADD CONSTRAINT chat_message_sender_kind_check
      CHECK (sender_kind IN ('player', 'admin'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chat_message_admin_shape_check'
  ) THEN
    ALTER TABLE chat_message
      ADD CONSTRAINT chat_message_admin_shape_check
      CHECK (
        (sender_kind = 'player' AND sender_id IS NOT NULL AND admin_id IS NULL)
        OR
        (sender_kind = 'admin' AND sender_id IS NULL AND admin_id IS NOT NULL
         AND length(admin_id) BETWEEN 1 AND 128)
      );
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS chat_message_admin_idempotency_idx
  ON chat_message (conversation_id, admin_id, idempotency_key)
  WHERE admin_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS chat_message_admin_idx
  ON chat_message (world_id, sender_kind, admin_id, seq)
  WHERE admin_id IS NOT NULL;
