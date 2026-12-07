-- 0005_economy_core.sql
-- Núcleo económico: instituciones, plan de cuentas, diario de doble partida,
-- idempotencia de operaciones, reglas versionadas (TEST_ONLY), CADECA,
-- mercado estatal, Revolico con escrow, transmisiones de vivienda con
-- impuesto exactamente una vez, ajustes administrativos con motivo
-- obligatorio, períodos fiscales, observaciones de mercado y vista de
-- conciliación.
--
-- Decisiones (NC-090..095):
-- - CADECA es NEM→CUP-R unidireccional; no existe ruta hacia CUP.
-- - Ledger de doble partida con importes con signo; los saldos son una
--   proyección (vistas), nunca una columna editable. La suma de saldos por
--   divisa es 0 por construcción (trigger diferido de cuadre).
-- - La reposición estatal se paga al sector exterior (institución
--   EXTERIOR): sin grifo infinito de dinero (NC-095).
-- - El impuesto de transmisión de vivienda se cobra exactamente una vez
--   por transmisión exitosa (NC-094).
--
-- Sin BEGIN/COMMIT: la transacción la controla `runMigrations()`.

-- ============================================================================
-- Instituciones
-- ============================================================================

CREATE TABLE IF NOT EXISTS economy_institution (
  institution_id  uuid        PRIMARY KEY,
  kind            text        NOT NULL CHECK (kind IN ('BCN', 'NEMESIS_BANK', 'TESORERIA', 'EXTERIOR')),
  name            text        NOT NULL CHECK (length(name) BETWEEN 3 AND 64),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT economy_institution_kind_key UNIQUE (kind)
);

-- ============================================================================
-- Plan de cuentas: una cuenta por (institución, actor, divisa)
-- ============================================================================

