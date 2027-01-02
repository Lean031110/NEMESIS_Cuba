import type {
  MarketObservation,
  PricePolicy,
  PriceQuote,
  PurchaseIntake,
  PurchaseIntakeInput,
  SupplyChoice,
  SupplyOffer,
  WageInput,
  WagePlan,
} from './types.js';

export const NPC_PRICE_POLICY_V1: PricePolicy = Object.freeze({
  version: 'npc-price-v1',
  targetStockUnits: 6,
  scarcityBp: 2_500,
  elasticityBp: 1_500,
  competitorWeightBp: 2_000,
  maxAdjustmentBp: 2_000,
  minPriceMinor: 500,
  maxPriceMinor: 20_000,
  roundingMinor: 25,
});

function finiteInt(value: number, label: string, min = 0): number {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new Error(`${label} debe ser un entero seguro >= ${min}`);
  }
  return value;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundToStep(value: number, step: number): number {
  if (step <= 1) return Math.round(value);
  return Math.round(value / step) * step;
}

function assertPolicy(policy: PricePolicy): void {
  finiteInt(policy.targetStockUnits, 'targetStockUnits', 1);
  finiteInt(policy.maxAdjustmentBp, 'maxAdjustmentBp', 0);
  finiteInt(policy.roundingMinor, 'roundingMinor', 1);
  finiteInt(policy.minPriceMinor, 'minPriceMinor', 1);
  finiteInt(policy.maxPriceMinor, 'maxPriceMinor', policy.minPriceMinor);
  for (const key of ['scarcityBp', 'elasticityBp', 'competitorWeightBp'] as const) {
    finiteInt(policy[key], key, 0);
  }
  if (policy.maxAdjustmentBp > 10_000) {
    throw new Error('maxAdjustmentBp no puede superar 10000');
  }
}

/**
 * Cotiza un producto con una regla de precio determinista.
 *
 * No aprende, no predice y no usa modelos. Combina escasez, desequilibrio
 * oferta/demanda y competencia, y limita el cambio a una banda versionada.
 */
export function quoteNpcPrice(
  observation: MarketObservation,
  policy: PricePolicy = NPC_PRICE_POLICY_V1,
): PriceQuote {
  assertPolicy(policy);
  const anchor = finiteInt(observation.anchorPriceMinor, 'anchorPriceMinor', 1);
  const stock = finiteInt(observation.stockUnits, 'stockUnits');
  const demand = finiteInt(observation.demandUnits, 'demandUnits');
  const supply = finiteInt(observation.supplyUnits, 'supplyUnits');
  if (observation.productId.length < 1 || observation.productId.length > 64) {
    throw new Error('productId inválido');
  }

  const scarcityBp = Math.round(
    clamp((policy.targetStockUnits - stock) / policy.targetStockUnits, 0, 1) * 10_000,
  );
  const balance = clamp((demand - supply) / Math.max(1, demand + supply), -1, 1);
  const elasticityBp = Math.round(balance * 10_000);
  const competitorBp =
    observation.competitorPriceMinor === null
      ? 0
      : Math.round(
          clamp(
            ((observation.competitorPriceMinor - anchor) / anchor) * 10_000,
            -policy.maxAdjustmentBp,
            policy.maxAdjustmentBp,
          ),
        );
  const rawDelta = Math.round(
    (scarcityBp * policy.scarcityBp) / 10_000 +
      (elasticityBp * policy.elasticityBp) / 10_000 +
      (competitorBp * policy.competitorWeightBp) / 10_000,
  );
  const deltaBp = clamp(rawDelta, -policy.maxAdjustmentBp, policy.maxAdjustmentBp);
  const rawPrice = anchor + Math.round((anchor * deltaBp) / 10_000);
  const priceMinor = clamp(
    roundToStep(clamp(rawPrice, policy.minPriceMinor, policy.maxPriceMinor), policy.roundingMinor),
    policy.minPriceMinor,
    policy.maxPriceMinor,
  );
  const reason =
    scarcityBp > 5_000
      ? 'escasez'
      : elasticityBp > 0
        ? 'demanda'
        : elasticityBp < 0
          ? 'exceso_oferta'
          : competitorBp !== 0
            ? 'competencia'
            : 'ancla';
  return {
    productId: observation.productId,
    priceMinor,
    anchorPriceMinor: anchor,
    deltaBp,
    scarcityBp,
    elasticityBp,
    competitorBp,
    reason,
  };
}

