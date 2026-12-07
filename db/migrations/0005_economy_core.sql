-- 0005_economy_core.sql
-- Núcleo económico de NÉMESIS CUBA: instituciones, libros, plan de cuentas,
-- libro mayor de doble partida, CADECA (NEM→CUP-R), mercado estatal, Revolico
-- con escrow, impuesto de transmisión inmobiliaria, ajustes administrativos
-- y períodos de Tesorería.
--
-- Modelo contable (docs 25/56; plan B de PHASE2_IDENTITY_AND_LEDGER_PLAN):
--   * Doble partida con importes con signo: la suma de los asientos de un
--     diario debe ser 0 por moneda. Los saldos son proyección de los asientos;
--     ninguna operación edita saldos directamente.
--   * `allow_negative` solo para cuentas de emisión/liquidación. Las carteras
--     de jugadores, empresas, Tesorería y mercado estatal nunca quedan
--     negativas: la operación se rechaza.
--   * El plan de cuentas y las cuentas de sistema (SYSTEM_CUP_ISSUER, etc.)
--     siguen la propuesta B.3 del plan de ledger; la segregación provincial
--     (PR #8) se añadirá como dato en `territory_code`, sin reescribir el
--     modelo: hoy existe un único ámbito `national`.
--
-- Monedas: CUP (economía general), NEM (premium, sin P2P), CUP-R (catálogo
-- restringido, sin P2P y sin conversión inversa a CUP/NEM). Los importes son
-- enteros en unidades menores (`*_minor`), nunca coma flotante.
--
-- Inventario: la economía registra existencias por producto. La reserva de un
-- anuncio de Revolico se materializa como existencias del propio anuncio
-- (owner_kind='listing'), que solo se liberan comprando o cancelando.
--
-- Sin BEGIN/COMMIT: la transacción y el registro del checksum los controla
-- `runMigrations()`.

CREATE TABLE IF NOT EXISTS economy_institution (
  world_id       text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  code           text        NOT NULL CHECK (code IN ('BCN', 'NEMESIS_BANK', 'TREASURY')),
  institution_type text      NOT NULL CHECK (institution_type IN ('central_bank', 'commercial_bank', 'national_treasury')),
  territory_code text        NOT NULL DEFAULT 'national' CHECK (length(territory_code) BETWEEN 1 AND 32),
  display_name   text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, code),
  UNIQUE (world_id, institution_type, territory_code)
);

CREATE TABLE IF NOT EXISTS economy_ledger_book (
  world_id        text        NOT NULL,
  book_code       text        NOT NULL CHECK (length(book_code) BETWEEN 1 AND 32),
  institution_code text       NOT NULL,
  currency        text        NOT NULL CHECK (currency IN ('CUP', 'NEM', 'CUP-R')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, book_code),
  UNIQUE (world_id, institution_code, currency),
  UNIQUE (world_id, book_code, currency),
  FOREIGN KEY (world_id, institution_code)
    REFERENCES economy_institution (world_id, code) ON DELETE RESTRICT
);

-- Plan de cuentas. `code` es único por libro; el `id` es la clave interna.
-- `balance_minor` es proyección: la autoridad son los asientos. La vista
-- `economy_ledger_reconciliation` comprueba la igualdad.
CREATE TABLE IF NOT EXISTS economy_account (
  world_id      text        NOT NULL,
  id            uuid        NOT NULL,
  book_code     text        NOT NULL,
  code          text        NOT NULL CHECK (code ~ '^[A-Z0-9_]{3,64}$'),
  kind          text        NOT NULL CHECK (kind IN (
                  'wallet', 'issuance', 'institution', 'clearing', 'escrow', 'system', 'external')),
  owner_kind    text        NOT NULL CHECK (owner_kind IN (
                  'character', 'firm', 'state', 'bank', 'central_bank', 'treasury', 'system', 'market')),
  owner_id      text        NOT NULL,
  currency      text        NOT NULL CHECK (currency IN ('CUP', 'NEM', 'CUP-R')),
  balance_minor bigint      NOT NULL DEFAULT 0,
  allow_negative boolean    NOT NULL DEFAULT false,
  version       bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, id),
  UNIQUE (world_id, id, currency),
  FOREIGN KEY (world_id, book_code, currency)
    REFERENCES economy_ledger_book (world_id, book_code, currency) ON DELETE RESTRICT,
  CHECK (kind <> 'issuance' OR allow_negative),
  CHECK (balance_minor >= 0 OR allow_negative)
);

