// Partición del territorio en escenas cargables.
//
// Una escena no es una ciudad entera ni un edificio: es una tesela de tamaño
// fijo con un nivel de detalle declarado. La tesela es la unidad de carga,
// caché y precarga. El jugador nunca descarga toda la geometría nacional.
//
// LOD:
//   country / province / municipality  vista administrativa (sin edificios)
//   city                               tesela de 2048 m
//   neighborhood                       tesela de 512 m
//   street                             tesela de 256 m
//   building / interior                contenido puntual, no tesela
//
// Las escenas comparten nodos del grafo global. Un portal no es una coordenada
// arbitraria: es el cruce real de una vía por el borde de la tesela, con el
// mismo `world` point en ambas escenas.

import { interiorZones } from './interior.mjs';
import { canonicalize, sha256Hex } from '../canonical.mjs';
import { createLocalFrame } from './crs.mjs';
import { clipSegment, bboxIntersects, clipGeometryToBox, simplifyGeometry } from './geometry.mjs';
import { GEO_SCENE_FORMAT, GEO_SCENE_SCHEMA_VERSION, translateGeometry } from './bundle.mjs';

export const LOD_LEVELS = Object.freeze([
  'country',
  'province',
  'municipality',
  'city',
  'neighborhood',
  'street',
  'building',
  'interior',
]);

// Contrato único de LOD. `mode` decide cómo se representa el nivel:
//   administrative  una escena de vista general, sin rejilla de teselas
//   tiled           rejilla de teselas con recorte lineal y portales
//   feature         una escena por elemento (huella de edificio), sin tesela
//   interior        requiere plano explícito (no lo devuelve selectLod)
export const LOD_PROFILES = Object.freeze({
  country: Object.freeze({
    mode: 'administrative',
    tileSizeMeters: null,
    pixelsPerUnit: 0.05,
    simplifyMeters: 20,
    kinds: Object.freeze(['settlement', 'place', 'water', 'coastline', 'landuse']),
  }),
  province: Object.freeze({
    mode: 'administrative',
    tileSizeMeters: null,
    pixelsPerUnit: 0.125,
    simplifyMeters: 8,
    kinds: Object.freeze(['settlement', 'place', 'water', 'coastline', 'landuse', 'park', 'road']),
  }),
  municipality: Object.freeze({
    mode: 'administrative',
    tileSizeMeters: null,
    pixelsPerUnit: 0.25,
    simplifyMeters: 4,
    kinds: Object.freeze([
      'settlement',
      'place',
      'water',
      'coastline',
      'landuse',
      'park',
      'road',
      'railway',
      'transport-stop',
      'address',
    ]),
  }),
  city: Object.freeze({
    mode: 'tiled',
    tileSizeMeters: 2048,
    pixelsPerUnit: 0.5,
    simplifyMeters: 1.5,
  }),
  neighborhood: Object.freeze({
    mode: 'tiled',
    tileSizeMeters: 512,
    pixelsPerUnit: 2,
    simplifyMeters: 0.4,
  }),
  street: Object.freeze({
    mode: 'tiled',
    tileSizeMeters: 256,
    pixelsPerUnit: 4,
    simplifyMeters: 0.15,
  }),
  building: Object.freeze({
    mode: 'feature',
    tileSizeMeters: null,
    pixelsPerUnit: 8,
    simplifyMeters: 0.05,
    kinds: Object.freeze(['building']),
  }),
  interior: Object.freeze({
    mode: 'interior',
    tileSizeMeters: null,
    pixelsPerUnit: 16,
    simplifyMeters: 0,
    kinds: Object.freeze([]),
  }),
});

const LAYER_ORDER = Object.freeze([
  'ground',
  'water',
  'parks',
  'roads',
  'railways',
  'buildings',
  'barriers',
  'pois',
  'transport',
]);

