// Utilidades compartidas por las pruebas geográficas.
//
// Construyen paquetes sintéticos en metros locales y los convierten a EPSG:4326
// con el mismo marco que usa el importador real. No simulan datos cubanos: son
// geometrías de prueba explícitamente sintéticas.

import { buildGeoBundle, createLocalFrame } from '../src/geo/index.mjs';

export const ORIGIN = Object.freeze({ longitude: -77.917, latitude: 21.381 });
export const FRAME = createLocalFrame(ORIGIN);

export function source(overrides = {}) {
  return {
    id: 'src-test-synthetic',
    name: 'Geometría sintética de prueba',
    publisher: 'Pruebas internas',
    url: 'https://example.invalid/test',
    accessedAt: '2026-12-12',
    updatedAt: '2026-12-12',
    license: 'CC0-1.0',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    attribution: 'Pruebas internas',
    originalCrs: 'EPSG:4326',
    accuracy: 'exacta para la prueba',
    coverage: 'área de prueba',
    limitations: 'no es geografía real',
    transformations: ['metros locales -> EPSG:4326'],
    kind: 'synthetic',
    ...overrides,
  };
}

export function geoGeometry(localGeometry) {
  return FRAME.toGeoGeometry(localGeometry);
}

export function roadFeature({
  id,
  nodeIds,
  points,
  highway = 'residential',
  oneway,
  foot,
  name = null,
  access,
  bridge,
  tunnel,
  layer,
}) {
  const tags = { highway };
  if (oneway) tags.oneway = oneway;
  if (foot) tags.foot = foot;
  if (name) tags.name = name;
  if (access) tags.access = access;
  if (bridge) tags.bridge = bridge;
  if (tunnel) tags.tunnel = tunnel;
  if (layer !== undefined) tags.layer = String(layer);
  return {
    id,
    kind: 'road',
    class: highway,
    name,
    geometry: geoGeometry({ type: 'LineString', coordinates: points }),
    sourceId: 'src-test-synthetic',
    dataProvenance: 'synthetic',
    sourceFeatureId: `way/${id}`,
    sourceVersion: 1,
    sourceNodeIds: nodeIds,
    tags,
    address: null,
  };
}

export function buildingFeature({ id, ring, name = null, street = null, number = null }) {
  return {
    id,
    kind: 'building',
    class: 'yes',
    name,
    geometry: geoGeometry({ type: 'Polygon', coordinates: [ring] }),
    sourceId: 'src-test-synthetic',
    dataProvenance: 'synthetic',
    sourceFeatureId: `way/${id}`,
    sourceVersion: 1,
    sourceNodeIds: null,
    tags: { building: 'yes' },
    address: street ? { houseNumber: number, street, city: 'Prueba', postcode: null } : null,
  };
}

export function parkFeature({ id, ring, name = null }) {
  return {
    id,
    kind: 'park',
    class: 'park',
    name,
    geometry: geoGeometry({ type: 'Polygon', coordinates: [ring] }),
    sourceId: 'src-test-synthetic',
    dataProvenance: 'synthetic',
    sourceFeatureId: `way/${id}`,
    sourceVersion: 1,
    sourceNodeIds: null,
    tags: { leisure: 'park' },
    address: null,
  };
}

export function makeBundle(features, options = {}) {
  const xs = [];
  const ys = [];
  for (const feature of features) {
    const walk = (value) => {
      if (Array.isArray(value) && value.length === 2 && typeof value[0] === 'number') {
        xs.push(value[0]);
        ys.push(value[1]);
        return;
      }
      if (Array.isArray(value)) value.forEach(walk);
    };
    walk(FRAME.toLocalGeometry(feature.geometry).coordinates);
  }
  const margin = options.margin ?? 50;
  const bbox = FRAME.toGeo({
    x: Math.min(...xs) - margin,
    y: Math.min(...ys) - margin,
  });
  const northEast = FRAME.toGeo({ x: Math.max(...xs) + margin, y: Math.max(...ys) + margin });
  return buildGeoBundle({
    bundleId: options.bundleId ?? 'test-bundle',
    name: options.name ?? 'Paquete de prueba',
    contentVersion: options.contentVersion ?? '1.0.0',
    status: 'draft',
    sources: [options.source ?? source()],
    features,
    origin: ORIGIN,
    bbox: {
      west: bbox.longitude,
      south: bbox.latitude,
      east: northEast.longitude,
      north: northEast.latitude,
    },
    territoryId: 'cu-camaguey-camaguey',
    areaId: 'test-area',
    transformations: ['metros locales -> EPSG:4326'],
    limitations: ['datos sintéticos de prueba'],
  });
}

/** Rejilla de calles con nodos compartidos: 3x3 manzanas. */
export function gridFeatures({ spacing = 100, size = 300, prefix = 'grid' } = {}) {
  const features = [];
  const columns = Math.floor(size / spacing) + 1;
  const rows = columns;
  const nodeId = (x, y) => `${prefix}-n-${x}-${y}`;
  const point = (x, y) => [x * spacing, y * spacing];
  for (let y = 0; y < rows; y += 1) {
    const points = [];
    const ids = [];
    for (let x = 0; x < columns; x += 1) {
      points.push(point(x, y));
      ids.push(nodeId(x, y));
    }
    features.push(
      roadFeature({ id: `${prefix}-h-${y}`, nodeIds: ids, points, name: `Calle ${y}` }),
    );
  }
  for (let x = 0; x < columns; x += 1) {
    const points = [];
    const ids = [];
    for (let y = 0; y < rows; y += 1) {
      points.push(point(x, y));
      ids.push(nodeId(x, y));
    }
    features.push(
      roadFeature({ id: `${prefix}-v-${x}`, nodeIds: ids, points, name: `Avenida ${x}` }),
    );
  }
  return features;
}
