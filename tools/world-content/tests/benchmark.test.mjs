import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCatalog } from '../src/generate.mjs';
import { contentHash } from '../src/catalog.mjs';
import { bundleFromObject } from '../src/loader.mjs';
import { compileSchema } from '../src/json-schema.mjs';
import { loadSchema } from '../src/loader.mjs';
import { indexCatalogs, validateCatalogBundle } from '../src/validator.mjs';
import { RouteGraph } from '../src/route-graph.mjs';

test('the generator is deterministic for a fixed seed', () => {
  const a = generateCatalog({ locations: 400, scenes: 6, seed: 7 });
  const b = generateCatalog({ locations: 400, scenes: 6, seed: 7 });
  assert.equal(contentHash(a), contentHash(b));
  const c = generateCatalog({ locations: 400, scenes: 6, seed: 8 });
  assert.notEqual(contentHash(a), contentHash(c));
});

test('the generator produces exactly the requested location count', () => {
  const bundle = generateCatalog({ locations: 500, scenes: 5 });
  assert.equal(bundle.locations.length, 500);
  assert.equal(bundle.scenes.length, 5);
  assert.ok(bundle.connections.length >= 400);
});

test('a generated 1500-location catalog validates and stays connected', async () => {
  const bundle = generateCatalog({ locations: 1500, scenes: 12 });
  const { catalogs } = bundleFromObject(bundle, { id: bundle.id, name: bundle.name });
  const schema = compileSchema(await loadSchema());
  const index = indexCatalogs(catalogs);
  const graph = RouteGraph.fromIndex(index);
  const validation = validateCatalogBundle(catalogs, schema, { graph, index });
  assert.equal(validation.counts.errors, 0, JSON.stringify(validation.findings.filter((f) => f.severity === 'error').slice(0, 3)));
  assert.equal(validation.counts.locations, 1500);
  const connectable = graph.connectableIds();
  const componentOf = new Map();
  graph.components().forEach((group, i) => group.forEach((id) => componentOf.set(id, i)));
  assert.equal(new Set(connectable.map((id) => componentOf.get(id))).size, 1);
});

test('a 10000-location catalog can be generated and hashed', () => {
  const started = process.hrtime.bigint();
  const bundle = generateCatalog({ locations: 10000, scenes: 25 });
  const hash = contentHash(bundle);
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  assert.equal(bundle.locations.length, 10000);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.ok(elapsedMs < 60000, `generation and hashing took ${elapsedMs}ms`);
});

test('runBenchmark reports measured values, not estimates', async () => {
  const { runBenchmark } = await import('../src/benchmark.mjs');
  const result = await runBenchmark({ locations: 300, scenes: 4 });
  assert.equal(result.input.locations, 300);
  assert.ok(result.timingsMs.fullValidation > 0);
  assert.ok(result.timingsMs.contentHash > 0);
  assert.equal(result.determinism.sameHashTwice, true);
  assert.equal(result.validation.valid, true);
  assert.ok(result.memory.rssMb > 0);
});
