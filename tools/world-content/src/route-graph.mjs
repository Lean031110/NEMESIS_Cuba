// Route graph: an independent, engine-agnostic graph over catalog nodes.
//
// It answers only structural questions — are the endpoints real, is the graph
// connected, do portals pair up, does a route close a cycle it forbids. It never
// computes travel time, fuel, energy, prices or any other gameplay parameter;
// those belong to other modules and can change without touching this catalog.

import { SEVERITY } from './validator.mjs';

const ADMIN_TYPES = new Set(['country', 'province', 'municipality', 'settlement', 'district']);
const PASSABLE_STATUS = new Set(['open', 'seasonal']);

function finding(severity, code, path, message) {
  return { severity, code, path, message };
}

export class RouteGraph {
  /**
   * @param {Map<string, {location?: object, scene?: object, path: string}>} nodes
   * @param {Array<{connection: object, path: string}>} entries
   * @param {{scenes: Map<string, {scene: object, path: string}>}} context
   */
  constructor(nodes, entries, context) {
    this.nodes = nodes;
    this.entries = entries;
    this.context = context;
    this._findings = null;
    this._adjacency = null;
  }

  static fromIndex(index) {
    const nodes = new Map();
    for (const [id, entry] of index.locations) nodes.set(id, { nodeType: 'location', path: entry.path, ...entry });
    for (const [id, entry] of index.scenes) nodes.set(id, { nodeType: 'scene', path: entry.path, ...entry });
    return new RouteGraph(nodes, index.connections, index);
  }

  /** Undirected adjacency of passable connections: id -> Set<id>. */
  adjacency() {
    if (this._adjacency) return this._adjacency;
    const adjacency = new Map();
    for (const id of this.nodes.keys()) adjacency.set(id, new Set());
    for (const { connection } of this.entries) {
      if (!this._passable(connection)) continue;
      const from = connection.from?.id;
      const to = connection.to?.id;
      if (!adjacency.has(from) || !adjacency.has(to)) continue;
      adjacency.get(from).add(to);
      adjacency.get(to).add(from);
    }
    this._adjacency = adjacency;
    return adjacency;
  }

  /** Directed neighbours for path queries: id -> [{to, distance, connectionId}]. */
  directedEdges() {
    const edges = new Map();
    const add = (from, to, distance, connectionId) => {
      if (!edges.has(from)) edges.set(from, []);
      edges.get(from).push({ to, distance, connectionId });
    };
    for (const { connection } of this.entries) {
      if (!this._passable(connection)) continue;
      const from = connection.from?.id;
      const to = connection.to?.id;
      if (!this.nodes.has(from) || !this.nodes.has(to)) continue;
      add(from, to, connection.distance, connection.id);
      if (connection.bidirectional) add(to, from, connection.distance, connection.id);
    }
    for (const list of edges.values()) list.sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
    return edges;
  }

  _passable(connection) {
    return PASSABLE_STATUS.has(connection.status);
  }

  /** Weakly connected components over passable connections. */
  components() {
    const adjacency = this.adjacency();
    const seen = new Set();
    const groups = [];
    const ids = [...adjacency.keys()].sort();
    for (const start of ids) {
      if (seen.has(start)) continue;
      const queue = [start];
      const group = [];
      seen.add(start);
      while (queue.length) {
        const current = queue.shift();
        group.push(current);
        for (const next of [...(adjacency.get(current) ?? [])].sort()) {
          if (seen.has(next)) continue;
          seen.add(next);
          queue.push(next);
        }
      }
      groups.push(group.sort());
    }
    return groups;
  }

  /** Locations that should be part of the walkable network. */
  connectableIds() {
    const ids = [];
    for (const [id, entry] of this.nodes) {
      if (entry.nodeType !== 'location') continue;
      const type = entry.location?.type;
      if (ADMIN_TYPES.has(type)) continue;
      if (entry.location?.status === 'retired') continue;
      ids.push(id);
    }
    return ids.sort();
  }

