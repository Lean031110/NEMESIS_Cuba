/**
 * Formación de precios con suavizado, banda y suelo de coste.
 *
 * El precio no cambia con cada compra: se revisa por ciclo, con la demanda y
 * la oferta observadas, y se mueve como máximo `maxStepBp` por revisión. La
 * regla es determinista y versionada; una compra nunca decide el precio.
 */

export interface PricePolicy {
  readonly smoothingBp: number;
  readonly maxStepBp: number;
  readonly floorRatioBp: number;
  readonly ceilingRatioBp: number;
  readonly scarcityElasticityBp: number;
}

export interface PriceInput {
  readonly currentPriceMinor: number;
  readonly costBasisMinor: number;
  readonly demandUnits: number;
  readonly supplyUnits: number;
  readonly referencePriceMinor: number;
  readonly policy: PricePolicy;
}

export interface PriceDecision {
  readonly priceMinor: number;
  readonly changeBp: number;
  readonly targetMinor: number;
  readonly scarcityBp: number;
  readonly reason: 'cost_floor' | 'scarcity' | 'surplus' | 'stable';
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function safeRound(value: number): number {
  const rounded = Math.round(value);
  if (!Number.isSafeInteger(rounded) || rounded < 0) {
    throw new Error(`precio fuera de rango entero: ${value}`);
  }
  return rounded;
}

export function nextPrice(input: PriceInput): PriceDecision {
  const { policy } = input;
  if (input.currentPriceMinor <= 0 || input.referencePriceMinor <= 0) {
    throw new Error('precio actual y de referencia deben ser > 0');
  }
  const total = input.demandUnits + input.supplyUnits;
  const rawScarcityBp =
    total === 0 ? 0 : Math.trunc(((input.demandUnits - input.supplyUnits) * 10_000) / total);
  const scarcityBp = clamp(rawScarcityBp, -5_000, 5_000);
  const base = Math.max(input.costBasisMinor, 1);
  const targetRaw = Math.round(
    (base * (10_000 + Math.round((scarcityBp * policy.scarcityElasticityBp) / 10_000))) / 10_000,
  );
  const floor = Math.max(
    1,
    Math.round((input.referencePriceMinor * policy.floorRatioBp) / 10_000),
    Math.round((base * policy.floorRatioBp) / 10_000),
  );
  const ceiling = Math.max(
    floor,
    Math.round((input.referencePriceMinor * policy.ceilingRatioBp) / 10_000),
  );
  const target = clamp(targetRaw, floor, ceiling);
  const smoothed = Math.round(
    input.currentPriceMinor + ((target - input.currentPriceMinor) * policy.smoothingBp) / 10_000,
  );
  // El límite por ciclo es duro: si el precio no admite un salto de al menos
  // una unidad mínima, se mantiene. El suelo y el techo guían el objetivo,
  // pero nunca autorizan superar `maxStepBp` en el precio final.
  const maxDelta = Math.floor((input.currentPriceMinor * policy.maxStepBp) / 10_000);
  const minPrice = Math.max(1, input.currentPriceMinor - maxDelta);
  const maxPrice = input.currentPriceMinor + maxDelta;
  const priceMinor = clamp(smoothed, minPrice, maxPrice);
  const changeBp = Math.trunc(
    ((priceMinor - input.currentPriceMinor) * 10_000) / input.currentPriceMinor,
  );
  const reason: PriceDecision['reason'] =
    priceMinor === input.currentPriceMinor
      ? 'stable'
      : priceMinor === floor
        ? 'cost_floor'
        : scarcityBp > 0
          ? 'scarcity'
          : 'surplus';
  return { priceMinor, changeBp, targetMinor: target, scarcityBp, reason };
}

export function retailPrice(wholesalePriceMinor: number, markupBp: number): number {
  return Math.max(1, safeRound((wholesalePriceMinor * (10_000 + markupBp)) / 10_000));
}
