#!/usr/bin/env node
// Importa la zona piloto real: Centro Histórico de Camagüey (OSM).
//
// Fuente: extracto OpenStreetMap del 2026-12-12 para el bbox
//   -77.9230,21.3760,-77.9110,21.3860
// El extracto original se guarda comprimido en `raw/` y no se reescribe.
//
// Uso:
//   node tools/world-content/scripts/import-camaguey-centro.mjs
//   node tools/world-content/scripts/import-camaguey-centro.mjs --check
//
// `--check` regenera en memoria y falla si un artefacto comprometido difiere.

import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { formatGeoDocument, formatJsonFile } from '../json-format.mjs';
import {
  buildCoverageMatrix,
  buildGeoBundle,
  buildRoadGraph,
  buildSceneSet,
  derivePackageStates,
  GEO_REGISTRY_FORMAT,
  loadCoverageInputs,
  geometryBBox,
  osmToFeatures,
  readOsmFile,
  renderCoverageMarkdown,
  validateGeoBundle,
  verifyPortalContinuity,
} from '../src/geo/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..');

const PILOT_DIR = path.join(PACKAGE_ROOT, 'data/camaguey-centro');
const RAW_PATH = path.join(PILOT_DIR, 'raw/camaguey-centro.osm.gz');
const GEO_PATH = path.join(PILOT_DIR, 'geo.json');
const SCENES_NEIGHBORHOOD_PATH = path.join(PILOT_DIR, 'scenes-neighborhood.json');
const SCENES_CITY_PATH = path.join(PILOT_DIR, 'scenes-city.json');
const REPORT_PATH = path.join(PILOT_DIR, 'report.json');
const REGISTRY_PATH = path.join(PACKAGE_ROOT, 'data/geo-registry.json');
const COVERAGE_PATH = path.join(REPO_ROOT, 'docs/geography/CUBA_GEOGRAPHIC_COVERAGE.md');

export const PILOT = Object.freeze({
  bundleId: 'cuba-camaguey-centro',
  name: 'Camagüey — Centro Histórico (piloto real)',
  contentVersion: '1.0.0',
  status: 'review',
  bbox: Object.freeze({ west: -77.923, south: 21.376, east: -77.911, north: 21.386 }),
  origin: Object.freeze({ longitude: -77.917, latitude: 21.381 }),
  territoryId: 'cu-camaguey-camaguey',
  areaId: 'camaguey-centro-historico',
  accessedAt: '2026-12-12',
  sourceUrl: 'https://api.openstreetmap.org/api/0.6/map?bbox=-77.9230,21.3760,-77.9110,21.3860',
  license: 'ODbL-1.0',
  attribution: '© OpenStreetMap contributors',
});

const TRANSFORMATIONS = Object.freeze([
  'EPSG:4326 -> EPSG:32618 (UTM 18N) para procesamiento métrico',
  'UTM 18N -> marco local ENU en metros, origen en -77.917, 21.381',
  'Cuantización de coordenadas normalizadas a 1 mm',
  'Simplificación Douglas-Peucker solo en la geometría de render por escena',
]);

const LIMITATIONS = Object.freeze([
  'Cobertura parcial: solo el centro histórico, no todo el municipio Camagüey.',
  'OpenStreetMap es dato comunitario, no cartografía oficial cubana.',
  'La posición de las vías y edificios tiene precisión variable (típicamente metros).',
  'No se importaron límites administrativos ni consejos populares.',
  'La licencia ODbL obliga a compartir igual la base derivada; decisión del propietario pendiente.',
  'No hay validación de campo ni contraste con la Gaceta Oficial.',
]);