  /**
   * Dijkstra over passable, direction-aware connections. Distances are abstract
   * world units stored in the catalog; this function does not add any cost model.
   */
  shortestPath(fromId, toId) {
    if (!this.nodes.has(fromId) || !this.nodes.has(toId)) {
      return { reachable: false, reason: 'unknown-node', path: [], distance: null };
    }
    if (fromId === toId) return { reachable: true, path: [fromId], distance: 0, connectionIds: [] };

    const edges = this.directedEdges();
    const distances = new Map([[fromId, 0]]);
    const previous = new Map();
    const visited = new Set();
    const queue = new MinHeap();
    queue.push({ id: fromId, distance: 0 });

    while (queue.size > 0) {
      const current = queue.pop();
      if (visited.has(current.id)) continue;
      visited.add(current.id);
      if (current.id === toId) break;
      for (const edge of edges.get(current.id) ?? []) {
        if (visited.has(edge.to)) continue;
        const candidate = current.distance + edge.distance;
        if (candidate < (distances.get(edge.to) ?? Infinity)) {
          distances.set(edge.to, candidate);
          previous.set(edge.to, { from: current.id, connectionId: edge.connectionId });
          queue.push({ id: edge.to, distance: candidate });
        }
      }
    }

    if (!distances.has(toId)) return { reachable: false, reason: 'no-path', path: [], distance: null };

    const path = [toId];
    const connectionIds = [];
    let cursor = toId;
    while (cursor !== fromId) {
      const step = previous.get(cursor);
      if (!step) return { reachable: false, reason: 'broken-predecessor', path: [], distance: null };
      connectionIds.push(step.connectionId);
      cursor = step.from;
      path.push(cursor);
    }
    path.reverse();
    connectionIds.reverse();
    return { reachable: true, path, distance: distances.get(toId), connectionIds };
  }

