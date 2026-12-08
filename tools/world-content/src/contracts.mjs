// Integration contracts for other modules.
//
// These functions are the ONLY supported way to read the catalog. They are
// deliberately free of engine, renderer, framework and database concerns:
// no Phaser objects, no HTTP, no SQL, no async I/O after construction.
//
// A game server or Phaser scene controller imports `loadValidatedCatalog` and
// `createWorldService`, builds the service once at boot, and asks it questions.
// It can never reach the raw JSON files, and it can never build a service from
// content that has not passed schema, reference, hierarchy, geometry, asset and
// route-graph validation.
//
// Immutability: every record kept by the service is deep-frozen, and every getter
// returns a fresh plain object. Mutating a returned value therefore cannot change
// the catalog, and cannot even freeze a caller's own data structure.
//
// See docs/world-content/CONTRACTS.md for the versioned contract description.

import { VALIDATED_CATALOG } from './pipeline.mjs';

export const CONTRACT_VERSION = '2.0.0';

const TERRITORIAL_TYPES = new Set([
  'country',
  'province',
  'special-municipality',
  'municipality',
  'settlement',
  'district',
  'neighborhood',
  'locality',
  'parcel',
]);

/**
 * Create the read-only world service.
 *
 * @param {object} validated the object returned by `loadValidatedCatalog` /
 *   `validateBundleObject`. A raw bundle is refused on purpose.
 */
export function createWorldService(validated) {
  assertValidatedCatalog(validated);
  const bundle = validated.bundle;

  const locations = new Map(bundle.locations.map((location) => [location.id, deepFreeze(structuredClone(location))]));
  const scenes = new Map(bundle.scenes.map((scene) => [scene.id, deepFreeze(structuredClone(scene))]));
  const worlds = new Map(bundle.worlds.map((world) => [world.id, deepFreeze(structuredClone(world))]));
  const connections = deepFreeze(bundle.connections.map((connection) => structuredClone(connection)));
  const graph = validated.graph;

  const children = new Map();
  for (const location of locations.values()) {
    if (!location.parentId) continue;
    if (!children.has(location.parentId)) children.set(location.parentId, []);
    children.get(location.parentId).push(location.id);
  }
  for (const list of children.values()) list.sort(compareIds);
  for (const [parentId, list] of children) children.set(parentId, Object.freeze(list));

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

  const graphView = createGraphView(graph);

  const service = {
    contractVersion: CONTRACT_VERSION,
    contentHash: validated.hash,
    schemaVersion: validated.schemaVersion,
    catalogRole: validated.catalogRole,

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
        path: [...chain.map((parent) => parent.id), id],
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
      let out = [...locations.values()];
      if (filter.type) {
        const types = new Set(Array.isArray(filter.type) ? filter.type : [filter.type]);
        out = out.filter((location) => types.has(location.type));
      }
      if (filter.sceneId) out = out.filter((location) => location.sceneId === filter.sceneId);
      if (filter.status) out = out.filter((location) => location.status === filter.status);
      if (filter.tag) out = out.filter((location) => (location.tags ?? []).includes(filter.tag));
      if (filter.parentId) out = out.filter((location) => location.parentId === filter.parentId);
      return out.map(toRef).sort((a, b) => compareIds(a.id, b.id));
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
        bounds: cloneRect(scene.bounds),
        cellSize: cloneRect(scene.cells?.size ?? null),
        layerCount: (scene.layers ?? []).length,
      };
    },

    /** Gateways of a scene, with the direction and role they declare. */
    getSceneEntrances(sceneId) {
      const scene = requireScene(sceneId);
      const gateways = [];
      for (const layer of scene.layers ?? []) {
        for (const feature of layer.features ?? []) {
          if (feature.kind !== 'gateway') continue;
          gateways.push({
            id: feature.id,
            role: feature.gatewayRole ?? 'both',
            direction: feature.direction ?? null,
            shape: cloneShape(feature.shape),
            linkedLocationId: feature.linkedLocationId ?? null,
            portalId: feature.metadata?.portalId ?? null,
            z: layer.z,
          });
        }
      }
      return gateways.sort((a, b) => compareIds(a.id, b.id));
    },

    /** Portal connections touching a scene, with the far side resolved. */
    getSceneConnections(sceneId) {
      requireScene(sceneId);
      return connections
        .filter(
          (connection) =>
            connection.type === 'portal' &&
            (connection.from.id === sceneId || connection.to.id === sceneId) &&
            connection.from.nodeType === 'scene' &&
            connection.to.nodeType === 'scene',
        )
        .map((connection) => {
          const goesForward = connection.from.id === sceneId;
          return {
            connectionId: connection.id,
            portalId: connection.metadata?.portalId ?? null,
            toSceneId: goesForward ? connection.to.id : connection.from.id,
            ownGatewayId: goesForward ? connection.metadata?.fromGatewayId ?? null : connection.metadata?.toGatewayId ?? null,
            farGatewayId: goesForward ? connection.metadata?.toGatewayId ?? null : connection.metadata?.fromGatewayId ?? null,
            bidirectional: connection.bidirectional,
            status: connection.status,
            traversable: isTraversable(connection),
            distance: connection.distance,
          };
        })
        .sort((a, b) => compareIds(a.connectionId, b.connectionId));
    },

    /** Connections touching a node, both directions, marked as departures or arrivals. */
    getRoutes(id) {
      return connections
        .filter((connection) => connection.from.id === id || connection.to.id === id)
        .map((connection) => {
          const outgoing = connection.from.id === id;
          const incoming = connection.to.id === id;
          return {
            connectionId: connection.id,
            type: connection.type,
            from: { nodeType: connection.from.nodeType, id: connection.from.id },
            to: { nodeType: connection.to.nodeType, id: connection.to.id },
            bidirectional: connection.bidirectional,
            distance: connection.distance,
            status: connection.status,
            traversable: isTraversable(connection),
            canDepart: outgoing && isTraversable(connection),
            canArrive: incoming && isTraversable(connection),
            restrictions: (connection.restrictions ?? []).map((restriction) => ({ ...restriction })),
          };
        })
        .sort((a, b) => compareIds(a.connectionId, b.connectionId));
    },

    /** Structural shortest path over traversable, correctly oriented connections. */
    findPath(fromId, toId) {
      return graphView.findPath(fromId, toId);
    },

    /** Traversable departures from a node. An incoming one-way edge is not listed. */
    getNeighbours(id) {
      return graphView.neighbours(id);
    },

    /** Nodes with a traversable connection into this node. */
    getIncoming(id) {
      return graphView.incoming(id);
    },

    /** Weak-connectivity neighbours. Never use this for navigation. */
    getUndirectedNeighbours(id) {
      return graphView.undirectedNeighbours(id);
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
        assets: cloneAssetRefs(location.assets),
        sceneId: location.sceneId ?? null,
        administrativeCode: location.administrativeCode ?? null,
        localization: structuredClone(location.localization ?? {}),
        status: location.status,
      };
    },

    /** Asset references for a location or scene, all marked unreviewed unless the catalog says otherwise. */
    getContentRefs(id) {
      if (scenes.has(id)) {
        const scene = scenes.get(id);
        return { owner: { kind: 'scene', id }, assets: cloneAssetRefs(scene.assets) };
      }
      const location = requireLocation(id);
      return { owner: { kind: 'location', id }, assets: cloneAssetRefs(location.assets) };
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
      const local = scene ? service.worldToScene(sceneId, point) : null;
      return {
        world: { x: point.x, y: point.y },
        scene: local ? { ...local } : null,
        pixels: local
          ? { x: Math.round(local.x * pixelsPerUnit), y: Math.round(local.y * pixelsPerUnit) }
          : null,
      };
    },

    /** Read-only route graph query interface. There is no mutable graph exposed. */
    routes: graphView,
  };

  return Object.freeze(service);
}

