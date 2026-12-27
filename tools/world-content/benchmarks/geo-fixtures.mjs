// Fixtures sintéticas y reproducibles para los benchmarks geográficos.
//
// No contienen datos de Camagüey ni de ningún lugar real: el origen es una
// coordenada de prueba y todas las fuentes declaran `kind: 'synthetic'`.

import { buildGeoBundle, createLocalFrame } from '../src/geo/index.mjs';

export const BENCHMARK_ORIGIN = Object.freeze({ longitude: -77.0, latitude: 21.0 });
export const BENCHMARK_FRAME = createLocalFrame(BENCHMARK_ORIGIN);

export const BENCHMARK_SOURCE = Object.freeze({
  id: 'src-bench-synthetic',
  name: 'Geometría sintética de benchmark',
  publisher: 'Pruebas internas',
  url: 'https://example.invalid/benchmark',
  accessedAt: '2026-12-22',
  updatedAt: '2026-12-22',
  license: 'CC0-1.0',
  licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  attribution: 'Pruebas internas',
  originalCrs: 'EPSG:4326',
  accuracy: 'exacta para la prueba',
  coverage: 'área sintética de benchmark',
  limitations: 'no es geografía real',
  transformations: ['metros locales -> EPSG:4326'],
  kind: 'synthetic',
});

export const BENCHMARK_TAGS = Object.freeze({
  dataProvenance: 'synthetic',
  territoryId: 'cu-camaguey-camaguey',
  areaId: 'benchmark-synthetic',
});

function geoGeometry(localGeometry) {
  return BENCHMARK_FRAME.toGeoGeometry(localGeometry);
}

function roadFeature({ id, nodeIds, points, name }) {
  return {
    id,
    kind: 'road',
    class: 'residential',
    name,
    geometry: geoGeometry({ type: 'LineString', coordinates: points }),
    sourceId: BENCHMARK_SOURCE.id,
    dataProvenance: 'synthetic',
    sourceFeatureId: `way/${id}`,
    sourceVersion: 1,
    sourceNodeIds: nodeIds,
    tags: { highway: 'residential', name },
    address: null,
  };
}

function buildingFeature({ id, ring }) {
  return {
    id,
    kind: 'building',
    class: 'yes',
    name: null,
    geometry: geoGeometry({ type: 'Polygon', coordinates: [ring] }),
    sourceId: BENCHMARK_SOURCE.id,
    dataProvenance: 'synthetic',
    sourceFeatureId: `way/${id}`,
    sourceVersion: 1,
    sourceNodeIds: null,
    tags: { building: 'yes' },
    address: null,
  };
}

/** Rejilla sintética de calles con nodos compartidos y edificios opcionales. */
export function syntheticFeatures({ grid = 8, spacing = 50, buildings = grid * grid } = {}) {
  const features = [];
  const columns = grid + 1;
  const nodeId = (col, row) => `bench-n-${col}-${row}`;
  const point = (col, row) => [col * spacing, row * spacing];
  for (let row = 0; row < columns; row += 1) {
    const points = [];
    const ids = [];
    for (let col = 0; col < columns; col += 1) {
      points.push(point(col, row));
      ids.push(nodeId(col, row));
    }
    features.push(
      roadFeature({ id: `bench-h-${row}`, nodeIds: ids, points, name: `Calle H${row}` }),
    );
  }
  for (let col = 0; col < columns; col += 1) {
    const points = [];
    const ids = [];
    for (let row = 0; row < columns; row += 1) {
      points.push(point(col, row));
      ids.push(nodeId(col, row));
    }
    features.push(
      roadFeature({ id: `bench-v-${col}`, nodeIds: ids, points, name: `Avenida V${col}` }),
    );
  }
  const side = Math.max(spacing / 3, 1);
  let placed = 0;
  for (let row = 0; row < grid && placed < buildings; row += 1) {
    for (let col = 0; col < grid && placed < buildings; col += 1) {
      const x = col * spacing + spacing / 3;
      const y = row * spacing + spacing / 3;
      const ring = [
        [x, y],
        [x + side, y],
        [x + side, y + side],
        [x, y + side],
        [x, y],
      ];
      features.push(buildingFeature({ id: `bench-b-${col}-${row}`, ring }));
      placed += 1;
    }
  }
  return features;
}

