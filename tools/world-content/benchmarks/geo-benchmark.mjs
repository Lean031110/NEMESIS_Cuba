#!/usr/bin/env node
// Benchmark reproducible del motor geográfico con geometría sintética.
//
// Solo TEST_ONLY: no usa datos de Camagüey ni declara cobertura geográfica real.

import { availableParallelism, cpus, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeFile } from 'node:fs/promises';

import {
  BENCHMARK_ORIGIN,
  BENCHMARK_SOURCE,
  syntheticBundle,
  syntheticOsmXml,
  BENCHMARK_FRAME,
} from './geo-fixtures.mjs';
import {
  blockingFindings,
  buildRoadGraph,
  buildSceneSet,
  createSceneStore,
  parseOsmXml,
  osmToFeatures,
  summarizeFindings,
  utmToWgs84,
  validateArealTopology,
  validateGeoBundle,
  validateGeometry,
  verifyPortalContinuity,
  wgs84ToUtm,
} from '../src/geo/index.mjs';

export const GEO_BENCHMARK_SCHEMA = 'nemesis.geo-benchmark/2';

export const GEO_INPUT_LIMITS = Object.freeze({
  maxOsmXmlBytes: 8 * 1024 * 1024,
  maxOsmNodes: 200_000,
  maxOsmWays: 100_000,
  maxFeatures: 100_000,
  maxSceneTiles: 4_096,
  maxRssBytes: 1024 * 1024 * 1024,
  maxStepMs: 60_000,
});

export const SCALES = Object.freeze({
  small: Object.freeze({ grid: 8, spacing: 50 }),
  medium: Object.freeze({ grid: 24, spacing: 50 }),
  large: Object.freeze({ grid: 48, spacing: 50 }),
});

function round(value, decimals = 3) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Devuelve las infracciones de límites de entrada y recursos. */
export function inputLimitViolations(stats, limits = GEO_INPUT_LIMITS) {
  const violations = [];
  const checks = [
    ['osmXmlBytes', 'maxOsmXmlBytes', 'bytes de OSM/XML'],
    ['osmNodes', 'maxOsmNodes', 'nodos OSM'],
    ['osmWays', 'maxOsmWays', 'vías OSM'],
    ['osmFeatures', 'maxFeatures', 'elementos importados de OSM'],
    ['features', 'maxFeatures', 'elementos del paquete sintético'],
    ['sceneTiles', 'maxSceneTiles', 'teselas planificadas'],
    ['rssBytes', 'maxRssBytes', 'memoria RSS'],
    ['maxStepMs', 'maxStepMs', 'duración de paso'],
  ];
  for (const [statKey, limitKey, label] of checks) {
    if (stats[statKey] === undefined || limits[limitKey] === undefined) continue;
    if (stats[statKey] > limits[limitKey]) {
      violations.push(`${label}: ${stats[statKey]} supera el límite ${limits[limitKey]}`);
    }
  }
  return violations;
}

export function assertInputLimits(stats, limits = GEO_INPUT_LIMITS) {
  const violations = inputLimitViolations(stats, limits);
  if (violations.length > 0) throw new RangeError(violations.join('; '));
  return stats;
}

/**
 * Ejecuta el benchmark completo sobre la escala pedida.
 *
 * @param {{ scale?: 'small'|'medium'|'large', limits?: object, tileSizeMeters?: number }} [options]
 */
