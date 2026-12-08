-- 0006_ledger_integrity.sql
-- Endurecimiento del libro contable en PostgreSQL (P0-01 / P1-02).
--
-- Invariantes que ahora protege la base, no solo TypeScript:
--   1. Un diario confirmado y sus asientos son inmutables (UPDATE/DELETE fallan).
--   2. Un diario requiere >= 2 líneas y una sola moneda.
--   3. La suma por moneda es cero y la moneda del asiento coincide con la cuenta.
--   4. El saldo proyectado de cada cuenta coincide con la suma de sus asientos.
--   5. No se pueden añadir asientos a un diario ya sellado.
--   6. La idempotencia de diarios incluye al actor: dos actores pueden usar la
--      misma clave sin colisionar (P1-02).
--
-- Las correcciones se hacen con un diario compensatorio nuevo, nunca editando
-- el histórico. Los triggers son diferidos: evalúan al COMMIT, cuando todas las
-- líneas del diario ya existen.


-- Marca atómica de bootstrap completado. Se inserta al final de la misma
-- transacción que crea instituciones, cuentas y diarios iniciales: si algo
-- falla, el rollback elimina también la marca.
CREATE TABLE IF NOT EXISTS economy_world_bootstrap (
  world_id     text        PRIMARY KEY CHECK (length(world_id) BETWEEN 1 AND 64),
  rule_set     text        NOT NULL,
  rule_version integer     NOT NULL CHECK (rule_version >= 1),
  checksum     text        NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE economy_journal
  ADD COLUMN IF NOT EXISTS sealed boolean NOT NULL DEFAULT false;

-- La unicidad anterior era (world_id, idempotency_key), lo que hacía colisionar
-- a dos actores distintos con la misma clave. Se sustituye por actor + clave.
DO $$
DECLARE
  v_constraint record;
BEGIN
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'economy_journal'::regclass
      AND contype = 'u'
  LOOP
    EXECUTE format('ALTER TABLE economy_journal DROP CONSTRAINT %I', v_constraint.conname);
  END LOOP;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS economy_journal_actor_idempotency_uidx
  ON economy_journal (world_id, actor_id, idempotency_key);

-- ---------------------------------------------------------------------------
-- Inmutabilidad
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION economy_reject_ledger_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ledger inmutable: % no permitido en %', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION economy_journal_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ledger inmutable: no se puede eliminar el diario %', OLD.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  -- La única actualización permitida es el sellado diferido del propio trigger.
  IF OLD.sealed = false
     AND NEW.sealed = true
     AND (to_jsonb(OLD) - 'sealed') = (to_jsonb(NEW) - 'sealed') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'ledger inmutable: no se puede modificar el diario %', OLD.id
    USING ERRCODE = 'integrity_constraint_violation';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS economy_journal_immutable ON economy_journal;
CREATE TRIGGER economy_journal_immutable
  BEFORE UPDATE OR DELETE ON economy_journal
  FOR EACH ROW
  EXECUTE FUNCTION economy_journal_guard();

DROP TRIGGER IF EXISTS economy_posting_immutable ON economy_posting;
CREATE TRIGGER economy_posting_immutable
  BEFORE UPDATE OR DELETE ON economy_posting
  FOR EACH ROW
  EXECUTE FUNCTION economy_reject_ledger_mutation();

-- Un diario sellado no admite líneas nuevas.
CREATE OR REPLACE FUNCTION economy_posting_before_insert() RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM economy_journal
    WHERE world_id = NEW.world_id AND id = NEW.journal_id AND sealed
  ) THEN
    RAISE EXCEPTION 'ledger inmutable: el diario % ya está sellado', NEW.journal_id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS economy_posting_before_insert ON economy_posting;
CREATE TRIGGER economy_posting_before_insert
  BEFORE INSERT ON economy_posting
  FOR EACH ROW
  EXECUTE FUNCTION economy_posting_before_insert();

-- ---------------------------------------------------------------------------
-- Integridad del diario
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION economy_journal_require_complete() RETURNS trigger AS $$
DECLARE
  v_lines integer;
  v_currencies integer;
  v_unbalanced integer;
