/**
 * Empresas productivas y cadenas de suministro.
 *
 * Cada empresa tiene trabajadores, capital, inventario de producto e insumos,
 * precio y contabilidad diaria. No puede vender inventario que no posee ni
 * producir sin trabajadores, energía o insumos. Los insumos se compran a
 * productores de la propia región o se importan con coste logístico y pérdida.
 */

import { allocate } from '../core/money.ts';
import type { LabConfig } from '../config.ts';
import { REGIONS, SECTORS, type SectorId } from '../domain/geography.ts';

export interface SectorRecipe {
  readonly id: SectorId;
  /** Unidades producidas por trabajador y día con insumos y energía completos. */
  readonly productivity: number;
  /** Insumos `materials` necesarios por cada 100 unidades producidas. */
  readonly materialsPer100Units: number;
  /** Unidades de energía por trabajador y día. */
  readonly energyPerWorker: number;
  /** Bien final que vende al hogar. */
  readonly output: 'food' | 'goods' | 'services' | 'transport' | 'materials';
}

export const RECIPES: Readonly<Record<SectorId, SectorRecipe>> = {
  food: {
    id: 'food',
    productivity: 45,
    materialsPer100Units: 0,
    energyPerWorker: 2,
    output: 'food',
  },
  materials: {
    id: 'materials',
    productivity: 30,
    materialsPer100Units: 0,
    energyPerWorker: 3,
    output: 'materials',
  },
  goods: {
    id: 'goods',
    productivity: 10,
    materialsPer100Units: 100,
    energyPerWorker: 4,
    output: 'goods',
  },
  services: {
    id: 'services',
    productivity: 15,
    materialsPer100Units: 5,
    energyPerWorker: 2,
    output: 'services',
  },
  transport: {
    id: 'transport',
    productivity: 30,
    materialsPer100Units: 10,
    energyPerWorker: 5,
    output: 'transport',
  },
};

type Phase =
  'operating' | 'illiquid' | 'default' | 'suspended' | 'insolvent' | 'restructuring' | 'recovered';
const transitions: Record<Phase, readonly Phase[]> = {
  operating: ['illiquid', 'default', 'insolvent'],
  illiquid: ['operating', 'default', 'suspended', 'insolvent'],
  default: ['suspended', 'insolvent', 'restructuring'],
  suspended: ['insolvent', 'restructuring'],
  insolvent: ['restructuring'],
  restructuring: ['recovered', 'insolvent'],
  recovered: ['operating', 'insolvent'],
};
type Change = Readonly<{ day: number; phase: Phase; reason: string }>;

/** TEST_ONLY. Replay validates the whole journal before changing an existing firm. */
export function restoreTransitions(firm: Firm, text: string): void {
  const data = JSON.parse(text);
  if (data?.mode !== 'TEST_ONLY' || data.firm !== firm.id || !Array.isArray(data.changes))
    throw new Error('Registro incompatible');
  const changes: Change[] = [];
  for (const entry of data.changes) {
    const previous = changes.at(-1);
    if (
      !Number.isSafeInteger(entry?.day) ||
      entry.day < (previous?.day ?? 0) ||
      typeof entry.reason !== 'string' ||
      !entry.reason.trim() ||
      !transitions[previous?.phase ?? 'operating'].includes(entry.phase)
    )
      throw new Error('Transición inválida');
    changes.push({ phase: entry.phase, day: entry.day, reason: entry.reason });
  }
  if (
    firm.changes.some(
      (entry, i) =>
        entry.phase !== changes[i]?.phase ||
        entry.day !== changes[i]?.day ||
        entry.reason !== changes[i]?.reason,
    )
  )
    throw new Error('Historial divergente');
  const last = changes.at(-1)?.phase ?? 'operating';
  firm.active = ['operating', 'illiquid', 'default', 'recovered'].includes(last);
  firm.bankruptDay = changes.findLast((c) => c.phase === 'insolvent')?.day ?? null;
  firm.changes = changes;
}
export function exportTransitions(firm: Firm): string {
  return JSON.stringify({ mode: 'TEST_ONLY', firm: firm.id, changes: firm.changes });
}
export function transition(firm: Firm, change: Change): void {
  restoreTransitions(
    firm,
    JSON.stringify({ mode: 'TEST_ONLY', firm: firm.id, changes: [...firm.changes, change] }),
  );
}

export interface Firm {
  readonly id: string;
  readonly regionIndex: number;
  readonly sector: SectorId;
  readonly account: string;
  workers: number;
  capital: number;
  inventory: number;
  inputStock: number;
  /** Coste medio por unidad de insumo en existencia (media móvil ponderada). */
  inputUnitCost: number;
  /** Coste de insumos comprados hoy (para el coste unitario del día). */
  inputCostToday: number;
  price: number;
  unitCost: number;
  revenueToday: number;
  costToday: number;
  wagesPaidToday: number;
  profitToday: number;
  productionToday: number;
  salesToday: number;
  unmetDemandToday: number;
  arrears: number;
  changes: readonly Change[];
  active: boolean;
  bankruptDay: number | null;
  loanPrincipal: number;
  loanInterestAccrued: number;
  loanArrears: number;
  outagesToday: number;
  distressDays: number;
  /** Demanda diaria suavizada observada, usada para no producir de más. */
  demandEwma: number;
}

