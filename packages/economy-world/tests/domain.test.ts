import { describe, expect, it } from 'vitest';
import {
  GOODS,
  RECIPES,
  COMPANY_SEEDS,
  FACILITY_SEEDS,
  WAREHOUSE_SEEDS,
  CATALOG_VERSION,
  GOOD_INDEX,
  RECIPE_INDEX,
} from '../src/catalog.js';
import { planProduction } from '../src/production.js';
import { nextPrice } from '../src/pricing.js';
import { planHouseholdConsumption } from '../src/households.js';
import { planShipment } from '../src/logistics.js';
import { computeIndicators } from '../src/indicators.js';
import { assertWorldEconomyAllowed, WORLD_RULE_SET_V0 } from '../src/rules.js';

const recipe = {
  recipeId: 'test',
  displayName: 'test',
  outputGoodId: 'pan',
  outputUnits: 10,
  inputs: [{ goodId: 'harina_trigo', units: 2, lossBp: 0 }],
  byproducts: [],
  laborMinutes: 10,
  energyMilliKwh: 1_000,
  operatingCostMinor: 10,
  wasteBp: 0,
  minCapacityUnits: 10,
  durationTicks: 1,
};
const facility = {
  status: 'operational' as const,
  capacityUnits: 20,
  maintenanceBp: 0,
  energyEfficiencyBp: 10_000,
};

describe('economía nacional viva — catálogo', () => {
  it('no tiene identificadores duplicados', () => {
    expect(new Set(GOODS.map((good) => good.goodId)).size).toBe(GOODS.length);
    expect(new Set(RECIPES.map((entry) => entry.recipeId)).size).toBe(RECIPES.length);
    expect(new Set(COMPANY_SEEDS.map((entry) => entry.companyId)).size).toBe(COMPANY_SEEDS.length);
    expect(CATALOG_VERSION).toBeGreaterThanOrEqual(3);
  });

  it('cada receta referencia bienes, instalaciones y almacenes existentes', () => {
    for (const entry of RECIPES) {
      expect(GOOD_INDEX.has(entry.outputGoodId)).toBe(true);
      for (const input of entry.inputs) expect(GOOD_INDEX.has(input.goodId)).toBe(true);
      for (const byproduct of entry.byproducts) {
        expect(GOOD_INDEX.has(byproduct.goodId)).toBe(true);
      }
      expect(RECIPE_INDEX.has(entry.recipeId)).toBe(true);
    }
    for (const entry of FACILITY_SEEDS) {
      expect(COMPANY_SEEDS.some((company) => company.companyId === entry.companyId)).toBe(true);
      expect(
        WAREHOUSE_SEEDS.some((warehouse) => warehouse.warehouseId === entry.rawWarehouseId),
      ).toBe(true);
      expect(
        WAREHOUSE_SEEDS.some((warehouse) => warehouse.warehouseId === entry.outputWarehouseId),
      ).toBe(true);
      for (const recipeId of entry.recipeIds) expect(RECIPE_INDEX.has(recipeId)).toBe(true);
    }
  });
});

