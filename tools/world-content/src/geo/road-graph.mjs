// Grafo de navegación derivado de la geometría vial.
//
// Regla central: una vía dibujada no es automáticamente transitable. El grafo
// solo conecta dos posiciones cuando comparten un nodo real (el mismo nodo OSM
// o, en datos sin nodos, la misma coordenada cuantizada). Dos vías que se
// cruzan sin compartir nodo no se conectan: eso representa correctamente
// puentes, túneles y pasos a distinto nivel, y evita inventar conexiones.
//
// El grafo responde preguntas de navegación (¿se puede ir de A a B?, ¿por
// dónde?, ¿hay alternativa?) y no calcula tiempo, combustible, precio ni
// energía. Esas magnitudes pertenecen a otros módulos.

import { projectPointOnSegment } from './geometry.mjs';

export const TRAVEL_MODES = Object.freeze(['pedestrian', 'vehicle']);

const MAX_SNAP_DISTANCE_M = 30;

function compareIds(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

class MinHeap {
  constructor() {
    this.items = [];
  }

  get size() {
    return this.items.length;
  }

  push(priority, value) {
    this.items.push({ priority, value });
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.items[parent].priority <= this.items[index].priority) break;
      [this.items[parent], this.items[index]] = [this.items[index], this.items[parent]];
      index = parent;
    }
  }

  pop() {
    if (this.items.length === 0) return null;
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      this.items[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < this.items.length && this.items[left].priority < this.items[smallest].priority) {
          smallest = left;
        }
        if (
          right < this.items.length &&
          this.items[right].priority < this.items[smallest].priority
        ) {
          smallest = right;
        }
        if (smallest === index) break;
        [this.items[smallest], this.items[index]] = [this.items[index], this.items[smallest]];
        index = smallest;
      }
    }
    return top;
  }
}

// Separación vertical: dos vías que comparten un nodo OSM pero están a distinta
// elevación (layer, puente o túnel) no se conectan. Las vías a nivel (capa 0,
// sin puente ni túnel) conservan el id `osm:<nodo>` de siempre.
function elevationSuffix(feature) {
  const tags = feature.tags ?? {};
  const parsedLayer =
    tags.layer === undefined || tags.layer === '' ? NaN : Number.parseInt(tags.layer, 10);
  const structure =
    tags.bridge === 'yes' || tags.bridge === 'viaduct'
      ? 'bridge'
      : tags.tunnel === 'yes'
        ? 'tunnel'
        : null;
  const layer = Number.isFinite(parsedLayer)
    ? parsedLayer
    : structure === 'bridge'
      ? 1
      : structure === 'tunnel'
        ? -1
        : 0;
  if (!structure && layer === 0) return '';
  return `@${layer}${structure === 'bridge' ? 'b' : structure === 'tunnel' ? 't' : ''}`;
}

function nodeKeyFromSource(feature, index, position) {
  const suffix = elevationSuffix(feature);
  const sourceId = feature.sourceNodeIds?.[index];
  if (sourceId) return `osm:${sourceId}${suffix}`;
  return `xy:${position[0].toFixed(3)},${position[1].toFixed(3)}${suffix}`;
}

function linesOf(geometry) {
  if (geometry.type === 'LineString') return [geometry.coordinates];
  if (geometry.type === 'MultiLineString') return geometry.coordinates;
  return [];
}

export class RoadGraph {
  /**
   * @param {Map<string,{id:string,x:number,y:number}>} nodes
   * @param {Array<object>} edges
   * @param {{bundleId?:string, contentVersion?:string}} meta
   */
  constructor(nodes, edges, meta = {}) {
    this.nodes = nodes;
    this.edges = edges;
    this.meta = { bundleId: meta.bundleId ?? null, contentVersion: meta.contentVersion ?? null };
    this._edgeById = new Map(edges.map((edge) => [edge.id, edge]));
    this._adjacency = null;
    this._index = null;
    this._findings = null;
    this._components = null;
  }