export function sourceRecord() {
  return {
    id: 'src-osm-camaguey-centro-2026-12-12',
    name: 'OpenStreetMap — extracto Centro Histórico de Camagüey',
    publisher: 'OpenStreetMap contributors',
    url: PILOT.sourceUrl,
    accessedAt: PILOT.accessedAt,
    updatedAt: PILOT.accessedAt,
    license: PILOT.license,
    licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
    attribution: PILOT.attribution,
    originalCrs: 'EPSG:4326',
    accuracy:
      'Precisión variable según el colaborador; no es una fuente oficial. Adecuada para demostrar la arquitectura, no para usos legales o catastrales.',
    coverage:
      'Centro histórico de la ciudad de Camagüey, bbox -77.9230,21.3760,-77.9110,21.3860 (aprox. 1,24 km x 1,11 km).',
    limitations:
      'Sin validación de campo. Puede contener errores, elementos desactualizados u omisiones. No incluye límites administrativos oficiales.',
    transformations: [...TRANSFORMATIONS],
    kind: 'community',
    redistribution: 'share-alike',
    checkedAgainstOfficialSource: false,
  };
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function availabilityOf(bundle, sceneSets) {
  const has = (predicate) => bundle.features.some(predicate);
  const isRoad = (feature) => feature.kind === 'road';
  const footClasses = new Set(['footway', 'path', 'steps', 'pedestrian', 'living_street']);
  return {
    administrativeBoundary: false,
    mainSettlement: true,
    otherSettlements: false,
    // Los nodos `place` no delimitan barrios ni repartos: no se declaran.
    neighborhoods: false,
    popularCouncils: false,
    streets: has((feature) => isRoad(feature) && !footClasses.has(feature.class)),
    roads: has((feature) => isRoad(feature) && feature.accessibility?.vehicle === true),
    paths: has((feature) => isRoad(feature) && footClasses.has(feature.class)),
    buildings: has((feature) => feature.kind === 'building'),
    pointsOfInterest: has((feature) => feature.kind === 'poi'),
    hydrography: has((feature) => feature.kind === 'water' || feature.kind === 'waterway'),
    relief: false,
    transport: has((feature) => feature.kind === 'transport-stop'),
    scenesPrepared: sceneSets.length > 0,
    scenesVerified: false,
  };
}

function sampleRoute(bundle, graph) {
  const intersections = [...graph.nodes.values()]
    .filter((node) => (graph.adjacency('pedestrian').get(node.id) ?? []).length >= 3)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (intersections.length < 2) return null;
  const center = {
    x: (bundle.extent.local.minX + bundle.extent.local.maxX) / 2,
    y: (bundle.extent.local.minY + bundle.extent.local.maxY) / 2,
  };
  const start = intersections.reduce((best, node) =>
    Math.hypot(node.x - center.x, node.y - center.y) <
    Math.hypot(best.x - center.x, best.y - center.y)
      ? node
      : best,
  );
  let target = null;
  let bestDistance = -1;
  for (const node of intersections) {
    const distance = Math.hypot(node.x - start.x, node.y - start.y);
    if (distance > bestDistance) {
      bestDistance = distance;
      target = node;
    }
  }
  const alternatives = graph.alternatives(start.id, target.id, { mode: 'pedestrian', k: 3 });
  if (alternatives.length === 0) return null;
  return {
    fromNodeId: start.id,
    toNodeId: target.id,
    straightLineM: Math.round(bestDistance * 1000) / 1000,
    routes: alternatives.map((route, index) => ({
      rank: index + 1,
      distanceM: Math.round(route.distance * 1000) / 1000,
      edgeCount: route.edgeIds.length,
      nodeCount: route.nodeIds.length,
      detourRatio:
        bestDistance > 0 ? Math.round((route.distance / bestDistance) * 1000) / 1000 : null,
    })),
  };
}

export async function buildPilot() {
  const rawBuffer = await readFile(RAW_PATH);
  const rawHash = sha256(rawBuffer);
  const osm = await readOsmFile(RAW_PATH);
  const imported = osmToFeatures(osm, {
    sourceId: 'src-osm-camaguey-centro-2026-12-12',
    territoryId: PILOT.territoryId,
    areaId: PILOT.areaId,
  });
  // El extracto de OSM incluye nodos de vías que cruzan el bbox aunque el nodo
  // quede fuera. El paquete declara un área; se descartan solo los elementos
  // que no la tocan. El extracto original conserva todo.
  const features = imported.filter((feature) => {
    const box = geometryBBox(feature.geometry);
    return (
      box !== null &&
      box[0] <= PILOT.bbox.east &&
      box[2] >= PILOT.bbox.west &&
      box[1] <= PILOT.bbox.north &&
      box[3] >= PILOT.bbox.south
    );
  });
  const bundle = buildGeoBundle({
    bundleId: PILOT.bundleId,
    name: PILOT.name,
    description:
      'Zona real de referencia para demostrar la arquitectura geográfica nacional. ' +
      'No representa todo el municipio Camagüey ni sustituye cartografía oficial. ' +
      'La pertenencia administrativa proviene del catálogo ONEI validado, no de OSM.',
    contentVersion: PILOT.contentVersion,
    status: PILOT.status,
    sources: [sourceRecord()],
    features,
    origin: PILOT.origin,
    bbox: PILOT.bbox,
    extentMode: 'features',
    territoryId: PILOT.territoryId,
    areaId: PILOT.areaId,
    transformations: [...TRANSFORMATIONS],
    limitations: [...LIMITATIONS],
  });

  const validation = validateGeoBundle(bundle, { productionMode: false });
  const graph = buildRoadGraph(bundle);
  const neighborhood = buildSceneSet(bundle, graph, { lod: 'neighborhood' });
  const city = buildSceneSet(bundle, graph, { lod: 'city' });
  const portals = verifyPortalContinuity(neighborhood);
  const route = sampleRoute(bundle, graph);
  const states = derivePackageStates({
    validation,
    graph,
    sceneSet: neighborhood,
  });
  const availability = availabilityOf(bundle, [neighborhood, city]);
  const report = {
    format: 'nemesis.geo-import-report/1',
    bundleId: bundle.bundleId,
    contentVersion: bundle.contentVersion,
    contentHash: bundle.contentHash,
    generatedBy: 'tools/world-content/scripts/import-camaguey-centro.mjs',
    raw: {
      path: 'raw/camaguey-centro.osm.gz',
      sha256: rawHash,
      bytes: rawBuffer.byteLength,
      url: PILOT.sourceUrl,
      accessedAt: PILOT.accessedAt,
    },
    source: sourceRecord(),
    extent: bundle.extent,
    crs: bundle.crs,
    stats: bundle.stats,
    validation: {
      errors: validation.filter((entry) => entry.severity === 'error').length,
      warnings: validation.filter((entry) => entry.severity === 'warning').length,
      pending: validation.filter((entry) => entry.severity === 'pending').length,
      findings: validation,
    },
    graph: graph.stats(),
    graphFindings: graph.findings(),
    scenes: {
      neighborhood: {
        sceneCount: neighborhood.scenes.length,
        stats: neighborhood.stats,
        contentHash: neighborhood.contentHash,
      },
      city: {
        sceneCount: city.scenes.length,
        stats: city.stats,
        contentHash: city.contentHash,
      },
    },
    portalProblems: portals,
    sampleRoute: route,
    states,
    availability,
    coverage: {
      partial: true,
      coveredAreaKm2:
        Math.round(((bundle.extent.widthM * bundle.extent.heightM) / 1_000_000) * 1000) / 1000,
      note: 'Cobertura parcial del municipio: solo el centro histórico.',
    },
  };
  return { bundle, neighborhood, city, report, validation, graph };
}

function registryEntry(pilot) {
  const { bundle, report } = pilot;
  return {
    bundleId: bundle.bundleId,
    municipalityId: bundle.territoryId,
    areaId: bundle.areaId,
    name: bundle.name,
    contentVersion: bundle.contentVersion,
    contentHash: bundle.contentHash,
    lod: ['city', 'neighborhood'],
    partialMunicipalityCoverage: true,
    coveredAreaKm2: report.coverage.coveredAreaKm2,
    states: report.states,
    availability: report.availability,
    evidence: {
      artifact: 'tools/world-content/data/camaguey-centro/geo.json',
      report: 'tools/world-content/data/camaguey-centro/report.json',
      sourceLicense: bundle.sources[0].license,
      validatedAt: bundle.sources[0].accessedAt,
      tests: 'tools/world-content/tests/geo-pilot.test.mjs',
      productionUseBlockedBy: 'ODbL share-alike: decisión del propietario pendiente',
    },
  };
}

async function renderArtifacts(pilot) {
  const { bundle, neighborhood, city, report } = pilot;
  const artifacts = new Map();
  artifacts.set(GEO_PATH, formatGeoDocument(bundle, 'features'));
  artifacts.set(SCENES_NEIGHBORHOOD_PATH, formatGeoDocument(neighborhood, 'scenes'));
  artifacts.set(SCENES_CITY_PATH, formatGeoDocument(city, 'scenes'));
  artifacts.set(REPORT_PATH, await formatJsonFile(report));

  let registry;
  try {
    registry = JSON.parse(await readFile(REGISTRY_PATH, 'utf8'));
  } catch {
    registry = {
      format: GEO_REGISTRY_FORMAT,
      contentVersion: '1.0.0',
      packages: [],
    };
  }
  const entry = registryEntry(pilot);
  registry.packages = [
    ...registry.packages.filter((item) => item.bundleId !== entry.bundleId),
    entry,
  ].sort((a, b) => (a.bundleId < b.bundleId ? -1 : a.bundleId > b.bundleId ? 1 : 0));
  artifacts.set(REGISTRY_PATH, await formatJsonFile(registry));

  const { catalog } = await loadCoverageInputs({ registry });
  const matrix = buildCoverageMatrix(catalog, registry);
  artifacts.set(COVERAGE_PATH, `${renderCoverageMarkdown(matrix)}\n`);
  return artifacts;
}

async function main() {
  const check = process.argv.includes('--check');
  const pilot = await buildPilot();
  const artifacts = await renderArtifacts(pilot);

  if (check) {
    const drifted = [];
    for (const [filePath, expected] of artifacts) {
      let actual = null;
      try {
        actual = await readFile(filePath, 'utf8');
      } catch {
        actual = null;
      }
      if (actual !== expected) drifted.push(path.relative(REPO_ROOT, filePath));
    }
    if (drifted.length > 0) {
      console.error(`Deriva detectada en ${drifted.length} artefactos:`);
      for (const file of drifted) console.error(`  - ${file}`);
      console.error('Ejecuta: node tools/world-content/scripts/import-camaguey-centro.mjs');
      process.exit(1);
    }
    console.log('Artefactos geográficos sin deriva.');
    return;
  }

  await mkdir(PILOT_DIR, { recursive: true });
  await mkdir(path.dirname(COVERAGE_PATH), { recursive: true });
  for (const [filePath, content] of artifacts) {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, content, 'utf8');
    console.log(`escrito ${path.relative(REPO_ROOT, filePath)}`);
  }
  const { bundle, report } = pilot;
  console.log(
    `piloto ${bundle.bundleId}: ${bundle.stats.featureCount} elementos, ` +
      `${bundle.stats.byKind.road ?? 0} vías, ${bundle.stats.byKind.building ?? 0} edificios, ` +
      `${report.graph.pedestrianEdges} aristas peatonales, ` +
      `${report.validation.errors} errores y ${report.validation.warnings} avisos.`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
