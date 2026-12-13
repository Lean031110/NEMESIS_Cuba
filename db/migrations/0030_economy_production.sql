-- 0030_economy_production.sql
-- Economía productiva nacional: catálogo de bienes y recetas, empresas,
-- instalaciones, almacenes con lotes y trazabilidad, órdenes de producción,
-- empleo y nómina, hogares NPC por cohortes, proveedores y envíos, comercio
-- exterior simulado, precios versionados, presupuesto público, ciclos durables
-- e indicadores macroeconómicos.
--
-- Aditiva sobre 0005-0026. No reescribe migraciones históricas ni crea una
-- contabilidad paralela: todos los flujos monetarios usan `economy_journal`
-- y `economy_posting`. La cantidad física vive en lotes; el agregado
-- `economy_inventory` se mantiene como proyección para los canales existentes.
--
-- Todos los parámetros de esta migración son TEST_ONLY hasta aprobación del
-- propietario (docs 44 y 92+). No hay precios, salarios ni impuestos
-- presentados como aprobados.

-- ---------------------------------------------------------------------------
-- 0. Titulares adicionales del ledger y cuentas de infraestructura.
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_constraint record;
BEGIN
  FOR v_constraint IN
    SELECT conname
      FROM pg_constraint
     WHERE conrelid = 'economy_account'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%owner_kind%'
  LOOP
    EXECUTE format('ALTER TABLE economy_account DROP CONSTRAINT %I', v_constraint.conname);
  END LOOP;
END;
$$;

ALTER TABLE economy_account
  ADD CONSTRAINT economy_account_owner_kind_check CHECK (owner_kind IN (
    'character', 'firm', 'state', 'bank', 'central_bank', 'treasury', 'system',
    'market', 'npc', 'household'
  ));

-- ---------------------------------------------------------------------------
-- 1. Catálogo nacional de bienes y servicios.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_good (
  world_id             text        NOT NULL CHECK (length(world_id) BETWEEN 1 AND 64),
  good_id              text        NOT NULL CHECK (good_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  display_name         text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  category             text        NOT NULL CHECK (category IN (
                         'alimentos', 'agricultura', 'ganaderia', 'pesca', 'materias_primas',
                         'industriales', 'construccion', 'energia', 'combustibles', 'textiles',
                         'electrodomesticos', 'muebles', 'domesticos', 'servicios', 'transporte',
                         'otros')),
  subcategory          text        NOT NULL DEFAULT '' CHECK (length(subcategory) <= 64),
  unit                 text        NOT NULL CHECK (length(unit) BETWEEN 1 AND 16),
  description          text        NOT NULL DEFAULT '' CHECK (length(description) <= 512),
  storage_type         text        NOT NULL DEFAULT 'dry' CHECK (storage_type IN (
                         'dry', 'cold', 'frozen', 'bulk', 'liquid', 'hazardous', 'none')),
  perishable_days      integer     NOT NULL DEFAULT 0 CHECK (perishable_days >= 0),
  reference_cost_minor bigint      NOT NULL CHECK (reference_cost_minor >= 0),
  reference_price_minor bigint     NOT NULL CHECK (reference_price_minor > 0),
  economic_class       text        NOT NULL DEFAULT 'final' CHECK (economic_class IN (
                         'raw', 'intermediate', 'final', 'service', 'capital')),
  transport_class      text        NOT NULL DEFAULT 'general' CHECK (transport_class IN (
                         'general', 'refrigerated', 'bulk', 'fragile', 'hazardous')),
  substitutes          jsonb       NOT NULL DEFAULT '[]'::jsonb,
  marketing_restrictions jsonb     NOT NULL DEFAULT '[]'::jsonb,
  status               text        NOT NULL DEFAULT 'TEST_ONLY' CHECK (status IN (
                         'TEST_ONLY', 'APPROVED', 'RETIRED')),
  active               boolean     NOT NULL DEFAULT true,
  version              integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, good_id)
);

CREATE INDEX IF NOT EXISTS economy_good_category_idx
  ON economy_good (world_id, category, active);