BEGIN
  SELECT count(*), count(DISTINCT currency)
    INTO v_lines, v_currencies
  FROM economy_posting
  WHERE world_id = NEW.world_id AND journal_id = NEW.id;

  IF v_lines < 2 THEN
    RAISE EXCEPTION 'diario % requiere al menos 2 líneas (tiene %)', NEW.id, v_lines
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF v_currencies <> 1 THEN
    RAISE EXCEPTION 'diario % mezcla monedas (% distintas)', NEW.id, v_currencies
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  SELECT count(*) INTO v_unbalanced
  FROM (
    SELECT currency, sum(amount_minor) AS total
    FROM economy_posting
    WHERE world_id = NEW.world_id AND journal_id = NEW.id
    GROUP BY currency
  ) totals
  WHERE totals.total <> 0;

  IF v_unbalanced > 0 THEN
    RAISE EXCEPTION 'diario % no cuadrado por moneda', NEW.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;

  UPDATE economy_journal
     SET sealed = true
   WHERE world_id = NEW.world_id AND id = NEW.id AND sealed = false;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS economy_journal_complete ON economy_journal;
CREATE CONSTRAINT TRIGGER economy_journal_complete
  AFTER INSERT ON economy_journal
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION economy_journal_require_complete();

-- ---------------------------------------------------------------------------
-- Saldos y metadatos de cuentas
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION economy_account_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ledger inmutable: no se puede eliminar la cuenta %', OLD.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.world_id <> OLD.world_id
     OR NEW.id <> OLD.id
     OR NEW.book_code <> OLD.book_code
     OR NEW.code <> OLD.code
     OR NEW.kind <> OLD.kind
     OR NEW.owner_kind <> OLD.owner_kind
     OR NEW.owner_id <> OLD.owner_id
     OR NEW.currency <> OLD.currency
     OR NEW.allow_negative <> OLD.allow_negative THEN
    RAISE EXCEPTION 'ledger inmutable: metadatos de la cuenta % no se pueden cambiar', OLD.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS economy_account_guard ON economy_account;
CREATE TRIGGER economy_account_guard
  BEFORE UPDATE OR DELETE ON economy_account
  FOR EACH ROW
  EXECUTE FUNCTION economy_account_guard();

CREATE OR REPLACE FUNCTION economy_account_balance_must_match() RETURNS trigger AS $$
DECLARE
  v_balance bigint;
  v_sum bigint;
BEGIN
  -- En un trigger diferido, NEW conserva la versión de la fila en el momento
  -- del evento. Hay que leer la fila actual para ver el saldo final.
  SELECT balance_minor INTO v_balance
  FROM economy_account
  WHERE world_id = NEW.world_id AND id = NEW.id;

  SELECT COALESCE(sum(amount_minor), 0)
    INTO v_sum
  FROM economy_posting
  WHERE world_id = NEW.world_id AND account_id = NEW.id;

  IF v_balance <> v_sum THEN
    RAISE EXCEPTION 'saldo de la cuenta % no concilia: % <> % (suma de asientos)',
      NEW.id, v_balance, v_sum
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS economy_account_reconciled ON economy_account;
CREATE CONSTRAINT TRIGGER economy_account_reconciled
  AFTER INSERT OR UPDATE ON economy_account
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION economy_account_balance_must_match();

-- Cada asiento debe quedar reflejado en el saldo proyectado de su cuenta. El
-- trigger es diferido y comprueba la fila actual al COMMIT, después de que la
-- aplicación haya aplicado el delta. Un INSERT directo sin actualizar el saldo
-- queda rechazado.
CREATE OR REPLACE FUNCTION economy_posting_reconcile_account() RETURNS trigger AS $$
DECLARE
  v_balance bigint;
  v_sum bigint;
BEGIN
  SELECT balance_minor INTO v_balance
  FROM economy_account
  WHERE world_id = NEW.world_id AND id = NEW.account_id;

  SELECT COALESCE(sum(amount_minor), 0)
    INTO v_sum
  FROM economy_posting
  WHERE world_id = NEW.world_id AND account_id = NEW.account_id;

  IF v_balance <> v_sum THEN
    RAISE EXCEPTION 'el asiento de la cuenta % no está reflejado en su saldo: % <> %',
      NEW.account_id, v_balance, v_sum
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS economy_posting_reconciled ON economy_posting;
CREATE CONSTRAINT TRIGGER economy_posting_reconciled
  AFTER INSERT ON economy_posting
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION economy_posting_reconcile_account();
