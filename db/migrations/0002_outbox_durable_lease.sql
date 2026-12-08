-- 0002_outbox_durable_lease.sql
-- Concesión temporal (lease) durable para el outbox (doc 62 §4; diseño en
-- docs/planning/OUTBOX_DURABLE_LEASE_DESIGN.md).
--
-- Aditiva y expand-only: no modifica 0001 ni elimina ni reinterpreta columnas
-- existentes. Las filas ya presentes quedan reclamables de inmediato
-- (`next_attempt_ms = 0`), sin dueño (`lease_*` NULL) y con `max_attempts = 10`.
--
-- Invariantes que impone el esquema:
--   * Una fila tiene concesión completa (dueño + token + vencimiento) o no
--     tiene ninguna; nunca una combinación parcial.
--   * Un mensaje no puede estar publicado y en dead-letter a la vez.
--   * `max_attempts >= 1` y `next_attempt_ms >= 0`.
--
-- El token de fencing es único por reclamación: `lease_owner` por sí solo no
-- basta, porque un proceso antiguo que reutilice el mismo owner no debe poder
-- confirmar ni liberar una reclamación nueva.
--
-- Sin BEGIN/COMMIT: la transacción y el registro del checksum los controla
-- `runMigrations()`.

ALTER TABLE runtime_outbox
  ADD COLUMN IF NOT EXISTS lease_owner         text,
  ADD COLUMN IF NOT EXISTS lease_token         text,
  ADD COLUMN IF NOT EXISTS lease_until_ms      bigint,
  ADD COLUMN IF NOT EXISTS next_attempt_ms     bigint  NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_attempts        integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS last_error          text,
  ADD COLUMN IF NOT EXISTS dead_lettered_at_ms bigint;

-- Coherencia de la concesión: presente por completo o ausente por completo.
ALTER TABLE runtime_outbox DROP CONSTRAINT IF EXISTS runtime_outbox_lease_coherence_chk;
ALTER TABLE runtime_outbox ADD CONSTRAINT runtime_outbox_lease_coherence_chk
  CHECK (
    (lease_owner IS NULL AND lease_token IS NULL AND lease_until_ms IS NULL)
    OR (lease_owner IS NOT NULL AND lease_token IS NOT NULL AND lease_until_ms IS NOT NULL)
  );

ALTER TABLE runtime_outbox DROP CONSTRAINT IF EXISTS runtime_outbox_lease_bounds_chk;
ALTER TABLE runtime_outbox ADD CONSTRAINT runtime_outbox_lease_bounds_chk
  CHECK (next_attempt_ms >= 0 AND max_attempts >= 1);

ALTER TABLE runtime_outbox DROP CONSTRAINT IF EXISTS runtime_outbox_terminal_chk;
ALTER TABLE runtime_outbox ADD CONSTRAINT runtime_outbox_terminal_chk
  CHECK (published_at_ms IS NULL OR dead_lettered_at_ms IS NULL);

-- Reclamo: pendientes no terminales ordenados por disponibilidad y antigüedad.
CREATE INDEX IF NOT EXISTS runtime_outbox_claim_idx
  ON runtime_outbox (world_id, next_attempt_ms, created_at_ms, id)
  WHERE published_at_ms IS NULL AND dead_lettered_at_ms IS NULL;

-- Inspección de dead-letter: mensajes agotados que ya no se reclaman.
CREATE INDEX IF NOT EXISTS runtime_outbox_dead_idx
  ON runtime_outbox (world_id, dead_lettered_at_ms)
  WHERE dead_lettered_at_ms IS NOT NULL;