-- ---------------------------------------------------------------------------
-- 2. Recetas y cadenas de transformación.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_recipe (
  world_id            text        NOT NULL,
  recipe_id           text        NOT NULL CHECK (recipe_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  display_name        text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  output_good_id      text        NOT NULL,
  output_units        bigint      NOT NULL CHECK (output_units >= 1),
  labor_minutes       integer     NOT NULL DEFAULT 0 CHECK (labor_minutes >= 0),
  energy_milli_kwh    bigint      NOT NULL DEFAULT 0 CHECK (energy_milli_kwh >= 0),
  operating_cost_minor bigint     NOT NULL DEFAULT 0 CHECK (operating_cost_minor >= 0),
  waste_bp            integer     NOT NULL DEFAULT 0 CHECK (waste_bp >= 0 AND waste_bp <= 10_000),
  min_capacity_units  bigint      NOT NULL DEFAULT 1 CHECK (min_capacity_units >= 1),
  duration_ticks      integer     NOT NULL DEFAULT 1 CHECK (duration_ticks >= 1),
  status              text        NOT NULL DEFAULT 'TEST_ONLY' CHECK (status IN (
                        'TEST_ONLY', 'APPROVED', 'RETIRED')),
  active              boolean     NOT NULL DEFAULT true,
  version             integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, recipe_id),
  FOREIGN KEY (world_id, output_good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS economy_recipe_input (
  world_id     text   NOT NULL,
  recipe_id    text   NOT NULL,
  good_id      text   NOT NULL,
  units        bigint NOT NULL CHECK (units >= 1),
  loss_bp      integer NOT NULL DEFAULT 0 CHECK (loss_bp >= 0 AND loss_bp <= 10_000),
  PRIMARY KEY (world_id, recipe_id, good_id),
  FOREIGN KEY (world_id, recipe_id)
    REFERENCES economy_recipe (world_id, recipe_id) ON DELETE CASCADE,
  FOREIGN KEY (world_id, good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS economy_recipe_byproduct (
  world_id      text   NOT NULL,
  recipe_id     text   NOT NULL,
  good_id       text   NOT NULL,
  units_per_batch integer NOT NULL DEFAULT 0 CHECK (units_per_batch >= 0),
  PRIMARY KEY (world_id, recipe_id, good_id),
  FOREIGN KEY (world_id, recipe_id)
    REFERENCES economy_recipe (world_id, recipe_id) ON DELETE CASCADE,
  FOREIGN KEY (world_id, good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 3. Empresas, instalaciones y almacenes.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_company (
  world_id          text        NOT NULL,
  company_id        text        NOT NULL CHECK (company_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  display_name      text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  ownership         text        NOT NULL CHECK (ownership IN (
                      'state', 'private', 'cooperative', 'individual', 'npc', 'mixed')),
  status            text        NOT NULL DEFAULT 'active' CHECK (status IN (
                      'active', 'suspended', 'closing', 'liquidated', 'bankrupt')),
  sector            text        NOT NULL CHECK (length(sector) BETWEEN 1 AND 64),
  wallet_account_id uuid,
  parent_company_id text,
  distress_days     integer     NOT NULL DEFAULT 0 CHECK (distress_days >= 0),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, company_id),
  FOREIGN KEY (world_id, parent_company_id)
    REFERENCES economy_company (world_id, company_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, wallet_account_id)
    REFERENCES economy_account (world_id, id) ON DELETE RESTRICT,
  CHECK (parent_company_id IS NULL OR parent_company_id <> company_id)
);

CREATE TABLE IF NOT EXISTS economy_company_admin (
  world_id     text        NOT NULL,
  company_id   text        NOT NULL,
  character_id text        NOT NULL CHECK (length(character_id) BETWEEN 1 AND 128),
  role         text        NOT NULL CHECK (role IN ('owner', 'manager', 'accountant')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, company_id, character_id),
  FOREIGN KEY (world_id, company_id)
    REFERENCES economy_company (world_id, company_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS economy_company_admin_character_idx
  ON economy_company_admin (world_id, character_id);

CREATE TABLE IF NOT EXISTS economy_facility (
  world_id             text        NOT NULL,
  facility_id          text        NOT NULL CHECK (facility_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  company_id           text        NOT NULL,
  display_name         text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  facility_kind        text        NOT NULL CHECK (facility_kind IN (
                         'farm', 'mine', 'mill', 'factory', 'workshop', 'power',
                         'warehouse', 'retail', 'transport', 'office')),
  capacity_units       bigint      NOT NULL CHECK (capacity_units >= 1),
  status               text        NOT NULL DEFAULT 'operational' CHECK (status IN (
                         'operational', 'maintenance', 'broken', 'closed')),
  maintenance_bp       integer     NOT NULL DEFAULT 0 CHECK (maintenance_bp >= 0 AND maintenance_bp <= 10_000),
  energy_efficiency_bp integer     NOT NULL DEFAULT 10_000 CHECK (energy_efficiency_bp > 0 AND energy_efficiency_bp <= 10_000),
  raw_warehouse_id     text,
  output_warehouse_id  text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, facility_id),
  FOREIGN KEY (world_id, company_id)
    REFERENCES economy_company (world_id, company_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS economy_facility_recipe (
  world_id     text NOT NULL,
  facility_id  text NOT NULL,
  recipe_id    text NOT NULL,
  PRIMARY KEY (world_id, facility_id, recipe_id),
  FOREIGN KEY (world_id, facility_id)
    REFERENCES economy_facility (world_id, facility_id) ON DELETE CASCADE,
  FOREIGN KEY (world_id, recipe_id)
    REFERENCES economy_recipe (world_id, recipe_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS economy_warehouse (
  world_id      text        NOT NULL,
  warehouse_id  text        NOT NULL CHECK (warehouse_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  company_id    text,
  display_name  text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  warehouse_kind text       NOT NULL CHECK (warehouse_kind IN (
                  'raw', 'finished', 'retail', 'distribution', 'state', 'transit')),
  capacity_units bigint     NOT NULL DEFAULT 1000000 CHECK (capacity_units >= 1),
  active        boolean     NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, warehouse_id),
  FOREIGN KEY (world_id, company_id)
    REFERENCES economy_company (world_id, company_id) ON DELETE RESTRICT
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'economy_facility_raw_warehouse_fk'
  ) THEN
    ALTER TABLE economy_facility
      ADD CONSTRAINT economy_facility_raw_warehouse_fk
      FOREIGN KEY (world_id, raw_warehouse_id)
      REFERENCES economy_warehouse (world_id, warehouse_id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'economy_facility_output_warehouse_fk'
  ) THEN
    ALTER TABLE economy_facility
      ADD CONSTRAINT economy_facility_output_warehouse_fk
      FOREIGN KEY (world_id, output_warehouse_id)
      REFERENCES economy_warehouse (world_id, warehouse_id) ON DELETE RESTRICT;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS economy_facility_company_idx
  ON economy_facility (world_id, company_id, status);

CREATE INDEX IF NOT EXISTS economy_warehouse_company_idx
  ON economy_warehouse (world_id, company_id, warehouse_kind);

-- ---------------------------------------------------------------------------
-- 4. Lotes, trazabilidad y movimientos atómicos.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_inventory_lot (
  world_id        text        NOT NULL,
  lot_id          uuid        NOT NULL,
  warehouse_id    text        NOT NULL,
  company_id      text,
  good_id         text        NOT NULL,
  quantity_units  bigint      NOT NULL CHECK (quantity_units >= 0),
  reserved_units  bigint      NOT NULL DEFAULT 0 CHECK (reserved_units >= 0),
  unit_cost_minor bigint      NOT NULL CHECK (unit_cost_minor >= 0),
  quality_bp      integer     NOT NULL DEFAULT 10_000 CHECK (quality_bp >= 0 AND quality_bp <= 10_000),
  produced_at_ms  bigint      NOT NULL CHECK (produced_at_ms >= 0),
  expires_at_ms   bigint,
  status          text        NOT NULL DEFAULT 'available' CHECK (status IN (
                    'available', 'reserved', 'in_transit', 'expired', 'damaged', 'consumed', 'lost')),
  source          text        NOT NULL CHECK (source IN (
                    'initial', 'production', 'purchase', 'import', 'transfer', 'return')),
  source_ref      text        NOT NULL DEFAULT '' CHECK (length(source_ref) <= 128),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, lot_id),
  FOREIGN KEY (world_id, warehouse_id)
    REFERENCES economy_warehouse (world_id, warehouse_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, company_id)
    REFERENCES economy_company (world_id, company_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT,
  CHECK (reserved_units <= quantity_units),
  CHECK (expires_at_ms IS NULL OR expires_at_ms >= produced_at_ms)
);

CREATE INDEX IF NOT EXISTS economy_inventory_lot_available_idx
  ON economy_inventory_lot (world_id, warehouse_id, good_id, status, produced_at_ms);

CREATE INDEX IF NOT EXISTS economy_inventory_lot_company_idx
  ON economy_inventory_lot (world_id, company_id, good_id, status);

CREATE TABLE IF NOT EXISTS economy_inventory_reservation (
  world_id        text        NOT NULL,
  reservation_id  uuid        NOT NULL,
  lot_id          uuid        NOT NULL,
  warehouse_id    text        NOT NULL,
  good_id         text        NOT NULL,
  owner_kind      text        NOT NULL CHECK (owner_kind IN ('firm', 'state', 'character', 'system')),
  owner_id        text        NOT NULL,
  units           bigint      NOT NULL CHECK (units > 0),
  status          text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'released', 'consumed')),
  source_ref      text        NOT NULL DEFAULT '' CHECK (length(source_ref) <= 128),
  idempotency_key text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, reservation_id),
  UNIQUE (world_id, idempotency_key),
  FOREIGN KEY (world_id, lot_id)
    REFERENCES economy_inventory_lot (world_id, lot_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, warehouse_id)
    REFERENCES economy_warehouse (world_id, warehouse_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS economy_inventory_reservation_active_idx
  ON economy_inventory_reservation (world_id, lot_id, status);

CREATE TABLE IF NOT EXISTS economy_inventory_movement (
  world_id        text        NOT NULL,
  movement_id     uuid        NOT NULL,
  lot_id          uuid,
  warehouse_id    text        NOT NULL,
  good_id         text        NOT NULL,
  delta_units     bigint      NOT NULL CHECK (delta_units <> 0),
  reason          text        NOT NULL CHECK (reason IN (
                    'production_input', 'production_output', 'purchase', 'sale',
                    'transfer_out', 'transfer_in', 'import', 'export', 'loss',
                    'adjustment', 'initial', 'return')),
  source_ref      text        NOT NULL DEFAULT '' CHECK (length(source_ref) <= 128),
  idempotency_key text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, movement_id),
  UNIQUE (world_id, idempotency_key),
  FOREIGN KEY (world_id, lot_id)
    REFERENCES economy_inventory_lot (world_id, lot_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, warehouse_id)
    REFERENCES economy_warehouse (world_id, warehouse_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS economy_inventory_movement_lot_idx
  ON economy_inventory_movement (world_id, lot_id, created_at);

-- ---------------------------------------------------------------------------
-- 5. Órdenes y ejecuciones de producción.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_production_order (
  world_id        text        NOT NULL,
  order_id        uuid        NOT NULL,
  company_id      text        NOT NULL,
  facility_id     text        NOT NULL,
  recipe_id       text        NOT NULL,
  planned_units   bigint      NOT NULL CHECK (planned_units >= 1),
  produced_units  bigint      NOT NULL DEFAULT 0 CHECK (produced_units >= 0),
  status          text        NOT NULL DEFAULT 'draft' CHECK (status IN (
                    'draft', 'scheduled', 'waiting_materials', 'ready', 'running',
                    'paused', 'completed', 'cancelled', 'failed')),
  inputs_consumed jsonb       NOT NULL DEFAULT '{}'::jsonb,
  cost_minor      bigint      NOT NULL DEFAULT 0 CHECK (cost_minor >= 0),
  last_error      text        NOT NULL DEFAULT '' CHECK (length(last_error) <= 512),
  created_cycle   bigint      NOT NULL DEFAULT 0 CHECK (created_cycle >= 0),
  idempotency_key text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, order_id),
  UNIQUE (world_id, idempotency_key),
  FOREIGN KEY (world_id, company_id)
    REFERENCES economy_company (world_id, company_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, facility_id)
    REFERENCES economy_facility (world_id, facility_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, recipe_id)
    REFERENCES economy_recipe (world_id, recipe_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS economy_production_order_status_idx
  ON economy_production_order (world_id, status, company_id);

CREATE TABLE IF NOT EXISTS economy_production_run (
  world_id       text        NOT NULL,
  run_id         uuid        NOT NULL,
  order_id       uuid        NOT NULL,
  cycle_no       bigint      NOT NULL CHECK (cycle_no >= 0),
  units          bigint      NOT NULL CHECK (units >= 0),
  inputs         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  outputs        jsonb       NOT NULL DEFAULT '{}'::jsonb,
  waste_units    bigint      NOT NULL DEFAULT 0 CHECK (waste_units >= 0),
  cost_minor     bigint      NOT NULL DEFAULT 0 CHECK (cost_minor >= 0),
  journal_id     uuid,
  status         text        NOT NULL CHECK (status IN ('completed', 'failed')),
  idempotency_key text       NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, run_id),
  UNIQUE (world_id, order_id, cycle_no),
  UNIQUE (world_id, idempotency_key),
  FOREIGN KEY (world_id, order_id)
    REFERENCES economy_production_order (world_id, order_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, journal_id)
    REFERENCES economy_journal (world_id, id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 6. Empleo y nómina.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_job (
  world_id        text        NOT NULL,
  job_id          text        NOT NULL CHECK (job_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  company_id      text        NOT NULL,
  facility_id     text,
  profession      text        NOT NULL CHECK (length(profession) BETWEEN 1 AND 64),
  positions       integer     NOT NULL CHECK (positions >= 1),
  filled          integer     NOT NULL DEFAULT 0 CHECK (filled >= 0),
  wage_minor      bigint      NOT NULL CHECK (wage_minor > 0),
  period          text        NOT NULL DEFAULT 'daily' CHECK (period = 'daily'),
  shift           text        NOT NULL DEFAULT 'day' CHECK (shift IN ('day', 'night', 'rotating')),
  status          text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'filled', 'closed')),
  version         integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, job_id),
  FOREIGN KEY (world_id, company_id)
    REFERENCES economy_company (world_id, company_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, facility_id)
    REFERENCES economy_facility (world_id, facility_id) ON DELETE RESTRICT,
  CHECK (filled <= positions)
);

CREATE TABLE IF NOT EXISTS economy_employment (
  world_id       text        NOT NULL,
  employment_id  uuid        NOT NULL,
  job_id         text        NOT NULL,
  worker_kind    text        NOT NULL CHECK (worker_kind IN ('npc', 'household', 'character')),
  worker_id      text        NOT NULL CHECK (length(worker_id) BETWEEN 1 AND 128),
  positions      integer     NOT NULL DEFAULT 1 CHECK (positions >= 1),
  wage_minor     bigint      NOT NULL CHECK (wage_minor > 0),
  status         text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  started_at     timestamptz NOT NULL DEFAULT now(),
  ended_at       timestamptz,
  PRIMARY KEY (world_id, employment_id),
  UNIQUE (world_id, job_id, worker_kind, worker_id),
  FOREIGN KEY (world_id, job_id)
    REFERENCES economy_job (world_id, job_id) ON DELETE RESTRICT,
  CHECK (status <> 'ended' OR ended_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS economy_employment_worker_idx
  ON economy_employment (world_id, worker_kind, worker_id, status);

CREATE TABLE IF NOT EXISTS economy_payroll_run (
  world_id        text        NOT NULL,
  run_id          uuid        NOT NULL,
  company_id      text        NOT NULL,
  day             date        NOT NULL,
  gross_minor     bigint      NOT NULL CHECK (gross_minor >= 0),
  tax_minor       bigint      NOT NULL CHECK (tax_minor >= 0),
  net_minor       bigint      NOT NULL CHECK (net_minor >= 0),
  paid_minor      bigint      NOT NULL DEFAULT 0 CHECK (paid_minor >= 0),
  status          text        NOT NULL CHECK (status IN ('paid', 'partial', 'failed')),
  journal_id      uuid,
  idempotency_key text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, run_id),
  UNIQUE (world_id, company_id, day),
  UNIQUE (world_id, idempotency_key),
  FOREIGN KEY (world_id, company_id)
    REFERENCES economy_company (world_id, company_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, journal_id)
    REFERENCES economy_journal (world_id, id) ON DELETE RESTRICT,
  CHECK (gross_minor = tax_minor + net_minor)
);

CREATE TABLE IF NOT EXISTS economy_payroll_line (
  world_id      text        NOT NULL,
  run_id        uuid        NOT NULL,
  employment_id uuid        NOT NULL,
  worker_kind   text        NOT NULL CHECK (worker_kind IN ('npc', 'household', 'character')),
  worker_id     text        NOT NULL,
  gross_minor   bigint      NOT NULL CHECK (gross_minor >= 0),
  tax_minor     bigint      NOT NULL CHECK (tax_minor >= 0),
  net_minor     bigint      NOT NULL CHECK (net_minor >= 0),
  status        text        NOT NULL CHECK (status IN ('paid', 'unpaid')),
  PRIMARY KEY (world_id, run_id, employment_id),
  FOREIGN KEY (world_id, run_id)
    REFERENCES economy_payroll_run (world_id, run_id) ON DELETE CASCADE,
  FOREIGN KEY (world_id, employment_id)
    REFERENCES economy_employment (world_id, employment_id) ON DELETE RESTRICT,
  CHECK (gross_minor = tax_minor + net_minor)
);

-- ---------------------------------------------------------------------------
-- 7. Hogares NPC por cohortes y consumo.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_household_cohort (
  world_id        text        NOT NULL,
  cohort_id       text        NOT NULL CHECK (cohort_id ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  display_name    text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  territory_code  text        NOT NULL DEFAULT 'national' CHECK (length(territory_code) BETWEEN 1 AND 32),
  population      integer     NOT NULL CHECK (population >= 0),
  employed_bp     integer     NOT NULL DEFAULT 5000 CHECK (employed_bp >= 0 AND employed_bp <= 10_000),
  wallet_account_id uuid,
  need_profile    jsonb       NOT NULL DEFAULT '{}'::jsonb,
  active          boolean     NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, cohort_id),
  FOREIGN KEY (world_id, wallet_account_id)
    REFERENCES economy_account (world_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS economy_household_consumption (
  world_id        text        NOT NULL,
  consumption_id  uuid        NOT NULL,
  cohort_id       text        NOT NULL,
  good_id         text        NOT NULL,
  cycle_no        bigint      NOT NULL CHECK (cycle_no >= 0),
  demand_units    bigint      NOT NULL CHECK (demand_units >= 0),
  purchased_units bigint      NOT NULL CHECK (purchased_units >= 0),
  unsatisfied_units bigint    NOT NULL CHECK (unsatisfied_units >= 0),
  unit_price_minor bigint     NOT NULL CHECK (unit_price_minor > 0),
  total_minor     bigint      NOT NULL CHECK (total_minor >= 0),
  tax_minor       bigint      NOT NULL CHECK (tax_minor >= 0),
  journal_id      uuid,
  idempotency_key text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, consumption_id),
  UNIQUE (world_id, idempotency_key),
  FOREIGN KEY (world_id, cohort_id)
    REFERENCES economy_household_cohort (world_id, cohort_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, journal_id)
    REFERENCES economy_journal (world_id, id) ON DELETE RESTRICT,
  CHECK (demand_units = purchased_units + unsatisfied_units),
  CHECK (total_minor = purchased_units * unit_price_minor)
);

-- ---------------------------------------------------------------------------
-- 8. Proveedores, pedidos y envíos.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_supplier_order (
  world_id          text        NOT NULL,
  order_id          uuid        NOT NULL,
  buyer_company_id  text        NOT NULL,
  supplier_company_id text      NOT NULL,
  good_id           text        NOT NULL,
  units             bigint      NOT NULL CHECK (units >= 1),
  unit_price_minor  bigint      NOT NULL CHECK (unit_price_minor > 0),
  freight_minor     bigint      NOT NULL DEFAULT 0 CHECK (freight_minor >= 0),
  total_minor       bigint      NOT NULL CHECK (total_minor > 0),
  escrow_minor      bigint      NOT NULL CHECK (escrow_minor >= 0),
  status            text        NOT NULL DEFAULT 'confirmed' CHECK (status IN (
                      'draft', 'confirmed', 'shipped', 'received', 'cancelled', 'failed')),
  origin_warehouse_id text,
  dest_warehouse_id text,
  idempotency_key   text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, order_id),
  UNIQUE (world_id, idempotency_key),
  FOREIGN KEY (world_id, buyer_company_id)
    REFERENCES economy_company (world_id, company_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, supplier_company_id)
    REFERENCES economy_company (world_id, company_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, origin_warehouse_id)
    REFERENCES economy_warehouse (world_id, warehouse_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, dest_warehouse_id)
    REFERENCES economy_warehouse (world_id, warehouse_id) ON DELETE RESTRICT,
  CHECK (buyer_company_id <> supplier_company_id),
  CHECK (total_minor = units * unit_price_minor + freight_minor),
  CHECK (escrow_minor <= total_minor)
);

CREATE TABLE IF NOT EXISTS economy_shipment (
  world_id        text        NOT NULL,
  shipment_id     uuid        NOT NULL,
  order_id        uuid        NOT NULL,
  good_id         text        NOT NULL,
  units           bigint      NOT NULL CHECK (units >= 1),
  origin_warehouse_id text    NOT NULL,
  dest_warehouse_id text      NOT NULL,
  distance_km     integer     NOT NULL CHECK (distance_km >= 0),
  depart_tick     bigint      NOT NULL CHECK (depart_tick >= 0),
  arrive_tick     bigint      NOT NULL CHECK (arrive_tick >= depart_tick),
  status          text        NOT NULL DEFAULT 'planned' CHECK (status IN (
                    'planned', 'in_transit', 'delivered', 'lost', 'delayed', 'rejected')),
  loss_bp         integer     NOT NULL DEFAULT 0 CHECK (loss_bp >= 0 AND loss_bp <= 10_000),
  freight_minor   bigint      NOT NULL DEFAULT 0 CHECK (freight_minor >= 0),
  idempotency_key text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, shipment_id),
  UNIQUE (world_id, order_id),
  UNIQUE (world_id, idempotency_key),
  FOREIGN KEY (world_id, order_id)
    REFERENCES economy_supplier_order (world_id, order_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, origin_warehouse_id)
    REFERENCES economy_warehouse (world_id, warehouse_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, dest_warehouse_id)
    REFERENCES economy_warehouse (world_id, warehouse_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS economy_shipment_status_idx
  ON economy_shipment (world_id, status, arrive_tick);

-- ---------------------------------------------------------------------------
-- 9. Comercio exterior simulado.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_foreign_trade_order (
  world_id        text        NOT NULL,
  order_id        uuid        NOT NULL,
  company_id      text        NOT NULL,
  direction       text        NOT NULL CHECK (direction IN ('import', 'export')),
  good_id         text        NOT NULL,
  units           bigint      NOT NULL CHECK (units >= 1),
  unit_price_minor bigint     NOT NULL CHECK (unit_price_minor > 0),
  total_minor     bigint      NOT NULL CHECK (total_minor > 0),
  quota_units     bigint      NOT NULL CHECK (quota_units >= units),
  cycle_no        bigint      NOT NULL CHECK (cycle_no >= 0),
  status          text        NOT NULL CHECK (status IN ('in_transit', 'completed', 'rejected')),
  arrive_tick     bigint      NOT NULL DEFAULT 0 CHECK (arrive_tick >= 0),
  journal_id      uuid        NOT NULL,
  idempotency_key text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, order_id),
  UNIQUE (world_id, idempotency_key),
  FOREIGN KEY (world_id, company_id)
    REFERENCES economy_company (world_id, company_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT,
  FOREIGN KEY (world_id, journal_id)
    REFERENCES economy_journal (world_id, id) ON DELETE RESTRICT,
  CHECK (total_minor = units * unit_price_minor)
);

-- ---------------------------------------------------------------------------
-- 10. Precios versionados y observaciones por ciclo.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_price_state (
  world_id        text        NOT NULL,
  good_id         text        NOT NULL,
  price_minor     bigint      NOT NULL CHECK (price_minor > 0),
  cost_basis_minor bigint     NOT NULL CHECK (cost_basis_minor >= 0),
  demand_units    bigint      NOT NULL DEFAULT 0 CHECK (demand_units >= 0),
  supply_units    bigint      NOT NULL DEFAULT 0 CHECK (supply_units >= 0),
  version         integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_cycle   bigint      NOT NULL DEFAULT 0 CHECK (updated_cycle >= 0),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, good_id),
  FOREIGN KEY (world_id, good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS economy_price_history (
  world_id        text        NOT NULL,
  good_id         text        NOT NULL,
  cycle_no        bigint      NOT NULL CHECK (cycle_no >= 0),
  price_minor     bigint      NOT NULL CHECK (price_minor > 0),
  cost_basis_minor bigint     NOT NULL CHECK (cost_basis_minor >= 0),
  demand_units    bigint      NOT NULL DEFAULT 0 CHECK (demand_units >= 0),
  supply_units    bigint      NOT NULL DEFAULT 0 CHECK (supply_units >= 0),
  rule_version    integer     NOT NULL CHECK (rule_version >= 1),
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, good_id, cycle_no),
  FOREIGN KEY (world_id, good_id)
    REFERENCES economy_good (world_id, good_id) ON DELETE RESTRICT
);

-- ---------------------------------------------------------------------------
-- 11. Presupuesto público por partidas.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_budget_line (
  world_id      text        NOT NULL,
  period        text        NOT NULL CHECK (period ~ '^[0-9]{4}-[0-9]{2}$'),
  line_code     text        NOT NULL CHECK (line_code ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  display_name  text        NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  limit_minor   bigint      NOT NULL CHECK (limit_minor >= 0),
  funded_minor  bigint      NOT NULL DEFAULT 0 CHECK (funded_minor >= 0),
  spent_minor   bigint      NOT NULL DEFAULT 0 CHECK (spent_minor >= 0),
  status        text        NOT NULL DEFAULT 'TEST_ONLY' CHECK (status IN ('TEST_ONLY', 'APPROVED')),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, period, line_code),
  CHECK (spent_minor <= limit_minor)
);

-- ---------------------------------------------------------------------------
-- 12. Ciclos durables e indicadores macroeconómicos.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS economy_cycle_run (
  world_id        text        NOT NULL,
  cycle_kind      text        NOT NULL CHECK (cycle_kind IN (
                    'production', 'payroll', 'households', 'logistics',
                    'pricing', 'foreign_trade', 'indicators')),
  cycle_no        bigint      NOT NULL CHECK (cycle_no >= 0),
  status          text        NOT NULL CHECK (status IN ('completed', 'failed')),
  metrics         jsonb       NOT NULL DEFAULT '{}'::jsonb,
  error           text        NOT NULL DEFAULT '' CHECK (length(error) <= 512),
  started_at      timestamptz NOT NULL DEFAULT now(),
  finished_at     timestamptz,
  PRIMARY KEY (world_id, cycle_kind, cycle_no)
);

CREATE TABLE IF NOT EXISTS economy_indicator_snapshot (
  world_id          text        NOT NULL,
  cycle_no          bigint      NOT NULL CHECK (cycle_no >= 0),
  money_supply_minor bigint     NOT NULL CHECK (money_supply_minor >= 0),
  inflation_bp      integer     NOT NULL,
  production_units  bigint      NOT NULL CHECK (production_units >= 0),
  consumption_units bigint      NOT NULL CHECK (consumption_units >= 0),
  unemployment_bp   integer     NOT NULL CHECK (unemployment_bp >= 0 AND unemployment_bp <= 10_000),
  avg_wage_minor    bigint      NOT NULL CHECK (avg_wage_minor >= 0),
  unsatisfied_units bigint      NOT NULL CHECK (unsatisfied_units >= 0),
  imports_minor     bigint      NOT NULL CHECK (imports_minor >= 0),
  exports_minor     bigint      NOT NULL CHECK (exports_minor >= 0),
  treasury_cash_minor bigint    NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, cycle_no)
);

-- Marca de arranque del catálogo productivo. Independiente del bootstrap
-- monetario de 0005 para poder evolucionar el catálogo con versiones.
CREATE TABLE IF NOT EXISTS economy_production_bootstrap (
  world_id        text        NOT NULL,
  catalog_version integer     NOT NULL CHECK (catalog_version >= 1),
  checksum        char(64)    NOT NULL,
  completed_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id)
);

-- Conciliación de lotes: ninguna cantidad puede superar la suma de sus
-- movimientos. La vista es de auditoría, no escribe nada.
CREATE OR REPLACE VIEW economy_inventory_lot_reconciliation AS
SELECT
  l.world_id,
  l.lot_id,
  l.good_id,
  l.quantity_units,
  COALESCE(sum(m.delta_units), 0)::bigint AS moved_units,
  l.quantity_units - COALESCE(sum(m.delta_units), 0)::bigint AS drift_units
FROM economy_inventory_lot l
LEFT JOIN economy_inventory_movement m
  ON m.world_id = l.world_id AND m.lot_id = l.lot_id
GROUP BY l.world_id, l.lot_id, l.good_id, l.quantity_units;
