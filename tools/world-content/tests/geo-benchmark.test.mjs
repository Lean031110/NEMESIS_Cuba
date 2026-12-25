import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BENCHMARK_SOURCE,
  syntheticBundle,
  syntheticFeatures,
  syntheticOsmXml,
} from '../benchmarks/geo-fixtures.mjs';
import {
  GEO_INPUT_LIMITS,
  assertInputLimits,
  inputLimitViolations,
  runGeoBenchmark,
  benchmarkWithCache,
} from '../benchmarks/geo-benchmark.mjs';
import { blockingFindings, parseOsmXml, validateGeoBundle } from '../src/geo/index.mjs';

test('las fixtures sintéticas son deterministas y no usan datos reales', () => {
  const first = syntheticOsmXml({ grid: 4, spacing: 50 });
  const second = syntheticOsmXml({ grid: 4, spacing: 50 });
  assert.equal(first, second);
  assert.equal(BENCHMARK_SOURCE.kind, 'synthetic');
  const features = syntheticFeatures({ grid: 3, spacing: 25, buildings: 4 });
  assert.equal(features.length, 2 * (3 + 1) + 4);
  for (const feature of features) {
    assert.equal(feature.dataProvenance, 'synthetic');
    assert.equal(feature.sourceId, BENCHMARK_SOURCE.id);
  }
  const bundle = syntheticBundle({ grid: 3, spacing: 25, buildings: 1 });
  assert.equal(bundle.status, 'draft');
  assert.equal(bundle.sources[0].kind, 'synthetic');
  assert.equal(
    bundle.contentHash,
    syntheticBundle({ grid: 3, spacing: 25, buildings: 1 }).contentHash,
  );
  assert.equal(blockingFindings(validateGeoBundle(bundle)).length, 0);
  assert.ok(blockingFindings(validateGeoBundle(bundle, { productionMode: true })).length > 0);
});

test('el XML sintético coincide con el parser OSM esperado', () => {
  const grid = 4;
  const osm = parseOsmXml(syntheticOsmXml({ grid, spacing: 50 }));
  assert.equal(osm.nodes.size, (grid + 1) ** 2);
  assert.equal(osm.ways.length, 2 * (grid + 1));
  assert.equal(osm.relations.length, 0);
});

test('los límites de entrada rechazan tamaños excesivos', () => {
  const limits = { ...GEO_INPUT_LIMITS, maxOsmXmlBytes: 100, maxSceneTiles: 4 };
  const violations = inputLimitViolations({ osmXmlBytes: 101, sceneTiles: 5 }, limits);
  assert.equal(violations.length, 2);
  assert.throws(() => assertInputLimits({ osmXmlBytes: 101 }, limits), RangeError);
  assert.equal(assertInputLimits({ osmXmlBytes: 100 }, limits).osmXmlBytes, 100);
});

test('el benchmark corta antes de analizar XML o convertir vías fuera de presupuesto', () => {
  const bytes = runGeoBenchmark({ scale: 'small', limits: { maxOsmXmlBytes: 0 } });
  assert.equal(bytes.status, 'FAIL');
  assert.match(bytes.violations[0], /bytes de OSM/);
  assert.equal(bytes.steps.length, 0);

  const parsed = runGeoBenchmark({ scale: 'small', limits: { maxOsmWays: 17, maxOsmNodes: 80 } });
  assert.equal(parsed.status, 'FAIL');
  assert.equal(parsed.steps.at(-1).name, 'osm-xml-parse');
  assert.equal(parsed.inputs.osmFeatures, undefined);
  assert.match(parsed.violations.join(' '), /nodos OSM.*vías OSM/);

  const features = runGeoBenchmark({ scale: 'small', limits: { maxFeatures: 18 } });
  assert.equal(features.status, 'FAIL');
  assert.equal(features.inputs.osmFeatures, 18);
  assert.equal(features.inputs.features, 82);
  assert.equal(features.steps.at(-1).name, 'osm-feature-conversion');
});

test('las teselas, el RSS y el tiempo se diagnostican tras completar las etapas', () => {
  const report = runGeoBenchmark({
    scale: 'small',
    limits: { maxSceneTiles: 0, maxRssBytes: 0, maxStepMs: 0 },
  });
  assert.equal(report.status, 'FAIL');
  assert.equal(report.steps.at(-1).name, 'portal-continuity');
  assert.match(report.violations.join(' '), /teselas planificadas.*memoria RSS.*duración/);
});

test('la rejilla pequeña conserva escala, conectividad y continuidad', () => {
  const report = runGeoBenchmark({ scale: 'small' });
  assert.equal(report.schema, 'nemesis.geo-benchmark/2');
  assert.equal(report.status, 'PASS');
  assert.equal(report.testOnly, true);
  assert.equal(report.source.kind, 'synthetic');
  const steps = Object.fromEntries(report.steps.map((step) => [step.name, step.details]));
  assert.ok(steps['crs-transformations'].maxRoundTripErrorM < 0.01);
  assert.equal(steps['osm-feature-conversion'].features, 18);
  assert.equal(steps['geometry-validation'].findings, 0);
  assert.deepEqual(steps['areal-topology-validation'], { polygons: 64, findings: 0 });
  assert.equal(steps['bundle-validation'].findings, 0);
  assert.equal(steps['pedestrian-graph-build'].nodes, 81);
  assert.equal(steps['pedestrian-graph-build'].edges, 144);
  const route = steps['pedestrian-route'];
  assert.equal(route.found, true);
  assert.equal(route.nodes, 17);
  assert.ok(Math.abs(route.distanceM - 800) < 0.1);
  assert.ok(steps['pedestrian-spatial-lookups'].snapped);
  const partition = steps['scene-partition'];
  assert.ok(partition.sceneCount > 0);
  assert.equal(report.inputs.sceneTiles, partition.rows * partition.columns);
  assert.ok(steps['portal-continuity'].portalEntries > 0);
  assert.equal(steps['portal-continuity'].problems, 0);
  assert.ok(report.memory.peakRssBytes >= report.memory.rssBytes);
  for (const step of report.steps) {
    assert.ok(Number.isFinite(step.ms) && step.ms >= 0);
    assert.ok(Number.isFinite(step.heapDeltaBytes));
  }
  assert.deepEqual(report.violations, []);
});

test('el recorrido de carga desaloja y vuelve a usar la última escena', async () => {
  const report = await benchmarkWithCache({ scale: 'small' });
  assert.equal(report.status, 'PASS');
  const [cold, warm] = report.steps.slice(-2);
  assert.ok(cold.details.evictions > 0);
  assert.equal(warm.details.hits, 1);
  assert.equal(warm.details.loads, cold.details.loads);
  assert.equal(warm.details.entries, 4);
});