const KIND_TO_LAYER = Object.freeze({
  landuse: 'ground',
  place: 'ground',
  settlement: 'ground',
  water: 'water',
  waterway: 'water',
  coastline: 'water',
  park: 'parks',
  road: 'roads',
  railway: 'railways',
  building: 'buildings',
  barrier: 'barriers',
  poi: 'pois',
  address: 'pois',
  'transport-stop': 'transport',
});

/** LOD adecuado para un zoom de cámara (1 = país, 20 = edificio). */
export function selectLod(zoom) {
  if (!Number.isFinite(zoom)) return 'neighborhood';
  if (zoom <= 6) return 'country';
  if (zoom <= 8) return 'province';
  if (zoom <= 10) return 'municipality';
  if (zoom <= 13) return 'city';
  if (zoom <= 16) return 'neighborhood';
  if (zoom <= 18) return 'street';
  return 'building';
}

/**
 * Planifica la rejilla de teselas de un paquete.
 *
 * @param {object} bundle
 * @param {{ tileSizeMeters?: number, paddingMeters?: number, lod?: string }} [options]
 */
export function planTiles(bundle, options = {}) {
  const lod = options.lod ?? 'neighborhood';
  const profile = LOD_PROFILES[lod];
  if (!profile) throw new Error(`LOD sin perfil de tesela: ${lod}`);
  if (profile.mode !== 'tiled') {
    throw new RangeError(
      `el LOD ${lod} usa el modo ${profile.mode} y no se planifica como rejilla de teselas`,
    );
  }
  const tileSize = options.tileSizeMeters ?? profile.tileSizeMeters;
  const padding = options.paddingMeters ?? 0;
  const { minX, minY, maxX, maxY } = bundle.extent.local;
  if (!Number.isFinite(tileSize) || tileSize <= 0 || !Number.isFinite(padding) || padding < 0)
    throw new RangeError('dimensiones de tesela inválidas');
  if (![minX, minY, maxX, maxY].every(Number.isFinite) || maxX < minX || maxY < minY)
    throw new RangeError('extensión de teselas inválida');
  const columns = Math.max(1, Math.ceil((maxX - minX) / tileSize));
  const rows = Math.max(1, Math.ceil((maxY - minY) / tileSize));
  if (!Number.isSafeInteger(columns * rows) || columns * rows > 100_000)
    throw new RangeError('demasiadas teselas para un paquete');
  const frame = createLocalFrame({ ...bundle.crs.origin, zone: bundle.crs.zone });
  const tiles = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = minX + column * tileSize;
      const y = minY + row * tileSize;
      const width = Math.min(tileSize, maxX - x);
      const height = Math.min(tileSize, maxY - y);
      const corners = [
        frame.toGeo({ x, y }),
        frame.toGeo({ x: x + width, y }),
        frame.toGeo({ x, y: y + height }),
        frame.toGeo({ x: x + width, y: y + height }),
      ];
      const longitudes = corners.map((point) => point.longitude);
      const latitudes = corners.map((point) => point.latitude);
      tiles.push({
        id: `${bundle.bundleId}--${column}-${row}`,
        column,
        row,
        lod,
        bounds: { x, y, width, height },
        paddedBounds: {
          x: x - padding,
          y: y - padding,
          width: width + padding * 2,
          height: height + padding * 2,
        },
        geoBounds: {
          west: Math.min(...longitudes),
          south: Math.min(...latitudes),
          east: Math.max(...longitudes),
          north: Math.max(...latitudes),
        },
        neighbors: [],
      });
    }
  }
  const byKey = new Map(tiles.map((tile) => [`${tile.column}:${tile.row}`, tile]));
  for (const tile of tiles) {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const neighbour = byKey.get(`${tile.column + dx}:${tile.row + dy}`);
      if (neighbour) tile.neighbors.push(neighbour.id);
    }
    tile.neighbors.sort();
  }
  return { lod, tileSize, padding, columns, rows, tiles };
}

