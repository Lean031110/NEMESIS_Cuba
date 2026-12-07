/** Ejecución de baterías de escenarios con varias semillas y agregación. */

import { createSimulation, type SimulationResult } from '../engine/simulation.ts';
import type { ConfigOverride } from '../config.ts';
import type { Finding, ScenarioSummary, Severity } from '../metrics/types.ts';
import { DEFAULT_SEEDS, SCENARIOS, getScenario, type ScenarioDefinition } from './catalog.ts';

export interface ScenarioRun {
  readonly definition: ScenarioDefinition;
  readonly seed: number;
  readonly result: SimulationResult;
}

export interface SuiteOptions {
  readonly scenarioIds?: readonly string[];
  readonly seeds?: readonly number[];
  readonly days?: number;
  readonly baseOverrides?: ConfigOverride;
  readonly onProgress?: (message: string) => void;
}

export function runScenarioWithSeed(
  definition: ScenarioDefinition,
  seed: number,
  options: { days?: number; baseOverrides?: ConfigOverride } = {},
): ScenarioRun {
  const days = options.days ?? definition.days;
  const shocks = options.baseOverrides?.shocks ?? definition.overrides.shocks;
  // Un choque programado más allá del horizonte solicitado no llega a ocurrir.
  // Se desactiva en lugar de rechazar la ejecución: es válido correr un escenario
  // de 1.825 días a 90 días para compararlo con el resto de la suite.
  const shockBeyondHorizon =
    shocks !== undefined && (shocks.durationDays ?? 0) > 0 && (shocks.startDay ?? -1) >= days;
  const overrides: ConfigOverride = {
    ...definition.overrides,
    ...options.baseOverrides,
    scenarioId: definition.id,
    seed,
    days,
    ...(shockBeyondHorizon ? { shocks: { startDay: -1, durationDays: 0 } } : {}),
  };
  const simulation = createSimulation(overrides);
  const result = simulation.run();
  return { definition, seed, result };
}

export function runSuite(options: SuiteOptions = {}): ScenarioRun[] {
  const ids = options.scenarioIds ?? SCENARIOS.map((scenario) => scenario.id);
  const seeds = options.seeds ?? DEFAULT_SEEDS;
  const runs: ScenarioRun[] = [];
  for (const id of ids) {
    const definition = getScenario(id);
    for (const seed of seeds) {
      options.onProgress?.(`${id} · semilla ${seed} · ${options.days ?? definition.days} días`);
      runs.push(
        runScenarioWithSeed(definition, seed, {
          days: options.days,
          baseOverrides: options.baseOverrides,
        }),
      );
    }
  }
  return runs;
}

export interface AggregatedScenario {
  readonly id: string;
  readonly name: string;
  readonly runs: number;
  readonly summary: ScenarioSummary;
}

const SEVERITY_ORDER: Record<Severity, number> = { info: 0, warning: 1, critical: 2 };

function mergeFindings(runs: readonly ScenarioRun[]): Finding[] {
  const map = new Map<string, Finding>();
  for (const run of runs) {
    for (const finding of run.result.summary.findings) {
      const existing = map.get(finding.code);
      if (!existing || SEVERITY_ORDER[finding.severity] > SEVERITY_ORDER[existing.severity]) {
        map.set(finding.code, finding);
      }
    }
  }
  return [...map.values()].sort(
    (a, b) =>
      SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity] || a.code.localeCompare(b.code),
  );
}