/** Paquete geo-bundle sintético listo para validar y particionar. */
export function syntheticBundle({
  grid = 8,
  spacing = 50,
  buildings = grid * grid,
  bundleId = 'bench-synthetic-bundle',
} = {}) {
  const features = syntheticFeatures({ grid, spacing, buildings });
  const size = grid * spacing;
  const margin = spacing;
  const southWest = BENCHMARK_FRAME.toGeo({ x: -margin, y: -margin });
  const northEast = BENCHMARK_FRAME.toGeo({ x: size + margin, y: size + margin });
  return buildGeoBundle({
    bundleId,
    name: 'Paquete sintético de benchmark',
    contentVersion: '1.0.0',
    status: 'draft',
    sources: [BENCHMARK_SOURCE],
    features,
    origin: BENCHMARK_ORIGIN,
    bbox: {
      west: southWest.longitude,
      south: southWest.latitude,
      east: northEast.longitude,
      north: northEast.latitude,
    },
    territoryId: BENCHMARK_TAGS.territoryId,
    areaId: BENCHMARK_TAGS.areaId,
    transformations: ['metros locales -> EPSG:4326'],
    limitations: ['datos sintéticos de benchmark; no es geografía real'],
  });
}

/** Extracto OSM XML sintético equivalente a la rejilla de calles. */
export function syntheticOsmXml({ grid = 8, spacing = 50 } = {}) {
  const columns = grid + 1;
  const nodeNumericId = (col, row) => row * columns + col + 1;
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<osm version="0.6" generator="nemesis-benchmark-synthetic">',
  ];
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  const geo = [];
  for (let row = 0; row < columns; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const position = BENCHMARK_FRAME.toGeo({ x: col * spacing, y: row * spacing });
      geo.push(position);
      minLon = Math.min(minLon, position.longitude);
      maxLon = Math.max(maxLon, position.longitude);
      minLat = Math.min(minLat, position.latitude);
      maxLat = Math.max(maxLat, position.latitude);
    }
  }
  lines.push(
    `  <bounds minlat="${minLat.toFixed(7)}" minlon="${minLon.toFixed(7)}" maxlat="${maxLat.toFixed(7)}" maxlon="${maxLon.toFixed(7)}"/>`,
  );
  for (let row = 0; row < columns; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const position = geo[row * columns + col];
      lines.push(
        `  <node id="${nodeNumericId(col, row)}" lat="${position.latitude.toFixed(7)}" lon="${position.longitude.toFixed(7)}" version="1"/>`,
      );
    }
  }
  let wayId = 1000;
  for (let row = 0; row < columns; row += 1) {
    const refs = [];
    for (let col = 0; col < columns; col += 1)
      refs.push(`    <nd ref="${nodeNumericId(col, row)}"/>`);
    lines.push(`  <way id="${wayId++}" version="1">`);
    lines.push(...refs);
    lines.push('    <tag k="highway" v="residential"/>');
    lines.push(`    <tag k="name" v="Calle H${row}"/>`);
    lines.push('  </way>');
  }
  for (let col = 0; col < columns; col += 1) {
    const refs = [];
    for (let row = 0; row < columns; row += 1)
      refs.push(`    <nd ref="${nodeNumericId(col, row)}"/>`);
    lines.push(`  <way id="${wayId++}" version="1">`);
    lines.push(...refs);
    lines.push('    <tag k="highway" v="residential"/>');
    lines.push(`    <tag k="name" v="Avenida V${col}"/>`);
    lines.push('  </way>');
  }
  lines.push('</osm>', '');
  return lines.join('\n');
}
