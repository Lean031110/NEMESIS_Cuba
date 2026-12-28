// Paquete geográfico nacional (`nemesis.geo-bundle/1`).
//
// Un geo-bundle es la representación canónica de una zona: fuentes, sistema de
// coordenadas, extensión, elementos con geometría de fuente y geometría
// normalizada, y hash de contenido. No contiene escenas jugables ni decisiones
// de renderizado; eso lo produce `partition.mjs` a partir de este paquete.
//
// Separación deliberada de geometrías:
//   geometry    la posición tal como vino de la fuente, en EPSG:4326
//   normalized  la misma posición en metros locales del paquete, cuantizada
//   navigation  la construye `road-graph.mjs` a partir de `normalized`
//   render      la produce `partition.mjs` por escena y por LOD
//
// Ninguna transformación destruye la anterior.

import { canonicalize, sha256Hex } from '../canonical.mjs';
import { createLocalFrame, quantizeMeters } from './crs.mjs';
import {
  bboxIntersects,
  geometryArea,
  geometryBBox,
  geometryLength,
  mapGeometry,
  validateGeometry,
} from './geometry.mjs';
import { accessibilityOf } from './osm-import.mjs';
import { attributionText } from './provenance.mjs';

export const GEO_BUNDLE_FORMAT = 'nemesis.geo-bundle/1';
export const GEO_BUNDLE_SCHEMA_VERSION = 1;
export const GEO_SCENE_FORMAT = 'nemesis.geo-scene/1';
export const GEO_SCENE_SCHEMA_VERSION = 1;

export const FEATURE_STATUSES = Object.freeze([
  'imported',
  'normalized',
  'validated',
  'published',
  'retired',
]);

export const FEATURE_KINDS = Object.freeze([
  'road',
  'building',
  'water',
  'waterway',
  'coastline',
  'park',
  'landuse',
  'barrier',
  'railway',
  'place',
  'settlement',
  'poi',
  'transport-stop',
  'address',
]);

/** Extensión geográfica y métrica de un conjunto de elementos. */
export function extentFromFeatures(features) {
  let geo = [Infinity, Infinity, -Infinity, -Infinity];
  let local = [Infinity, Infinity, -Infinity, -Infinity];
  for (const feature of features) {
    const geoBox = geometryBBox(feature.geometry);
    const localBox = geometryBBox(feature.normalized);
    if (geoBox) geo = unionBox(geo, geoBox);
    if (localBox) local = unionBox(local, localBox);
  }
  if (!Number.isFinite(geo[0]) || !Number.isFinite(local[0])) {
    throw new Error('el paquete no contiene geometría utilizable');
  }
  return {
    geo: { west: geo[0], south: geo[1], east: geo[2], north: geo[3] },
    local: { minX: local[0], minY: local[1], maxX: local[2], maxY: local[3] },
    widthM: round(local[2] - local[0], 3),
    heightM: round(local[3] - local[1], 3),
  };
}

/** Caja local de un bbox geográfico, usando las cuatro esquinas. */
export function localBoxFromGeo(bbox, frame) {
  const corners = [
    frame.toLocal({ longitude: bbox.west, latitude: bbox.south }),
    frame.toLocal({ longitude: bbox.east, latitude: bbox.south }),
    frame.toLocal({ longitude: bbox.west, latitude: bbox.north }),
    frame.toLocal({ longitude: bbox.east, latitude: bbox.north }),
  ];
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  return {
    minX: round(Math.min(...xs), 3),
    minY: round(Math.min(...ys), 3),
    maxX: round(Math.max(...xs), 3),
    maxY: round(Math.max(...ys), 3),
  };
}

