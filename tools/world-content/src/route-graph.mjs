// Route graph: an independent, engine-agnostic graph over catalog nodes.
//
// It answers only structural questions — are the endpoints real, is the graph
// connected, do portals pair up, does a route close a cycle it forbids, can a
// character actually get from A to B. It never computes travel time, fuel,
// energy, prices or any other gameplay parameter; those belong to other modules
// and can change without touching this catalog.
//
// Direction model (deliberate, and the reason this file exists):
//   - outEdges()             traversable departures: A -> B only for a one-way
//                            A->B connection, both ways for a bidirectional one.
//   - inEdges()              arrivals, used to answer "who can reach me".
//   - undirectedAdjacency()  weak connectivity only. It exists to detect
//                            disconnected content, never to answer navigation.
//   - status                 only `open` and `seasonal` are traversable;
//                            `closed` and `planned` are not, and the reason is
//                            reported as a finding.
//
// A connection that is not `bidirectional` is NEVER traversable backwards, not
// even for connectivity-based route queries.

import { SEVERITY } from './validator.mjs';

const ADMIN_TYPES = new Set([
  'country',
  'province',
  'special-municipality',
  'municipality',
  'settlement',
  'district',
  'parcel',
]);

export const PASSABLE_STATUSES = Object.freeze(['open', 'seasonal']);
export const CONNECTION_STATUSES = Object.freeze(['open', 'seasonal', 'closed', 'planned']);

const PASSABLE = new Set(PASSABLE_STATUSES);

function finding(severity, code, path, message) {
  return { severity, code, path, message };
}

