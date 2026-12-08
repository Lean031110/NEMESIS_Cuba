/**
 * Benchmark de rendimiento.
 *
 * Mide tiempo total, tiempo por agente-día y memoria residente aproximada.
 * Los tamaños son objetivos de ensayo (SERVER-001), no concurrencia real.
 */

import { createSimulation } from '../engine/simulation.ts';

export interface BenchmarkPoint {
  readonly agents: number;
  readonly days: number;
  readonly runtimeMs: number;
  readonly usPerAgentDay: number;
  readonly journalEntries: number;
  readonly eventsPerSecond: number;
  readonly heapUsedMb: number;
  readonly reconciles: boolean;
}

export interface BenchmarkOptions {
  readonly agentCounts: readonly number[];
  readonly days: number;
  readonly seed: number;
}

export function runBenchmark(options: BenchmarkOptions): BenchmarkPoint[] {
  const points: BenchmarkPoint[] = [];
  for (const agents of options.agentCounts) {
    if (typeof globalThis.gc === 'function') globalThis.gc();
    const before = process.memoryUsage().heapUsed;
    const started = performance.now();
    const simulation = createSimulation({
      days: options.days,
      seed: options.seed,
      scenarioId: `benchmark:${agents}`,
      household: { households: agents },
    });
    const result = simulation.run();
    const runtimeMs = performance.now() - started;
    const after = process.memoryUsage().heapUsed;
    points.push({
      agents,
      days: options.days,
      runtimeMs,
      usPerAgentDay: (runtimeMs * 1000) / (agents * options.days),
      journalEntries: result.journalSize,
      eventsPerSecond: Math.round((agents * options.days) / (runtimeMs / 1000)),
      heapUsedMb: Math.max(0, Math.round(((after - before) / (1024 * 1024)) * 10) / 10),
      reconciles: result.summary.reconciles,
    });
  }
  return points;
}

export function benchmarkReport(points: readonly BenchmarkPoint[]): string {
  const lines = [
    '# Informe de rendimiento',
    '',
    'Los tamaños son objetivos de ensayo TEST_ONLY y no representan concurrencia real del videojuego.',
    '',
    '| Agentes | Días | Tiempo | µs/agente-día | Agente-días/s | Entradas de libro | Heap Δ | Conciliación |',
    '|---|---|---|---|---|---|---|---|',
  ];
  for (const point of points) {
    lines.push(
      `| ${point.agents} | ${point.days} | ${(point.runtimeMs / 1000).toFixed(2)} s | ${point.usPerAgentDay.toFixed(2)} | ${point.eventsPerSecond} | ${point.journalEntries} | ${point.heapUsedMb} MB | ${point.reconciles ? 'sí' : 'NO'} |`,
    );
  }
  lines.push('');
  lines.push(
    'La memoria se mide como delta de heap antes/después y es una aproximación; no incluye memoria nativa del runtime.',
  );
  lines.push('');
  return `${lines.join('\n')}\n`;
}
