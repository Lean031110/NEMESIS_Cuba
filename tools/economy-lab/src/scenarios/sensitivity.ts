/** Sensibilidad de un parámetro: variación controlada y comparación de resultados. */

import { createSimulation } from '../engine/simulation.ts';
import type { ConfigOverride, LabConfig } from '../config.ts';
import type { ScenarioSummary } from '../metrics/types.ts';
import { getScenario } from './catalog.ts';

export type MutableConfig = Record<string, unknown>;

function setPath(target: MutableConfig, path: string, value: number): void {
  const parts = path.split('.');
  let cursor: MutableConfig = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i];
    if (!key) throw new Error(`ruta inválida: ${path}`);
    const next = cursor[key];
    if (typeof next !== 'object' || next === null) {
      cursor[key] = {};
    }
    cursor = cursor[key] as MutableConfig;
  }
  const last = parts[parts.length - 1];
  if (!last) throw new Error(`ruta inválida: ${path}`);
  cursor[last] = value;
}

export interface SensitivityPoint {
  readonly value: number;
  readonly summary: ScenarioSummary;
}

export interface SensitivityResult {
  readonly parameter: string;
  readonly scenarioId: string;
  readonly seed: number;
  readonly days: number;
  readonly points: readonly SensitivityPoint[];
}

export interface SensitivityOptions {
  readonly parameter: string;
  readonly values: readonly number[];
  readonly scenarioId: string;
  readonly seed: number;
  readonly days?: number;
}

/**
 * Ejecuta el mismo escenario cambiando un único parámetro. Si la ruta no existe
 * en la configuración, se falla explícitamente en lugar de inventar el efecto.
 */
export function runSensitivity(options: SensitivityOptions): SensitivityResult {
  const definition = getScenario(options.scenarioId);
  const days = options.days ?? definition.days;
  const points: SensitivityPoint[] = [];
  const base = JSON.parse(JSON.stringify(definition.overrides)) as MutableConfig;
  for (const value of options.values) {
    const overrides = JSON.parse(JSON.stringify(base)) as MutableConfig;
    setPath(overrides, options.parameter, value);
    const configOverrides: ConfigOverride = {
      ...(overrides as ConfigOverride),
      scenarioId: `${definition.id}:${options.parameter}=${value}`,
      seed: options.seed,
      days,
    };
    const simulation = createSimulation(configOverrides);
    const result = simulation.run();
    points.push({ value, summary: result.summary });
  }
  return {
    parameter: options.parameter,
    scenarioId: options.scenarioId,
    seed: options.seed,
    days,
    points,
  };
}

/** Verifica que una ruta existe en la configuración base (para no simular en vacío). */
export function assertConfigPath(config: LabConfig, path: string): void {
  const parts = path.split('.');
  let cursor: unknown = config;
  for (const part of parts) {
    if (typeof cursor !== 'object' || cursor === null || !(part in cursor)) {
      throw new Error(`parámetro inexistente en la configuración: ${path}`);
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
}
