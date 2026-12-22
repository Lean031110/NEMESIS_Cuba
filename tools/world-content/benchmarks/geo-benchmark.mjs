#!/usr/bin/env node
// Benchmark reproducible del motor geográfico con geometría sintética.
//
// Mide CRS, importador OSM/XML, validación de geometrías y topología, grafo
// peatonal, particionado con portales y consumo de memoria. No usa datos de
// Camagüey ni declara cobertura geográfica real.

import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeFile } from 'node:fs/promises';

import {
  BENCHMARK_ORIGIN,
  syntheticBundle,
  syntheticOsmXml,
  BENCHMARK_FRAME,
} from './geo-fixtures.mjs';
import {
  blockingFindings,
  buildRoadGraph,
  buildSceneSet,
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

export const GEO_BENCHMARK_SCHEMA = 'nemesis.geo-benchmark/1';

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

function measure(fn) {
  const heapBefore = process.memoryUsage().heapUsed;
  const start = performance.now();
  const result = fn();
  const ms = performance.now() - start;
  const heapAfter = process.memoryUsage().heapUsed;
  return {
    result,
    ms: round(ms),
    heapDeltaBytes: Math.max(0, heapAfter - heapBefore),
  };
}

/** Devuelve las infracciones de límites de entrada y recursos. */
export function inputLimitViolations(stats, limits = GEO_INPUT_LIMITS) {
  const violations = [];
  const checks = [
    ['osmXmlBytes', 'maxOsmXmlBytes', 'bytes de OSM/XML'],
    ['osmNodes', 'maxOsmNodes', 'nodos OSM'],
    ['osmWays', 'maxOsmWays', 'vías OSM'],
    ['features', 'maxFeatures', 'elementos geográficos'],
    ['sceneTiles', 'maxSceneTiles', 'teselas de escena'],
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
  const config = SCALES[scale];
  if (!config) throw new RangeError(`escala desconocida: ${String(scale)}`);
  const limits = options.limits ?? GEO_INPUT_LIMITS;
  const tileSizeMeters = options.tileSizeMeters ?? 100;
  const steps = [];

  const crs = measure(() => {
    const iterations = Math.max(1_000, config.grid * config.grid * 20);
    let maxRoundTripMeters = 0;
    let last = null;
    for (let index = 0; index < iterations; index += 1) {
      const x = (index % 100) * 10;
      const y = Math.floor(index / 100) * 10;
      const geo = BENCHMARK_FRAME.toGeo({ x, y });
      const utm = wgs84ToUtm(geo.longitude, geo.latitude);
      const back = utmToWgs84(utm.easting, utm.northing, utm.zone);
      const local = BENCHMARK_FRAME.toLocal({ longitude: back.longitude, latitude: back.latitude });
      maxRoundTripMeters = Math.max(maxRoundTripMeters, Math.hypot(local.x - x, local.y - y));
      last = back;
    }
    return { iterations, maxRoundTripMeters: round(maxRoundTripMeters, 6), last };
  });
  steps.push({
    name: 'crs-transformations',
    ms: crs.ms,
    heapDeltaBytes: crs.heapDeltaBytes,
    details: {
      iterations: crs.result.iterations,
      maxRoundTripErrorM: crs.result.maxRoundTripMeters,
    },
  });

  const xml = syntheticOsmXml(config);
  const xmlBytes = Buffer.byteLength(xml, 'utf8');
  const osm = measure(() => {
    const parsed = parseOsmXml(xml);
    const features = osmToFeatures(parsed, {
      sourceId: 'src-bench-synthetic',
      territoryId: 'cu-camaguey-camaguey',
      areaId: 'benchmark-synthetic',
    });
    return {
      nodes: parsed.nodes.size,
      ways: parsed.ways.length,
      relations: parsed.relations.length,
      features: features.length,
    };
  });
  steps.push({
    name: 'osm-xml-import',
    ms: osm.ms,
    heapDeltaBytes: osm.heapDeltaBytes,
    details: { xmlBytes, ...osm.result },
  });

  const bundle = syntheticBundle(config);
  const geometry = measure(() => {
    let geometryFindings = 0;
    let topologyFindings = 0;
    for (const feature of bundle.features) {
      geometryFindings += validateGeometry(feature.geometry, { path: `$.${feature.id}` }).length;
      if (feature.geometry.type === 'Polygon') {
        topologyFindings += validateArealTopology(feature.geometry, `$.${feature.id}`).length;
      }
    }
    const findings = validateGeoBundle(bundle);
    const blocking = blockingFindings(findings);
    if (blocking.length > 0) throw new Error(`bundle sintético inválido: ${blocking[0].message}`);
    return {
      features: bundle.features.length,
      geometryFindings,
      topologyFindings,
      bundleFindings: findings.length,
      summary: summarizeFindings(findings),
    };
  });
  steps.push({
    name: 'geometry-topology-validation',
    ms: geometry.ms,
    heapDeltaBytes: geometry.heapDeltaBytes,
    details: geometry.result,
  });

  const graph = measure(() => {
    const roadGraph = buildRoadGraph(bundle);
    const stats = roadGraph.stats();
    const start = `osm:bench-n-0-0`;
    const end = `osm:bench-n-${config.grid}-${config.grid}`;
    const route = roadGraph.route(start, end, { mode: 'pedestrian' });
    if (!route.found) throw new Error('el grafo peatonal sintético no encontró ruta');
    const nearest = roadGraph.nearestNode({ x: 0, y: 0 }, { mode: 'pedestrian' });
    if (!nearest) throw new Error('nearestNode no encontró nodo sintético');
    const snap = roadGraph.snapToEdge({ x: 10, y: 10 }, { mode: 'pedestrian' });
    if (!snap) throw new Error('snapToEdge no encontró arista sintética');
    return {
      graph: roadGraph,
      stats,
      route: { distance: round(route.distance, 3), nodeIds: route.nodeIds.length },
      nearestDistance: round(nearest.distance, 3),
      snapped: Boolean(snap.edgeId),
    };
  });
  steps.push({
    name: 'pedestrian-graph-build',
    ms: graph.ms,
    heapDeltaBytes: graph.heapDeltaBytes,
    details: {
      nodes: graph.result.stats.nodes,
      edges: graph.result.stats.edges,
      intersections: graph.result.stats.intersections,
      route: graph.result.route,
      nearestDistance: graph.result.nearestDistance,
      snapped: graph.result.snapped,
    },
  });

  const partition = measure(() => {
    const sceneSet = buildSceneSet(bundle, graph.result.graph, {
      lod: 'neighborhood',
      tileSizeMeters,
    });
    const problems = verifyPortalContinuity(sceneSet);
    if (problems.length > 0) throw new Error(`portal discontinuo: ${problems[0].message}`);
    return {
      tiles: sceneSet.stats.sceneCount,
      rows: sceneSet.rows,
      columns: sceneSet.columns,
      scenes: sceneSet.scenes.length,
      portals: sceneSet.stats.portalCount,
      sceneEdges: sceneSet.stats.edgeCount,
      sceneFeatures: sceneSet.stats.featureCount,
      contentHash: sceneSet.contentHash,
      portalProblems: problems.length,
    };
  });
  steps.push({
    name: 'partition-portals',
    ms: partition.ms,
    heapDeltaBytes: partition.heapDeltaBytes,
    details: partition.result,
  });

  const maxStepMs = Math.max(...steps.map((step) => step.ms));
  const memory = process.memoryUsage();
  const resource = process.resourceUsage();
  const peakRssBytes = resource.maxRSS * 1024;
  const stats = {
    osmXmlBytes: xmlBytes,
    osmNodes: osm.result.nodes,
    osmWays: osm.result.ways,
    features: bundle.features.length,
    sceneTiles: partition.result.tiles,
    rssBytes: peakRssBytes,
    maxStepMs,
  };
  const violations = inputLimitViolations(stats, limits);
  if (geometry.result.geometryFindings > 0 || geometry.result.topologyFindings > 0) {
    violations.push('la validación sintética produjo hallazgos inesperados');
  }
  return {
    schema: GEO_BENCHMARK_SCHEMA,
    testOnly: true,
    status: violations.length === 0 ? 'PASS' : 'FAIL',
    scale,
    config,
    source: {
      kind: 'synthetic',
      origin: { ...BENCHMARK_ORIGIN },
      note: 'fixtures sintéticas reproducibles; no contienen datos reales de Camagüey',
    },
    limits,
    inputs: stats,
    memory: {
      heapUsedBytes: memory.heapUsed,
      rssBytes: memory.rss,
      peakRssBytes,
    },
    steps,
    violations,
  };
}

function parseArgs(argv) {
  const options = { scale: 'medium', out: null, pretty: true };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--scale') options.scale = argv[++index];
    else if (arg === '--out') options.out = argv[++index];
    else if (arg === '--compact') options.pretty = false;
    else throw new Error(`argumento no reconocido: ${arg}`);
  }
  return options;
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? '')).href) {
  const options = parseArgs(process.argv.slice(2));
  const report = runGeoBenchmark({ scale: options.scale });
  const text = `${JSON.stringify(report, null, options.pretty ? 2 : 0)}\n`;
  if (options.out) await writeFile(options.out, text, 'utf8');
  else process.stdout.write(text);
  if (report.status !== 'PASS') {
    console.error(report.violations.join('\n'));
    process.exitCode = 1;
  }
}