const CITY_KINDS = new Set([
  'road',
  'water',
  'waterway',
  'coastline',
  'park',
  'landuse',
  'place',
  'settlement',
]);

const ROAD_ACCESSIBILITY_KEYS = [
  'pedestrian',
  'vehicle',
  'wheelchair',
  'oneway',
  'surface',
  'steps',
  'bridge',
  'tunnel',
];

function sceneFeature(feature, tile, tolerance, lod) {
  if (lod === 'city' && !CITY_KINDS.has(feature.kind)) return null;
  const translated = translateGeometry(feature.normalized, -tile.bounds.x, -tile.bounds.y);
  const clipBox = [0, 0, tile.bounds.width, tile.bounds.height];
  const clipped = clipGeometryToBox(translated, clipBox);
  if (!clipped) return null;
  const geometry = simplifyGeometry(clipped, tolerance);
  const bbox = bboxOfGeometry(geometry);
  if (!bbox) return null;
  const render = {
    id: feature.id,
    kind: feature.kind,
    class: feature.class,
    name: feature.name,
    geometry,
    bbox,
  };
  if (feature.kind === 'road') {
    render.accessibility = Object.fromEntries(
      ROAD_ACCESSIBILITY_KEYS.filter((key) => feature.accessibility?.[key] !== undefined).map(
        (key) => [key, feature.accessibility[key]],
      ),
    );
  }
  if (feature.address) render.address = feature.address;
  return render;
}

function bboxOfGeometry(geometry) {
  let box = null;
  const walk = (value) => {
    if (Array.isArray(value) && value.length === 2 && typeof value[0] === 'number') {
      box =
        box === null
          ? [value[0], value[1], value[0], value[1]]
          : [
              Math.min(box[0], value[0]),
              Math.min(box[1], value[1]),
              Math.max(box[2], value[0]),
              Math.max(box[3], value[1]),
            ];
      return;
    }
    if (Array.isArray(value)) value.forEach(walk);
  };
  walk(geometry?.coordinates);
  return box;
}

/**
 * Construye el conjunto de escenas de un paquete.
 *
 * @param {object} bundle geo-bundle validado
 * @param {import('./road-graph.mjs').RoadGraph} graph
 * @param {{ lod?: string, tileSizeMeters?: number, paddingMeters?: number, maxFeaturesPerScene?: number }} [options]
 */
export function buildSceneSet(bundle, graph, options = {}) {
  const lod = options.lod ?? 'neighborhood';
  const profile = LOD_PROFILES[lod];
  if (!profile) throw new Error(`LOD desconocido: ${lod}`);
  if (profile.mode === 'interior') {
    const scenes = interiorZones(bundle, graph, options.plans).map((interior) => {
      const { zone } = interior;
      const scene = {
        format: GEO_SCENE_FORMAT,
        schemaVersion: GEO_SCENE_SCHEMA_VERSION,
        sceneId: bundle.bundleId + '--interior-' + zone.id,
        bundleId: bundle.bundleId,
        contentVersion: bundle.contentVersion,
        status: 'draft',
        lod,
        mode: profile.mode,
        interior,
        worldBounds: {
          x: 0,
          y: 0,
          width: (zone.width + 1) / 1000,
          height: (zone.height + 1) / 1000,
        },
        pixelsPerUnit: profile.pixelsPerUnit,
        layers: [
          {
            kind: 'buildings',
            features: zone.obstacles.map((o) => ({
              id: o.visualId,
              kind: 'fixture',
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [0, 0],
                    [1, 0],
                    [1, 1],
                    [0, 1],
                    [0, 0],
                  ].map(([u, v]) => [(o.x + u * o.width) / 1000, (o.y + v * o.height) / 1000]),
                ],
              },
            })),
          },
        ],
        navigation: { graphBundleId: bundle.bundleId, nodeIds: [], edgeIds: [] },
        portals: [],
        neighbors: [],
        attribution: bundle.attribution,
        sources: [interior.sourceId],
      };
      scene.contentHash = hashScene(scene);
      return scene;
    });
    return finalizeSceneSet({
      bundle,
      lod,
      mode: profile.mode,
      tileSizeMeters: null,
      columns: scenes.length,
      rows: 1,
      scenes,
    });
  }
  if (profile.mode === 'administrative') {
    return buildAdministrativeSceneSet(bundle, graph, lod, profile, options);
  }
  if (profile.mode === 'feature') {
    return buildFeatureSceneSet(bundle, graph, lod, profile, options);
  }
  if (profile.mode !== 'tiled') throw new Error(`modo de LOD desconocido: ${profile.mode}`);
  return buildTiledSceneSet(bundle, graph, lod, profile, options);
}