/** Media de las métricas numéricas; los peores casos se conservan para riesgo. */
export function aggregateRuns(runs: readonly ScenarioRun[]): AggregatedScenario[] {
  const byScenario = new Map<string, ScenarioRun[]>();
  for (const run of runs) {
    const list = byScenario.get(run.definition.id) ?? [];
    list.push(run);
    byScenario.set(run.definition.id, list);
  }
  const result: AggregatedScenario[] = [];
  for (const [id, group] of byScenario) {
    const first = group[0];
    if (!first) continue;
    const summaries = group.map((run) => run.result.summary);
    const avg = (pick: (summary: ScenarioSummary) => number): number =>
      Math.round(summaries.reduce((acc, summary) => acc + pick(summary), 0) / summaries.length);
    const max = (pick: (summary: ScenarioSummary) => number): number =>
      Math.max(...summaries.map(pick));
    const min = (pick: (summary: ScenarioSummary) => number): number =>
      Math.min(...summaries.map(pick));
    const ginis = summaries
      .map((summary) => summary.avgGini)
      .filter((value): value is number => value !== null);
    const summary: ScenarioSummary = {
      scenarioId: id,
      seed: first.seed,
      days: avg((summary) => summary.days),
      households: first.result.config.household.households,
      startCpi: avg((summary) => summary.startCpi),
      endCpi: avg((summary) => summary.endCpi),
      annualInflationBp: avg((summary) => summary.annualInflationBp),
      warmupInflationBp: avg((summary) => summary.warmupInflationBp),
      maxMonthlyInflationBp: max((summary) => summary.maxMonthlyInflationBp),
      m1Start: avg((summary) => summary.m1Start),
      m1End: avg((summary) => summary.m1End),
      m1GrowthBpYear: avg((summary) => summary.m1GrowthBpYear),
      issuedNet: avg((summary) => summary.issuedNet),
      sourcesCup: avg((summary) => summary.sourcesCup),
      sinksCup: avg((summary) => summary.sinksCup),
      avgGini:
        ginis.length === 0 ? null : ginis.reduce((acc, value) => acc + value, 0) / ginis.length,
      giniEnd: avg((summary) => summary.giniEnd ?? 0),
      avgUnemploymentBp: avg((summary) => summary.avgUnemploymentBp),
      maxUnemploymentBp: max((summary) => summary.maxUnemploymentBp),
      avgMedianIncome: avg((summary) => summary.avgMedianIncome),
      foodMissedUnits: avg((summary) => summary.foodMissedUnits),
      avgCoverageDays: avg((summary) => summary.avgCoverageDays),
      minCoverageDays: min((summary) => summary.minCoverageDays),
      minEnergyCoverageBp: min((summary) => summary.minEnergyCoverageBp),
      firmsStart: avg((summary) => summary.firmsStart),
      firmsEnd: avg((summary) => summary.firmsEnd),
      bankruptcies: avg((summary) => summary.bankruptcies),
      firmProfitEnd: avg((summary) => summary.firmProfitEnd),
      treasuryStart: avg((summary) => summary.treasuryStart),
      treasuryEnd: avg((summary) => summary.treasuryEnd),
      treasuryArrearsEnd: avg((summary) => summary.treasuryArrearsEnd),
      treasuryCoverageDays: avg((summary) => summary.treasuryCoverageDays),
      taxRevenueTotal: avg((summary) => summary.taxRevenueTotal),
      publicWagesTotal: avg((summary) => summary.publicWagesTotal),
      procurementTotal: avg((summary) => summary.procurementTotal),
      remittanceTotal: avg((summary) => summary.remittanceTotal),
      remittanceBudgetLeft: avg((summary) => summary.remittanceBudgetLeft),
      bankDepositsEnd: avg((summary) => summary.bankDepositsEnd),
      bankLiquidityBp: avg((summary) => summary.bankLiquidityBp),
      bankNplBp: avg((summary) => summary.bankNplBp),
      bankLoansEnd: avg((summary) => summary.bankLoansEnd),
      bankWriteOffs: avg((summary) => summary.bankWriteOffs),
      premiumCuprConverted: avg((summary) => summary.premiumCuprConverted),
      premiumCuprSpent: avg((summary) => summary.premiumCuprSpent),
      premiumCupAdvantageBp: null,
      findings: mergeFindings(group),
      reconciles: group.every((run) => run.result.summary.reconciles),
      runtimeMs: avg((summary) => summary.runtimeMs),
    };
    result.push({ id, name: first.definition.name, runs: group.length, summary });
  }
  return result.sort((a, b) => a.id.localeCompare(b.id));
}