export interface FirmWorld {
  readonly firms: Firm[];
  readonly byRegionSector: Map<string, Firm[]>;
  readonly byId: Map<string, Firm>;
}

export function createFirms(config: LabConfig): FirmWorld {
  const firms: Firm[] = [];
  const byRegionSector = new Map<string, Firm[]>();
  const byId = new Map<string, Firm>();
  for (const region of REGIONS) {
    for (const sector of SECTORS) {
      const list: Firm[] = [];
      for (let index = 0; index < config.firm.firmsPerRegionSector; index += 1) {
        const id = `${region.id}:${sector}:${index}`;
        const firm: Firm = {
          id,
          regionIndex: REGIONS.findIndex((entry) => entry.id === region.id),
          sector,
          account: `firm:${id}:cup`,
          workers: 0,
          capital: config.firm.initialCapitalCup,
          inventory: config.firm.initialInventoryUnits,
          inputStock:
            sector === 'goods' || sector === 'transport' || sector === 'services' ? 500 : 0,
          inputUnitCost: config.market.materialsPriceCup,
          inputCostToday: 0,
          price: initialPrice(config, sector),
          unitCost: initialPrice(config, sector),
          revenueToday: 0,
          costToday: 0,
          wagesPaidToday: 0,
          profitToday: 0,
          productionToday: 0,
          salesToday: 0,
          unmetDemandToday: 0,
          arrears: 0,
          changes: [],
          active: true,
          bankruptDay: null,
          loanPrincipal: 0,
          loanInterestAccrued: 0,
          loanArrears: 0,
          outagesToday: 0,
          distressDays: 0,
          demandEwma: Math.max(
            1,
            config.firm.initialInventoryUnits / Math.max(1, config.firm.targetCoverageDays),
          ),
        };
        firms.push(firm);
        list.push(firm);
        byId.set(id, firm);
      }
      byRegionSector.set(`${region.id}:${sector}`, list);
    }
  }
  return { firms, byRegionSector, byId };
}

export function initialPrice(config: LabConfig, sector: SectorId): number {
  switch (sector) {
    case 'food':
      return config.market.foodPriceCup;
    case 'goods':
      return config.market.goodsPriceCup;
    case 'materials':
      return config.market.materialsPriceCup;
    case 'services':
      return config.market.servicesPriceCup;
    case 'transport':
      return config.market.transportFareCup;
  }
}

export function firmsInRegion(world: FirmWorld, regionIndex: number, sector: SectorId): Firm[] {
  const region = REGIONS[regionIndex];
  if (!region) return [];
  return world.byRegionSector.get(`${region.id}:${sector}`) ?? [];
}

export function activeFirms(world: FirmWorld, sector?: SectorId): Firm[] {
  return world.firms.filter(
    (firm) => firm.active && (sector === undefined || firm.sector === sector),
  );
}

export interface ProductionInput {
  readonly firm: Firm;
  readonly energyCoverage: number;
  readonly demandUnits: number;
  readonly inputCostShockBp: number;
  readonly config: LabConfig;
}

export interface ProductionResult {
  readonly output: number;
  readonly materialsUsed: number;
  readonly materialsShortfall: number;
  readonly energyShortfall: number;
  readonly workerShortfall: number;
  readonly unitCost: number;
}

/**
 * Producción diaria. El trabajador es el límite principal; la energía y los
 * insumos pueden reducirlo. La producción no puede superar la capacidad de los
 * trabajadores ni consumir insumos inexistentes.
 */
