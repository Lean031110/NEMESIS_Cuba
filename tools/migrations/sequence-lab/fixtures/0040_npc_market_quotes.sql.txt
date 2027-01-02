-- 0037_npc_market_quotes.sql
--
-- Cotizaciones deterministas del mercado NPC. Cada fila es evidencia de por
-- qué cambió un precio: escasez, elasticidad y competencia, con una política
-- versionada. El precio aplicado sigue viviendo en `npc_provision`; esta tabla
-- no sustituye al ledger ni crea dinero.

CREATE TABLE IF NOT EXISTS npc_market_quote (
  world_id             text        NOT NULL,
  quote_id             uuid        NOT NULL,
  product_id           text        NOT NULL CHECK (length(product_id) BETWEEN 1 AND 64),
  anchor_price_minor   bigint      NOT NULL CHECK (anchor_price_minor > 0),
  price_minor          bigint      NOT NULL CHECK (price_minor > 0),
  stock_units          bigint      NOT NULL CHECK (stock_units >= 0),
  demand_units         bigint      NOT NULL CHECK (demand_units >= 0),
  supply_units         bigint      NOT NULL CHECK (supply_units >= 0),
  delta_bp             integer     NOT NULL CHECK (delta_bp BETWEEN -10000 AND 10000),
  scarcity_bp          integer     NOT NULL CHECK (scarcity_bp BETWEEN 0 AND 10000),
  elasticity_bp        integer     NOT NULL CHECK (elasticity_bp BETWEEN -10000 AND 10000),
  competitor_bp        integer     NOT NULL CHECK (competitor_bp BETWEEN -10000 AND 10000),
  reason               text        NOT NULL CHECK (length(reason) BETWEEN 1 AND 64),
  policy_version       text        NOT NULL CHECK (length(policy_version) BETWEEN 1 AND 64),
  quoted_at_ms         bigint      NOT NULL CHECK (quoted_at_ms >= 0),
  created_at           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, quote_id)
);

CREATE INDEX IF NOT EXISTS npc_market_quote_recent_idx
  ON npc_market_quote (world_id, quoted_at_ms DESC, product_id);