-- Códigos únicos por libro para cuentas de sistema; las carteras de personaje
-- se identifican por titular (cada personaje tiene su propia WALLET_CUP).
CREATE UNIQUE INDEX IF NOT EXISTS economy_account_code_idx
  ON economy_account (world_id, book_code, code)
  WHERE owner_kind <> 'character';

CREATE UNIQUE INDEX IF NOT EXISTS economy_account_wallet_owner_idx
  ON economy_account (world_id, book_code, owner_kind, owner_id, currency)
  WHERE kind = 'wallet';

CREATE INDEX IF NOT EXISTS economy_account_owner_idx
  ON economy_account (world_id, owner_kind, owner_id, currency);

-- Diarios. Un diario es una operación contable completa: motivo tipado,
-- regla aplicada, actor y clave de idempotencia.
CREATE TABLE IF NOT EXISTS economy_journal (
  world_id        text        NOT NULL,
  id              uuid        NOT NULL,
  idempotency_key text        NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 128),
  operation       text        NOT NULL CHECK (length(operation) BETWEEN 3 AND 64),
  rule_set        text        NOT NULL CHECK (length(rule_set) BETWEEN 1 AND 32),
  actor_id        text        NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 128),
  memo            text        NOT NULL DEFAULT '',
  status          text        NOT NULL DEFAULT 'committed' CHECK (status = 'committed'),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, id),
  UNIQUE (world_id, idempotency_key)
);

-- Asientos (líneas del diario). Importe con signo; positivo = abona al saldo
-- de la cuenta. Un diario debe sumar 0 por moneda (trigger diferido).
CREATE TABLE IF NOT EXISTS economy_posting (
  world_id     text        NOT NULL,
  journal_id   uuid        NOT NULL,
  line_no      integer     NOT NULL CHECK (line_no >= 1),
  account_id   uuid        NOT NULL,
  currency     text        NOT NULL CHECK (currency IN ('CUP', 'NEM', 'CUP-R')),
  amount_minor bigint      NOT NULL CHECK (amount_minor <> 0),
  memo         text        NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, journal_id, line_no),
  FOREIGN KEY (world_id, journal_id) REFERENCES economy_journal (world_id, id) ON DELETE CASCADE,
  FOREIGN KEY (world_id, account_id, currency)
    REFERENCES economy_account (world_id, id, currency) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS economy_posting_account_idx
  ON economy_posting (world_id, account_id, created_at);

-- Un diario cuadrado por moneda. La comprobación es una restricción diferida:
-- se evalúa al COMMIT, cuando todas las líneas del diario ya existen.
CREATE OR REPLACE FUNCTION economy_journal_must_balance() RETURNS trigger AS $$
DECLARE
  v_world text;
  v_journal uuid;
  v_bad integer;
BEGIN
  v_world := NEW.world_id;
  v_journal := NEW.journal_id;
  SELECT count(*) INTO v_bad
  FROM (
    SELECT currency, sum(amount_minor) AS total
    FROM economy_posting
    WHERE world_id = v_world AND journal_id = v_journal
    GROUP BY currency
  ) totals
  WHERE totals.total <> 0;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'diario % no cuadrado por moneda', v_journal;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS economy_posting_balanced ON economy_posting;
CREATE CONSTRAINT TRIGGER economy_posting_balanced
  AFTER INSERT ON economy_posting
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION economy_journal_must_balance();

-- Idempotencia de operaciones económicas expuestas por la API (espejo del
-- contrato del movimiento: misma clave + mismo contenido = misma respuesta;
-- misma clave con otro contenido = conflicto 409).
CREATE TABLE IF NOT EXISTS economy_operation (
  world_id        text        NOT NULL,
  actor_id        text        NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 128),
  idempotency_key text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  request_hash    char(64)    NOT NULL,
  result          jsonb       NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, actor_id, idempotency_key)
);

-- Reglas económicas versionadas (doc 44 §3). TEST_ONLY hasta aprobación.
CREATE TABLE IF NOT EXISTS economy_rule_set (
  rule_set      text        NOT NULL CHECK (length(rule_set) BETWEEN 1 AND 32),
  version       integer     NOT NULL CHECK (version >= 1),
  status        text        NOT NULL CHECK (status IN ('TEST_ONLY', 'APPROVED')),
  params        jsonb       NOT NULL,
  description   text        NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (rule_set, version)
);