  static fromBundle(bundle) {
    const nodes = new Map();
    const edges = [];
    const addNode = (key, position) => {
      if (!nodes.has(key)) {
        nodes.set(key, { id: key, x: position[0], y: position[1] });
      }
      return key;
    };

    for (const feature of bundle.features ?? []) {
      if (feature.kind !== 'road' || feature.renderable === false) continue;
      for (const line of linesOf(feature.normalized)) {
        for (let i = 1; i < line.length; i += 1) {
          const a = addNode(nodeKeyFromSource(feature, i - 1, line[i - 1]), line[i - 1]);
          const b = addNode(nodeKeyFromSource(feature, i, line[i]), line[i]);
          if (a === b) continue;
          const from = nodes.get(a);
          const to = nodes.get(b);
          const distance = Math.hypot(to.x - from.x, to.y - from.y);
          if (distance <= 0) continue;
          edges.push({
            id: `e:${feature.id}:${i - 1}`,
            featureId: feature.id,
            from: a,
            to: b,
            distance,
            class: feature.class,
            name: feature.name ?? null,
            accessibility: feature.accessibility ?? {},
            geometry: [
              [from.x, from.y],
              [to.x, to.y],
            ],
          });
        }
      }
    }
    edges.sort((a, b) => compareIds(a.id, b.id));
    return new RoadGraph(nodes, edges, bundle);
  }

  node(id) {
    return this.nodes.get(id) ?? null;
  }

  edge(id) {
    return this._edgeById.get(id) ?? null;
  }

  /** Aristas utilizables en un modo. La dirección se resuelve al recorrer. */
  passableEdges(mode = 'pedestrian') {
    return this.edges.filter((edge) => isPassable(edge, mode));
  }

  adjacency(mode = 'pedestrian') {
    if (this._adjacency?.has(mode)) return this._adjacency.get(mode);
    const adjacency = new Map();
    for (const id of this.nodes.keys()) adjacency.set(id, []);
    for (const edge of this.edges) {
      if (!isPassable(edge, mode)) continue;
      const forward = allowsForward(edge, mode);
      const backward = allowsBackward(edge, mode);
      if (forward) adjacency.get(edge.from).push({ edge, to: edge.to, forward: true });
      if (backward) adjacency.get(edge.to).push({ edge, to: edge.from, forward: false });
    }
    for (const list of adjacency.values()) {
      list.sort((a, b) => compareIds(a.to, b.to) || compareIds(a.edge.id, b.edge.id));
    }
    if (!this._adjacency) this._adjacency = new Map();
    this._adjacency.set(mode, adjacency);
    return adjacency;
  }

  neighbours(nodeId, mode = 'pedestrian') {
    return (this.adjacency(mode).get(nodeId) ?? []).map((entry) => ({
      nodeId: entry.to,
      edgeId: entry.edge.id,
      distance: entry.edge.distance,
    }));
  }

  // Filtro interno del planificador. Solo el servicio conoce la admisión
  // del paquete y la evidencia de cada tramo para el modo solicitado.
  planTravel(from, to, { mode = 'pedestrian', inspectEdge } = {}) {
    if (!inspectEdge) return { state: 'analytical', route: this.route(from, to, { mode }) };
    const unknown = new Set(),
      blocked = new Set(),
      unloaded = new Set();
    for (const edge of this.passableEdges(mode)) {
      const proof = inspectEdge(edge.id, mode, edge.featureId);
      if (proof?.verified !== true) unknown.add(edge.id);
      else if (proof.open !== true) blocked.add(edge.id);
      else if (proof.loaded !== true) unloaded.add(edge.id);
    }
    if (from === to) return { state: 'stationary', route: null };
    const find = (...sets) =>
      this.route(from, to, { mode, bannedEdges: new Set(sets.flatMap((set) => [...set])) });
    const active = find(unknown, blocked, unloaded);
    if (active.found) return { state: 'available', route: active };
    if (find(unknown, blocked).found) return { state: 'verified', route: null };
    if (find(unknown).found) return { state: 'blocked', route: null };
    return { state: 'unverified', route: null };
  }