function buildTiledSceneSet(bundle, graph, lod, profile, options = {}) {
  const plan = planTiles(bundle, { ...options, lod });
  const tolerance = options.simplifyMeters ?? profile.simplifyMeters;
  const maxFeatures = options.maxFeaturesPerScene ?? 20_000;
  const crossingPortals = portalsByTile(plan, graph);
  const scenes = [];
  const sceneByTile = new Map();

  for (const tile of plan.tiles) {
    const paddedBox = [
      tile.paddedBounds.x,
      tile.paddedBounds.y,
      tile.paddedBounds.x + tile.paddedBounds.width,
      tile.paddedBounds.y + tile.paddedBounds.height,
    ];
    const features = bundle.features.filter(
      (feature) => feature.renderable !== false && bboxIntersects(feature.bbox, paddedBox),
    );
    if (features.length > maxFeatures) {
      throw new Error(
        `la tesela ${tile.id} supera ${maxFeatures} elementos; reduce el tamaño de tesela`,
      );
    }
    const layers = new Map(LAYER_ORDER.map((kind) => [kind, []]));
    for (const feature of features) {
      const layer = KIND_TO_LAYER[feature.kind];
      if (!layer) continue;
      const render = sceneFeature(feature, tile, tolerance, lod);
      if (render) layers.get(layer).push(render);
    }
    for (const list of layers.values())
      list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const edgeIds = [];
    const portals = crossingPortals.get(tile.id);
    for (const edge of graph.edges) {
      const a = graph.node(edge.from),
        b = graph.node(edge.to);
      if (a && b && clipSegment([a.x, a.y], [b.x, b.y], paddedBox)) edgeIds.push(edge.id);
    }
    portals.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    edgeIds.sort();

    const scene = {
      format: GEO_SCENE_FORMAT,
      schemaVersion: GEO_SCENE_SCHEMA_VERSION,
      sceneId: tile.id,
      bundleId: bundle.bundleId,
      contentVersion: bundle.contentVersion,
      lod,
      status: bundle.status,
      geoBounds: tile.geoBounds,
      worldBounds: {
        x: round(tile.bounds.x),
        y: round(tile.bounds.y),
        width: round(tile.bounds.width),
        height: round(tile.bounds.height),
      },
      pixelsPerUnit: profile.pixelsPerUnit,
      grid: { column: tile.column, row: tile.row },
      layers: LAYER_ORDER.map((kind) => ({ kind, features: layers.get(kind) })).filter(
        (layer) => layer.features.length > 0,
      ),
      navigation: {
        graphBundleId: bundle.bundleId,
        nodeIds: collectNodeIds(graph, edgeIds),
        edgeIds,
      },
      portals,
      neighbors: [...tile.neighbors],
      attribution: bundle.attribution,
      sources: bundle.sources.map((source) => source.id),
    };
    scene.contentHash = hashScene(scene);
    scenes.push(scene);
    sceneByTile.set(tile.id, scene);
  }

  return finalizeSceneSet({
    bundle,
    lod,
    mode: 'tiled',
    tileSizeMeters: plan.tileSize,
    columns: plan.columns,
    rows: plan.rows,
    scenes,
  });
}

