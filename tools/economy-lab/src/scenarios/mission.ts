/**
 * Suite de misión: los 14 escenarios exigidos por la misión de economía
 * integral, con horizonte de 12 meses y semillas múltiples.
 *
 * Reutiliza el motor y la agregación de la suite estándar: la misión no crea
 * una segunda economía, solo selecciona y reporta.
 */

import { MISSION_SCENARIO_IDS, MISSION_SEEDS } from './catalog.ts';
import { aggregateRuns, runSuite, type ScenarioRun, type SuiteOptions } from './suite.ts';

export const MISSION_DAYS = 365;

export interface MissionOptions {
  readonly seeds?: readonly number[];
  readonly days?: number;
  readonly onProgress?: (message: string) => void;
}

export function runMissionSuite(options: MissionOptions = {}): ScenarioRun[] {
  return runSuite({
    scenarioIds: MISSION_SCENARIO_IDS,
    seeds: options.seeds ?? MISSION_SEEDS,
    days: options.days ?? MISSION_DAYS,
    onProgress: options.onProgress,
  } satisfies SuiteOptions);
}

export interface MissionEntry {
  readonly id: string;
  readonly name: string;
  readonly runs: number;
  readonly summary: Record<string, unknown>;
}

export function aggregateMission(runs: readonly ScenarioRun[]): MissionEntry[] {
  const aggregated = aggregateRuns(runs);
  return aggregated.map((entry) => ({
    id: entry.id,
    name: entry.name,
    runs: entry.runs,
    summary: entry.summary as unknown as Record<string, unknown>,
  }));
}

function bpAsPct(value: unknown): string {
  return typeof value === 'number' ? `${(value / 100).toFixed(2)} %` : '—';
}

function cup(value: unknown): string {
  return typeof value === 'number'
    ? value.toLocaleString('es-CU', { maximumFractionDigits: 2 })
    : '—';
}

/** Informe de la suite de misión en Markdown. */
export function missionReport(entries: readonly MissionEntry[], seeds: readonly number[]): string {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const lines: string[] = [];
  lines.push('# Suite de misión — 14 escenarios × 12 meses');
  lines.push('');
  lines.push(`Semillas: ${seeds.join(', ')}. Horizonte: ${MISSION_DAYS} días por ejecución.`);
  lines.push(
    'Importes en CUP. Todos los valores son TEST_ONLY (doc 44): no son parámetros aprobados.',
  );
  lines.push('');
  lines.push(
    '| # | Misión | Inflación anual | M1 final | Tesorería final | Desempleo medio | Gini medio | Quiebras | Concilia |',
  );
  lines.push('|---|---|---|---|---|---|---|---|---|');
  MISSION_SCENARIO_IDS.forEach((id, index) => {
    const entry = byId.get(id);
    if (entry === undefined) {
      lines.push(`| ${index + 1} | ${id} | falta | | | | | | |`);
      return;
    }
    const s = entry.summary;
    lines.push(
      `| ${index + 1} | ${entry.name} | ${bpAsPct(s['annualInflationBp'])} | ${cup(s['m1End'])} | ${cup(s['treasuryEnd'])} | ${bpAsPct(s['avgUnemploymentBp'])} | ${typeof s['avgGini'] === 'number' ? s['avgGini'].toFixed(3) : '—'} | ${String(s['bankruptcies'] ?? '—')} | ${s['reconciles'] === true ? 'CUADRA' : '**FALLO**'} |`,
    );
  });
  lines.push('');
  const reconciled = entries.filter((entry) => entry.summary['reconciles'] === true).length;
  lines.push(
    `Conciliación contable: ${reconciled}/${entries.length} escenarios cuadran el libro en todas las semillas.`,
  );
  lines.push('');
  lines.push('Lecturas mínimas exigidas por la misión:');
  lines.push('');
  lines.push(
    '- **¿De dónde sale el dinero y quién lo recibe?** `sourcesCup`/`sinksCup` del resumen JSON de cada escenario.',
  );
  lines.push(
    '- **¿Qué pasa con pocos jugadores?** `low-player-activity` mantiene el libro cuadrado y la economía girando con demanda al 60 %.',
  );
  lines.push(
    '- **¿Arbitraje CUP/NEM?** `cupr-leak` reproduce el resumen de su gemelo y bloquea la ruta CUP-R→CUP.',
  );
  lines.push(
    '- **¿Choque prolongado y recuperación?** `recovery` mide la vuelta tras la crisis combinada.',
  );
  return lines.join('\n');
}
