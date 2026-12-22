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
} from '../benchmarks/geo-benchmark.mjs';
import { parseOsmXml } from '../src/geo/index.mjs';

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

test('el benchmark pequeño mide los seis bloques y termina PASS', () => {
  const report = runGeoBenchmark({ scale: 'small' });
  assert.equal(report.schema, 'nemesis.geo-benchmark/1');
  assert.equal(report.status, 'PASS');
  assert.equal(report.testOnly, true);
  assert.equal(report.source.kind, 'synthetic');
  assert.deepEqual(
    report.steps.map((step) => step.name),
    [
      'crs-transformations',
      'osm-xml-import',
      'geometry-topology-validation',
      'pedestrian-graph-build',
      'partition-portals',
    ],
  );
  for (const step of report.steps) {
    assert.ok(step.ms >= 0);
    assert.ok(step.heapDeltaBytes >= 0);
  }
  const partition = report.steps.find((step) => step.name === 'partition-portals');
  assert.equal(partition.details.portalProblems, 0);
  assert.ok(partition.details.tiles > 0);
  assert.ok(report.memory.peakRssBytes > 0);
  assert.deepEqual(report.violations, []);
});