  findings() {
    if (this._findings) return this._findings;
    const findings = [];
    const seenConnectionIds = new Map();
    const portalSides = new Map(); // "sceneId gatewayId" -> [connectionId]
    const portalIds = new Map();
    const routeKeys = new Map();

    for (const { connection, path } of this.entries) {
      // Duplicate connection IDs
      if (seenConnectionIds.has(connection.id)) {
        findings.push(finding(SEVERITY.ERROR, 'DUPLICATE_CONNECTION_ID', path, `duplicate connection id "${connection.id}" (first defined at ${seenConnectionIds.get(connection.id)})`));
      } else {
        seenConnectionIds.set(connection.id, path);
      }

      const from = connection.from ?? {};
      const to = connection.to ?? {};
      const endpoints = [
        ['from', from],
        ['to', to],
      ];
      for (const [slot, endpoint] of endpoints) {
        const known = endpoint.nodeType === 'scene' ? this.context.scenes.has(endpoint.id) : this.nodes.has(endpoint.id);
        if (!known) {
          findings.push(
            finding(SEVERITY.ERROR, 'ROUTE_MISSING_ENDPOINT', `${path}.${slot}`, `connection "${connection.id}" points at missing ${endpoint.nodeType} "${endpoint.id}"`),
          );
          continue;
        }
        if (endpoint.nodeType === 'location') {
          const location = this.nodes.get(endpoint.id)?.location;
          if (location?.status === 'retired') {
            findings.push(
              finding(SEVERITY.ERROR, 'ROUTE_TO_RETIRED', `${path}.${slot}`, `connection "${connection.id}" ends at retired location "${endpoint.id}"`),
            );
          }
        }
      }

      if (from.id && from.id === to.id) {
        findings.push(finding(SEVERITY.ERROR, 'SELF_CONNECTION', path, `connection "${connection.id}" links "${from.id}" to itself`));
      }

      // Direction field must not silently disagree with the endpoints.
      if (connection.bidirectional === false && connection.direction && from.nodeType === 'scene' && to.nodeType === 'scene') {
        const opposite = { north: 'south', south: 'north', east: 'west', west: 'east', northeast: 'southwest', southwest: 'northeast', northwest: 'southeast', southeast: 'northwest' }[connection.direction];
        const declared = connection.metadata?.oppositeDirection;
        if (declared && declared !== opposite) {
          findings.push(
            finding(SEVERITY.WARNING, 'DIRECTION_INCONSISTENT', `${path}.direction`, `connection "${connection.id}" direction "${connection.direction}" and oppositeDirection "${declared}" are inconsistent`),
          );
        }
      }

      if (connection.from?.nodeType === 'location' && to.nodeType === 'location') {
        const key = [from.id, to.id].sort().join('|') + `|${connection.type}`;
        if (routeKeys.has(key)) {
          findings.push(
            finding(SEVERITY.WARNING, 'DUPLICATE_ROUTE', path, `connection "${connection.id}" duplicates "${routeKeys.get(key)}" (same endpoints and type)`),
          );
        } else {
          routeKeys.set(key, connection.id);
        }
      }

      // Portals: a portal must have a paired gateway on each side.
      if (connection.type === 'portal') {
        if (from.nodeType !== 'scene' || to.nodeType !== 'scene') {
          findings.push(
            finding(SEVERITY.ERROR, 'PORTAL_NOT_BETWEEN_SCENES', path, `portal "${connection.id}" must connect scene to scene`),
          );
        }
        const portalId = connection.metadata?.portalId;
        if (!portalId) {
          findings.push(
            finding(SEVERITY.ERROR, 'PORTAL_MISSING_PAIR', path, `portal "${connection.id}" has no portalId, so its sides cannot be paired`),
          );
        } else if (portalIds.has(portalId)) {
          findings.push(
            finding(SEVERITY.ERROR, 'DUPLICATE_PORTAL_ID', path, `portalId "${portalId}" is used by both "${portalIds.get(portalId)}" and "${connection.id}"`),
          );
        } else {
          portalIds.set(portalId, connection.id);
        }

        const sides = [
          { slot: 'from', sceneId: from.id, gatewayId: connection.metadata?.fromGatewayId },
          { slot: 'to', sceneId: to.id, gatewayId: connection.metadata?.toGatewayId },
        ];
        for (const side of sides) {
          if (!side.gatewayId) continue;
          const sceneEntry = this.context.scenes.get(side.sceneId);
          const gateway = findGateway(sceneEntry?.scene, side.gatewayId);
          if (!gateway) {
            findings.push(
              finding(SEVERITY.ERROR, 'PORTAL_GATEWAY_MISSING', `${path}.metadata.${side.slot}GatewayId`, `portal "${connection.id}" references gateway "${side.gatewayId}" which does not exist in scene "${side.sceneId}"`),
            );
            continue;
          }
          if (gateway.metadata?.portalId !== portalId) {
            findings.push(
              finding(SEVERITY.ERROR, 'PORTAL_SIDE_MISMATCH', `${path}.metadata.${side.slot}GatewayId`, `gateway "${side.gatewayId}" declares portalId "${gateway.metadata?.portalId ?? '(none)'}", expected "${portalId}"`),
            );
          }
          const key = `${side.sceneId}|${side.gatewayId}`;
          if (!portalSides.has(key)) portalSides.set(key, []);
          portalSides.get(key).push(connection.id);
        }
      }
    }

    // Every gateway that declares a portalId must be used by exactly one portal.
    for (const [sceneId, entry] of this.context.scenes) {
      for (const layer of entry.scene.layers ?? []) {
        for (const feature of layer.features ?? []) {
          const portalId = feature.metadata?.portalId;
          if (!portalId) continue;
          const used = portalSides.get(`${sceneId}|${feature.id}`) ?? [];
          if (used.length === 0) {
            findings.push(
              finding(SEVERITY.ERROR, 'UNPAIRED_PORTAL', `${entry.path}`, `gateway "${feature.id}" in scene "${sceneId}" declares portalId "${portalId}" but no portal connection uses it`),
            );
          } else if (used.length > 1) {
            findings.push(
              finding(SEVERITY.ERROR, 'PORTAL_GATEWAY_REUSED', `${entry.path}`, `gateway "${feature.id}" in scene "${sceneId}" is used by ${used.length} portals (${used.join(', ')})`),
            );
          }
        }
      }
    }

    // Cycles that the catalog forbids: a connection with allowCycles !== true may
    // not close a loop among the other cycle-forbidding connections.
    const cycleEdges = this.entries
      .filter(({ connection }) => connection.allowCycles !== true && this._passable(connection))
      .sort((a, b) => (a.connection.id < b.connection.id ? -1 : 1));
    const parent = new Map();
    const findRoot = (id) => {
      let root = id;
      while (parent.get(root) !== undefined && parent.get(root) !== root) root = parent.get(root);
      return root;
    };
    for (const { connection } of cycleEdges) {
      const a = connection.from?.id;
      const b = connection.to?.id;
      if (!this.nodes.has(a) || !this.nodes.has(b)) continue;
      const rootA = findRoot(a);
      const rootB = findRoot(b);
      if (rootA === rootB) {
        findings.push(
          finding(SEVERITY.ERROR, 'CYCLE_NOT_ALLOWED', pathOf(this.entries, connection.id), `connection "${connection.id}" closes a cycle but does not allow cycles`),
        );
      } else {
        parent.set(rootA, rootB);
      }
    }

    // Connectivity
    const adjacency = this.adjacency();
    const connectable = this.connectableIds();
    const groups = this.components();
    const connectableGroups = groups.filter((group) => group.some((id) => connectable.includes(id)));
    if (connectable.length > 1 && connectableGroups.length > 1) {
      const detail = connectableGroups.map((g) => `[${g.join(', ')}]`).join(' ');
      findings.push(
        finding(SEVERITY.ERROR, 'DISCONNECTED_GRAPH', 'connections', `route graph has ${connectableGroups.length} disconnected components: ${detail}`),
      );
    }
    for (const id of connectable) {
      if ((adjacency.get(id)?.size ?? 0) === 0) {
        findings.push(finding(SEVERITY.ERROR, 'ISOLATED_LOCATION', 'connections', `location "${id}" has no passable connection`));
      }
    }

    for (const { connection, path } of this.entries) {
      if (connection.status === 'planned') {
        findings.push(finding(SEVERITY.PENDING, 'ROUTE_PLANNED', path, `connection "${connection.id}" is planned and not passable yet`));
      }
      if (connection.status === 'closed') {
        findings.push(finding(SEVERITY.WARNING, 'ROUTE_CLOSED', path, `connection "${connection.id}" is closed`));
      }
    }

    this._findings = findings;
    return findings;
  }

