/**
 * Planificador puro de producción.
 *
 * No toca base de datos ni dinero: recibe la receta, la instalación, las
 * existencias disponibles y la caja de la empresa, y decide cuántos lotes se
 * pueden fabricar y qué falta. La aplicación atómica (consumir lotes, crear
 * salidas y pagar costes) la hace el store dentro de una transacción.
 */
import type { RecipeDefinition } from './catalog.js';

export interface FacilityState {
  readonly status: 'operational' | 'maintenance' | 'broken' | 'closed';
  readonly capacityUnits: number;
  readonly maintenanceBp: number;
  readonly energyEfficiencyBp: number;
}

export interface StockLine {
  readonly goodId: string;
  readonly units: number;
  readonly unitCostMinor: number;
}

export interface InputNeed {
  readonly goodId: string;
  /** Unidades netas que exige la receta por lote. */
  readonly netUnits: number;
  /** Unidades brutas a consumir, incluida la pérdida declarada por la receta. */
  readonly units: number;
  readonly unitCostMinor: number;
  readonly costMinor: number;
  readonly missingUnits: number;
}

export interface ByproductOutput {
  readonly goodId: string;
  readonly units: number;
}

export type ProductionBlocker =
  | 'facility_not_operational'
  | 'facility_broken'
  | 'capacity_too_small'
  | 'missing_inputs'
  | 'insufficient_cash'
  | 'no_batches';

export interface ProductionPlan {
  readonly feasible: boolean;
  readonly batches: number;
  readonly plannedOutputUnits: number;
  readonly outputUnits: number;
  readonly wasteUnits: number;
  readonly inputs: readonly InputNeed[];
  readonly byproducts: readonly ByproductOutput[];
  readonly energyCostMinor: number;
  readonly operatingCostMinor: number;
  readonly inputCostMinor: number;
  /** Coste que sale de caja en la ejecución (energía + operación). */
  readonly cashCostMinor: number;
  readonly totalCostMinor: number;
  readonly blockers: readonly ProductionBlocker[];
}

function safeMul(a: number, b: number): number {
  const value = a * b;
  if (!Number.isSafeInteger(value)) {
    throw new Error(`desbordamiento entero en producción: ${a} * ${b}`);
  }
  return value;
}

/**
 * Plan determinista. Si la caja no alcanza para todos los lotes posibles, se
 * reduce el número de lotes hasta que el coste sea pagable; nunca se produce
 * a crédito ni se deja un lote a medias.
 */
export function planProduction(input: {
  readonly recipe: RecipeDefinition;
  readonly facility: FacilityState;
  readonly plannedUnits: number;
  readonly stock: ReadonlyMap<string, StockLine>;
  readonly cashMinor: number;
  readonly energyPriceMinor: number;
}): ProductionPlan {
  const { recipe, facility } = input;
  if (!Number.isSafeInteger(input.plannedUnits) || input.plannedUnits < 1) {
    throw new Error('plannedUnits debe ser un entero >= 1');
  }
  const blockers: ProductionBlocker[] = [];
  if (facility.status !== 'operational') {
    blockers.push('facility_not_operational');
  }
  if (facility.maintenanceBp >= 9_000) {
    blockers.push('facility_broken');
  }
  if (facility.capacityUnits < recipe.minCapacityUnits) {
    blockers.push('capacity_too_small');
  }

  const capacityBatches = Math.floor(facility.capacityUnits / recipe.outputUnits);
  const requestedBatches = Math.ceil(input.plannedUnits / recipe.outputUnits);
  let maxBatches = Math.min(capacityBatches, requestedBatches);

  const inputNeeds: InputNeed[] = recipe.inputs.map((need) => {
    const line = input.stock.get(need.goodId);
    const available = line?.units ?? 0;
    const unitCostMinor = line?.unitCostMinor ?? 0;
    const lossBp = Math.max(0, Math.min(10_000, need.lossBp));
    const grossUnits = Math.ceil((need.units * (10_000 + lossBp)) / 10_000);
    return {
      goodId: need.goodId,
      netUnits: need.units,
      units: grossUnits,
      unitCostMinor,
      costMinor: grossUnits * unitCostMinor,
      missingUnits: Math.max(0, grossUnits - available),
    };
  });
  for (const need of inputNeeds) {
    if (need.missingUnits > 0) {
      blockers.push('missing_inputs');
      maxBatches = 0;
    } else if (need.units > 0) {
      maxBatches = Math.min(
        maxBatches,
        Math.floor((input.stock.get(need.goodId)?.units ?? 0) / need.units),
      );
    }
  }

  const energyPerBatch = Math.ceil(
    safeMul(recipe.energyMilliKwh, 10_000) / Math.max(1, facility.energyEfficiencyBp),
  );
  const energyCostFor = (batches: number): number =>
    Math.round((safeMul(energyPerBatch, batches) * input.energyPriceMinor) / 1_000);
  const operatingCostFor = (batches: number): number => safeMul(recipe.operatingCostMinor, batches);
  const inputCostFor = (batches: number): number =>
    inputNeeds.reduce(
      (total, need) => total + safeMul(need.units, batches) * need.unitCostMinor,
      0,
    );

  const cashCostFor = (count: number): number => energyCostFor(count) + operatingCostFor(count);
  let batches = Math.max(0, maxBatches);
  while (batches > 0 && cashCostFor(batches) > input.cashMinor) {
    batches -= 1;
  }
  if (batches === 0 && maxBatches > 0) {
    blockers.push('insufficient_cash');
  }
  if (batches === 0 && blockers.length === 0) {
    blockers.push('no_batches');
  }

  const outputBase = batches * recipe.outputUnits;
  const wasteUnits = Math.floor((outputBase * recipe.wasteBp) / 10_000);
  const outputUnits = outputBase - wasteUnits;
  const byproducts = recipe.byproducts.map((byproduct) => ({
    goodId: byproduct.goodId,
    units: byproduct.unitsPerBatch * batches,
  }));

  return {
    feasible: blockers.length === 0 && batches > 0,
    batches,
    plannedOutputUnits: input.plannedUnits,
    outputUnits,
    wasteUnits,
    inputs: inputNeeds,
    byproducts,
    energyCostMinor: energyCostFor(batches),
    operatingCostMinor: operatingCostFor(batches),
    inputCostMinor: inputCostFor(batches),
    cashCostMinor: cashCostFor(batches),
    totalCostMinor: inputCostFor(batches) + cashCostFor(batches),
    blockers,
  };
}
