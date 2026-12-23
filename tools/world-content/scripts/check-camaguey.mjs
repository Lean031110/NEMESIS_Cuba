// Recuperado de #75. No registra ni publica el extracto o su base derivada.
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import assert from 'node:assert/strict';
import {
  createSceneStore,
  buildGeoBundle,
  buildRoadGraph,
  buildSceneSet,
  geometryBBox,
  osmToFeatures,
  parseOsmXml,
  validateGeoBundle,
  verifyPortalContinuity,
} from '../src/geo/index.mjs';
import { buildingOverlapFindings } from '../src/geo/validate.mjs';
import { pointInGeometry, pointOnSegment } from '../src/geo/geometry.mjs';
import { gunzipSync } from 'node:zlib';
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

const file = process.argv[2];
assert.ok(file, 'Indica la ruta al extracto original .osm.gz de #75');
assert.equal((await stat(file)).size, 400962);
const raw = await readFile(file);
assert.equal(
  createHash('sha256').update(raw).digest('hex'),
  '320ac3797c7e1958e0f012725eee455334e0c4d77d8f8991d3bdafd544d11c9c',
);
// Solo este XML de hash fijo: el recorte de /map incluye relaciones parciales.
// No se sintetizan miembros ni se relaja el parser general.
const xml = gunzipSync(raw, { maxOutputLength: 16777216 }).toString();
assert.equal(Buffer.byteLength(xml), 4461073);
const ids = new Set(
  Array.from(xml.matchAll(/<(node|way|relation) id="(\d+)"/g), (m) => m[1] + ':' + m[2]),
);
const pattern = /<relation id="(\d+)"[^>]*>[\s\S]*?<\/relation>/g;
const relations = [...xml.matchAll(pattern)];
const excluded = new Map();
let changed;
do {
  changed = false;
  for (const [body, id] of relations) {
    if (excluded.has(id)) continue;
    for (const [, type, ref] of body.matchAll(/<member type="(\w+)" ref="(\d+)"/g)) {
      if (ids.has(type + ':' + ref)) continue;
      excluded.set(id, type + ':' + ref);
      ids.delete('relation:' + id);
      changed = true;
      break;
    }
  }
} while (changed);
const quarantine = relations
  .filter(([, id]) => excluded.has(id))
  .map(([body, id]) => ({
    id,
    reason: 'MISSING_MEMBER',
    missing: [...body.matchAll(/<member type="(\w+)" ref="(\d+)"/g)]
      .map(([, type, ref]) => type + ':' + ref)
      .filter((ref) => !ids.has(ref)),
  }));
const osm = parseOsmXml(xml.replace(pattern, (body, id) => (excluded.has(id) ? '' : body)));
assert.equal(osm.relations.length + excluded.size, relations.length);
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
const indexed = new Map(bundle.features.map((f) => [f.id, f]));
const rings = (g) => (g.type === 'Polygon' ? g.coordinates : g.coordinates.flat());
function penetrates(a, b) {
  const boundaries = rings(b);
  return rings(a).some((r) =>
    r.some(
      (p) =>
        pointInGeometry(p, b) &&
        !boundaries.some((line) =>
          line.some((end, i) => i > 0 && pointOnSegment(p, line[i - 1], end)),
        ),
    ),
  );
}
const pairs = { interiorVertex: [], contactOrCrossing: [] };
buildingOverlapFindings(bundle.features, (a, b) => {
  const left = indexed.get(a).normalized,
    right = indexed.get(b).normalized;
  const group =
    penetrates(left, right) || penetrates(right, left) ? 'interiorVertex' : 'contactOrCrossing';
  pairs[group].push([a, b]);
});
const historical = process.argv[3] ? JSON.parse(await readFile(process.argv[3], 'utf8')) : null;
const previous = new Set(historical?.features.map((f) => f.id));
const graph = buildRoadGraph(bundle);
const neighborhood = buildSceneSet(bundle, graph, { lod: 'neighborhood' });
const city = buildSceneSet(bundle, graph, { lod: 'city' });
const portals = verifyPortalContinuity(neighborhood);
const route = sampleRoute(bundle, graph);
const tiles = new Map(neighborhood.scenes.map((scene) => [scene.sceneId, scene]));
const cache = createSceneStore({
  loadScene: async (id) => structuredClone(tiles.get(id)),
  maxEntries: 4,
  maxBytes: 4194304,
});
for (const id of tiles.keys()) {
  const scene = await cache.get(id);
  assert.equal(scene.sceneId, id);
  assert.ok(cache.stats().entries <= 4 && cache.stats().bytes <= 4194304);
}
const cacheStats = cache.stats();
assert.ok(cacheStats.evictions > 0);
cache.invalidateAll();
assert.equal(cache.stats().bytes, 0);
assert.equal(verifyPortalContinuity(city).length, 0);
assert.ok(
  validateGeoBundle(bundle, { productionMode: true }).some(
    (v) => v.severity === 'error' && v.code === 'SOURCE_SHARE_ALIKE',
  ),
);

console.log(
  JSON.stringify(
    {
      attribution: PILOT.attribution,
      license: PILOT.license,
      release: false,
      comparison: historical
        ? {
            added: [...indexed.keys()].filter((k) => !previous.has(k)),
            removed: [...previous].filter((k) => !indexed.has(k)),
          }
        : null,
      quarantine,
      excludedByExtent: imported.filter((f) => !indexed.has(f.id)).map((f) => f.id),
      components: graph
        .components('pedestrian')
        .map((nodes) => ({
          first: nodes[0],
          size: nodes.length,
          status: 'PENDING_SOURCE_VALIDATION',
          nodes,
        })),
      pairs,
      issues: validation.map((v) => ({
        ...v,
        feature: bundle.features[Number(v.path?.match(/features\[(\d+)\]/)?.[1])]?.id,
      })),
      hash: bundle.contentHash,
      features: features.length,
      graph: graph.stats(),
      tiles: neighborhood.scenes.length,
      city: city.scenes.length,
      route,
      portalErrors: portals.length,
      cacheStats,
      findings: validation.reduce((a, v) => {
        a[v.code] = (a[v.code] ?? 0) + 1;
        return a;
      }, {}),
    },
    null,
    2,
  ),
);
for (const v of validation) console.error(v.path, v.code, v.message);
assert.ok(!validation.some((v) => v.severity === 'error'));
assert.equal(portals.length, 0);
assert.ok(route?.routes.length);
