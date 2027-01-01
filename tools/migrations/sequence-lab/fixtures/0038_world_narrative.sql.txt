-- 0035_world_narrative.sql
--
-- Estado narrativo durable del mundo. El director determinista vive en
-- `@nemesis/narrative`; aquí se guarda el estado, el latido elegido y la
-- auditoría idempotente por ventana.
--
-- El mundo avanza sin jugadores: el worker programa un latido cada ventana y
-- publica `narrative.storylet` en el outbox existente. No se inserta en
-- `runtime_events` para no mezclar la cadena de hash del runtime.

CREATE TABLE IF NOT EXISTS world_narrative_state (
  world_id         text        NOT NULL,
  turn             integer     NOT NULL DEFAULT 0 CHECK (turn >= 0),
  tension          numeric(5, 4) NOT NULL DEFAULT 0.1
    CHECK (tension >= 0 AND tension <= 1),
  state            jsonb       NOT NULL,
  content_version  text        NOT NULL CHECK (length(content_version) BETWEEN 1 AND 64),
  policy_version   text        NOT NULL CHECK (length(policy_version) BETWEEN 1 AND 64),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id)
);

CREATE TABLE IF NOT EXISTS world_storylet_log (
  world_id        text        NOT NULL,
  beat_key        text        NOT NULL CHECK (length(beat_key) BETWEEN 1 AND 160),
  turn            integer     NOT NULL CHECK (turn >= 1),
  storylet_id     text        NOT NULL CHECK (length(storylet_id) BETWEEN 1 AND 128),
  title           text        NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
  summary         text        NOT NULL CHECK (length(summary) BETWEEN 1 AND 600),
  place_id        text        NOT NULL CHECK (length(place_id) BETWEEN 1 AND 128),
  actor_ids       jsonb       NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(actor_ids) = 'array'),
  tags            jsonb       NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(tags) = 'array'),
  tension_before  numeric(5, 4) NOT NULL CHECK (tension_before >= 0 AND tension_before <= 1),
  tension_after   numeric(5, 4) NOT NULL CHECK (tension_after >= 0 AND tension_after <= 1),
  reason          text        NOT NULL CHECK (length(reason) BETWEEN 1 AND 400),
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, beat_key),
  UNIQUE (world_id, turn)
);

CREATE INDEX IF NOT EXISTS world_storylet_log_recent_idx
  ON world_storylet_log (world_id, occurred_at DESC);
