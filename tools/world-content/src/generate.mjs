// Deterministic synthetic catalog generator.
//
// Used only for load testing and benchmarking. It produces a valid catalog of
// arbitrary size with the same shape as the demo (territorial hierarchy, scenes,
// assets and a route tree), so performance numbers describe real validation work
// rather than an empty loop. Nothing here is real geography.

import { BUNDLE_FORMAT } from './catalog.mjs';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TYPES = ['building', 'business', 'service', 'interaction-point'];

/**
 * @param {{locations?: number, scenes?: number, seed?: number}} options
 */
export function generateCatalog({ locations = 10000, scenes = 20, seed = 20261208 } = {}) {
  if (!Number.isInteger(locations) || locations < 5)
    throw new Error('locations must be an integer >= 5');
  if (!Number.isInteger(scenes) || scenes < 1) throw new Error('scenes must be an integer >= 1');

  const random = mulberry32(seed);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const between = (min, max) => min + Math.floor(random() * (max - min + 1));

  const columns = Math.ceil(Math.sqrt(scenes));
  const rows = Math.ceil(scenes / columns);
  const sceneWidth = 240;
  const sceneHeight = 420;
  const worldWidth = Math.max(1200, 40 + columns * (sceneWidth + 10));
  const worldHeight = Math.max(800, 40 + rows * (sceneHeight + 20));

  const bundle = {
    bundleFormat: BUNDLE_FORMAT,
    id: `generated-${locations}`,
    name: `Generated catalog (${locations} locations)`,
    description: 'Synthetic catalog generated for load testing. Not geography.',
    contentVersion: '1.0.0',
    status: 'draft',
    dataProvenance: 'synthetic',
    worlds: [
      {
        id: 'gen-world',
        name: 'Generated world',
        contentVersion: '1.0.0',
        status: 'draft',
        dataProvenance: 'synthetic',
        coordinateSystem: {
          units: 'world-unit',
          pixelsPerUnit: 4,
          origin: 'top-left',
          bounds: { width: worldWidth, height: worldHeight },
        },
      },
    ],
    locations: [],
    scenes: [],
    connections: [],
    assets: [],
    sources: [],
    provenanceNotes: 'Generated content: no real geography is represented.',
  };

  // Reference chain
  bundle.locations.push(
    makeLocation(
      'gen-country',
      'country',
      null,
      'Generated country',
      worldWidth,
      worldHeight,
      null,
    ),
    makeLocation(
      'gen-province',
      'province',
      'gen-country',
      'Generated province',
      worldWidth,
      worldHeight,
      null,
    ),
    makeLocation(
      'gen-municipio',
      'municipality',
      'gen-province',
      'Generated municipality',
      worldWidth,
      worldHeight,
      null,
    ),
  );

  // Scenes laid out in a grid; each scene is 240x420 world units and holds up to
  // 50 non-overlapping building slots.
  for (let i = 0; i < scenes; i += 1) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    const x = 20 + col * (sceneWidth + 10);
    const y = 20 + row * (sceneHeight + 20);
    bundle.scenes.push({
      id: `gen-scene-${i}`,
      worldId: 'gen-world',
      name: `Generated scene ${i}`,
      description: 'Generated scene with a walkable street and a landmark.',
      bounds: { x, y, width: sceneWidth, height: sceneHeight },
      background: 'flat',
      cells: { origin: { x, y }, size: { width: 10, height: 10 } },
      tags: ['generated'],
      contentVersion: '1.0.0',
      status: 'draft',
      dataProvenance: 'synthetic',
      localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
      assets: [],
      layers: [
        {
          id: `gen-scene-${i}-floor`,
          kind: 'walkable',
          z: 0,
          features: [
            {
              id: `gen-scene-${i}-street`,
              kind: 'area',
              shape: { x, y: y + 200, width: sceneWidth, height: 30 },
              linkedLocationId: null,
            },
          ],
        },
        {
          id: `gen-scene-${i}-blocks`,
          kind: 'blocked',
          z: 1,
          features: [
            {
              id: `gen-scene-${i}-block`,
              kind: 'area',
              shape: { x: x + 20, y: y + 20, width: 60, height: 40 },
              linkedLocationId: null,
            },
          ],
        },
        {
          id: `gen-scene-${i}-gates`,
          kind: 'gateway',
          z: 2,
          features: [
            {
              id: `gen-scene-${i}-gate`,
              kind: 'gateway',
              shape: { x: x + sceneWidth - 12, y: y + 200, width: 10, height: 30 },
              gatewayRole: 'both',
              direction: 'east',
              linkedLocationId: null,
            },
          ],
        },
      ],
    });
  }

  // Neighborhoods: one per scene plus extra, each owning a cluster of locations.
  const neighborhoods = [];
  const anchoredScenes = new Set();
  const clusterCount = Math.max(1, Math.ceil(locations / 40));
  for (let i = 0; i < clusterCount; i += 1) {
    const sceneIndex = i % scenes;
    const id = `gen-barrio-${i}`;
    const scene = bundle.scenes[sceneIndex];
    // No bounds: several neighbourhoods share a scene, and reusing the scene
    // rectangle as each neighbourhood's footprint would make siblings overlap.
    bundle.locations.push(
      makeLocation(
        id,
        'neighborhood',
        'gen-municipio',
        `Generated neighborhood ${i}`,
        worldWidth,
        worldHeight,
        {
          sceneId: scene.id,
        },
      ),
    );
    neighborhoods.push(id);
    bundle.connections.push(edge(`gen-ruta-barrio-${i}`, id, 'gen-municipio', between(200, 400)));
    // Exactly one anchor per scene keeps the graph a tree (no accidental cycles).
    if (!anchoredScenes.has(scene.id)) {
      anchoredScenes.add(scene.id);
      bundle.connections.push(edge(`gen-ruta-escena-${i}`, id, scene.id, between(5, 15)));
    }
  }

  // Interaction points are real scene features, not floating locations: every one
  // of them is placed on the walkable street of its scene, which is what the
  // validator expects and what removes the old "without placement" warnings.
  const interactionFeatures = new Map(); // sceneId -> feature[]

  // Playable locations: buildings/services/etc. under neighborhoods.
  const perCluster = Math.ceil((locations - neighborhoods.length) / neighborhoods.length);
  let created = 3 + neighborhoods.length;
  let index = 0;
  outer: for (const neighborhood of neighborhoods) {
    const scene = bundle.scenes.find(
      (s) => s.id === bundle.locations.find((l) => l.id === neighborhood).sceneId,
    );
    for (let k = 0; k < perCluster; k += 1) {
      if (created >= locations) break outer;
      const type =
        k % 7 === 6 ? 'interaction-point' : pick(TYPES.filter((t) => t !== 'interaction-point'));
      const id = `gen-loc-${index}`;
      // Deterministic slot grid, so generated buildings never overlap.
      const slotColumns = 5;
      const width = 28;
      const height = 20;
      const slotX = scene.bounds.x + 12 + (k % slotColumns) * 44;
      const slotY = scene.bounds.y + 12 + Math.floor(k / slotColumns) * 40;
      const position = {
        x: Math.min(slotX, scene.bounds.x + scene.bounds.width - width - 2),
        y: Math.min(slotY, scene.bounds.y + scene.bounds.height - height - 2),
      };
      const interactionPosition =
        type === 'interaction-point'
          ? {
              x: Math.min(position.x + 4, scene.bounds.x + scene.bounds.width - 12),
              y: scene.bounds.y + 205,
            }
          : null;
      bundle.locations.push(
        makeLocation(
          id,
          type,
          neighborhood,
          `Generated ${type} ${index}`,
          worldWidth,
          worldHeight,
          {
            sceneId: scene.id,
            position: interactionPosition,
            bounds:
              type === 'interaction-point' ? null : { x: position.x, y: position.y, width, height },
          },
        ),
      );
      if (type === 'interaction-point') {
        if (!interactionFeatures.has(scene.id)) interactionFeatures.set(scene.id, []);
        interactionFeatures.get(scene.id).push({
          id: `${scene.id}-point-${index}`,
          kind: 'interaction-point',
          shape: { x: interactionPosition.x, y: interactionPosition.y, width: 8, height: 8 },
          linkedLocationId: id,
        });
      }
      bundle.connections.push(edge(`gen-ruta-loc-${index}`, id, neighborhood, between(3, 60)));
      created += 1;
      index += 1;
    }
  }

  // Attach the collected interaction features to the gateway layer of each scene
  // (the layer already exists, so the number of layers and z values stay stable).
  for (const scene of bundle.scenes) {
    const features = interactionFeatures.get(scene.id);
    if (!features || features.length === 0) continue;
    const layer = scene.layers.find((candidate) => candidate.kind === 'gateway');
    layer.features.push(...features);
  }

  // One placeholder asset and one reference, so validation exercises the registry.
  bundle.assets.push({
    id: 'gen-asset-tileset',
    kind: 'tileset',
    status: 'pending',
    description: 'Generated placeholder asset.',
    contentVersion: '0.1.0',
    dataProvenance: 'synthetic',
  });
  if (bundle.locations.length > 5) {
    bundle.locations[4].assets = [{ assetId: 'gen-asset-tileset', role: 'tileset' }];
  }

  return bundle;
}

function makeLocation(id, type, parentId, name, worldWidth, worldHeight, extra = {}) {
  const opts = extra ?? {};
  return {
    id,
    type,
    worldId: 'gen-world',
    parentId,
    relationToParent: parentId ? 'contains' : null,
    sceneId: opts.sceneId ?? null,
    name,
    description: `Generated ${type} used for load testing.`,
    position: opts.position ?? null,
    bounds: opts.bounds ?? null,
    tags: ['generated'],
    status: 'draft',
    contentVersion: '1.0.0',
    dataProvenance: 'synthetic',
    localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
    assets: [],
    metadata: { synthetic: true, worldWidth, worldHeight },
  };
}

function edge(id, fromId, toId, distance) {
  return {
    id,
    type: 'pedestrian',
    from: { nodeType: 'location', id: fromId },
    to: { nodeType: 'location', id: toId },
    bidirectional: true,
    distance,
    status: 'open',
  };
}