CREATE TABLE IF NOT EXISTS economy_account (
  account_id      uuid        PRIMARY KEY,
  institution_id  uuid        NOT NULL REFERENCES economy_institution (institution_id),
  -- Actor propietario: 'player:<uuid>', 'institution:<kind>', 'escrow:<...>'
  actor_ref       text        NOT NULL CHECK (actor_ref ~ '^[a-z]+:[a-zA-Z0-9._-]{1,80}$'),
  currency        text        NOT NULL CHECK (currency IN ('CUP', 'NEM', 'CUP-R')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT economy_account_unique UNIQUE (institution_id, actor_ref, currency)
);

CREATE INDEX IF NOT EXISTS economy_account_actor_idx ON economy_account (actor_ref);

-- ============================================================================
-- Diario: asientos y líneas con importes con signo
-- ============================================================================

CREATE TABLE IF NOT EXISTS economy_journal_entry (
  entry_id         uuid        PRIMARY KEY,
  currency         text        NOT NULL CHECK (currency IN ('CUP', 'NEM', 'CUP-R')),
  reason           text        NOT NULL CHECK (length(reason) BETWEEN 3 AND 64),
  -- Operación de negocio que originó el asiento (trazabilidad).
  operation_key    text,
  metadata         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS economy_journal_line (
  line_id   bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entry_id  uuid        NOT NULL REFERENCES economy_journal_entry (entry_id) ON DELETE CASCADE,
  account_id uuid       NOT NULL REFERENCES economy_account (account_id),
  -- Positivo = débito, negativo = crédito. Nunca cero: toda línea mueve saldo.
  amount    bigint      NOT NULL CHECK (amount <> 0),
  CONSTRAINT economy_journal_line_unique UNIQUE (entry_id, account_id)
);

CREATE INDEX IF NOT EXISTS economy_journal_line_entry_idx ON economy_journal_line (entry_id);
CREATE INDEX IF NOT EXISTS economy_journal_line_account_idx ON economy_journal_line (account_id);
CREATE INDEX IF NOT EXISTS economy_journal_entry_operation_idx ON economy_journal_entry (operation_key);

-- Trigger diferido de cuadre: al confirmar, cada asiento suma exactamente 0.
-- Por inducción, la suma de saldos de todas las cuentas por divisa es 0.
CREATE OR REPLACE FUNCTION economy_assert_entry_balanced() RETURNS trigger AS $$
DECLARE
  total bigint;
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO total
  FROM economy_journal_line
  WHERE entry_id = COALESCE(NEW.entry_id, OLD.entry_id);
  IF total <> 0 THEN
    RAISE EXCEPTION 'asiento % descuadrado: la suma de líneas es %, debe ser 0',
      COALESCE(NEW.entry_id, OLD.entry_id), total;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS economy_entry_balance_guard ON economy_journal_line;

CREATE CONSTRAINT TRIGGER economy_entry_balance_guard
  AFTER INSERT OR UPDATE OR DELETE ON economy_journal_line
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION economy_assert_entry_balanced();

-- ============================================================================
-- Idempotencia de operaciones con recibo reproducible
-- ============================================================================

CREATE TABLE IF NOT EXISTS economy_operation (
  -- Clave estable: actor + acción + cabecera Idempotency-Key del cliente.
  operation_key   text        PRIMARY KEY CHECK (length(operation_key) BETWEEN 8 AND 200),
  -- Hash del contenido de la petición: misma clave + mismo contenido =
  -- mismo recibo; mismo contenido distinto = 409 en la API.
  payload_hash    text        NOT NULL CHECK (length(payload_hash) = 64),
  receipt         jsonb       NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- Reglas económicas versionadas
-- ============================================================================

CREATE TABLE IF NOT EXISTS economy_rule (
  version      text        PRIMARY KEY CHECK (version ~ '^[a-z0-9-]{3,32}$'),
  -- TEST_ONLY: ninguna cifra llega a producción sin el proceso del doc 44.
  status       text        NOT NULL CHECK (status IN ('TEST_ONLY', 'ACTIVE', 'RETIRED')),
  definition   jsonb       NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  retired_at   timestamptz
);

-- ============================================================================
-- CADECA: cotización con TTL y conversión NEM→CUP-R única
-- ============================================================================

CREATE TABLE IF NOT EXISTS cadeca_rate (
  rate_id               uuid        PRIMARY KEY,
  minor_cupr_per_nem    bigint      NOT NULL CHECK (minor_cupr_per_nem > 0),
  spread_minor          bigint      NOT NULL CHECK (spread_minor >= 0),
  band_min_minor        bigint      NOT NULL CHECK (band_min_minor > 0),
  band_max_minor        bigint      NOT NULL CHECK (band_max_minor >= band_min_minor),
  created_at            timestamptz NOT NULL DEFAULT now(),
  superseded_at         timestamptz
);

CREATE INDEX IF NOT EXISTS cadeca_rate_active_idx ON cadeca_rate (created_at DESC) WHERE superseded_at IS NULL;

CREATE TABLE IF NOT EXISTS cadeca_conversion (
  conversion_id    uuid        PRIMARY KEY,
  actor_ref        text        NOT NULL,
  quote_id         uuid        NOT NULL UNIQUE,
  nem_amount       bigint      NOT NULL CHECK (nem_amount > 0),
  minor_cupr_per_nem bigint    NOT NULL CHECK (minor_cupr_per_nem > 0),
  cupr_received    bigint      NOT NULL CHECK (cupr_received >= 0),
  entry_id         uuid        NOT NULL REFERENCES economy_journal_entry (entry_id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cadeca_conversion_unique_quote UNIQUE (quote_id)
);

CREATE INDEX IF NOT EXISTS cadeca_conversion_actor_idx ON cadeca_conversion (actor_ref, created_at);

-- ============================================================================
-- Mercado estatal: convocatorias con precio fijo y cantidad acotada
-- ============================================================================

CREATE TABLE IF NOT EXISTS state_market_listing (
  listing_id                 uuid        PRIMARY KEY,
  item_ref                   text        NOT NULL CHECK (item_ref ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  price_minor_cup             bigint      NOT NULL CHECK (price_minor_cup > 0),
  stock                      integer     NOT NULL CHECK (stock >= 0),
  target_stock               integer     NOT NULL CHECK (target_stock >= 0),
  max_per_purchase           integer     NOT NULL CHECK (max_per_purchase > 0),
  -- Coste que la tesorería paga al sector exterior por unidad repuesta.
  exterior_cost_minor_per_unit bigint    NOT NULL CHECK (exterior_cost_minor_per_unit > 0),
  active                     boolean     NOT NULL DEFAULT true,
  created_at                 timestamptz NOT NULL DEFAULT now(),
  updated_at                 timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS state_market_sale (
  sale_id         uuid        PRIMARY KEY,
  listing_id      uuid        NOT NULL REFERENCES state_market_listing (listing_id),
  actor_ref       text        NOT NULL,
  units           integer     NOT NULL CHECK (units > 0),
  total_minor_cup bigint      NOT NULL CHECK (total_minor_cup > 0),
  entry_id        uuid        NOT NULL REFERENCES economy_journal_entry (entry_id),
  -- Deferrable: la fila de negocio se inserta antes que su recibo
  -- idempotente dentro de la misma transacción (runIdempotent).
  operation_key   text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT state_market_sale_operation_fkey FOREIGN KEY (operation_key)
    REFERENCES economy_operation (operation_key) DEFERRABLE INITIALLY DEFERRED
);

-- ============================================================================
-- Revolico: clasificados con escrow de unidades
-- ============================================================================

CREATE TABLE IF NOT EXISTS revolico_listing (
  listing_id       uuid        PRIMARY KEY,
  seller_actor     text        NOT NULL,
  item_ref         text        NOT NULL CHECK (item_ref ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  price_minor_cup  bigint      NOT NULL CHECK (price_minor_cup > 0),
  units            integer     NOT NULL CHECK (units > 0),
  units_in_escrow  integer     NOT NULL DEFAULT 0 CHECK (units_in_escrow >= 0 AND units_in_escrow <= units),
  active           boolean     NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS revolico_listing_seller_idx ON revolico_listing (seller_actor) WHERE active;
CREATE INDEX IF NOT EXISTS revolico_listing_item_idx ON revolico_listing (item_ref, active);

CREATE TABLE IF NOT EXISTS revolico_purchase (
  purchase_id        uuid        PRIMARY KEY,
  listing_id         uuid        NOT NULL REFERENCES revolico_listing (listing_id),
  buyer_actor        text        NOT NULL,
  units              integer     NOT NULL CHECK (units > 0),
  total_minor_cup    bigint      NOT NULL CHECK (total_minor_cup > 0),
  -- El CUP del comprador queda en escrow hasta la entrega.
  escrow_entry_id    uuid        NOT NULL REFERENCES economy_journal_entry (entry_id),
  delivery_entry_id  uuid        REFERENCES economy_journal_entry (entry_id),
  operation_key      text        NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT revolico_purchase_operation_fkey FOREIGN KEY (operation_key)
    REFERENCES economy_operation (operation_key) DEFERRABLE INITIALLY DEFERRED
);

-- ============================================================================
-- Transmisiones de vivienda: impuesto exactamente una vez
-- ============================================================================

CREATE TABLE IF NOT EXISTS housing_transfer (
  transfer_id        uuid        PRIMARY KEY,
  -- Opaco hasta que exista el módulo de propiedades (doc 84, limitaciones).
  property_ref       text        NOT NULL CHECK (length(property_ref) BETWEEN 4 AND 80),
  seller_actor       text        NOT NULL,
  buyer_actor        text        NOT NULL CHECK (buyer_actor <> seller_actor),
  value_minor_cup    bigint      NOT NULL CHECK (value_minor_cup > 0),
  tax_basis_points   integer     NOT NULL CHECK (tax_basis_points >= 0),
  tax_minor_cup      bigint      NOT NULL CHECK (tax_minor_cup >= 0),
  -- Dos asientos distintos e inmutables: el impuesto y la transmisión neta.
  tax_entry_id       uuid        NOT NULL UNIQUE REFERENCES economy_journal_entry (entry_id),
  transfer_entry_id  uuid        NOT NULL UNIQUE REFERENCES economy_journal_entry (entry_id),
  operation_key      text        NOT NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT housing_transfer_operation_fkey FOREIGN KEY (operation_key)
    REFERENCES economy_operation (operation_key) DEFERRABLE INITIALLY DEFERRED,
  -- El impuesto se cobra exactamente una vez por transmisión del inmueble.
  CONSTRAINT housing_transfer_tax_once UNIQUE (property_ref, transfer_entry_id)
);

CREATE INDEX IF NOT EXISTS housing_transfer_property_idx ON housing_transfer (property_ref, created_at DESC);

-- ============================================================================
-- Ajustes administrativos con motivo obligatorio (traza anti-abuso)
-- ============================================================================

CREATE TABLE IF NOT EXISTS admin_adjustment (
  adjustment_id   uuid        PRIMARY KEY,
  -- Deny-by-default: sin motivo no hay asiento, y el motivo se audita.
  motive           text        NOT NULL CHECK (length(motive) BETWEEN 8 AND 240),
  actor_ref        text        NOT NULL,
  currency         text        NOT NULL CHECK (currency IN ('CUP', 'NEM', 'CUP-R')),
  amount_minor     bigint      NOT NULL CHECK (amount_minor <> 0),
  entry_id         uuid        NOT NULL UNIQUE REFERENCES economy_journal_entry (entry_id),
  operation_key    text        NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_adjustment_operation_fkey FOREIGN KEY (operation_key)
    REFERENCES economy_operation (operation_key) DEFERRABLE INITIALLY DEFERRED
);

-- ============================================================================
-- Períodos fiscales y observaciones de mercado
-- ============================================================================

CREATE TABLE IF NOT EXISTS fiscal_period (
  period_id   text        PRIMARY KEY CHECK (period_id ~ '^[0-9]{4}-[0-9]{2}$'),
  state       text        NOT NULL DEFAULT 'OPEN' CHECK (state IN ('OPEN', 'CLOSED')),
  opened_at   timestamptz NOT NULL DEFAULT now(),
  closed_at   timestamptz,
  CONSTRAINT fiscal_period_closed_only_with_ts CHECK (state <> 'CLOSED' OR closed_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS market_observation (
  observation_id            uuid        PRIMARY KEY,
  item_ref                  text        NOT NULL,
  reference_price_minor_cup bigint      NOT NULL CHECK (reference_price_minor_cup > 0),
  observed_at               timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS market_observation_item_idx ON market_observation (item_ref, observed_at DESC);

-- ============================================================================
-- Saldos como proyección + vista de conciliación
-- ============================================================================

CREATE OR REPLACE VIEW economy_account_balance AS
SELECT
  a.account_id,
  a.institution_id,
  a.actor_ref,
  a.currency,
  COALESCE(SUM(l.amount), 0) AS balance_minor
FROM economy_account a
LEFT JOIN economy_journal_line l ON l.account_id = a.account_id
GROUP BY a.account_id, a.institution_id, a.actor_ref, a.currency;

-- Conciliación: por divisa, la suma de saldos debe ser 0. `balanced` es
-- false si algún asiento descuadró (imposible por trigger, pero la vista
-- se consulta igualmente: defensa en profundidad que el laboratorio
-- economy-core verifica tras cada tanda).
CREATE OR REPLACE VIEW economy_reconciliation AS
SELECT
  b.currency,
  SUM(b.balance_minor) AS total_minor,
  COUNT(*) AS accounts,
  SUM(b.balance_minor) = 0 AS balanced
FROM economy_account_balance b
GROUP BY b.currency;