  /** Ruta más corta por distancia, con aristas prohibidas opcionales (Yen). */
  route(
    fromId,
    toId,
    { mode = 'pedestrian', bannedEdges = new Set(), bannedNodes = new Set() } = {},
  ) {
    if (!this.nodes.has(fromId)) throw new Error(`nodo desconocido: ${fromId}`);
    if (!this.nodes.has(toId)) throw new Error(`nodo desconocido: ${toId}`);
    if (fromId === toId) {
      return { found: true, distance: 0, nodeIds: [fromId], edgeIds: [], geometry: [] };
    }
    const adjacency = this.adjacency(mode);
    const distance = new Map();
    const previous = new Map();
    const settled = new Set();
    const heap = new MinHeap();
    distance.set(fromId, 0);
    heap.push(0, fromId);
    while (heap.size > 0) {
      const current = heap.pop();
      const nodeId = current.value;
      if (settled.has(nodeId)) continue;
      settled.add(nodeId);
      if (nodeId === toId) break;
      for (const entry of adjacency.get(nodeId) ?? []) {
        if (bannedEdges.has(entry.edge.id)) continue;
        if (bannedNodes.has(entry.to) && entry.to !== toId) continue;
        const candidate = current.priority + entry.edge.distance;
        if (candidate < (distance.get(entry.to) ?? Infinity)) {
          distance.set(entry.to, candidate);
          previous.set(entry.to, { nodeId, edgeId: entry.edge.id });
          heap.push(candidate, entry.to);
        }
      }
    }
    if (!distance.has(toId)) {
      return { found: false, distance: Infinity, nodeIds: [], edgeIds: [], geometry: [] };
    }
    const nodeIds = [toId];
    const edgeIds = [];
    let cursor = toId;
    while (cursor !== fromId) {
      const step = previous.get(cursor);
      if (!step)
        return { found: false, distance: Infinity, nodeIds: [], edgeIds: [], geometry: [] };
      edgeIds.push(step.edgeId);
      nodeIds.push(step.nodeId);
      cursor = step.nodeId;
    }
    nodeIds.reverse();
    edgeIds.reverse();
    const geometry = nodeIds.map((id) => {
      const node = this.nodes.get(id);
      return [node.x, node.y];
    });
    return { found: true, distance: distance.get(toId), nodeIds, edgeIds, geometry };
  }

  /** Hasta `k` rutas distintas por Yen. La primera es la más corta. */
  alternatives(fromId, toId, { mode = 'pedestrian', k = 3 } = {}) {
    const first = this.route(fromId, toId, { mode });
    if (!first.found) return [];
    const routes = [first];
    const candidates = [];
    for (let index = 1; index < k; index += 1) {
      const previousRoute = routes[index - 1];
      for (let spurIndex = 0; spurIndex < previousRoute.nodeIds.length - 1; spurIndex += 1) {
        const spurNode = previousRoute.nodeIds[spurIndex];
        const rootPath = previousRoute.nodeIds.slice(0, spurIndex + 1);
        const rootEdges = previousRoute.edgeIds.slice(0, spurIndex);
        const bannedEdges = new Set();
        for (const route of routes) {
          const prefix = route.nodeIds.slice(0, spurIndex + 1);
          if (prefix.length === rootPath.length && prefix.every((id, i) => id === rootPath[i])) {
            if (route.edgeIds[spurIndex]) bannedEdges.add(route.edgeIds[spurIndex]);
          }
        }
        const bannedNodes = new Set(rootPath.slice(0, -1));
        const spur = this.route(spurNode, toId, { mode, bannedEdges, bannedNodes });
        if (!spur.found) continue;
        const nodeIds = [...rootPath.slice(0, -1), ...spur.nodeIds];
        const edgeIds = [...rootEdges, ...spur.edgeIds];
        const distance =
          rootEdges.reduce((sum, id) => sum + (this._edgeById.get(id)?.distance ?? 0), 0) +
          spur.distance;
        const key = edgeIds.join('>');
        if (routes.some((route) => route.edgeIds.join('>') === key)) continue;
        if (candidates.some((route) => route.edgeIds.join('>') === key)) continue;
        candidates.push({
          found: true,
          distance,
          nodeIds,
          edgeIds,
          geometry: nodeIds.map((id) => {
            const node = this.nodes.get(id);
            return [node.x, node.y];
          }),
        });
      }
      if (candidates.length === 0) break;
      candidates.sort((a, b) => a.distance - b.distance);
      routes.push(candidates.shift());
    }
    return routes;
  }

  /** Índice espacial uniforme de nodos para búsquedas de proximidad. */
  spatialIndex(cellSize = 100) {
    if (this._index?.cellSize === cellSize) return this._index;
    const cells = new Map();
    const key = (x, y) => `${Math.floor(x / cellSize)}:${Math.floor(y / cellSize)}`;
    for (const node of this.nodes.values()) {
      const k = key(node.x, node.y);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(node);
    }
    this._index = { cellSize, cells, key };
    return this._index;
  }