/** Decide cuántas unidades puede comprar un NPC sin tocar su reserva. */
export function planPurchaseIntake(input: PurchaseIntakeInput): PurchaseIntake {
  const price = finiteInt(input.unitPriceMinor, 'unitPriceMinor', 1);
  const wants = finiteInt(input.wantsUnits, 'wantsUnits');
  const cash = finiteInt(input.availableCashMinor, 'availableCashMinor');
  const reserve = finiteInt(input.reserveCashMinor, 'reserveCashMinor');
  const maxUnits = finiteInt(input.maxUnitsPerCycle, 'maxUnitsPerCycle');
  const spendable = Math.max(0, cash - reserve);
  const affordableUnits = Math.floor(spendable / price);
  const units = Math.min(wants, maxUnits, affordableUnits);
  const reason =
    units === 0
      ? spendable < price
        ? 'sin_liquidez'
        : 'sin_necesidad'
      : units < wants
        ? units === maxUnits
          ? 'limitado_por_ciclo'
          : 'limitado_por_caja'
        : 'completo';
  return {
    productId: input.productId,
    units,
    totalMinor: units * price,
    affordableUnits,
    reason,
  };
}

/** Calcula un salario acotado por mérito operativo y presupuesto real. */
export function planNpcWage(input: WageInput): WagePlan {
  const base = finiteInt(input.baseWageMinor, 'baseWageMinor');
  const skill = clamp(finiteInt(input.skillBp, 'skillBp'), 0, 10_000);
  const attendance = clamp(finiteInt(input.attendanceBp, 'attendanceBp'), 0, 10_000);
  const productivity = clamp(finiteInt(input.productivityBp, 'productivityBp'), 0, 10_000);
  const budget = finiteInt(input.treasuryBudgetMinor, 'treasuryBudgetMinor');
  const minWage = finiteInt(input.minWageMinor, 'minWageMinor');
  const maxWage = finiteInt(input.maxWageMinor, 'maxWageMinor', minWage);
  const score = Math.round(skill * 0.5 + attendance * 0.3 + productivity * 0.2);
  const requested = Math.round((base * (5_000 + score)) / 10_000);
  if (budget < minWage) {
    return {
      npcId: input.npcId,
      wageMinor: 0,
      requestedMinor: requested,
      withinBudget: false,
      reason: 'presupuesto_insuficiente',
    };
  }
  const capped = clamp(requested, minWage, maxWage);
  const wageMinor = Math.min(capped, budget);
  return {
    npcId: input.npcId,
    wageMinor,
    requestedMinor: requested,
    withinBudget: requested <= budget,
    reason: requested > budget ? 'ajustado_a_presupuesto' : 'merito',
  };
}

/**
 * Elige proveedor por coste efectivo: precio más riesgo de fiabilidad más
 * distancia lógica. Empate estable por `supplierId`.
 */
export function chooseSupply(
  offers: readonly SupplyOffer[],
  wantsUnits: number,
): SupplyChoice | null {
  const wants = finiteInt(wantsUnits, 'wantsUnits');
  if (wants === 0) return null;
  let best: SupplyChoice | null = null;
  for (const offer of offers) {
    const price = finiteInt(offer.unitPriceMinor, 'unitPriceMinor', 1);
    const stock = finiteInt(offer.stockUnits, 'stockUnits');
    if (stock === 0) continue;
    const reliability = clamp(finiteInt(offer.reliabilityBp, 'reliabilityBp'), 0, 10_000);
    const distance = finiteInt(offer.distanceUnits, 'distanceUnits');
    const risk = Math.ceil((price * (10_000 - reliability)) / 10_000);
    const effectiveCostMinor = price + risk + distance;
    const candidate: SupplyChoice = {
      supplierId: offer.supplierId,
      effectiveCostMinor,
      units: Math.min(wants, stock),
      reason:
        effectiveCostMinor === price
          ? 'precio_base'
          : risk > distance
            ? 'riesgo_fiabilidad'
            : 'logistica',
    };
    if (
      best === null ||
      candidate.effectiveCostMinor < best.effectiveCostMinor ||
      (candidate.effectiveCostMinor === best.effectiveCostMinor &&
        candidate.supplierId < best.supplierId)
    ) {
      best = candidate;
    }
  }
  return best;
}
