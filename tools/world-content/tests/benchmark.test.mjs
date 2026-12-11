import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCatalog } from '../src/generate.mjs';
import { percentile, summarizeSamples, runBenchmark } from '../src/benchmark.mjs';
import { validateBundleObject } from '../src/pipeline.mjs';
import { contentHash } from '../src/catalog.mjs';

test('percentiles use nearest rank and never invent samples', () => {
  assert.equal(percentile([], 0.5), null);
  assert.equal(percentile([10], 0.95), 10);
  assert.equal(percentile([1, 2, 3, 4], 0.5), 2);
  assert.equal(percentile([1, 2, 3, 4], 0.95), 4);
  const summary = summarizeSamples([30, 10, 20]);
  assert.equal(summary.cold, 30);
  assert.equal(summary.median, 20);
  assert.equal(summary.min, 10);
  assert.equal(summary.max, 30);
  assert.equal(summary.count, 3);
});

test('the generator is deterministic and produces a valid, connected catalog', async () => {
  const first = generateCatalog({ locations: 1500, scenes: 8, seed: 20261208 });
  const second = generateCatalog({ locations: 1500, scenes: 8, seed: 20261208 });
  assert.equal(contentHash(first), contentHash(second));
  assert.notEqual(
    contentHash(first),
    contentHash(generateCatalog({ locations: 1500, scenes: 8, seed: 7 })),
  );

  const validated = await validateBundleObject(first, { id: first.id, name: first.name });
  assert.equal(validated.validation.valid, true);
  assert.equal(validated.graph.passableComponents().length, 1);
  assert.equal(
    validated.graph.connectableIds().length,
    1500 - 3 + 8,
    'territorial parents are excluded and the 8 scenes are part of the walkable network',
  );
});

test('runBenchmark measures every phase with repeated samples', async () => {
  const result = await runBenchmark({
    repeats: 3,
    scenarios: [{ name: 'test-only', locations: 120, scenes: 2 }],
  });
  assert.equal(result.scenarios.length, 1);
  const scenario = result.scenarios[0];
  for (const phase of [
    'generate',
    'schemaValidation',
    'indexCatalogs',
    'graphBuild',
    'fullValidation',
    'shortestPath',
    'contentHash',
  ]) {
    const measured = scenario.timings[phase];
    assert.equal(measured.samples.length, 3, `${phase} must keep every sample`);
    assert.equal(typeof measured.median, 'number');
    assert.ok(measured.min <= measured.median && measured.median <= measured.max);
  }
  assert.equal(typeof scenario.timings.graphFindingsCold.ms, 'number');
  assert.ok(Array.isArray(scenario.timings.graphFindingsWarm.samples));
  assert.equal(scenario.determinism.sameGeneratedHash, true);
  assert.equal(scenario.diagnostics.valid, true);
  assert.ok(scenario.memory.peakRssMb > 0);
  assert.ok(scenario.input.locations >= 120);
});

test('the benchmark reports the warning and component diagnostics instead of hiding them', async () => {
  const result = await runBenchmark({
    repeats: 1,
    scenarios: [{ name: 'diagnostics', locations: 400, scenes: 4 }],
  });
  const scenario = result.scenarios[0];
  assert.equal(typeof scenario.diagnostics.findingsByCode, 'object');
  assert.equal(scenario.diagnostics.components.walkableComponents, 1);
  assert.ok(scenario.diagnostics.components.allNodeComponents >= 1);
  assert.ok(scenario.diagnostics.counts.locations > 0);
});