function unionBox(a, b) {
  if (!a) return [...b];
  if (!b) return [...a];
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

function round(value, decimals = 3) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Normaliza un elemento importado: añade metros locales, bbox, área/longitud y
 * accesibilidad derivada. No modifica `geometry`.
 */
export function normalizeFeature(feature, frame, { contentVersion = '1.0.0' } = {}) {
  const normalized = quantizeMeters(frame.toLocalGeometry(feature.geometry));
  const bbox = geometryBBox(normalized);
  const areaM2 = round(geometryArea(normalized), 3);
  const lengthM = round(geometryLength(normalized), 3);
  const geometryFindings = validateGeometry(normalized);
  const geometryIssues = [...new Set(geometryFindings.map((entry) => entry.code))].sort();
  return {
    id: feature.id,
    kind: feature.kind,
    class: feature.class,
    name: feature.name ?? null,
    sourceId: feature.sourceId,
    dataProvenance: feature.dataProvenance ?? 'imported',
    territoryId: feature.territoryId ?? null,
    areaId: feature.areaId ?? null,
    sourceFeatureId: feature.sourceFeatureId ?? null,
    sourceVersion: feature.sourceVersion ?? null,
    sourceNodeIds: feature.sourceNodeIds ? [...feature.sourceNodeIds] : null,
    status: feature.status ?? 'normalized',
    contentVersion,
    geometry: feature.geometry,
    normalized,
    bbox,
    areaM2,
    lengthM,
    ...(geometryIssues.length > 0 ? { renderable: false, geometryIssues } : {}),
    accessibility: feature.accessibility ?? accessibilityOf(feature),
    address: feature.address ?? null,
    tags: { ...(feature.tags ?? {}) },
  };
}

/**
 * Construye un geo-bundle a partir de elementos importados.
 *
 * @param {{
 *   bundleId: string, name: string, description?: string,
 *   contentVersion: string, status?: string,
 *   sources: Array<object>, features: Array<object>,
 *   origin: { longitude: number, latitude: number, zone?: number },
 *   bbox?: { west: number, south: number, east: number, north: number },
 *   territoryId?: string|null, areaId?: string|null,
 *   transformations?: Array<string>, limitations?: Array<string>,
 * }} input
 *
 * `bbox` es el área declarada del paquete. Sin él, la extensión es la unión de
 * los elementos. Un extracto OSM incluye vías completas que salen del bbox de
 * consulta; por eso la extensión declarada y la extensión de los datos son
 * distintas y ambas se registran.
 */
export function buildGeoBundle(input) {
  const {
    bundleId,
    name,
    description = '',
    contentVersion,
    status = 'draft',
    sources,
    features,
    origin,
    bbox = null,
    extentMode = 'declared',
    territoryId = null,
    areaId = null,
    transformations = [],
    limitations = [],
  } = input;

  if (!Array.isArray(sources) || sources.length === 0) {
    throw new Error('un geo-bundle necesita al menos una fuente');
  }
  if (!Array.isArray(features) || features.length === 0) {
    throw new Error('un geo-bundle necesita al menos un elemento');
  }
  const frame = createLocalFrame(origin);
  const normalized = features
    .map((feature) => normalizeFeature(feature, frame, { contentVersion }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const ids = new Set();
  for (const feature of normalized) {
    if (ids.has(feature.id)) throw new Error(`id de elemento duplicado: ${feature.id}`);
    ids.add(feature.id);
  }

  const featureExtent = extentFromFeatures(normalized);
  const requested = bbox ? localBoxFromGeo(bbox, frame) : null;
  // `declared` es el área que las escenas deben cubrir. `features` usa la
  // huella real de los datos: una vía completa puede sobresalir del bbox de la
  // consulta y no debe quedar fuera de toda escena.
  const declared =
    extentMode === 'features' ? featureExtent.local : (requested ?? featureExtent.local);
  const declaredGeo = extentMode === 'features' ? featureExtent.geo : (bbox ?? featureExtent.geo);
  const extent = {
    geo: declaredGeo,
    local: declared,
    requested: requested ? { geo: bbox, local: requested } : null,
    featureBounds: featureExtent.local,
    widthM: round(declared.maxX - declared.minX, 3),
    heightM: round(declared.maxY - declared.minY, 3),
    featureWidthM: featureExtent.widthM,
    featureHeightM: featureExtent.heightM,
  };
  const bundle = {
    format: GEO_BUNDLE_FORMAT,
    schemaVersion: GEO_BUNDLE_SCHEMA_VERSION,
    bundleId,
    name,
    description,
    contentVersion,
    status,
    dataProvenance: 'imported',
    territoryId,
    areaId,
    crs: {
      source: 'EPSG:4326',
      processing: `EPSG:${frame.epsg}`,
      world: 'local-enu-meters',
      zone: frame.zone,
      origin: { ...frame.origin },
    },
    extent,
    sources,
    attribution: attributionText(sources),
    transformations: [...transformations],
    limitations: [...limitations],
    features: normalized,
    stats: bundleStats(normalized),
  };
  bundle.contentHash = computeGeoHash(bundle);
  return bundle;
}

export function bundleStats(features) {
  const byKind = {};
  const byClass = {};
  let positions = 0;
  let areaM2 = 0;
  let lengthM = 0;
  for (const feature of features) {
    byKind[feature.kind] = (byKind[feature.kind] ?? 0) + 1;
    const key = `${feature.kind}:${feature.class}`;
    byClass[key] = (byClass[key] ?? 0) + 1;
    positions += countPositions(feature.geometry);
    areaM2 += feature.areaM2 ?? 0;
    lengthM += feature.lengthM ?? 0;
  }
  return {
    featureCount: features.length,
    positionCount: positions,
    areaM2: round(areaM2, 3),
    lengthM: round(lengthM, 3),
    byKind: sortObject(byKind),
    byClass: sortObject(byClass),
  };
}

function countPositions(geometry) {
  let count = 0;
  const walk = (value) => {
    if (Array.isArray(value) && value.length === 2 && typeof value[0] === 'number') {
      count += 1;
      return;
    }
    if (Array.isArray(value)) value.forEach(walk);
  };
  walk(geometry?.coordinates);
  return count;
}

function sortObject(value) {
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** Hash del paquete sin el propio campo `contentHash`. */
export function computeGeoHash(bundle) {
  const { contentHash: _ignored, ...rest } = bundle;
  return sha256Hex(canonicalize(rest));
}

/** Elementos cuyo bbox local intersecta una caja local. */
export function featuresInBox(features, box) {
  return features.filter((feature) => feature.bbox && bboxIntersects(feature.bbox, box));
}

/** BBox local del paquete. */
export function localBounds(bundle) {
  return [
    bundle.extent.local.minX,
    bundle.extent.local.minY,
    bundle.extent.local.maxX,
    bundle.extent.local.maxY,
  ];
}

/** Traslada una geometría local; no se usa para reescribir la fuente. */
export function translateGeometry(geometry, dx, dy) {
  return mapGeometry(geometry, (position) => [position[0] + dx, position[1] + dy]);
}