function buildAdministrativeSceneSet(bundle, _graph, lod, profile, options = {}) {
  const extent = bundle.extent.local;
  const width = extent.maxX - extent.minX;
  const height = extent.maxY - extent.minY;
  const tolerance = options.simplifyMeters ?? profile.simplifyMeters;
  const layers = new Map(LAYER_ORDER.map((kind) => [kind, []]));
  for (const feature of bundle.features) {
    if (feature.renderable === false) continue;
    if (!profile.kinds.includes(feature.kind)) continue;
    const layer = KIND_TO_LAYER[feature.kind];
    if (!layer) continue;
    const render = renderWholeFeature(feature, -extent.minX, -extent.minY, tolerance);
    if (render) layers.get(layer).push(render);
  }
  for (const list of layers.values()) list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const frame = createLocalFrame({ ...bundle.crs.origin, zone: bundle.crs.zone });
  const corners = [
    frame.toGeo({ x: extent.minX, y: extent.minY }),
    frame.toGeo({ x: extent.maxX, y: extent.minY }),
    frame.toGeo({ x: extent.minX, y: extent.maxY }),
    frame.toGeo({ x: extent.maxX, y: extent.maxY }),
  ];
  const geoLons = corners.map((point) => point.longitude);
  const geoLats = corners.map((point) => point.latitude);
  const geoBounds = bundle.extent.geo
    ? { ...bundle.extent.geo }
    : {
        west: Math.min(...geoLons),
        south: Math.min(...geoLats),
        east: Math.max(...geoLons),
        north: Math.max(...geoLats),
      };
  const scene = {
    format: GEO_SCENE_FORMAT,
    schemaVersion: GEO_SCENE_SCHEMA_VERSION,
    sceneId: `${bundle.bundleId}--${lod}`,
    bundleId: bundle.bundleId,
    contentVersion: bundle.contentVersion,
    lod,
    mode: profile.mode,
    status: bundle.status,
    geoBounds,
    worldBounds: {
      x: round(extent.minX),
      y: round(extent.minY),
      width: round(width),
      height: round(height),
    },
    pixelsPerUnit: profile.pixelsPerUnit,
    grid: { column: 0, row: 0 },
    layers: LAYER_ORDER.map((kind) => ({ kind, features: layers.get(kind) })).filter(
      (layer) => layer.features.length > 0,
    ),
    navigation: { graphBundleId: bundle.bundleId, nodeIds: [], edgeIds: [] },
    portals: [],
    neighbors: [],
    attribution: bundle.attribution,
    sources: bundle.sources.map((source) => source.id),
  };
  scene.contentHash = hashScene(scene);
  return finalizeSceneSet({
    bundle,
    lod,
    mode: 'administrative',
    tileSizeMeters: null,
    columns: 1,
    rows: 1,
    scenes: [scene],
  });
}