/**
 * Read-only graph facade. Every method returns fresh arrays/objects; the graph it
 * wraps is not reachable from the returned object.
 */
export function createGraphView(graph) {
  const view = {
    stats: () => structuredClone(graph.stats()),
    findings: () => graph.findings().map((entry) => ({ ...entry })),
    neighbours: (id) => graph.neighbours(id).slice(),
    incoming: (id) => graph.incoming(id).slice(),
    undirectedNeighbours: (id) => graph.undirectedNeighbours(id),
    isTraversable: (connectionId) => {
      const entry = graph.entries.find((candidate) => candidate.connection.id === connectionId);
      return entry ? isTraversable(entry.connection) : null;
    },
    findPath: (fromId, toId) => {
      const result = graph.shortestPath(fromId, toId);
      return { ...result, path: [...result.path], connectionIds: [...result.connectionIds] };
    },
    components: () => graph.passableComponents().map((group) => [...group]),
  };
  return Object.freeze(view);
}

/** True when the value is a catalog produced by the validation pipeline. */
export function isValidatedCatalog(value) {
  return Boolean(value && typeof value === 'object' && value[VALIDATED_CATALOG] === true && value.validation?.valid === true);
}

export function assertValidatedCatalog(value) {
  if (!isValidatedCatalog(value)) {
    throw contractError(
      'UNVALIDATED_CATALOG',
      'createWorldService() requires the result of loadValidatedCatalog() or validateBundleObject(); raw bundles are refused so schema, reference, hierarchy, geometry, asset and graph checks cannot be skipped',
    );
  }
  return value;
}

export function isTraversable(connection) {
  return connection?.status === 'open' || connection?.status === 'seasonal';
}

export function contractError(code, message) {
  const error = new Error(message);
  error.name = 'WorldContractError';
  error.code = code;
  return error;
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

function toRef(location) {
  return {
    id: location.id,
    type: location.type,
    name: location.name,
    parentId: location.parentId ?? null,
    sceneId: location.sceneId ?? null,
    administrativeCode: location.administrativeCode ?? null,
    status: location.status,
    tags: [...(location.tags ?? [])],
    position: location.position ? { ...location.position } : null,
    bounds: location.bounds ? { ...location.bounds } : null,
  };
}

function cloneAssetRefs(assets) {
  return (assets ?? []).map((asset) => ({
    assetId: asset.assetId,
    role: asset.role,
    reviewStatus: asset.reviewStatus ?? 'unreviewed',
  }));
}

function cloneRect(rect) {
  return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
}

function cloneShape(shape) {
  if (Array.isArray(shape)) return shape.map((point) => ({ ...point }));
  return shape ? { ...shape } : null;
}

function compareIds(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