export function runGeoBenchmark(options = {}) {
  const scale = options.scale ?? 'medium';
  if (!Object.hasOwn(SCALES, scale)) throw new RangeError(`escala desconocida: ${String(scale)}`);
  const config = SCALES[scale];
  const limits = { ...GEO_INPUT_LIMITS, ...options.limits };
  for (const [key, value] of Object.entries(limits)) {
    if (!Object.hasOwn(GEO_INPUT_LIMITS, key) || !Number.isFinite(value) || value < 0) {
      throw new RangeError(`límite inválido: ${key}`);
    }
  }
  const tileSizeMeters = options.tileSizeMeters ?? 100;
  const steps = [];
  const violations = [];
  const inputs = {};
  const initial = process.memoryUsage();
  let maxStepMs = 0;

  function step(name, fn, details = (result) => result) {
    const heapBefore = process.memoryUsage().heapUsed;
    const start = performance.now();
    const result = fn();
    const ms = performance.now() - start;
    const heapAfter = process.memoryUsage().heapUsed;
    maxStepMs = Math.max(maxStepMs, ms);
    steps.push({
      name,
      ms: round(ms),
      heapDeltaBytes: heapAfter - heapBefore,
      details: details(result),
    });
    return result;
  }

  function admit(stats) {
    Object.assign(inputs, stats);
    const exceeded = inputLimitViolations(stats, limits);
    violations.push(...exceeded);
    return exceeded.length === 0;
  }

  function finish() {
    const memory = process.memoryUsage();
    const peakRssBytes = process.resourceUsage().maxRSS * 1024;
    admit({ rssBytes: peakRssBytes, maxStepMs });
    inputs.maxStepMs = round(maxStepMs);
    return {
      schema: GEO_BENCHMARK_SCHEMA,
      testOnly: true,
      status: violations.length === 0 ? 'PASS' : 'FAIL',
      scale,
      config: { ...config, tileSizeMeters },
      source: {
        kind: BENCHMARK_SOURCE.kind,
        origin: { ...BENCHMARK_ORIGIN },
        note: 'fixtures sintéticas reproducibles; no contienen datos reales de Camagüey',
      },
      environment: {
        node: process.version,
        platform: process.platform,
        kernel: release(),
        arch: process.arch,
        cpuModel: cpus()[0]?.model ?? null,
        availableParallelism: availableParallelism(),
        totalMemoryBytes: totalmem(),
        constrainedMemoryBytes: process.constrainedMemory() || null,
      },
      limits,
      inputs,
      memory: {
        initialHeapUsedBytes: initial.heapUsed,
        initialRssBytes: initial.rss,
        heapUsedBytes: memory.heapUsed,
        rssBytes: memory.rss,
        peakRssBytes,
      },
      steps,
      violations,
    };
  }

  const xml = syntheticOsmXml(config);
  if (!admit({ osmXmlBytes: Buffer.byteLength(xml, 'utf8') })) return finish();

  step('crs-transformations', () => {
    const iterations = Math.max(1_000, config.grid * config.grid * 20);
    let maxRoundTripMeters = 0;
    for (let index = 0; index < iterations; index += 1) {
      const x = (index % 100) * 10;
      const y = Math.floor(index / 100) * 10;
      const geo = BENCHMARK_FRAME.toGeo({ x, y });
      const utm = wgs84ToUtm(geo.longitude, geo.latitude);
      const back = utmToWgs84(utm.easting, utm.northing, utm.zone);
      const local = BENCHMARK_FRAME.toLocal({ longitude: back.longitude, latitude: back.latitude });
      maxRoundTripMeters = Math.max(maxRoundTripMeters, Math.hypot(local.x - x, local.y - y));
    }
    if (!Number.isFinite(maxRoundTripMeters)) violations.push('error CRS no finito');
    return { iterations, maxRoundTripErrorM: round(maxRoundTripMeters, 6) };
  });

  const parsed = step(
    'osm-xml-parse',
    () => parseOsmXml(xml),
    (osm) => ({
      nodes: osm.nodes.size,
      ways: osm.ways.length,
      relations: osm.relations.length,
    }),
  );
  if (!admit({ osmNodes: parsed.nodes.size, osmWays: parsed.ways.length })) return finish();

  const { features: osmFeatures } = step('osm-feature-conversion', () => ({
    features: osmToFeatures(parsed, { sourceId: BENCHMARK_SOURCE.id }).length,
  }));
  if (!admit({ osmFeatures })) return finish();
  if (osmFeatures !== 2 * (config.grid + 1)) {
    violations.push('la importación OSM no produjo todas las vías sintéticas');
  }

  const bundle = syntheticBundle(config);
  inputs.bundlePositions = bundle.stats.positionCount;
  inputs.bundleContentHash = bundle.contentHash;
  if (!admit({ features: bundle.features.length })) return finish();
  const geometry = step('geometry-validation', () => {
    let findings = 0;
    for (const feature of bundle.features) {
      findings += validateGeometry(feature.geometry, { path: `$.${feature.id}` }).length;
    }
    return { features: bundle.features.length, findings };
  });
  const topology = step('areal-topology-validation', () => {
    let polygons = 0;
    let findings = 0;
    for (const feature of bundle.features) {
      if (feature.geometry.type !== 'Polygon' && feature.geometry.type !== 'MultiPolygon') continue;
      polygons += 1;
      findings += validateArealTopology(feature.geometry, `$.${feature.id}`).length;
    }
    return { polygons, findings };
  });
  const validation = step('bundle-validation', () => {
    const findings = validateGeoBundle(bundle);
    return {
      findings: findings.length,
      blocking: blockingFindings(findings).length,
      summary: summarizeFindings(findings),
    };
  });
  if (geometry.findings || topology.findings || validation.blocking) {
    violations.push('la validación sintética produjo hallazgos inesperados');
    return finish();
  }

  const graph = step(
    'pedestrian-graph-build',
    () => buildRoadGraph(bundle),
    (value) => value.stats(),
  );
  const mode = { mode: 'pedestrian' };
  const route = step(
    'pedestrian-route',
    () => graph.route('osm:bench-n-0-0', `osm:bench-n-${config.grid}-${config.grid}`, mode),
    (value) =>
      value.found
        ? { found: true, distanceM: round(value.distance), nodes: value.nodeIds.length }
        : { found: false, reason: value.reason },
  );
  if (!route.found) violations.push('el grafo peatonal sintético no encontró ruta');

  const spatial = step('pedestrian-spatial-lookups', () => {
    const nearest = graph.nearestNode({ x: 0, y: 0 }, mode);
    const snap = graph.snapToEdge({ x: 10, y: 10 }, mode);
    return {
      nearestDistanceM: nearest ? round(nearest.distance) : null,
      snapped: Boolean(snap?.edgeId),
    };
  });
  if (spatial.nearestDistanceM === null || !spatial.snapped) {
    violations.push('la consulta espacial no encontró un nodo o arista');
  }

  const sceneSet = step(
    'scene-partition',
    () => buildSceneSet(bundle, graph, { lod: 'neighborhood', tileSizeMeters }),
    (value) => ({
      rows: value.rows,
      columns: value.columns,
      plannedTiles: value.rows * value.columns,
      ...value.stats,
      contentHash: value.contentHash,
    }),
  );
  admit({ sceneTiles: sceneSet.rows * sceneSet.columns });
  const portals = step('portal-continuity', () => {
    const problems = verifyPortalContinuity(sceneSet);
    return {
      portalEntries: sceneSet.stats.portalCount,
      problems: problems.length,
      firstProblem: problems[0]?.message ?? null,
    };
  });
  if (portals.problems) violations.push('se encontraron discontinuidades de portales');

  options.onScenes?.(sceneSet.scenes);
  return finish();
}

