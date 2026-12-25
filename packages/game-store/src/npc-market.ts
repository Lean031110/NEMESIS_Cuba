import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import {
  NPC_PRICE_POLICY_V1,
  quoteNpcPrice,
  type PricePolicy,
  type PriceQuote,
} from '@nemesis/economic-intelligence';

export interface NpcMarketIntelligenceOptions {
  readonly pool: Pool;
  readonly policy?: PricePolicy;
}

export interface MarketQuoteView extends PriceQuote {
  readonly worldId: string;
  readonly quoteId: string;
  readonly stockUnits: number;
  readonly demandUnits: number;
  readonly supplyUnits: number;
  readonly policyVersion: string;
  readonly quotedAtMs: number;
}

interface ProductObservationRow {
  product_id: string;
  anchor_price_minor: string;
  stock_units: string;
  demand_units: string;
}

interface QuoteRow {
  world_id: string;
  quote_id: string;
  product_id: string;
  anchor_price_minor: string;
  price_minor: string;
  stock_units: string;
  demand_units: string;
  supply_units: string;
  delta_bp: number;
  scarcity_bp: number;
  elasticity_bp: number;
  competitor_bp: number;
  reason: string;
  policy_version: string;
  quoted_at_ms: string;
}

function view(row: QuoteRow): MarketQuoteView {
  return {
    worldId: row.world_id,
    quoteId: row.quote_id,
    productId: row.product_id,
    anchorPriceMinor: Number(row.anchor_price_minor),
    priceMinor: Number(row.price_minor),
    stockUnits: Number(row.stock_units),
    demandUnits: Number(row.demand_units),
    supplyUnits: Number(row.supply_units),
    deltaBp: row.delta_bp,
    scarcityBp: row.scarcity_bp,
    elasticityBp: row.elasticity_bp,
    competitorBp: row.competitor_bp,
    reason: row.reason,
    policyVersion: row.policy_version,
    quotedAtMs: Number(row.quoted_at_ms),
  };
}

/**
 * Inteligencia de precios del mercado NPC.
 *
 * Cotiza con reglas deterministas y aplica el resultado a `npc_provision`,
 * que ya consumen las compras existentes. Cada cambio queda auditado. No crea
 * saldos, no toca el ledger y no usa demanda futura ni modelos.
 */
export class NpcMarketIntelligenceStore {
  readonly #pool: Pool;
  readonly #policy: PricePolicy;

  constructor(options: NpcMarketIntelligenceOptions) {
    this.#pool = options.pool;
    this.#policy = options.policy ?? NPC_PRICE_POLICY_V1;
  }

  async reprice(worldId: string, nowMs = Date.now()): Promise<readonly MarketQuoteView[]> {
    if (!Number.isFinite(nowMs) || nowMs < 0) throw new Error('nowMs inválido');
    const observations = await this.#pool.query<ProductObservationRow>(
      `SELECT provision.product_id,
              COALESCE(MAX(product.price_minor),
                       (SELECT quote.anchor_price_minor
                          FROM npc_market_quote quote
                         WHERE quote.world_id = provision.world_id
                           AND quote.product_id = provision.product_id
                         ORDER BY quote.created_at ASC
                         LIMIT 1),
                       ROUND(AVG(provision.unit_price_minor))::bigint) AS anchor_price_minor,
              COALESCE(SUM(provision.units), 0) AS stock_units,
              COALESCE((
                SELECT SUM(purchase.units)
                  FROM npc_purchase purchase
                 WHERE purchase.world_id = provision.world_id
                   AND purchase.product_id = provision.product_id
                   AND purchase.created_at >= now() - interval '24 hours'
              ), 0) AS demand_units
         FROM npc_provision provision
         LEFT JOIN economy_state_product product
           ON product.world_id = provision.world_id
          AND product.product_id = provision.product_id
        WHERE provision.world_id = $1
        GROUP BY provision.world_id, provision.product_id
        ORDER BY provision.product_id`,
      [worldId],
    );
    if (observations.rows.length === 0) return [];

    const quotes: MarketQuoteView[] = [];
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      for (const row of observations.rows) {
        const quote = quoteNpcPrice(
          {
            productId: row.product_id,
            anchorPriceMinor: Number(row.anchor_price_minor),
            stockUnits: Number(row.stock_units),
            demandUnits: Number(row.demand_units),
            supplyUnits: Number(row.stock_units),
            competitorPriceMinor: null,
          },
          this.#policy,
        );
        const quoteId = randomUUID();
        await client.query(
          `INSERT INTO npc_market_quote
             (world_id, quote_id, product_id, anchor_price_minor, price_minor,
              stock_units, demand_units, supply_units, delta_bp, scarcity_bp,
              elasticity_bp, competitor_bp, reason, policy_version, quoted_at_ms)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [
            worldId,
            quoteId,
            quote.productId,
            quote.anchorPriceMinor,
            quote.priceMinor,
            Number(row.stock_units),
            Number(row.demand_units),
            Number(row.stock_units),
            quote.deltaBp,
            quote.scarcityBp,
            quote.elasticityBp,
            quote.competitorBp,
            quote.reason,
            this.#policy.version,
            nowMs,
          ],
        );
        await client.query(
          `UPDATE npc_provision
              SET unit_price_minor = $3, updated_at = now()
            WHERE world_id = $1 AND product_id = $2
              AND unit_price_minor <> $3`,
          [worldId, quote.productId, quote.priceMinor],
        );
        quotes.push({
          ...quote,
          worldId,
          quoteId,
          stockUnits: Number(row.stock_units),
          demandUnits: Number(row.demand_units),
          supplyUnits: Number(row.stock_units),
          policyVersion: this.#policy.version,
          quotedAtMs: nowMs,
        });
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return quotes;
  }

  async latest(worldId: string, limit = 20): Promise<readonly MarketQuoteView[]> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new Error('limit inválido');
    }
    const result = await this.#pool.query<QuoteRow>(
      `SELECT world_id, quote_id, product_id, anchor_price_minor, price_minor,
              stock_units, demand_units, supply_units, delta_bp, scarcity_bp,
              elasticity_bp, competitor_bp, reason, policy_version, quoted_at_ms
         FROM npc_market_quote
        WHERE world_id = $1
        ORDER BY quoted_at_ms DESC, product_id
        LIMIT $2`,
      [worldId, limit],
    );
    return result.rows.map(view);
  }
}