export function produce(input: ProductionInput): ProductionResult {
  const { firm, config } = input;
  const recipe = RECIPES[firm.sector];
  if (!firm.active || firm.workers <= 0) {
    return {
      output: 0,
      materialsUsed: 0,
      materialsShortfall: 0,
      energyShortfall: 0,
      workerShortfall: 0,
      unitCost: firm.unitCost,
    };
  }
  const desired = firm.workers * recipe.productivity;
  const energyNeeded = firm.workers * recipe.energyPerWorker;
  const energyAvailable = energyNeeded * Math.min(1, Math.max(0, input.energyCoverage));
  const energyFactor = energyNeeded === 0 ? 1 : energyAvailable / energyNeeded;
  firm.outagesToday = energyFactor < 1 ? 1 : 0;

  const materialsPerUnit = recipe.materialsPer100Units / 100;
  const maxByInputs =
    materialsPerUnit === 0 ? Number.POSITIVE_INFINITY : firm.inputStock / materialsPerUnit;
  const output = Math.max(0, Math.floor(Math.min(desired * energyFactor, maxByInputs)));
  const materialsNeeded = Math.ceil(output * materialsPerUnit);
  const materialsUsed = Math.min(firm.inputStock, materialsNeeded);
  const materialsShortfall = Math.max(0, materialsNeeded - materialsUsed);
  firm.inputStock -= materialsUsed;
  firm.inventory += output;
  firm.productionToday = output;

  const wagesPerUnit = output > 0 ? (firm.workers * config.firm.privateWageCupDay) / output : 0;
  const materialsCostPerUnit = output > 0 ? (materialsUsed * firm.inputUnitCost) / output : 0;
  firm.inputCostToday += Math.round(materialsUsed * firm.inputUnitCost);
  void materialsCostPerUnit;
  const maintenancePerUnit =
    output > 0 ? (firm.capital * config.firm.maintenanceBpDay) / 10_000 / output : 0;
  const inputPrice = (config.market.materialsPriceCup * input.inputCostShockBp) / 10_000;
  const materialsCost = materialsUsed * (materialsPerUnit === 0 ? 0 : inputPrice);
  const totalCost =
    firm.workers * config.firm.privateWageCupDay +
    materialsCost +
    (firm.capital * config.firm.maintenanceBpDay) / 10_000;
  firm.unitCost = output > 0 ? Math.round(totalCost / output) : firm.unitCost;
  void wagesPerUnit;
  void maintenancePerUnit;

  firm.costToday += Math.round(totalCost);
  firm.wagesPaidToday = firm.workers * config.firm.privateWageCupDay;
  void input.demandUnits;
  return {
    output,
    materialsUsed,
    materialsShortfall,
    energyShortfall: Math.max(0, Math.round(energyNeeded - energyAvailable)),
    workerShortfall: 0,
    unitCost: firm.unitCost,
  };
}

export interface PriceUpdateInput {
  readonly firm: Firm;
  readonly config: LabConfig;
  readonly demandUnits: number;
  readonly inputCostShockBp: number;
  readonly collusionMarkupBp: number;
}

/**
 * Formación de precio: ancla de coste + margen, ajustada por cobertura de
 * inventario y suavizada. Se descartó la subasta de tâtonnement pura porque
 * oscila en mercados con retardo; el ancla de coste evita espirales especulativas.
 */
export function updateFirmPrice(input: PriceUpdateInput): number {
  const { firm, config } = input;
  const targetCoverage = config.firm.targetCoverageDays;
  const coverage =
    input.demandUnits <= 0 ? targetCoverage : firm.inventory / Math.max(1, input.demandUnits);
  const elasticity = config.market.scarcityElasticityBp / 10_000;
  const scarcity = Math.min(
    4,
    Math.max(0.6, (targetCoverage / Math.max(0.25, coverage)) ** (elasticity / 2)),
  );
  const anchor = Math.max(
    1,
    Math.round(
      firm.unitCost * (1 + config.firm.targetMarginBp / 10_000 + input.collusionMarkupBp / 10_000),
    ),
  );
  const target = Math.min(anchor * 6, Math.max(1, Math.round(anchor * scarcity)));
  const smoothing = config.firm.priceAdjustmentBp / 10_000;
  const next = Math.max(1, Math.round(firm.price + (target - firm.price) * smoothing));
  firm.price = next;
  void input.inputCostShockBp;
  return next;
}

export interface WagePayment {
  readonly paid: number;
  readonly shortfall: number;
  readonly laidOff: number;
}

/**
 * Paga la nómina. Si la empresa no puede cubrirla, paga una fracción uniforme,
 * registra la deuda y reduce plantilla de forma determinista (nunca al azar).
 */
export function payWages(firm: Firm, cashAvailable: number, wagePerWorker: number): WagePayment {
  const required = firm.workers * wagePerWorker;
  if (required === 0) return { paid: 0, shortfall: 0, laidOff: 0 };
  if (cashAvailable >= required) return { paid: required, shortfall: 0, laidOff: 0 };
  const payableWorkers = Math.floor(cashAvailable / wagePerWorker);
  const paid = payableWorkers * wagePerWorker;
  const shortfall = required - paid;
  const laidOff = Math.min(
    firm.workers,
    Math.max(1, Math.ceil((firm.workers - payableWorkers) / 2)),
  );
  firm.arrears += shortfall;
  firm.workers = Math.max(0, firm.workers - laidOff);
  return { paid, shortfall, laidOff };
}

/** Reparte los ingresos de una venta regional entre empresas según su inventario. */
export function splitRevenue(
  amount: number,
  firms: readonly Firm[],
): { firm: Firm; amount: number }[] {
  const weights = firms.map((firm) => Math.max(0, Math.floor(firm.inventory)));
  if (weights.length === 0 || weights.every((weight) => weight === 0)) return [];
  const parts = allocate(amount, weights);
  return firms
    .map((firm, index) => ({ firm, amount: parts[index] ?? 0 }))
    .filter((entry) => entry.amount > 0);
}

export function sectorUnitCost(world: FirmWorld, regionIndex: number, sector: SectorId): number {
  const firms = firmsInRegion(world, regionIndex, sector).filter((firm) => firm.active);
  if (firms.length === 0) return 0;
  return Math.round(firms.reduce((acc, firm) => acc + firm.unitCost, 0) / firms.length);
}