// `building` se representa como una escena por huella, sin tesela.
function buildFeatureSceneSet(bundle, _graph, lod, profile, options = {}) {
  const tolerance = options.simplifyMeters ?? profile.simplifyMeters;
  const frame = createLocalFrame({ ...bundle.crs.origin, zone: bundle.crs.zone });
  const selected = bundle.features.filter(
    (feature) =>
      feature.renderable !== false &&
      profile.kinds.includes(feature.kind) &&
      Array.isArray(feature.bbox),
  );
  const scenes = selected.map((feature, index) => {
    const [minX, minY, maxX, maxY] = feature.bbox;
    const width = maxX - minX;
    const height = maxY - minY;
    const render = renderWholeFeature(feature, -minX, -minY, tolerance);
    const layer = KIND_TO_LAYER[feature.kind];
    const layers = render && layer ? [{ kind: layer, features: [render] }] : [];
    const corners = [
      frame.toGeo({ x: minX, y: minY }),
      frame.toGeo({ x: maxX, y: minY }),
      frame.toGeo({ x: minX, y: maxY }),
      frame.toGeo({ x: maxX, y: maxY }),
    ];
    const geoLons = corners.map((point) => point.longitude);
    const geoLats = corners.map((point) => point.latitude);
    const scene = {
      format: GEO_SCENE_FORMAT,
      schemaVersion: GEO_SCENE_SCHEMA_VERSION,
      sceneId: `${bundle.bundleId}--${lod}-${feature.id}`,
      bundleId: bundle.bundleId,
      contentVersion: bundle.contentVersion,
      lod,
      mode: profile.mode,
      status: bundle.status,
      geoBounds: {
        west: Math.min(...geoLons),
        south: Math.min(...geoLats),
        east: Math.max(...geoLons),
        north: Math.max(...geoLats),
      },
      worldBounds: { x: round(minX), y: round(minY), width: round(width), height: round(height) },
      pixelsPerUnit: profile.pixelsPerUnit,
      grid: { column: index, row: 0 },
      layers,
      navigation: { graphBundleId: bundle.bundleId, nodeIds: [], edgeIds: [] },
      portals: [],
      neighbors: [],
      attribution: bundle.attribution,
      sources: bundle.sources.map((source) => source.id),
    };
    scene.contentHash = hashScene(scene);
    return scene;
  });
  scenes.sort((a, b) => (a.sceneId < b.sceneId ? -1 : a.sceneId > b.sceneId ? 1 : 0));
  return finalizeSceneSet({
    bundle,
    lod,
    mode: 'feature',
    tileSizeMeters: null,
    columns: Math.max(1, scenes.length),
    rows: 1,
    scenes,
  });
}

function renderWholeFeature(feature, dx, dy, tolerance) {
  const translated = translateGeometry(feature.normalized, dx, dy);
  const geometry = simplifyGeometry(translated, tolerance);
  const bbox = bboxOfGeometry(geometry);
  if (!bbox) return null;
  const render = {
    id: feature.id,
    kind: feature.kind,
    class: feature.class,
    name: feature.name,
    geometry,
    bbox,
  };
  if (feature.kind === 'road') {
    render.accessibility = Object.fromEntries(
      ROAD_ACCESSIBILITY_KEYS.filter((key) => feature.accessibility?.[key] !== undefined).map(
        (key) => [key, feature.accessibility[key]],
      ),
    );
  }
  if (feature.address) render.address = feature.address;
  return render;
}

function finalizeSceneSet({ bundle, lod, mode, tileSizeMeters, columns, rows, scenes }) {
  scenes.sort((a, b) => (a.sceneId < b.sceneId ? -1 : a.sceneId > b.sceneId ? 1 : 0));
  const set = {
    format: 'nemesis.geo-scene-set/1',
    schemaVersion: 1,
    bundleId: bundle.bundleId,
    contentVersion: bundle.contentVersion,
    lod,
    mode,
    tileSizeMeters,
    columns,
    rows,
    attribution: bundle.attribution,
    scenes,
    stats: {
      sceneCount: scenes.length,
      featureCount: scenes.reduce(
        (sum, scene) =>
          sum + scene.layers.reduce((inner, layer) => inner + layer.features.length, 0),
        0,
      ),
      portalCount: scenes.reduce((sum, scene) => sum + scene.portals.length, 0),
      edgeCount: scenes.reduce((sum, scene) => sum + scene.navigation.edgeIds.length, 0),
    },
  };
  const { contentHash: _ignored, ...hashable } = set;
  set.contentHash = sha256Hex(canonicalize(hashable));
  return set;
}

function collectNodeIds(graph, edgeIds) {
  const ids = new Set();
  for (const id of edgeIds) {
    const edge = graph.edge(id);
    if (!edge) continue;
    ids.add(edge.from);
    ids.add(edge.to);
  }
  return [...ids].sort();
}

export function hashScene(scene) {
  const { contentHash: _ignored, ...rest } = scene;
  return sha256Hex(canonicalize(rest));
}