-- CADECA: tasas vigentes y conversiones NEM→CUP-R. No existe ruta inversa.
CREATE TABLE IF NOT EXISTS economy_cadeca_rate (
  world_id        text        NOT NULL,
  rate_version    integer     NOT NULL CHECK (rate_version >= 1),
  rate_minor      bigint      NOT NULL CHECK (rate_minor > 0),
  spread_bp       integer     NOT NULL CHECK (spread_bp >= 0 AND spread_bp <= 10_000),
  band_bp         integer     NOT NULL CHECK (band_bp >= 0 AND band_bp <= 10_000),
  min_nem         bigint      NOT NULL CHECK (min_nem > 0),
  max_nem         bigint      NOT NULL CHECK (max_nem >= min_nem),
  daily_cap_nem   bigint      NOT NULL CHECK (daily_cap_nem >= max_nem),
  quote_ttl_ms    bigint      NOT NULL CHECK (quote_ttl_ms > 0),
  decided_by      text        NOT NULL CHECK (length(decided_by) BETWEEN 1 AND 64),
  status          text        NOT NULL CHECK (status IN ('active', 'retired')),
  effective_at    timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, rate_version)
);

CREATE TABLE IF NOT EXISTS economy_cadeca_conversion (
  world_id       text        NOT NULL,
  id             uuid        NOT NULL,
  account_id     uuid        NOT NULL,
  journal_id     uuid        NOT NULL,
  rate_version   integer     NOT NULL,
  nem_minor      bigint      NOT NULL CHECK (nem_minor > 0),
  gross_cupr_minor bigint    NOT NULL CHECK (gross_cupr_minor > 0),
  fee_cupr_minor  bigint      NOT NULL CHECK (fee_cupr_minor >= 0),
  net_cupr_minor bigint      NOT NULL CHECK (net_cupr_minor > 0),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, id),
  UNIQUE (world_id, journal_id),
  FOREIGN KEY (world_id, journal_id) REFERENCES economy_journal (world_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, account_id) REFERENCES economy_account (world_id, id) ON DELETE RESTRICT
);

-- Mercado estatal: productos administrados con existencias reales.
CREATE TABLE IF NOT EXISTS economy_state_product (
  world_id        text        NOT NULL,
  product_id      text        NOT NULL CHECK (product_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  display_name    text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  category        text        NOT NULL CHECK (length(category) BETWEEN 1 AND 32),
  unit            text        NOT NULL CHECK (length(unit) BETWEEN 1 AND 16),
  price_minor     bigint      NOT NULL CHECK (price_minor > 0),
  stock_units     bigint      NOT NULL CHECK (stock_units >= 0),
  restock_units   bigint      NOT NULL CHECK (restock_units >= 0),
  max_per_buyer   integer     NOT NULL CHECK (max_per_buyer >= 1),
  active          boolean     NOT NULL DEFAULT true,
  version         bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, product_id),
  CHECK (price_minor >= 0)
);

CREATE TABLE IF NOT EXISTS economy_state_purchase (
  world_id        text        NOT NULL,
  id              uuid        NOT NULL,
  journal_id      uuid        NOT NULL,
  character_id    text        NOT NULL CHECK (length(character_id) BETWEEN 1 AND 128),
  product_id      text        NOT NULL,
  units           bigint      NOT NULL CHECK (units >= 1),
  unit_price_minor bigint     NOT NULL CHECK (unit_price_minor > 0),
  tax_minor       bigint     NOT NULL CHECK (tax_minor >= 0),
  total_minor     bigint      NOT NULL CHECK (total_minor > 0),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, id),
  UNIQUE (world_id, journal_id),
  FOREIGN KEY (world_id, journal_id) REFERENCES economy_journal (world_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, product_id) REFERENCES economy_state_product (world_id, product_id) ON DELETE RESTRICT
);

-- Inventarios por producto. El escrow de Revolico es existencia del anuncio.
CREATE TABLE IF NOT EXISTS economy_inventory (
  world_id   text        NOT NULL,
  owner_kind text        NOT NULL CHECK (owner_kind IN ('character', 'firm', 'listing', 'state')),
  owner_id   text        NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 128),
  product_id text        NOT NULL,
  units      bigint      NOT NULL DEFAULT 0 CHECK (units >= 0),
  version    bigint      NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, owner_kind, owner_id, product_id)
);

CREATE INDEX IF NOT EXISTS economy_inventory_product_idx
  ON economy_inventory (world_id, product_id);

