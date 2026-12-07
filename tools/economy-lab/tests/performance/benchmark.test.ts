import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBenchmark } from '../../src/scenarios/benchmark.ts';

test('1.000 y 10.000 agentes se simulan con contabilidad cuadrada y coste medido', () => {
  const points = runBenchmark({ agentCounts: [1_000, 10_000], days: 10, seed: 5 });
  assert.equal(points.length, 2);
  for (const point of points) {
    assert.equal(point.reconciles, true);
    assert.ok(point.runtimeMs > 0);
    assert.ok(point.usPerAgentDay > 0);
    assert.ok(point.journalEntries > 0);
  }
  // El coste por agente-día no debe explotar al multiplicar la población por diez.
  const [small, large] = points;
  assert.ok(small && large);
  assert.ok(
    large.usPerAgentDay < small.usPerAgentDay * 8,
    `escalado anómalo: ${small.usPerAgentDay} → ${large.usPerAgentDay}`,
  );
});