describe('economía nacional viva — planificadores', () => {
  it('produce solo si hay insumos, capacidad y caja', () => {
    const feasible = planProduction({
      recipe,
      facility,
      plannedUnits: 20,
      stock: new Map([['harina_trigo', { goodId: 'harina_trigo', units: 4, unitCostMinor: 10 }]]),
      cashMinor: 1_000,
      energyPriceMinor: 1,
    });
    expect(feasible.feasible).toBe(true);
    expect(feasible.batches).toBe(2);
    expect(feasible.outputUnits).toBe(20);

    const missing = planProduction({
      recipe,
      facility,
      plannedUnits: 20,
      stock: new Map(),
      cashMinor: 1_000,
      energyPriceMinor: 1,
    });
    expect(missing.feasible).toBe(false);
    expect(missing.blockers).toContain('missing_inputs');
  });

  it('aplica la pérdida de insumos declarada por la receta', () => {
    const plan = planProduction({
      recipe: {
        ...recipe,
        inputs: [{ goodId: 'harina_trigo', units: 3, lossBp: 1_000 }],
      },
      facility,
      plannedUnits: 10,
      stock: new Map([['harina_trigo', { goodId: 'harina_trigo', units: 4, unitCostMinor: 10 }]]),
      cashMinor: 1_000,
      energyPriceMinor: 1,
    });
    expect(plan.feasible).toBe(true);
    expect(plan.inputs[0]?.netUnits).toBe(3);
    expect(plan.inputs[0]?.units).toBe(4);
    expect(plan.inputs[0]?.costMinor).toBe(40);
  });

  it('reduce lotes cuando la caja no alcanza', () => {
    const plan = planProduction({
      recipe,
      facility,
      plannedUnits: 20,
      stock: new Map([['harina_trigo', { goodId: 'harina_trigo', units: 4, unitCostMinor: 10 }]]),
      cashMinor: 10,
      energyPriceMinor: 1,
    });
    expect(plan.batches).toBe(0);
    expect(plan.blockers).toContain('insufficient_cash');
  });

  it('no repricea fuera de la banda', () => {
    const decision = nextPrice({
      currentPriceMinor: 1_000,
      costBasisMinor: 800,
      demandUnits: 1_000,
      supplyUnits: 1,
      referencePriceMinor: 1_000,
      policy: WORLD_RULE_SET_V0.prices,
    });
    expect(decision.priceMinor).toBeLessThanOrEqual(1_400);
    expect(decision.priceMinor).toBeGreaterThanOrEqual(700);
  });

  it('respeta maxStepBp aunque el suelo de coste esté por encima', () => {
    const decision = nextPrice({
      currentPriceMinor: 1_000,
      costBasisMinor: 2_000,
      demandUnits: 0,
      supplyUnits: 0,
      referencePriceMinor: 1_000,
      policy: WORLD_RULE_SET_V0.prices,
    });
    expect(decision.targetMinor).toBe(2_000);
    expect(decision.priceMinor).toBe(1_080);
    expect(decision.changeBp).toBe(800);
    expect(Math.abs(decision.changeBp)).toBeLessThanOrEqual(WORLD_RULE_SET_V0.prices.maxStepBp);
  });

  it('no supera maxStepBp cuando el precio actual está fuera del techo', () => {
    const decision = nextPrice({
      currentPriceMinor: 10_000,
      costBasisMinor: 800,
      demandUnits: 0,
      supplyUnits: 10_000,
      referencePriceMinor: 1_000,
      policy: WORLD_RULE_SET_V0.prices,
    });
    expect(decision.priceMinor).toBe(9_200);
    expect(decision.changeBp).toBe(-800);
  });

  it('mantiene el precio si el límite no permite una unidad entera', () => {
    const decision = nextPrice({
      currentPriceMinor: 1,
      costBasisMinor: 2_000,
      demandUnits: 10_000,
      supplyUnits: 0,
      referencePriceMinor: 1,
      policy: WORLD_RULE_SET_V0.prices,
    });
    expect(decision.priceMinor).toBe(1);
    expect(decision.changeBp).toBe(0);
  });

  it('maxStepBp es un límite duro y determinista en todo el espacio de entrada', () => {
    let seed = 0x2f6e2b1;
    const random = (): number => {
      seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    for (let index = 0; index < 2_000; index += 1) {
      const currentPriceMinor = 1 + Math.floor(random() * 100_000);
      const decision = nextPrice({
        currentPriceMinor,
        costBasisMinor: Math.floor(random() * 200_000),
        demandUnits: Math.floor(random() * 10_000),
        supplyUnits: Math.floor(random() * 10_000),
        referencePriceMinor: 1 + Math.floor(random() * 100_000),
        policy: WORLD_RULE_SET_V0.prices,
      });
      expect(decision.priceMinor).toBeGreaterThanOrEqual(1);
      expect(Math.abs(decision.changeBp)).toBeLessThanOrEqual(WORLD_RULE_SET_V0.prices.maxStepBp);
    }
  });

  it('el hogar prioriza y no gasta más de su presupuesto', () => {
    const plan = planHouseholdConsumption({
      cohortId: 'c',
      population: 100,
      balanceMinor: 1_000,
      needs: [
        { goodId: 'pan', perCapitaMilliUnits: 500, priority: 1 },
        { goodId: 'cafe', perCapitaMilliUnits: 100, priority: 2 },
      ],
      prices: new Map([
        ['pan', { goodId: 'pan', priceMinor: 10, availableUnits: 100 }],
        ['cafe', { goodId: 'cafe', priceMinor: 100, availableUnits: 100 }],
      ]),
      consumptionShareBp: 10_000,
    });
    expect(plan.purchases[0]?.goodId).toBe('pan');
    expect(plan.spentMinor).toBeLessThanOrEqual(1_000);
  });

  it('el envío calcula tránsito y coste', () => {
    const plan = planShipment({
      distanceKm: 120,
      units: 10,
      transportClass: 'general',
      departTick: 10,
      policy: WORLD_RULE_SET_V0.logistics,
    });
    expect(plan.arriveTick).toBeGreaterThan(10);
    expect(plan.freightMinor).toBeGreaterThan(0);
  });

  it('los indicadores ponderan inflación y empleo', () => {
    const indicators = computeIndicators({
      moneySupplyMinor: 1_000_000,
      prices: [{ goodId: 'pan', priceMinor: 110, previousPriceMinor: 100, weight: 1 }],
      productionUnits: 50,
      consumptionUnits: 40,
      employedWorkers: 60,
      laborForce: 100,
      wages: [1_000, 2_000],
      unsatisfiedUnits: 3,
      importsMinor: 10,
      exportsMinor: 5,
      treasuryCashMinor: 500,
    });
    expect(indicators.inflationBp).toBe(1_000);
    expect(indicators.unemploymentBp).toBe(4_000);
    expect(indicators.avgWageMinor).toBe(1_500);
  });
});

it('no autoriza OMEGA experimental en producción ni en staging sin permiso', () => {
  expect(() => assertWorldEconomyAllowed({ nodeEnv: 'production', allowTestOnly: true })).toThrow(
    /TEST_ONLY/,
  );
  expect(() => assertWorldEconomyAllowed({ nodeEnv: 'staging' })).toThrow(/TEST_ONLY/);
  expect(() =>
    assertWorldEconomyAllowed({ nodeEnv: 'staging', allowTestOnly: true }),
  ).not.toThrow();
});