-- Revolico: anuncios P2P con reserva y escrow contable.
CREATE TABLE IF NOT EXISTS economy_revolico_listing (
  world_id         text        NOT NULL,
  id               uuid        NOT NULL,
  seller_id        text        NOT NULL CHECK (length(seller_id) BETWEEN 1 AND 128),
  product_id       text        NOT NULL,
  units            bigint      NOT NULL CHECK (units >= 0),
  unit_price_minor bigint      NOT NULL CHECK (unit_price_minor > 0),
  reference_price_minor bigint NOT NULL CHECK (reference_price_minor > 0),
  status           text        NOT NULL CHECK (status IN ('active', 'sold', 'cancelled')),
  CHECK (status <> 'active' OR units >= 1),
  buyer_id         text,
  journal_id       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  closed_at        timestamptz,
  PRIMARY KEY (world_id, id),
  CHECK (status <> 'sold' OR buyer_id IS NOT NULL),
  CHECK (status = 'active' OR closed_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS economy_revolico_active_idx
  ON economy_revolico_listing (world_id, product_id, status, unit_price_minor);

-- Transmisiones de vivienda: escrow atómico + impuesto exactamente una vez.
-- `property_ref` es opaco hoy (el módulo de vivienda no existe): documentado
-- como dependencia futura, nunca como FK inventada.
CREATE TABLE IF NOT EXISTS economy_housing_transfer (
  world_id        text        NOT NULL,
  id              uuid        NOT NULL,
  property_ref    text        NOT NULL CHECK (length(property_ref) BETWEEN 1 AND 128),
  seller_id       text        NOT NULL CHECK (length(seller_id) BETWEEN 1 AND 128),
  buyer_id        text        NOT NULL CHECK (length(buyer_id) BETWEEN 1 AND 128),
  price_minor     bigint      NOT NULL CHECK (price_minor > 0),
  tax_bp          integer     NOT NULL CHECK (tax_bp >= 0 AND tax_bp <= 10_000),
  tax_minor       bigint      NOT NULL CHECK (tax_minor >= 0),
  journal_id      uuid        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, id),
  UNIQUE (world_id, journal_id),
  FOREIGN KEY (world_id, journal_id) REFERENCES economy_journal (world_id, id) ON DELETE RESTRICT,
  CHECK (tax_minor = floor(price_minor * tax_bp / 10_000))
);

-- Ajustes administrativos: nunca ediciones directas de saldo; siempre un
-- diario con motivo obligatorio y actor registrado.
CREATE TABLE IF NOT EXISTS economy_admin_adjustment (
  world_id       text        NOT NULL,
  id             uuid        NOT NULL,
  admin_actor    text        NOT NULL CHECK (length(admin_actor) BETWEEN 1 AND 128),
  reason         text        NOT NULL CHECK (length(reason) BETWEEN 8 AND 512),
  target_account uuid        NOT NULL,
  delta_minor    bigint      NOT NULL CHECK (delta_minor <> 0),
  category       text        NOT NULL CHECK (length(category) BETWEEN 3 AND 64),
  journal_id     uuid        NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, id),
  UNIQUE (world_id, journal_id),
  FOREIGN KEY (world_id, journal_id) REFERENCES economy_journal (world_id, id) ON DELETE RESTRICT
);

-- Períodos de Tesorería para observabilidad fiscal.
CREATE TABLE IF NOT EXISTS economy_treasury_period (
  world_id        text        NOT NULL,
  period          text        NOT NULL CHECK (period ~ '^[0-9]{4}-[0-9]{2}$'),
  opening_minor   bigint      NOT NULL DEFAULT 0,
  revenue_minor   bigint      NOT NULL DEFAULT 0,
  spending_minor  bigint      NOT NULL DEFAULT 0,
  closing_minor   bigint      NOT NULL DEFAULT 0,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, period),
  CHECK (closing_minor = opening_minor + revenue_minor - spending_minor)
);

-- Observaciones de mercado para el índice de precios e inflación.
CREATE TABLE IF NOT EXISTS economy_market_observation (
  world_id   text        NOT NULL,
  recorded_at timestamptz NOT NULL,
  channel    text        NOT NULL CHECK (channel IN ('state', 'revolico')),
  product_id text        NOT NULL,
  units      bigint      NOT NULL CHECK (units >= 0),
  avg_price_minor bigint NOT NULL CHECK (avg_price_minor >= 0),
  PRIMARY KEY (world_id, recorded_at, channel, product_id)
);

-- Conciliación: saldo proyectado vs suma real de asientos. Cero filas con
-- diferencia = libro cuadrado. Es la consulta de auditoría fundamental.
CREATE OR REPLACE VIEW economy_ledger_reconciliation AS
SELECT
  a.world_id,
  a.id AS account_id,
  a.book_code,
  a.code AS account_code,
  a.currency,
  a.balance_minor,
  COALESCE(sum(p.amount_minor), 0) AS postings_sum_minor,
  a.balance_minor - COALESCE(sum(p.amount_minor), 0) AS drift_minor
FROM economy_account a
LEFT JOIN economy_posting p ON p.world_id = a.world_id AND p.account_id = a.id
GROUP BY a.world_id, a.id, a.book_code, a.code, a.currency, a.balance_minor;
