/**
 * Agregación de indicadores macroeconómicos a partir de hechos observados.
 * No inventa actividad: si no hay producción o consumo, el indicador es 0.
 */

export interface PriceObservation {
  readonly goodId: string;
  readonly priceMinor: number;
  readonly previousPriceMinor: number;
  readonly weight: number;
}

export interface IndicatorInput {
  readonly moneySupplyMinor: number;
  readonly prices: readonly PriceObservation[];
  readonly productionUnits: number;
  readonly consumptionUnits: number;
  readonly employedWorkers: number;
  readonly laborForce: number;
  readonly wages: readonly number[];
  readonly unsatisfiedUnits: number;
  readonly importsMinor: number;
  readonly exportsMinor: number;
  readonly treasuryCashMinor: number;
}

export interface IndicatorSnapshot {
  readonly moneySupplyMinor: number;
  readonly inflationBp: number;
  readonly productionUnits: number;
  readonly consumptionUnits: number;
  readonly unemploymentBp: number;
  readonly avgWageMinor: number;
  readonly unsatisfiedUnits: number;
  readonly importsMinor: number;
  readonly exportsMinor: number;
  readonly treasuryCashMinor: number;
}

export function computeIndicators(input: IndicatorInput): IndicatorSnapshot {
  const weighted = input.prices.filter(
    (observation) => observation.previousPriceMinor > 0 && observation.weight > 0,
  );
  const weightTotal = weighted.reduce((sum, observation) => sum + observation.weight, 0);
  const inflationBp =
    weightTotal === 0
      ? 0
      : Math.round(
          weighted.reduce(
            (sum, observation) =>
              sum +
              (observation.weight *
                ((observation.priceMinor - observation.previousPriceMinor) * 10_000)) /
                observation.previousPriceMinor,
            0,
          ) / weightTotal,
        );
  const laborForce = Math.max(0, Math.trunc(input.laborForce));
  const employed = Math.max(0, Math.min(laborForce, Math.trunc(input.employedWorkers)));
  const unemploymentBp =
    laborForce === 0 ? 0 : Math.round(((laborForce - employed) * 10_000) / laborForce);
  const avgWageMinor =
    input.wages.length === 0
      ? 0
      : Math.round(input.wages.reduce((sum, wage) => sum + wage, 0) / input.wages.length);
  return {
    moneySupplyMinor: Math.max(0, Math.trunc(input.moneySupplyMinor)),
    inflationBp,
    productionUnits: Math.max(0, Math.trunc(input.productionUnits)),
    consumptionUnits: Math.max(0, Math.trunc(input.consumptionUnits)),
    unemploymentBp: Math.max(0, Math.min(10_000, unemploymentBp)),
    avgWageMinor,
    unsatisfiedUnits: Math.max(0, Math.trunc(input.unsatisfiedUnits)),
    importsMinor: Math.max(0, Math.trunc(input.importsMinor)),
    exportsMinor: Math.max(0, Math.trunc(input.exportsMinor)),
    treasuryCashMinor: Math.trunc(input.treasuryCashMinor),
  };
}