function compareIds(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortedPush(map, key, value) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

export class RouteGraph {
  /**
   * @param {Map<string, {location?: object, scene?: object, nodeType: string, path: string}>} nodes
   * @param {Array<{connection: object, path: string}>} entries
   * @param {{scenes: Map<string, {scene: object, path: string}>}} context
   */
  constructor(nodes, entries, context) {
    this.nodes = nodes;
    this.entries = entries;
    this.context = { scenes: context?.scenes ?? new Map() };
    this._findings = null;
    this._outEdges = null;
    this._inEdges = null;
    this._adjacency = null;
    this._components = null;
    this._cycles = null;
    this._directedCycles = null;
    this._paths = new Map();
  }

  static fromIndex(index) {
    const nodes = new Map();
    for (const [id, entry] of index.locations)
      nodes.set(id, { nodeType: 'location', path: entry.path, ...entry });
    for (const [id, entry] of index.scenes)
      nodes.set(id, { nodeType: 'scene', path: entry.path, ...entry });
    return new RouteGraph(nodes, index.connections, index);
  }

  /** True when a connection can be traversed at all right now. */
  isPassable(connection) {
    return PASSABLE.has(connection?.status);
  }

  /** Traversable departures: id -> [{to, distance, connectionId}]. */
  outEdges() {
    if (this._outEdges) return this._outEdges;
    const edges = new Map();
    for (const id of this.nodes.keys()) edges.set(id, []);
    for (const { connection } of this.entries) {
      if (!this.isPassable(connection)) continue;
      const from = connection.from?.id;
      const to = connection.to?.id;
      if (!this.nodes.has(from) || !this.nodes.has(to)) continue;
      edges.get(from).push({ to, distance: connection.distance, connectionId: connection.id });
      if (connection.bidirectional) {
        edges
          .get(to)
          .push({ to: from, distance: connection.distance, connectionId: connection.id });
      }
    }
    for (const list of edges.values())
      list.sort((a, b) => compareIds(a.to, b.to) || compareIds(a.connectionId, b.connectionId));
    this._outEdges = edges;
    return edges;
  }

  /** Traversable arrivals: id -> [{from, distance, connectionId}]. */
  inEdges() {
    if (this._inEdges) return this._inEdges;
    const edges = new Map();
    for (const id of this.nodes.keys()) edges.set(id, []);
    for (const [from, list] of this.outEdges()) {
      for (const edge of list)
        edges.get(edge.to).push({ from, distance: edge.distance, connectionId: edge.connectionId });
    }
    for (const list of edges.values())
      list.sort((a, b) => compareIds(a.from, b.from) || compareIds(a.connectionId, b.connectionId));
    this._inEdges = edges;
    return edges;
  }

  /** Weak connectivity of passable connections: id -> Set<id>. Not navigation. */
  undirectedAdjacency() {
    if (this._adjacency) return this._adjacency;
    const adjacency = new Map();
    for (const id of this.nodes.keys()) adjacency.set(id, new Set());
    for (const [from, list] of this.outEdges()) {
      for (const edge of list) {
        adjacency.get(from).add(edge.to);
        adjacency.get(edge.to).add(from);
      }
    }
    this._adjacency = adjacency;
    return adjacency;
  }

  /** @deprecated Use undirectedAdjacency(); kept for report compatibility. */
  adjacency() {
    return this.undirectedAdjacency();
  }

  /** @deprecated Use outEdges(); kept for callers that only need the lists. */
  directedEdges() {
    return this.outEdges();
  }

  neighbours(id) {
    return (this.outEdges().get(id) ?? []).map((edge) => edge.to);
  }

  incoming(id) {
    return (this.inEdges().get(id) ?? []).map((edge) => edge.from);
  }

  undirectedNeighbours(id) {
    return [...(this.undirectedAdjacency().get(id) ?? [])].sort(compareIds);
  }

  /** Weakly connected components over every node (administrative nodes included). */
  components() {
    if (this._components) return this._components;
    const adjacency = this.undirectedAdjacency();
    const seen = new Set();
    const groups = [];
    for (const start of [...adjacency.keys()].sort(compareIds)) {
      if (seen.has(start)) continue;
      const queue = [start];
      const group = [];
      seen.add(start);
      while (queue.length) {
        const current = queue.shift();
        group.push(current);
        for (const next of [...adjacency.get(current)].sort(compareIds)) {
          if (seen.has(next)) continue;
          seen.add(next);
          queue.push(next);
        }
      }
      groups.push(group.sort(compareIds));
    }
    this._components = groups;
    return groups;
  }

  /**
   * Groups of walkable content, computed over the whole weak graph.
   *
   * Territorial nodes (country, province, municipality, ...) are connectors, not
   * content: a catalog may route house -> municipality -> house, and that is one
   * walkable group, not two. Territorial nodes with no connection are excluded
   * because they are not supposed to be walkable at all.
   */
  passableComponents() {
    const groups = [];
    for (const component of this.components()) {
      const playable = component.filter((id) => this._isConnectable(id));
      if (playable.length > 0) groups.push(playable.sort(compareIds));
    }
    return groups.sort((a, b) => compareIds(a[0], b[0]));
  }

  _isConnectable(id) {
    const entry = this.nodes.get(id);
    if (!entry) return false;
    if (entry.nodeType === 'scene') return true;
    if (entry.nodeType !== 'location') return false;
    if (ADMIN_TYPES.has(entry.location?.type)) return false;
    if (entry.location?.status === 'retired') return false;
    return true;
  }

  /** Locations and scenes that should be part of the walkable network. */
  connectableIds() {
    return [...this.nodes.keys()].filter((id) => this._isConnectable(id)).sort(compareIds);
  }

  /**
   * Dijkstra over passable, direction-aware connections. Distances are abstract
   * world units stored in the catalog; this function does not add any cost model.
   */
  shortestPath(fromId, toId) {
    const cacheKey = `${fromId}\u0000${toId}`;
    if (this._paths.has(cacheKey)) return this._paths.get(cacheKey);

    let result;
    if (!this.nodes.has(fromId) || !this.nodes.has(toId)) {
      result = {
        reachable: false,
        reason: 'unknown-node',
        path: [],
        distance: null,
        connectionIds: [],
      };
    } else if (fromId === toId) {
      result = { reachable: true, path: [fromId], distance: 0, connectionIds: [] };
    } else {
      result = this._search(fromId, toId);
    }
    this._paths.set(cacheKey, result);
    return result;
  }

  _search(fromId, toId) {
    const edges = this.outEdges();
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

    if (!distances.has(toId)) {
      return {
        reachable: false,
        reason: 'no-directed-path',
        path: [],
        distance: null,
        connectionIds: [],
      };
    }

    const path = [toId];
    const connectionIds = [];
    let cursor = toId;
    while (cursor !== fromId) {
      const step = previous.get(cursor);
      if (!step)
        return {
          reachable: false,
          reason: 'broken-predecessor',
          path: [],
          distance: null,
          connectionIds: [],
        };
      connectionIds.push(step.connectionId);
      cursor = step.from;
      path.push(cursor);
    }
    path.reverse();
    connectionIds.reverse();
    return { reachable: true, path, distance: distances.get(toId), connectionIds };
  }

  /**
   * Loops that the catalog forbids: a connection with allowCycles !== true may not
   * join two nodes that are already joined through other connections.
   *
   * The check is intentionally NOT "treat every edge as undirected":
   *   - one bidirectional connection A<->B is a single edge, never a loop;
   *   - two one-way connections A->B and B->A are a two-way street modelled as
   *     two edges, not a loop (exempted as a parallel pair);
   *   - a loop needs three or more distinct connections.
   *
   * Complexity is near-linear (union-find), so it stays usable on 10 000-node
   * catalogs.
   */
  cycles() {
    if (this._cycles) return this._cycles;

    const pairCounts = new Map();
    const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    for (const { connection } of this.entries) {
      if (!this.isPassable(connection)) continue;
      const from = connection.from?.id;
      const to = connection.to?.id;
      if (from === to || !this.nodes.has(from) || !this.nodes.has(to)) continue;
      const key = pairKey(from, to);
      pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
    }

    const parent = new Map();
    const find = (id) => {
      let root = id;
      while (parent.has(root) && parent.get(root) !== root) root = parent.get(root);
      let cursor = id;
      while (parent.has(cursor) && parent.get(cursor) !== cursor) {
        const next = parent.get(cursor);
        parent.set(cursor, root);
        cursor = next;
      }
      return root;
    };
    const union = (a, b) => {
      const rootA = find(a);
      const rootB = find(b);
      if (rootA === rootB) return false;
      parent.set(rootA, rootB);
      return true;
    };

    const results = [];
    const edges = this.entries
      .filter(({ connection }) => connection.allowCycles !== true && this.isPassable(connection))
      .map(({ connection }) => connection)
      .sort((a, b) => compareIds(a.id, b.id));

    for (const connection of edges) {
      const from = connection.from?.id;
      const to = connection.to?.id;
      if (from === to || !this.nodes.has(from) || !this.nodes.has(to)) continue;
      if (union(from, to)) continue;
      if ((pairCounts.get(pairKey(from, to)) ?? 0) > 1) continue; // parallel pair / two-way street
      results.push({ connectionIds: [connection.id], nodes: [from, to].sort(compareIds) });
    }

    this._cycles = results;
    return results;
  }

  /**
   * Strictly directed cycles of three or more nodes, reported for diagnostics.
   * Two-node back-and-forth pairs are excluded on purpose (see cycles()).
   */
  directedCycles() {
    if (this._directedCycles) return this._directedCycles;

    const arcs = new Map();
    for (const id of this.nodes.keys()) arcs.set(id, []);
    for (const { connection } of this.entries) {
      if (connection.allowCycles === true || !this.isPassable(connection)) continue;
      const from = connection.from?.id;
      const to = connection.to?.id;
      if (from === to) continue; // self connections are their own finding
      if (!this.nodes.has(from) || !this.nodes.has(to)) continue;
      arcs.get(from).push({ to, connectionId: connection.id });
      if (connection.bidirectional) arcs.get(to).push({ to: from, connectionId: connection.id });
    }
    for (const list of arcs.values())
      list.sort((a, b) => compareIds(a.to, b.to) || compareIds(a.connectionId, b.connectionId));

    const state = new Map(); // 0 = unvisited, 1 = on stack, 2 = done
    const stack = []; // { node, connectionId } — the arc used to enter `node`
    const results = [];
    const reported = new Set();

    const nodes = [...this.nodes.keys()].sort(compareIds);
    for (const root of nodes) {
      if (state.get(root) === 2 || state.get(root) === 1) continue;
      const calls = [{ node: root, edgeIndex: 0, enteredBy: null }];
      state.set(root, 1);
      stack.push({ node: root, connectionId: null });

      while (calls.length > 0) {
        const frame = calls[calls.length - 1];
        const list = arcs.get(frame.node) ?? [];
        if (frame.edgeIndex >= list.length) {
          calls.pop();
          state.set(frame.node, 2);
          stack.pop();
          continue;
        }
        const arc = list[frame.edgeIndex];
        frame.edgeIndex += 1;
        const status = state.get(arc.to) ?? 0;
        if (status === 1) {
          const cycle = extractCycle(stack, arc, this);
          if (cycle) {
            const key = cycle.connectionIds.join(',');
            if (!reported.has(key)) {
              reported.add(key);
              results.push(cycle);
            }
          }
        } else if (status === 0) {
          state.set(arc.to, 1);
          stack.push({ node: arc.to, connectionId: arc.connectionId });
          calls.push({ node: arc.to, edgeIndex: 0, enteredBy: arc.connectionId });
        }
      }
    }

    this._directedCycles = results;
    return results;
  }

  findings() {
    if (this._findings) return this._findings;
    const findings = [];
    const seenConnectionIds = new Map();
    const portalSides = new Map(); // "sceneId gatewayId" -> [connectionId]
    const portalIds = new Map();
    const routeKeys = new Map();

    for (const { connection, path } of this.entries) {
      if (seenConnectionIds.has(connection.id)) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'DUPLICATE_CONNECTION_ID',
            path,
            `duplicate connection id "${connection.id}" (first defined at ${seenConnectionIds.get(connection.id)})`,
          ),
        );
      } else {
        seenConnectionIds.set(connection.id, path);
      }

      const from = connection.from ?? {};
      const to = connection.to ?? {};
      for (const [slot, endpoint] of [
        ['from', from],
        ['to', to],
      ]) {
        const known =
          endpoint.nodeType === 'scene'
            ? this.context.scenes.has(endpoint.id)
            : this.nodes.has(endpoint.id);
        if (!known) {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'ROUTE_MISSING_ENDPOINT',
              `${path}.${slot}`,
              `connection "${connection.id}" points at missing ${endpoint.nodeType} "${endpoint.id}"`,
            ),
          );
          continue;
        }
        if (endpoint.nodeType === 'location') {
          const location = this.nodes.get(endpoint.id)?.location;
          if (location?.status === 'retired') {
            findings.push(
              finding(
                SEVERITY.ERROR,
                'ROUTE_TO_RETIRED',
                `${path}.${slot}`,
                `connection "${connection.id}" ends at retired location "${endpoint.id}"`,
              ),
            );
          }
        }
      }

      if (from.id && from.id === to.id) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'SELF_CONNECTION',
            path,
            `connection "${connection.id}" links "${from.id}" to itself`,
          ),
        );
      }

      if (
        connection.bidirectional === false &&
        connection.direction &&
        from.nodeType === 'scene' &&
        to.nodeType === 'scene'
      ) {
        const opposite = {
          north: 'south',
          south: 'north',
          east: 'west',
          west: 'east',
          northeast: 'southwest',
          southwest: 'northeast',
          northwest: 'southeast',
          southeast: 'northwest',
        }[connection.direction];
        const declared = connection.metadata?.oppositeDirection;
        if (declared && declared !== opposite) {
          findings.push(
            finding(
              SEVERITY.WARNING,
              'DIRECTION_INCONSISTENT',
              `${path}.direction`,
              `connection "${connection.id}" direction "${connection.direction}" and oppositeDirection "${declared}" are inconsistent`,
            ),
          );
        }
      }

      // Duplicate detection keeps direction: A->B and B->A are two different
      // routes unless a single bidirectional connection covers both.
      if (from.nodeType === 'location' && to.nodeType === 'location') {
        const pair = connection.bidirectional
          ? [from.id, to.id].sort(compareIds).join('<->')
          : `${from.id}->${to.id}`;
        const key = `${pair}|${connection.type}`;
        if (routeKeys.has(key)) {
          findings.push(
            finding(
              SEVERITY.WARNING,
              'DUPLICATE_ROUTE',
              path,
              `connection "${connection.id}" duplicates "${routeKeys.get(key)}" (same endpoints, direction and type)`,
            ),
          );
        } else {
          routeKeys.set(key, connection.id);
        }
      }

      if (connection.type === 'portal') {
        if (from.nodeType !== 'scene' || to.nodeType !== 'scene') {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'PORTAL_NOT_BETWEEN_SCENES',
              path,
              `portal "${connection.id}" must connect scene to scene`,
            ),
          );
        }
        const portalId = connection.metadata?.portalId;
        if (!portalId) {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'PORTAL_MISSING_PAIR',
              path,
              `portal "${connection.id}" has no portalId, so its sides cannot be paired`,
            ),
          );
        } else if (portalIds.has(portalId)) {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'DUPLICATE_PORTAL_ID',
              path,
              `portalId "${portalId}" is used by both "${portalIds.get(portalId)}" and "${connection.id}"`,
            ),
          );
        } else {
          portalIds.set(portalId, connection.id);
        }

        for (const side of [
          { slot: 'from', sceneId: from.id, gatewayId: connection.metadata?.fromGatewayId },
          { slot: 'to', sceneId: to.id, gatewayId: connection.metadata?.toGatewayId },
        ]) {
          if (!side.gatewayId) continue;
          const sceneEntry = this.context.scenes.get(side.sceneId);
          const gateway = findGateway(sceneEntry?.scene, side.gatewayId);
          if (!gateway) {
            findings.push(
              finding(
                SEVERITY.ERROR,
                'PORTAL_GATEWAY_MISSING',
                `${path}.metadata.${side.slot}GatewayId`,
                `portal "${connection.id}" references gateway "${side.gatewayId}" which does not exist in scene "${side.sceneId}"`,
              ),
            );
            continue;
          }
          if (gateway.metadata?.portalId !== portalId) {
            findings.push(
              finding(
                SEVERITY.ERROR,
                'PORTAL_SIDE_MISMATCH',
                `${path}.metadata.${side.slot}GatewayId`,
                `gateway "${side.gatewayId}" declares portalId "${gateway.metadata?.portalId ?? '(none)'}", expected "${portalId}"`,
              ),
            );
          }
          const key = `${side.sceneId}|${side.gatewayId}`;
          sortedPush(portalSides, key, connection.id);
        }
      }
    }

    for (const [sceneId, entry] of this.context.scenes) {
      for (const layer of entry.scene.layers ?? []) {
        for (const feature of layer.features ?? []) {
          const portalId = feature.metadata?.portalId;
          if (!portalId) continue;
          const used = portalSides.get(`${sceneId}|${feature.id}`) ?? [];
          if (used.length === 0) {
            findings.push(
              finding(
                SEVERITY.ERROR,
                'UNPAIRED_PORTAL',
                `${entry.path}`,
                `gateway "${feature.id}" in scene "${sceneId}" declares portalId "${portalId}" but no portal connection uses it`,
              ),
            );
          } else if (used.length > 1) {
            findings.push(
              finding(
                SEVERITY.ERROR,
                'PORTAL_GATEWAY_REUSED',
                `${entry.path}`,
                `gateway "${feature.id}" in scene "${sceneId}" is used by ${used.length} portals (${used.join(', ')})`,
              ),
            );
          }
        }
      }
    }

    for (const cycle of this.cycles()) {
      findings.push(
        finding(
          SEVERITY.ERROR,
          'CYCLE_NOT_ALLOWED',
          pathOf(this.entries, cycle.connectionIds[0]),
          `connection "${cycle.connectionIds[0]}" closes a loop between "${cycle.nodes[0]}" and "${cycle.nodes[1]}" through other connections, but it does not set allowCycles`,
        ),
      );
    }

    const groups = this.passableComponents();
    if (groups.length > 1) {
      const detail = groups.map((group) => `[${group.join(', ')}]`).join(' ');
      findings.push(
        finding(
          SEVERITY.ERROR,
          'DISCONNECTED_GRAPH',
          'connections',
          `walkable network has ${groups.length} disconnected components: ${detail}`,
        ),
      );
    }
    const adjacency = this.undirectedAdjacency();
    for (const id of this.connectableIds()) {
      if ((adjacency.get(id)?.size ?? 0) === 0) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'ISOLATED_LOCATION',
            'connections',
            `location "${id}" has no passable connection`,
          ),
        );
      }
    }

    for (const { connection, path } of this.entries) {
      if (connection.status === 'planned') {
        findings.push(
          finding(
            SEVERITY.PENDING,
            'ROUTE_PLANNED',
            path,
            `connection "${connection.id}" is planned and not traversable`,
          ),
        );
      }
      if (connection.status === 'closed') {
        findings.push(
          finding(
            SEVERITY.WARNING,
            'ROUTE_CLOSED',
            path,
            `connection "${connection.id}" is closed and not traversable`,
          ),
        );
      }
    }

    this._findings = findings;
    return findings;
  }

  stats() {
    const out = this.outEdges();
    const adjacency = this.undirectedAdjacency();
    const degrees = [...adjacency.entries()].map(([id, set]) => ({ id, degree: set.size }));
    degrees.sort((a, b) => b.degree - a.degree || compareIds(a.id, b.id));
    const components = this.components();
    const passableComponents = this.passableComponents();
    return {
      nodes: this.nodes.size,
      connections: this.entries.length,
      passableConnections: this.entries.filter(({ connection }) => this.isPassable(connection))
        .length,
      directionallyPassableArcs: [...out.values()].reduce((total, list) => total + list.length, 0),
      connectableNodes: this.connectableIds().length,
      components: components.map((group) => ({ size: group.length, ids: group })),
      passableComponents: passableComponents.map((group) => ({ size: group.length, ids: group })),
      forbiddenLoops: this.cycles().map((cycle) => ({
        nodes: cycle.nodes,
        connectionIds: cycle.connectionIds,
      })),
      directedCycles: this.directedCycles().map((cycle) => ({
        nodes: cycle.nodes,
        connectionIds: cycle.connectionIds,
      })),
      topDegree: degrees.slice(0, 10),
    };
  }

  toJSON() {
    const out = {};
    for (const [id, list] of [...this.outEdges().entries()].sort((a, b) =>
      compareIds(a[0], b[0]),
    )) {
      out[id] = list.map((edge) => edge.to);
    }
    const adjacency = {};
    for (const [id, set] of [...this.undirectedAdjacency().entries()].sort((a, b) =>
      compareIds(a[0], b[0]),
    )) {
      adjacency[id] = [...set].sort(compareIds);
    }
    return {
      adjacency,
      directed: out,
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
          traversable: this.isPassable(connection),
        }))
        .sort((a, b) => compareIds(a.id, b.id)),
      findings: this.findings(),
    };
  }
}

/** Rebuild the cycle that the arc `closing` closes over the current DFS stack. */
function extractCycle(stack, closing) {
  const fromIndex = stack.findIndex((frame) => frame.node === closing.to);
  if (fromIndex < 0) return null;
  const nodes = stack.slice(fromIndex).map((frame) => frame.node);
  // Two nodes joined in both directions are a two-way street, not a loop.
  if (nodes.length < 3) return null;
  const connectionIds = stack
    .slice(fromIndex + 1)
    .map((frame) => frame.connectionId)
    .concat(closing.connectionId)
    .filter((id) => typeof id === 'string');
  if (connectionIds.length < 2) return null;
  if (new Set(connectionIds).size < 2) return null; // round trip over one bidirectional edge
  return { nodes, connectionIds: [...new Set(connectionIds)].sort(compareIds) };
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
        if (left < this.items.length && compareHeap(this.items[left], this.items[smallest]) < 0)
          smallest = left;
        if (right < this.items.length && compareHeap(this.items[right], this.items[smallest]) < 0)
          smallest = right;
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
