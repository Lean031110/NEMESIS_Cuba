/**
 * Red eléctrica agregada por región.
 *
 * No simula flujo físico: compara generación disponible con demanda y devuelve
 * cobertura. Un déficit reduce producción y confort, nunca destruye inventario
 * ni salarios ya devengados. La energía solar solo cubre la fracción declarada.
 */

import type { EnergyConfig } from '../config.ts';
import { REGIONS } from '../domain/geography.ts';

export interface RegionEnergyState {
  readonly regionIndex: number;
  generationCapacity: number;
  householdDemand: number;
  firmDemand: number;
  coverage: number;
  outageMinutes: number;
}

export function createEnergyState(_config: EnergyConfig): RegionEnergyState[] {
  return REGIONS.map((_, regionIndex) => ({
    regionIndex,
    generationCapacity: 0,
    householdDemand: 0,
    firmDemand: 0,
    coverage: 1,
    outageMinutes: 0,
  }));
}

export interface DispatchInput {
  readonly region: RegionEnergyState;
  readonly households: number;
  readonly firmWorkers: number;
  readonly config: EnergyConfig;
  readonly generationBp: number;
}

export interface DispatchResult {
  readonly coverage: number;
  readonly deficitUnits: number;
  readonly householdCoverage: number;
  readonly firmCoverage: number;
}

/**
 * Despacho con prioridad: primero hogares (carga esencial) y luego empresas.
 * Si el déficit es severo, ambos sufren; los cortes se expresan en cobertura,
 * no en destrucción de bienes.
 */
export function dispatchEnergy(input: DispatchInput): DispatchResult {
  const { region, config } = input;
  region.householdDemand = input.households * config.householdDemandUnits;
  region.firmDemand = input.firmWorkers * config.firmDemandUnitsPerWorker;
  const demand = region.householdDemand + region.firmDemand;
  const generation = Math.max(0, (region.generationCapacity * input.generationBp) / 10_000);
  const solar = (region.householdDemand * config.solarCoverageBp) / 10_000;
  const available = generation + solar;
  if (demand <= 0) {
    region.coverage = 1;
    return { coverage: 1, deficitUnits: 0, householdCoverage: 1, firmCoverage: 1 };
  }
  const coverage = Math.min(1, available / demand);
  const deficit = Math.max(0, demand - available);
  // Los hogares conservan al menos el 60 % de su demanda si hay algo de generación.
  const householdCoverage = coverage >= 1 ? 1 : Math.min(1, Math.max(0.6, coverage + 0.15));
  const firmAvailable = Math.max(0, available - region.householdDemand * householdCoverage);
  const firmCoverage = region.firmDemand <= 0 ? 1 : Math.min(1, firmAvailable / region.firmDemand);
  region.coverage = coverage;
  region.outageMinutes += coverage < 1 ? Math.round((1 - coverage) * 1440) : 0;
  return { coverage, deficitUnits: deficit, householdCoverage, firmCoverage };
}

/** Coste diario de mantenimiento de la red que paga la Tesorería (TEST_ONLY). */
export function gridMaintenanceCost(
  regions: readonly RegionEnergyState[],
  cupPerRegionDay: number,
): number {
  return regions.filter((region) => region.generationCapacity > 0).length * cupPerRegionDay;
}