// Conserva la API síncrona del laboratorio y mide la caché real en la CLI.
export async function benchmarkWithCache(options = {}) {
  let scenes;
  const report = runGeoBenchmark({
    ...options,
    onScenes: (value) => {
      scenes = value;
    },
  });
  if (!scenes?.length || report.status !== 'PASS') return report;
  const sample = scenes.slice(0, 12);
  const byId = new Map(sample.map((scene) => [scene.sceneId, scene]));
  const store = createSceneStore({
    maxEntries: 4,
    loadScene: async (id) => structuredClone(byId.get(id)),
  });
  for (const [name, items] of [
    ['cold-load', sample],
    ['cache-hit', sample.slice(-1)],
  ]) {
    const heap = process.memoryUsage().heapUsed;
    const start = performance.now();
    for (const scene of items) await store.get(scene.sceneId);
    const ms = performance.now() - start;
    report.steps.push({
      name,
      ms: round(ms),
      heapDeltaBytes: process.memoryUsage().heapUsed - heap,
      details: store.stats(),
    });
    report.inputs.maxStepMs = Math.max(report.inputs.maxStepMs, round(ms));
  }
  const stats = store.stats();
  if (stats.hits !== 1 || stats.loads !== sample.length || stats.entries > 4)
    report.violations.push('carga o retención de escena incoherente');
  store.invalidateAll();
  report.memory.peakRssBytes = process.resourceUsage().maxRSS * 1024;
  report.inputs.rssBytes = report.memory.peakRssBytes;
  report.violations.push(...inputLimitViolations(report.inputs, report.limits));
  if (report.violations.length) report.status = 'FAIL';
  return report;
}

function parseArgs(argv) {
  const options = { scale: 'medium', out: null, pretty: true };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--scale' || arg === '--out') {
      const value = argv[++index];
      if (!value || value.startsWith('--')) throw new Error(`falta un valor para ${arg}`);
      options[arg.slice(2)] = value;
    } else if (arg === '--compact') options.pretty = false;
    else throw new Error(`argumento no reconocido: ${arg}`);
  }
  return options;
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? '')).href) {
  const options = parseArgs(process.argv.slice(2));
  const report = await benchmarkWithCache({ scale: options.scale });
  const text = `${JSON.stringify(report, null, options.pretty ? 2 : 0)}\n`;
  if (options.out) await writeFile(options.out, text, 'utf8');
  else process.stdout.write(text);
  if (report.status !== 'PASS') {
    console.error(report.violations.join('\n'));
    process.exitCode = 1;
  }
}