  stats() {
    const groups = this.components();
    const degrees = [...this.adjacency().entries()].map(([id, set]) => ({ id, degree: set.size }));
    degrees.sort((a, b) => b.degree - a.degree || (a.id < b.id ? -1 : 1));
    return {
      nodes: this.nodes.size,
      connections: this.entries.length,
      passableConnections: this.entries.filter(({ connection }) => this._passable(connection)).length,
      components: groups.map((group) => ({ size: group.length, ids: group })),
      topDegree: degrees.slice(0, 10),
    };
  }

  toJSON() {
    const adjacency = {};
    for (const [id, set] of [...this.adjacency().entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      adjacency[id] = [...set].sort();
    }
    return {
      adjacency,
      stats: this.stats(),
      routes: this.entries
        .map(({ connection }) => ({
          id: connection.id,
          type: connection.type,
          from: connection.from?.id,
          to: connection.to?.id,
          bidirectional: connection.bidirectional,
          distance: connection.distance,
          status: connection.status,
        }))
        .sort((a, b) => (a.id < b.id ? -1 : 1)),
      findings: this.findings(),
    };
  }
}

/** Tiny binary min-heap keyed by `distance`, then id, for deterministic tie-breaks. */
class MinHeap {
  constructor() {
    this.items = [];
  }

  get size() {
    return this.items.length;
  }

  push(item) {
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (compareHeap(this.items[parent], this.items[i]) <= 0) break;
      [this.items[parent], this.items[i]] = [this.items[i], this.items[parent]];
      i = parent;
    }
  }

  pop() {
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0 && last) {
      this.items[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < this.items.length && compareHeap(this.items[left], this.items[smallest]) < 0) smallest = left;
        if (right < this.items.length && compareHeap(this.items[right], this.items[smallest]) < 0) smallest = right;
        if (smallest === i) break;
        [this.items[smallest], this.items[i]] = [this.items[i], this.items[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}

function compareHeap(a, b) {
  if (!a || !b) return 0;
  if (a.distance !== b.distance) return a.distance - b.distance;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function pathOf(entries, connectionId) {
  return entries.find((entry) => entry.connection.id === connectionId)?.path ?? 'connections';
}

function findGateway(scene, gatewayId) {
  for (const layer of scene?.layers ?? []) {
    for (const feature of layer.features ?? []) {
      if (feature.id === gatewayId) return feature;
    }
  }
  return undefined;
}