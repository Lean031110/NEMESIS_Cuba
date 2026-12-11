-- 0022_npc_needs_economy_institutions.sql
--
-- Bloque pendiente de autonomía NPC:
--   1. Marca temporal para decaimiento pasivo de necesidades.
--   2. Carteras NPC en el ledger y perfil económico (salario/provisiones).
--   3. Registro de instituciones del barrio y membresías NPC.
--
-- Aditiva sobre 0020/0021. No edita migraciones históricas.

-- ---------------------------------------------------------------------------
-- 1. Necesidades: reloj propio para aplicar el paso del tiempo una sola vez.
-- ---------------------------------------------------------------------------

ALTER TABLE npc_agent
  ADD COLUMN IF NOT EXISTS needs_updated_at_ms bigint NOT NULL DEFAULT 0
    CHECK (needs_updated_at_ms >= 0);

-- Los agentes existentes no tienen marca. Se usa el inicio de su actividad
-- actual o, si falta, el instante de la migración; nunca se decae desde epoch.
UPDATE npc_agent
   SET needs_updated_at_ms = COALESCE(
         NULLIF(activity_started_ms, 0),
         (extract(epoch FROM now()) * 1000)::bigint
       )
 WHERE needs_updated_at_ms = 0;

-- ---------------------------------------------------------------------------
-- 2. Economía NPC: precio de provisión, perfil y compras auditables.
-- ---------------------------------------------------------------------------

ALTER TABLE npc_provision
  ADD COLUMN IF NOT EXISTS unit_price_minor bigint NOT NULL DEFAULT 1500
    CHECK (unit_price_minor > 0);

UPDATE npc_provision SET unit_price_minor = CASE product_id
  WHEN 'pan' THEN 1200
  WHEN 'arroz' THEN 1800
  WHEN 'frijol' THEN 1600
  WHEN 'frijoles' THEN 1600
  WHEN 'leche' THEN 2200
  WHEN 'cafe' THEN 900
  WHEN 'café' THEN 900
  ELSE unit_price_minor
END
WHERE unit_price_minor = 1500;

CREATE TABLE IF NOT EXISTS npc_economy_profile (
  world_id          text        NOT NULL,
  npc_id            text        NOT NULL,
  daily_wage_minor  bigint      NOT NULL DEFAULT 1500 CHECK (daily_wage_minor >= 0),
  last_wage_day     date,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, npc_id),
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS npc_purchase (
  world_id          text        NOT NULL,
  purchase_id       uuid        NOT NULL,
  npc_id            text        NOT NULL,
  product_id        text        NOT NULL CHECK (length(product_id) BETWEEN 1 AND 64),
  units             integer     NOT NULL CHECK (units >= 1),
  unit_price_minor  bigint      NOT NULL CHECK (unit_price_minor > 0),
  total_minor       bigint      NOT NULL CHECK (total_minor > 0),
  idempotency_key   text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  journal_id        uuid        NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, purchase_id),
  UNIQUE (world_id, idempotency_key),
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE,
  FOREIGN KEY (world_id, journal_id)
    REFERENCES economy_journal (world_id, id) ON DELETE RESTRICT,
  CHECK (total_minor = units * unit_price_minor)
);

CREATE INDEX IF NOT EXISTS npc_purchase_npc_idx
  ON npc_purchase (world_id, npc_id, created_at DESC);

-- El ledger ya tiene `kind = 'wallet'`; se amplía el titular para NPC.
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
    'character', 'firm', 'state', 'bank', 'central_bank', 'treasury', 'system', 'market', 'npc'
  ));

-- ---------------------------------------------------------------------------
-- 3. Instituciones del barrio y membresías.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS institution (
  world_id        text        NOT NULL,
  institution_id  text        NOT NULL CHECK (length(institution_id) BETWEEN 1 AND 128),
  place_id        text        NOT NULL CHECK (length(place_id) BETWEEN 1 AND 128),
  name            text        NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  kind            text        NOT NULL CHECK (kind IN (
                    'bodega', 'consultorio', 'escuela', 'parque', 'mercado',
                    'casa', 'delegacion', 'other'
                  )),
  description     text        NOT NULL DEFAULT '',
  active          boolean     NOT NULL DEFAULT true,
  metadata        jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, institution_id)
);

CREATE INDEX IF NOT EXISTS institution_place_idx
  ON institution (world_id, place_id, active);

CREATE TABLE IF NOT EXISTS institution_member (
  world_id        text        NOT NULL,
  institution_id  text        NOT NULL,
  npc_id          text        NOT NULL,
  role            text        NOT NULL CHECK (length(role) BETWEEN 1 AND 64),
  active          boolean     NOT NULL DEFAULT true,
  joined_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, institution_id, npc_id),
  FOREIGN KEY (world_id, institution_id)
    REFERENCES institution (world_id, institution_id) ON DELETE CASCADE,
  FOREIGN KEY (world_id, npc_id)
    REFERENCES npc_agent (world_id, npc_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS institution_member_npc_idx
  ON institution_member (world_id, npc_id, active);