export function hashSceneSet(set) {
  const { contentHash: _ignored, ...rest } = set;
  return sha256Hex(canonicalize(rest));
}

// Recorrer los intervalos de la arista, incluidos los que no contienen nodos.
export function portalsByTile(plan, graph) {
  const byTile = new Map(plan.tiles.map((t) => [t.id, []]));
  const origin = plan.tiles[0].bounds;
  for (const edge of graph.edges) {
    const a = graph.node(edge.from),
      b = graph.node(edge.to);
    if (!a || !b) continue;
    const cuts = new Set([0, 1]);
    for (const [axis, count] of [
      ['x', plan.columns],
      ['y', plan.rows],
    ]) {
      const delta = b[axis] - a[axis];
      if (!delta) continue;
      for (let i = 1; i < count; i++) {
        const t = (origin[axis] + i * plan.tileSize - a[axis]) / delta;
        if (t > 0 && t < 1) cuts.add(t);
      }
    }
    const ts = [...cuts].sort((x, y) => x - y);
    const at = (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    let previous;
    for (let i = 1; i < ts.length; i++) {
      const mid = at((ts[i - 1] + ts[i]) / 2);
      const tile = plan.tiles.find(
        ({ bounds: r }) =>
          mid.x >= r.x && mid.y >= r.y && mid.x <= r.x + r.width && mid.y <= r.y + r.height,
      );
      if (previous && tile && previous !== tile) {
        const pt = at(ts[i - 1]);
        for (const [near, far, nodeId] of [
          [previous, tile, edge.to],
          [tile, previous, edge.from],
        ]) {
          byTile.get(near.id).push({
            id: `portal:${edge.id}:${i - 1}`,
            toSceneId: far.id,
            edgeId: edge.id,
            nodeId,
            world: { x: round(pt.x), y: round(pt.y) },
            local: { x: round(pt.x - near.bounds.x), y: round(pt.y - near.bounds.y) },
            bidirectional: true,
          });
        }
      }
      previous = tile;
    }
  }
  return byTile;
}

function round(value, decimals = 3) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Comprueba que dos escenas vecinas comparten el mismo punto de portal. */
export function verifyPortalContinuity(sceneSet) {
  const byId = new Map(sceneSet.scenes.map((scene) => [scene.sceneId, scene]));
  const problems = [];
  for (const scene of sceneSet.scenes) {
    for (const portal of scene.portals) {
      const far = byId.get(portal.toSceneId);
      if (!far) {
        problems.push({
          sceneId: scene.sceneId,
          portalId: portal.id,
          code: 'PORTAL_TARGET_MISSING',
          message: `la escena vecina ${portal.toSceneId} no existe`,
        });
        continue;
      }
      const match = far.portals.find(
        (candidate) => candidate.edgeId === portal.edgeId && candidate.toSceneId === scene.sceneId,
      );
      if (!match) {
        problems.push({
          sceneId: scene.sceneId,
          portalId: portal.id,
          code: 'PORTAL_NOT_RECIPROCAL',
          message: `la escena ${far.sceneId} no declara el portal de ${portal.edgeId}`,
        });
        continue;
      }
      if (match.world.x !== portal.world.x || match.world.y !== portal.world.y) {
        problems.push({
          sceneId: scene.sceneId,
          portalId: portal.id,
          code: 'PORTAL_POSITION_MISMATCH',
          message: 'el punto del mundo no coincide en ambas escenas',
        });
      }
    }
  }
  return problems;
}

/** Escenas que comparten borde con una escena dada. */
export function neighborScenes(sceneSet, sceneId) {
  const scene = sceneSet.scenes.find((candidate) => candidate.sceneId === sceneId);
  if (!scene) return [];
  return scene.neighbors
    .map((id) => sceneSet.scenes.find((candidate) => candidate.sceneId === id))
    .filter(Boolean);
}
