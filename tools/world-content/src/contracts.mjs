// Integration contracts for other modules.
//
// These functions are the ONLY supported way to read the catalog. They are
// deliberately free of engine, renderer, framework and database concerns:
// no Phaser objects, no HTTP, no SQL, no async I/O after construction.
//
// A future game server or Phaser scene controller imports `createWorldService`,
// builds it once at boot from the catalog bundle, and asks it questions. It must
// never reach into the raw JSON files.
//
// See docs/world-content/CONTRACTS.md for the versioned contract description.

import { RouteGraph } from './route-graph.mjs';

export const CONTRACT_VERSION = '1.0.0';

const TERRITORIAL_TYPES = new Set([
  'country',
  'province',
  'municipality',
  'settlement',
  'district',
  'neighborhood',
  'locality',
]);

/**
 * @param {object} bundle normalized catalog bundle
 * @param {{validationIndex?: object}} [options]
 */
export function createWorldService(bundle, options = {}) {
  const locations = new Map(bundle.locations.map((l) => [l.id, l]));
  const scenes = new Map(bundle.scenes.map((s) => [s.id, s]));
  const worlds = new Map(bundle.worlds.map((w) => [w.id, w]));
  const children = new Map();
  for (const location of bundle.locations) {
    if (!location.parentId) continue;
    if (!children.has(location.parentId)) children.set(location.parentId, []);
    children.get(location.parentId).push(location.id);
  }
  for (const list of children.values()) list.sort();

  const graph =
    options.graph ??
    RouteGraph.fromIndex({
      locations: new Map(bundle.locations.map((l) => [l.id, { location: l, path: `locations[${l.id}]` }])),
      scenes: new Map(bundle.scenes.map((s) => [s.id, { scene: s, path: `scenes[${s.id}]` }])),
      connections: bundle.connections.map((c) => ({ connection: c, path: `connections[${c.id}]` })),
    });

  function requireLocation(id) {
    const location = locations.get(id);
    if (!location) throw contractError('UNKNOWN_LOCATION', `no location with id "${id}"`);
    return location;
  }

  function requireScene(id) {
    const scene = scenes.get(id);
    if (!scene) throw contractError('UNKNOWN_SCENE', `no scene with id "${id}"`);
    return scene;
  }

  const service = {
    contractVersion: CONTRACT_VERSION,
    contentHash: bundle.contentHash,

    /** Ordered ancestors, root first, excluding the location itself. */
    getHierarchy(id) {
      const location = requireLocation(id);
      const chain = [];
      const seen = new Set([id]);
      let current = location.parentId;
      while (current) {
        if (seen.has(current)) throw contractError('HIERARCHY_CYCLE', `parent cycle at "${current}"`);
        seen.add(current);
        const parent = locations.get(current);
        if (!parent) throw contractError('MISSING_PARENT', `missing parent "${current}"`);
        chain.push(parent);
        current = parent.parentId;
      }
      chain.reverse();
      return {
        id,
        type: location.type,
        ancestors: chain.map(toRef),
        path: [...chain.map((p) => p.id), id],
        isTerritorial: TERRITORIAL_TYPES.has(location.type),
      };
    },

    /** Territory a playable entity belongs to (nearest territorial ancestor). */
    getTerritoryOf(id) {
      const location = requireLocation(id);
      let current = location;
      const seen = new Set();
      while (current && !TERRITORIAL_TYPES.has(current.type)) {
        if (!current.parentId || seen.has(current.parentId)) return null;
        seen.add(current.parentId);
        current = locations.get(current.parentId);
      }
      return current ? toRef(current) : null;
    },

    listLocations(filter = {}) {
      let out = [...bundle.locations];
      if (filter.type) {
        const types = new Set(Array.isArray(filter.type) ? filter.type : [filter.type]);
        out = out.filter((l) => types.has(l.type));
      }
      if (filter.sceneId) out = out.filter((l) => l.sceneId === filter.sceneId);
      if (filter.status) out = out.filter((l) => l.status === filter.status);
      if (filter.tag) out = out.filter((l) => (l.tags ?? []).includes(filter.tag));
      if (filter.parentId) out = out.filter((l) => l.parentId === filter.parentId);
      return out.map(toRef).sort((a, b) => (a.id < b.id ? -1 : 1));
    },

    getLocation(id) {
      return toRef(requireLocation(id));
    },

    getChildren(id) {
      return (children.get(id) ?? []).map((childId) => toRef(locations.get(childId)));
    },

    /** All descendants, breadth-first, with depth. Cycle-safe. */
    getDescendants(id, { maxDepth = Infinity } = {}) {
      const out = [];
      const queue = [{ id, depth: 0 }];
      const seen = new Set([id]);
      while (queue.length) {
        const { id: currentId, depth } = queue.shift();
        if (depth >= maxDepth) continue;
        for (const childId of children.get(currentId) ?? []) {
          if (seen.has(childId)) continue;
          seen.add(childId);
          out.push({ ...toRef(locations.get(childId)), depth: depth + 1 });
          queue.push({ id: childId, depth: depth + 1 });
        }
      }
      return out;
    },

    /** World dimensions of a world, and the scene rectangle in world units. */
    getSceneDimensions(sceneId) {
      const scene = requireScene(sceneId);
      const world = worlds.get(scene.worldId);
      return {
        sceneId,
        worldId: scene.worldId,
        world: world?.coordinateSystem
          ? {
              width: world.coordinateSystem.bounds.width,
              height: world.coordinateSystem.bounds.height,
              pixelsPerUnit: world.coordinateSystem.pixelsPerUnit,
            }
          : null,
        bounds: scene.bounds,
        cellSize: scene.cells.size,
        layerCount: scene.layers.length,
      };
    },

    /** Gateways of a scene, with the direction and role they declare. */
    getSceneEntrances(sceneId) {
      const scene = requireScene(sceneId);
      const gateways = [];
      for (const layer of scene.layers) {
        for (const feature of layer.features ?? []) {
          if (feature.kind !== 'gateway') continue;
          gateways.push({
            id: feature.id,
            role: feature.gatewayRole ?? 'both',
            direction: feature.direction ?? null,
            shape: feature.shape,
            linkedLocationId: feature.linkedLocationId ?? null,
            portalId: feature.metadata?.portalId ?? null,
            z: layer.z,
          });
        }
      }
      return gateways.sort((a, b) => (a.id < b.id ? -1 : 1));
    },

    /** Portal connections leaving a scene, with the far side resolved. */
    getSceneConnections(sceneId) {
      requireScene(sceneId);
      return bundle.connections
        .filter(
          (c) =>
            c.type === 'portal' &&
            (c.from.id === sceneId || c.to.id === sceneId) &&
            c.from.nodeType === 'scene' &&
            c.to.nodeType === 'scene',
        )
        .map((c) => {
          const goesForward = c.from.id === sceneId;
          return {
            connectionId: c.id,
            portalId: c.metadata?.portalId ?? null,
            toSceneId: goesForward ? c.to.id : c.from.id,
            ownGatewayId: goesForward ? c.metadata?.fromGatewayId ?? null : c.metadata?.toGatewayId ?? null,
            farGatewayId: goesForward ? c.metadata?.toGatewayId ?? null : c.metadata?.fromGatewayId ?? null,
            bidirectional: c.bidirectional,
            status: c.status,
            distance: c.distance,
          };
        })
        .sort((a, b) => (a.connectionId < b.connectionId ? -1 : 1));
    },

    /** Connections touching a node (either side). */
    getRoutes(id) {
      return bundle.connections
        .filter((c) => c.from.id === id || c.to.id === id)
        .map((c) => ({
          connectionId: c.id,
          type: c.type,
          from: c.from,
          to: c.to,
          bidirectional: c.bidirectional,
          distance: c.distance,
          status: c.status,
          restrictions: c.restrictions ?? [],
        }))
        .sort((a, b) => (a.connectionId < b.connectionId ? -1 : 1));
    },

    /** Structural shortest path. Distance is catalog units, not travel time. */
    findPath(fromId, toId) {
      return graph.shortestPath(fromId, toId);
    },

    getNeighbours(id) {
      return [...(graph.adjacency().get(id) ?? [])].sort();
    },

    /** Metadata safe to expose for a building or business. */
    getBuildingMetadata(id) {
      const location = requireLocation(id);
      return {
        id: location.id,
        type: location.type,
        name: location.name,
        description: location.description,
        tags: [...(location.tags ?? [])],
        metadata: structuredClone(location.metadata ?? {}),
        assets: (location.assets ?? []).map((a) => ({ assetId: a.assetId, role: a.role, reviewStatus: a.reviewStatus ?? 'unreviewed' })),
        sceneId: location.sceneId ?? null,
        localization: structuredClone(location.localization ?? {}),
        status: location.status,
      };
    },

    /** Asset references for a location or scene, all marked unreviewed unless the catalog says otherwise. */
    getContentRefs(id) {
      if (scenes.has(id)) {
        const scene = scenes.get(id);
        return {
          owner: { kind: 'scene', id },
          assets: (scene.assets ?? []).map((a) => ({ assetId: a.assetId, role: a.role, reviewStatus: a.reviewStatus ?? 'unreviewed' })),
        };
      }
      const location = requireLocation(id);
      return {
        owner: { kind: 'location', id },
        assets: (location.assets ?? []).map((a) => ({ assetId: a.assetId, role: a.role, reviewStatus: a.reviewStatus ?? 'unreviewed' })),
      };
    },

    /**
     * World units -> scene-local units (0,0 at the scene's top-left corner).
     * Explicit so screen coordinates are never confused with world coordinates.
     */
    worldToScene(sceneId, point) {
      const scene = requireScene(sceneId);
      return { x: point.x - scene.bounds.x, y: point.y - scene.bounds.y };
    },

    /** Scene-local units -> world units. */
    sceneToWorld(sceneId, point) {
      const scene = requireScene(sceneId);
      return { x: point.x + scene.bounds.x, y: point.y + scene.bounds.y };
    },

    /** World units -> integer grid cell of the scene. */
    worldToCell(sceneId, point) {
      const scene = requireScene(sceneId);
      const local = service.worldToScene(sceneId, point);
      return {
        column: Math.floor(local.x / scene.cells.size.width),
        row: Math.floor(local.y / scene.cells.size.height),
      };
    },

    /** Renderer-facing position: world units plus explicit pixel conversion. */
    resolvePosition(point, sceneId) {
      const scene = sceneId ? requireScene(sceneId) : null;
      const world = scene ? worlds.get(scene.worldId) : null;
      const pixelsPerUnit = world?.coordinateSystem?.pixelsPerUnit ?? 1;
      return {
        world: { x: point.x, y: point.y },
        scene: scene ? service.worldToScene(sceneId, point) : null,
        pixels: scene
          ? {
              x: Math.round(service.worldToScene(sceneId, point).x * pixelsPerUnit),
              y: Math.round(service.worldToScene(sceneId, point).y * pixelsPerUnit),
            }
          : null,
      };
    },

    /** Read-only graph access for tools; gameplay code should not need it. */
    graph,
  };

  return Object.freeze(service);
}

function toRef(location) {
  return {
    id: location.id,
    type: location.type,
    name: location.name,
    parentId: location.parentId ?? null,
    sceneId: location.sceneId ?? null,
    status: location.status,
    tags: [...(location.tags ?? [])],
    position: location.position ? { ...location.position } : null,
    bounds: location.bounds ? { ...location.bounds } : null,
  };
}

export function contractError(code, message) {
  const error = new Error(message);
  error.name = 'WorldContractError';
  error.code = code;
  return error;
}