  nearestNode(point, { maxDistance = MAX_SNAP_DISTANCE_M, mode = 'pedestrian' } = {}) {
    const index = this.spatialIndex();
    const reachable = mode === 'pedestrian' ? this.pedestrianNodeIds() : null;
    const radius = Math.max(1, Math.ceil(maxDistance / index.cellSize));
    const cx = Math.floor(point.x / index.cellSize);
    const cy = Math.floor(point.y / index.cellSize);
    let best = null;
    for (let x = cx - radius; x <= cx + radius; x += 1) {
      for (let y = cy - radius; y <= cy + radius; y += 1) {
        for (const node of index.cells.get(`${x}:${y}`) ?? []) {
          if (reachable && !reachable.has(node.id)) continue;
          const distance = Math.hypot(node.x - point.x, node.y - point.y);
          if (distance > maxDistance) continue;
          if (!best || distance < best.distance) best = { node, distance };
        }
      }
    }
    return best;
  }

  pedestrianNodeIds() {
    if (!this._pedestrianNodes) {
      const ids = new Set();
      for (const edge of this.edges) {
        if (!isPassable(edge, 'pedestrian')) continue;
        ids.add(edge.from);
        ids.add(edge.to);
      }
      this._pedestrianNodes = ids;
    }
    return this._pedestrianNodes;
  }

  /** Proyecta un punto sobre la arista peatonal más cercana (destino táctil). */
  snapToEdge(point, { maxDistance = MAX_SNAP_DISTANCE_M, mode = 'pedestrian' } = {}) {
    let best = null;
    for (const edge of this.edges) {
      if (!isPassable(edge, mode)) continue;
      const [a, b] = edge.geometry;
      const projection = projectPointOnSegment([point.x, point.y], a, b);
      if (projection.distance > maxDistance) continue;
      if (!best || projection.distance < best.distance) {
        best = {
          edgeId: edge.id,
          from: edge.from,
          to: edge.to,
          point: { x: projection.point[0], y: projection.point[1] },
          distance: projection.distance,
          t: projection.t,
          class: edge.class,
        };
      }
    }
    return best;
  }

  /**
   * Ruta entre dos puntos del mundo. Ambos se proyectan a la red; si el
   * destino cae sobre una arista, se elige el extremo más conveniente.
   */
  routeBetweenPoints(fromPoint, toPoint, { mode = 'pedestrian', k = 1 } = {}) {
    const start = this.nearestNode(fromPoint, { mode });
    if (!start) return { found: false, reason: 'start_not_on_network' };
    const target = this.snapToEdge(toPoint, { mode });
    const targetNode = this.nearestNode(toPoint, { mode });
    let endId = targetNode?.node.id ?? null;
    if (target) {
      const a = this.nodes.get(target.from);
      const b = this.nodes.get(target.to);
      const da = Math.hypot(a.x - toPoint.x, a.y - toPoint.y);
      const db = Math.hypot(b.x - toPoint.x, b.y - toPoint.y);
      endId = da <= db ? target.from : target.to;
    }
    if (!endId) return { found: false, reason: 'destination_not_on_network' };
    const routes = this.alternatives(start.node.id, endId, { mode, k });
    if (routes.length === 0) return { found: false, reason: 'no_route' };
    return {
      found: true,
      fromNodeId: start.node.id,
      toNodeId: endId,
      snapDistance: start.distance,
      destinationSnapDistance: target?.distance ?? targetNode?.distance ?? null,
      routes,
      route: routes[0],
    };
  }

  components(mode = 'pedestrian') {
    if (this._components?.has(mode)) return this._components.get(mode);
    const adjacency = this.adjacency(mode);
    const seen = new Set();
    const groups = [];
    for (const id of this.nodes.keys()) {
      if (seen.has(id)) continue;
      const stack = [id];
      seen.add(id);
      const group = [];
      while (stack.length > 0) {
        const current = stack.pop();
        group.push(current);
        for (const entry of adjacency.get(current) ?? []) {
          if (seen.has(entry.to)) continue;
          seen.add(entry.to);
          stack.push(entry.to);
        }
      }
      groups.push(group);
    }
    groups.sort((a, b) => b.length - a.length || compareIds(a[0], b[0]));
    if (!this._components) this._components = new Map();
    this._components.set(mode, groups);
    return groups;
  }

