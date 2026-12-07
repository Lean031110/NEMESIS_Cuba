/**
 * Mercados regionales: inventario, demanda, precio y logística.
 *
 * El mercado no crea mercancía: cada unidad vendida descuenta inventario de una
 * empresa. Los precios se forman por coste + escasez con suavizado (ver
 * `updateFirmPrice`). Se compararon tres alternativas:
 *
 * 1. Subasta de tâtonnement pura: oscila y no converge con retardos de producción.
 * 2. Precio administrado fijo: oculta la escasez y produce desabastecimiento invisible.
 * 3. Coste + escasez suavizado (elegida): explicable, acotada y sin espirales.
 */

import type { LabConfig } from '../config.ts';
import { REGIONS, distanceKm, neighbors } from '../domain/geography.ts';
import type { SectorId } from '../domain/geography.ts';
import type { FirmWorld } from '../businesses/firms.ts';

export interface RegionalMarket {
  readonly regionIndex: number;
  /** Inventario físico ofrecido por empresas de la región, por bien. */
  readonly stock: Map<SectorId, number>;
  /** Demanda del día, en unidades. */
  readonly demand: Map<SectorId, number>;
  /** Precio de referencia observado (media ponderada por inventario). */
  readonly price: Map<SectorId, number>;
  /** Unidades que no pudieron comprarse por falta de stock. */
  readonly unmet: Map<SectorId, number>;
}

export function createMarkets(): RegionalMarket[] {
  return REGIONS.map((_, regionIndex) => ({
    regionIndex,
    stock: new Map(),
    demand: new Map(),
    price: new Map(),
    unmet: new Map(),
  }));
}

export function observeMarket(
  market: RegionalMarket,
  sector: SectorId,
  stock: number,
  price: number,
  demand: number,
): void {
  market.stock.set(sector, stock);
  market.price.set(sector, price);
  market.demand.set(sector, demand);
}

export interface ImportQuote {
  readonly regionIndex: number;
  readonly unitPrice: number;
  readonly freightPerUnit: number;
  readonly lossBp: number;
  readonly totalPerUnit: number;
  readonly distance: number;
}

/**
 * Cotiza importar una unidad desde regiones vecinas. El coste logístico crece con
 * la distancia y hay pérdida de mercancía, de modo que el arbitraje entre
 * provincias no es gratis ni instantáneo.
 */
export function importQuotes(
  fromRegionIndex: number,
  sector: SectorId,
  markets: readonly RegionalMarket[],
  config: LabConfig,
  transportCapacityBp: number,
): ImportQuote[] {
  const origin = REGIONS[fromRegionIndex];
  if (!origin) return [];
  const capacityFactor = Math.max(0, transportCapacityBp) / 10_000;
  const quotes: ImportQuote[] = [];
  for (const neighbor of neighbors(origin, 600)) {
    const targetIndex = REGIONS.findIndex((region) => region.id === neighbor.id);
    const market = markets[targetIndex];
    if (!market) continue;
    if ((market.stock.get(sector) ?? 0) <= 0) continue;
    const distance = distanceKm(origin, neighbor);
    const freight = Math.ceil(
      (config.market.freightCupPerUnit100km * distance) / 100 / Math.max(0.05, capacityFactor),
    );
    const unitPrice = market.price.get(sector) ?? 0;
    const totalPerUnit = Math.round(
      unitPrice / (1 - config.market.transportLossBp / 10_000) + freight,
    );
    quotes.push({
      regionIndex: targetIndex,
      unitPrice,
      freightPerUnit: freight,
      lossBp: config.market.transportLossBp,
      totalPerUnit,
      distance,
    });
  }
  return quotes.sort((a, b) => a.totalPerUnit - b.totalPerUnit || a.regionIndex - b.regionIndex);
}

/** Divisor de precio por escasez usado en informes regionales. */
export function priceDispersion(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const avg = values.reduce((acc, value) => acc + value, 0) / values.length;
  if (avg === 0) return 0;
  const variance = values.reduce((acc, value) => acc + (value - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance) / avg;
}

/** Cesta de consumo del índice de precios (pesos TEST_ONLY, suma 10000 bp). */
export const CPI_BASKET: Readonly<
  Record<'food' | 'goods' | 'services' | 'transport' | 'housing', number>
> = {
  food: 6_000,
  goods: 1_500,
  services: 1_000,
  transport: 500,
  housing: 1_000,
};

export function cpi(
  prices: Readonly<Record<'food' | 'goods' | 'services' | 'transport' | 'housing', number>>,
  base: Readonly<Record<'food' | 'goods' | 'services' | 'transport' | 'housing', number>>,
): number {
  let weighted = 0;
  for (const key of Object.keys(CPI_BASKET) as (keyof typeof CPI_BASKET)[]) {
    const weight = CPI_BASKET[key] / 10_000;
    const basePrice = base[key];
    if (basePrice <= 0) continue;
    weighted += weight * (prices[key] / basePrice);
  }
  return weighted * 10_000;
}

/** Paquete de bodega: una entrega por hogar y semana, con stock finito. */
export interface BodegaState {
  stockFoodUnits: number;
  deliveredThisWeek: number;
  rejectedDuplicates: number;
  rejectedNoStock: number;
  collectedByHousehold: Map<number, number>;
}

export function createBodega(): BodegaState {
  return {
    stockFoodUnits: 0,
    deliveredThisWeek: 0,
    rejectedDuplicates: 0,
    rejectedNoStock: 0,
    collectedByHousehold: new Map(),
  };
}

export interface BodegaClaim {
  readonly householdId: number;
  readonly week: number;
  readonly units: number;
}

/** Intenta entregar; la clave (hogar, semana) es idempotente aunque haya multicuenta. */
export function claimBodega(
  bodega: BodegaState,
  claim: BodegaClaim,
): { granted: boolean; reason?: string } {
  const previous = bodega.collectedByHousehold.get(claim.householdId);
  if (previous === claim.week) {
    bodega.rejectedDuplicates += 1;
    return { granted: false, reason: 'duplicate_household_week' };
  }
  if (bodega.stockFoodUnits < claim.units) {
    bodega.rejectedNoStock += 1;
    return { granted: false, reason: 'no_stock' };
  }
  bodega.stockFoodUnits -= claim.units;
  bodega.deliveredThisWeek += 1;
  bodega.collectedByHousehold.set(claim.householdId, claim.week);
  return { granted: true };
}

export function firmsForSector(world: FirmWorld, regionIndex: number, sector: SectorId): number {
  const region = REGIONS[regionIndex];
  if (!region) return 0;
  return (world.byRegionSector.get(`${region.id}:${sector}`) ?? []).filter((firm) => firm.active)
    .length;
}
