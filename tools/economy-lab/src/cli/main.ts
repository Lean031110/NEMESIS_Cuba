#!/usr/bin/env node
/**
 * Interfaz de línea de comandos del laboratorio.
 *
 * Comandos:
 *   list
 *   run --scenario baseline --seed 42 --days 365 --households 5000 --out DIR
 *   suite --scenarios all|id1,id2 --seeds 1,2,3 --days 365 --out DIR
 *   mission --seeds 20261203,7 --days 365 --out DIR   (14 escenarios de la misión)
 *   sensitivity --param market.salesTaxBp --values 0,800,1200 --scenario fiscal-balanced
 *   benchmark --agents 1000,10000 --days 30
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BASE_CONFIG } from '../config.ts';
import { runScenarioWithSeed, runSuite, aggregateRuns } from '../scenarios/suite.ts';
import { SCENARIOS, getScenario, MISSION_SEEDS } from '../scenarios/catalog.ts';
import { aggregateMission, missionReport, runMissionSuite } from '../scenarios/mission.ts';
import { assertConfigPath, runSensitivity } from '../scenarios/sensitivity.ts';
import { formatCup } from '../core/money.ts';
import { runBenchmark, benchmarkReport } from '../scenarios/benchmark.ts';
import { comparisonReport, methodReport, scenarioReport } from '../reporting/markdown.ts';
import { seriesToCsv } from '../reporting/csv.ts';
import { toJson } from '../reporting/json.ts';
import { listParameters, pendingParameters } from '../parameters/registry.ts';
import { ENGINE_VERSION, SCENARIO_CATALOG_VERSION } from '../version.ts';

function arg(name: string, fallback?: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0) {
    const value = process.argv[index + 1];
    if (value === undefined || value.startsWith('--'))
      throw new Error(`falta valor para --${name}`);
    return value;
  }
  return fallback;
}

function numberArg(name: string, fallback: number): number {
  const raw = arg(name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || !Number.isInteger(value))
    throw new Error(`--${name} debe ser entero`);
  return value;
}

function listArg(name: string, fallback: string[]): string[] {
  const raw = arg(name);
  if (!raw) return fallback;
  return raw
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

function outDir(): string {
  const dir = resolve(arg('out', 'reports/examples') ?? 'reports/examples');
  mkdirSync(dir, { recursive: true });
  return dir;
}

function write(path: string, content: string): void {
  writeFileSync(path, content, 'utf8');
  process.stdout.write(`escrito ${path}\n`);
}

function printHelp(): void {
  process.stdout.write(`Laboratorio económico NÉMESIS CUBA

Comandos:
  list
  run --scenario <id> --seed <n> --days <n> --households <n> --out <dir>
  suite --scenarios all|<id,id> --seeds <n,n> --days <n> --out <dir>
  sensitivity --param <ruta> --values <n,n> --scenario <id> --days <n>
  benchmark --agents <n,n> --days <n>
  parameters

Todos los valores económicos son TEST_ONLY. El laboratorio no es el backend del juego.
`);
}

function commandList(): void {
  process.stdout.write('Escenarios disponibles:\n');
  for (const scenario of SCENARIOS) {
    process.stdout.write(
      `  ${scenario.id.padEnd(22)} ${scenario.days.toString().padStart(5)} d  ${scenario.category.padEnd(10)} ${scenario.name}\n`,
    );
  }
}

function commandParameters(): void {
  process.stdout.write('Parámetros registrados (docs/status/44):\n');
  for (const parameter of listParameters()) {
    const value = parameter.testOnlyValue === null ? 'n/d' : String(parameter.testOnlyValue);
    process.stdout.write(
      `  ${parameter.id.padEnd(11)} ${parameter.status.padEnd(20)} prueba=${value.padEnd(8)} ${parameter.name}\n`,
    );
  }
  process.stdout.write(`\nPendientes de aprobación: ${pendingParameters().length}\n`);
}

function commandRun(): void {
  const id = arg('scenario', 'baseline') ?? 'baseline';
  const definition = getScenario(id);
  const seed = numberArg('seed', definition.days > 400 ? 7 : 20261203);
  const days = numberArg('days', definition.days);
  const households = arg('households');
  const overrides = households
    ? {
        ...definition.overrides,
        household: { ...definition.overrides.household, households: Number(households) },
      }
    : definition.overrides;
  const run = runScenarioWithSeed(definition, seed, { days, baseOverrides: overrides });
  const dir = outDir();
  const base = `${id}-seed${seed}`;
  write(join(dir, `${base}.md`), scenarioReport(run.result, definition));
  write(join(dir, `${base}.csv`), seriesToCsv(run.result.series));
  write(
    join(dir, `${base}.json`),
    toJson(run.result, { includeSeries: false, includeConfig: true }),
  );
  process.stdout.write(
    `\n${definition.name}: ${run.result.summary.reconciles ? 'contabilidad cuadrada' : 'FALLO CONTABLE'}; ` +
      `inflación anual ${(run.result.summary.annualInflationBp / 100).toFixed(2)} %; ` +
      `${run.result.summary.findings.length} hallazgos.\n`,
  );
}

function commandSuite(): void {
  const requested = listArg('scenarios', ['all']);
  const scenarioIds = requested.includes('all')
    ? SCENARIOS.map((scenario) => scenario.id)
    : requested;
  const seeds = listArg('seeds', ['20261203', '7', '99']).map((value) => {
    const parsed = Number(value);
    if (!Number.isInteger(parsed)) throw new Error(`semilla inválida: ${value}`);
    return parsed;
  });
  const daysRaw = arg('days');
  const days = daysRaw === undefined ? undefined : numberArg('days', 365);
  const runs = runSuite({
    scenarioIds,
    seeds,
    days,
    onProgress: (message) => process.stdout.write(`· ${message}\n`),
  });
  const aggregated = aggregateRuns(runs);
  const dir = outDir();
  write(
    join(dir, 'comparison.md'),
    comparisonReport(
      aggregated.map((entry) => ({ summary: entry.summary, name: entry.name })),
      seeds,
    ),
  );
  write(
    join(dir, 'suite-summary.json'),
    `${JSON.stringify(
      {
        engineVersion: ENGINE_VERSION,
        scenarioCatalogVersion: SCENARIO_CATALOG_VERSION,
        seeds,
        days: days ?? null,
        scenarios: aggregated,
      },
      null,
      2,
    )}\n`,
  );
  const failures = runs.filter((run) => !run.result.summary.reconciles);
  process.stdout.write(
    `\n${runs.length} ejecuciones; ${failures.length} con fallo de conciliación.\n`,
  );
}

function commandMission(): void {
  const seedsRaw = arg('seeds');
  const seeds =
    seedsRaw === undefined
      ? [...MISSION_SEEDS]
      : seedsRaw.split(',').map((value) => {
          const parsed = Number(value);
          if (!Number.isInteger(parsed)) throw new Error(`semilla inválida: ${value}`);
          return parsed;
        });
  const days = numberArg('days', 365);
  const runs = runMissionSuite({
    seeds,
    days,
    onProgress: (message) => process.stdout.write(`· ${message}\n`),
  });
  const entries = aggregateMission(runs);
  const dir = outDir();
  write(join(dir, 'mission-report.md'), missionReport(entries, seeds));
  write(
    join(dir, 'mission-summary.json'),
    `${JSON.stringify({ engineVersion: ENGINE_VERSION, scenarioCatalogVersion: SCENARIO_CATALOG_VERSION, seeds, days, scenarios: entries }, null, 2)}\n`,
  );
  const failures = runs.filter((run) => !run.result.summary.reconciles);
  process.stdout.write(
    `\n${runs.length} ejecuciones; ${failures.length} con fallo de conciliación.\n`,
  );
}

function commandSensitivity(): void {
  const parameter = arg('param');
  if (!parameter) throw new Error('falta --param');
  assertConfigPath(BASE_CONFIG, parameter);
  const values = listArg('values', ['0', '500', '1000']).map((value) => {
    const parsed = Number(value);
    if (!Number.isInteger(parsed)) throw new Error(`valor inválido: ${value}`);
    return parsed;
  });
  const result = runSensitivity({
    parameter,
    values,
    scenarioId: arg('scenario', 'baseline') ?? 'baseline',
    seed: numberArg('seed', 20261203),
    days: numberArg('days', 180),
  });
  const lines = [
    `# Sensibilidad: ${result.parameter}`,
    '',
    `Escenario \`${result.scenarioId}\`, semilla ${result.seed}, ${result.days} días. Valores TEST_ONLY.`,
    '',
    '| Valor | Inflación anual | Arranque | M1 final | Tesorería final | Desempleo | Gini medio | Conciliación |',
    '|---|---|---|---|---|---|---|---|',
  ];
  for (const point of result.points) {
    const s = point.summary;
    lines.push(
      `| ${point.value} | ${(s.annualInflationBp / 100).toFixed(2)} % | ${(s.warmupInflationBp / 100).toFixed(2)} % | ${formatCup(s.m1End)} | ${formatCup(s.treasuryEnd)} | ${(s.avgUnemploymentBp / 100).toFixed(2)} % | ${s.avgGini === null ? 'n/d' : s.avgGini.toFixed(3)} | ${s.reconciles ? 'sí' : 'NO'} |`,
    );
  }
  lines.push('');
  const dir = outDir();
  write(join(dir, `sensitivity-${parameter.replace(/\./g, '-')}.md`), `${lines.join('\n')}\n`);
  write(
    join(dir, `sensitivity-${parameter.replace(/\./g, '-')}.json`),
    `${JSON.stringify(result, null, 2)}\n`,
  );
}

function commandBenchmark(): void {
  const agentCounts = listArg('agents', ['1000', '10000']).map((value) => {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`agentes inválidos: ${value}`);
    return parsed;
  });
  const days = numberArg('days', 30);
  const points = runBenchmark({ agentCounts, days, seed: 20261203 });
  const dir = outDir();
  write(join(dir, 'benchmark.md'), benchmarkReport(points));
  write(join(dir, 'benchmark.json'), `${JSON.stringify({ seed: 20261203, points }, null, 2)}\n`);
}

function commandMethod(): void {
  const dir = outDir();
  write(join(dir, 'economic-model.md'), methodReport());
}

function main(): void {
  const command = process.argv[2] ?? 'help';
  if (command === 'help' || command === '--help') return printHelp();
  if (command === 'list') return commandList();
  if (command === 'parameters') return commandParameters();
  if (command === 'run') return commandRun();
  if (command === 'suite') return commandSuite();
  if (command === 'mission') return commandMission();
  if (command === 'sensitivity') return commandSensitivity();
  if (command === 'benchmark') return commandBenchmark();
  if (command === 'method') return commandMethod();
  throw new Error(`comando desconocido: ${command}`);
}

try {
  main();
} catch (error) {
  process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
