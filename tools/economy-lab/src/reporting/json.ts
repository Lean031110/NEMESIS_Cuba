/**
 * Exportación JSON reproducible de resultados.
 *
 * Cada informe declara la versión del motor, la huella de la configuración y la
 * huella de la serie determinista. `generatedAt` es fijo a propósito: la fecha de
 * ejecución no forma parte del resultado reproducible.
 */

import type { SimulationResult } from '../engine/simulation.ts';
import { configFingerprint } from '../config.ts';
import { hashSeed } from '../core/rng.ts';
import { ENGINE_VERSION, SCENARIO_CATALOG_VERSION, SCHEMA_VERSION } from '../version.ts';

export interface JsonExportOptions {
  readonly includeSeries: boolean;
  readonly includeConfig: boolean;
}

/** Huella de la serie determinista: excluye tiempos de ejecución. */
export function resultHash(result: SimulationResult): string {
  const payload = result.series
    .map((snapshot) =>
      [
        snapshot.day,
        snapshot.cpi,
        snapshot.m1,
        snapshot.treasuryCash,
        snapshot.foodPrice,
        snapshot.unemploymentBp,
        snapshot.bankNplBp,
        snapshot.bankWriteOffs,
        snapshot.cuprConverted,
        snapshot.reconciles,
      ].join(':'),
    )
    .join('|');
  return hashSeed(`${ENGINE_VERSION}:${payload}`).toString(16).padStart(8, '0');
}

export function configHash(result: SimulationResult): string {
  return hashSeed(configFingerprint(result.config)).toString(16).padStart(8, '0');
}

export function toJson(
  result: SimulationResult,
  options: JsonExportOptions = { includeSeries: true, includeConfig: true },
): string {
  const payload = {
    schema: SCHEMA_VERSION,
    engineVersion: ENGINE_VERSION,
    scenarioCatalogVersion: SCENARIO_CATALOG_VERSION,
    generatedAt: new Date(0).toISOString(),
    configHash: configHash(result),
    resultHash: resultHash(result),
    summary: result.summary,
    checks: {
      conservation: result.ledgerBalanced ?? true,
      reconciliation: result.summary.reconciles,
      journalSize: result.journalSize,
      invariantFailures: result.invariantFailures,
      reconciles: result.summary.reconciles,
    },
    config: options.includeConfig ? result.config : undefined,
    series: options.includeSeries ? result.series : undefined,
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/** Huella estable para comparar dos ejecuciones (determinismo). */
export function resultFingerprint(result: SimulationResult): string {
  const last = result.series[result.series.length - 1];
  const first = result.series[0];
  return JSON.stringify({
    scenario: result.summary.scenarioId,
    seed: result.summary.seed,
    days: result.summary.days,
    households: result.summary.households,
    firstCpi: first?.cpi,
    lastCpi: last?.cpi,
    m1: last?.m1,
    treasury: last?.treasuryCash,
    issued: last?.issuedNet,
    journal: result.journalSize,
    failures: result.invariantFailures.length,
  });
}