  stats() {
    const intersections = [...this.nodes.values()].filter((node) => {
      const degree = (this.adjacency('pedestrian').get(node.id) ?? []).length;
      return degree >= 3;
    }).length;
    const components = this.components('pedestrian');
    return {
      nodes: this.nodes.size,
      edges: this.edges.length,
      pedestrianEdges: this.passableEdges('pedestrian').length,
      vehicleEdges: this.passableEdges('vehicle').length,
      intersections,
      components: components.length,
      largestComponent: components[0]?.length ?? 0,
      namedRoads: new Set(this.edges.filter((edge) => edge.name).map((edge) => edge.name)).size,
      totalLengthM:
        Math.round(this.edges.reduce((sum, edge) => sum + edge.distance, 0) * 1000) / 1000,
    };
  }

  findings() {
    if (this._findings) return this._findings;
    const findings = [];
    if (this.edges.length === 0) {
      findings.push({
        severity: 'error',
        code: 'GRAPH_NO_EDGES',
        path: '$',
        message: 'el grafo no tiene aristas',
      });
    }
    const pedestrian = this.passableEdges('pedestrian');
    if (pedestrian.length === 0) {
      findings.push({
        severity: 'error',
        code: 'GRAPH_NO_PEDESTRIAN_EDGES',
        path: '$',
        message: 'ninguna vía admite tránsito peatonal',
      });
    }
    const components = this.components('pedestrian');
    if (components.length > 1) {
      const isolated = components.slice(1).reduce((sum, group) => sum + group.length, 0);
      findings.push({
        severity: 'warning',
        code: 'GRAPH_DISCONNECTED',
        path: '$',
        message:
          `la red peatonal tiene ${components.length} componentes; ` +
          `${isolated} nodos quedan fuera de la mayor (${components[0].length} nodos)`,
      });
    }
    const seenPairs = new Map();
    for (const edge of this.edges) {
      const key = `${edge.from}|${edge.to}|${edge.featureId}`;
      if (seenPairs.has(key)) {
        findings.push({
          severity: 'error',
          code: 'GRAPH_DUPLICATE_EDGE',
          path: `$.features`,
          message: `arista duplicada entre ${edge.from} y ${edge.to} en ${edge.featureId}`,
        });
      }
      seenPairs.set(key, edge.id);
      if (!edge.accessibility?.pedestrian && !edge.accessibility?.vehicle) {
        findings.push({
          severity: 'warning',
          code: 'GRAPH_EDGE_NOT_PASSABLE',
          path: `$.features`,
          message: `${edge.featureId} no admite ni peatones ni vehículos`,
        });
      }
    }
    const dangling = [...this.nodes.keys()].filter((id) => {
      const list = this.adjacency('pedestrian').get(id) ?? [];
      return list.length === 1;
    });
    if (dangling.length > 0) {
      findings.push({
        severity: 'pending',
        code: 'GRAPH_DANGLING_ENDPOINTS',
        path: '$',
        message: `${dangling.length} nodos son extremos sin continuación (puede ser normal en calles sin salida)`,
      });
    }
    this._findings = findings;
    return findings;
  }
}

export function isPassable(edge, mode) {
  const accessibility = edge.accessibility ?? {};
  if (mode === 'pedestrian') return accessibility.pedestrian === true;
  if (mode === 'vehicle') return accessibility.vehicle === true;
  throw new Error(`modo de viaje desconocido: ${mode}`);
}

function allowsForward(edge, mode) {
  if (mode === 'pedestrian') return true;
  const oneway = edge.accessibility?.oneway ?? 'no';
  return oneway !== 'backward';
}

function allowsBackward(edge, mode) {
  if (mode === 'pedestrian') return true;
  const oneway = edge.accessibility?.oneway ?? 'no';
  return oneway !== 'forward';
}

export function buildRoadGraph(bundle) {
  return RoadGraph.fromBundle(bundle);
}

/** Nodos de intersección: grado peatonal >= 3. */
export function intersectionNodes(graph, mode = 'pedestrian') {
  const adjacency = graph.adjacency(mode);
  return [...graph.nodes.values()].filter((node) => (adjacency.get(node.id) ?? []).length >= 3);
}
