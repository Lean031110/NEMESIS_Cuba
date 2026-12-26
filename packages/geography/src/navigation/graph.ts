/**
 * Grafo de calles y rutas.
 *
 * El grafo es una estructura pura: no dibuja, no decide la posición del
 * jugador y no conoce Phaser. El servidor y las pruebas usan la misma
 * implementación que el atlas.
 */
import type { AccessMode, Point, RoadStatus } from '../types.js';

export interface GraphNode {
  readonly id: string;
  readonly point: Point;
}

export interface GraphEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly length: number;
  readonly allowedModes: readonly AccessMode[];
  readonly speedUnitsPerMinute: number;
  readonly status: RoadStatus;
  readonly restrictions: readonly string[];
  readonly transport: 'road' | 'ferry' | 'air' | 'train' | 'pedestrian';
}

export interface GraphPath {
  readonly nodeIds: readonly string[];
  readonly edgeIds: readonly string[];
  readonly points: readonly Point[];
  readonly distance: number;
  readonly minutes: number;
}

export interface PathOptions {
  readonly blockedEdges?: readonly string[];
  readonly blockedNodes?: readonly string[];
  readonly requireStatusOpen?: boolean;
}

const ROAD_MODE_SPEED: Readonly<Record<AccessMode, number>> = Object.freeze({
  walk: 80,
  bike: 250,
  motorcycle: 700,
  car: 850,
  bus: 750,
  train: 1_200,
  ferry: 550,
  boat: 450,
  air: 12_000,
});

/** Velocidad de carretera para un modo. */
export function modeRoadSpeed(mode: AccessMode): number {
  return ROAD_MODE_SPEED[mode];
}

/** Velocidad efectiva del tramo para el modo pedido. */
export function effectiveSpeed(edge: GraphEdge, mode: AccessMode): number {
  if (edge.transport === 'ferry') return ROAD_MODE_SPEED.ferry;
  if (edge.transport === 'air') return ROAD_MODE_SPEED.air;
  if (edge.transport === 'pedestrian') return ROAD_MODE_SPEED.walk;
  if (edge.transport === 'train') return ROAD_MODE_SPEED.train;
  return ROAD_MODE_SPEED[mode] ?? Math.max(1, edge.speedUnitsPerMinute);
}

function canTraverse(edge: GraphEdge, mode: AccessMode, options: PathOptions): boolean {
  if (options.blockedEdges?.includes(edge.id)) return false;
  if (options.requireStatusOpen !== false && edge.status !== 'open') return false;
  if (!edge.allowedModes.includes(mode)) return false;
  if (edge.restrictions.includes(`no-${mode}`)) return false;
  return true;
}

export class RoadGraph {
  readonly nodes: ReadonlyMap<string, GraphNode>;
  readonly edges: ReadonlyMap<string, GraphEdge>;
  private readonly adjacency: ReadonlyMap<
    string,
    readonly { readonly nodeId: string; readonly edge: GraphEdge }[]
  >;

  constructor(nodes: readonly GraphNode[], edges: readonly GraphEdge[]) {
    const nodeMap = new Map<string, GraphNode>();
    for (const node of nodes) {
      if (nodeMap.has(node.id)) throw new Error(`nodo duplicado: ${node.id}`);
      nodeMap.set(node.id, node);
    }
    const edgeMap = new Map<string, GraphEdge>();
    const adjacency = new Map<string, { nodeId: string; edge: GraphEdge }[]>();
    for (const edge of edges) {
      if (edgeMap.has(edge.id)) throw new Error(`arista duplicada: ${edge.id}`);
      if (!nodeMap.has(edge.from) || !nodeMap.has(edge.to)) {
        throw new Error(`arista ${edge.id} apunta a un nodo inexistente`);
      }
      edgeMap.set(edge.id, edge);
      adjacency.set(edge.from, [...(adjacency.get(edge.from) ?? []), { nodeId: edge.to, edge }]);
      adjacency.set(edge.to, [...(adjacency.get(edge.to) ?? []), { nodeId: edge.from, edge }]);
    }
    this.nodes = nodeMap;
    this.edges = edgeMap;
    this.adjacency = adjacency;
  }

  neighbours(
    nodeId: string,
    mode: AccessMode,
    options: PathOptions = {},
  ): readonly {
    readonly nodeId: string;
    readonly edge: GraphEdge;
  }[] {
    if (options.blockedNodes?.includes(nodeId)) return [];
    return (this.adjacency.get(nodeId) ?? []).filter((entry) =>
      canTraverse(entry.edge, mode, options),
    );
  }

  /** A* con heurística euclídea/salida máxima del grafo. */
  shortestPath(
    from: string,
    to: string,
    mode: AccessMode,
    options: PathOptions = {},
  ): GraphPath | null {
    if (!this.nodes.has(from) || !this.nodes.has(to)) return null;
    if (options.blockedNodes?.includes(from) || options.blockedNodes?.includes(to)) return null;
    const target = this.nodes.get(to)!;

    let maximumSpeed = 1;
    for (const edge of this.edges.values()) {
      if (edge.allowedModes.includes(mode))
        maximumSpeed = Math.max(maximumSpeed, effectiveSpeed(edge, mode));
    }
    const heuristic = (node: GraphNode): number =>
      Math.hypot(node.point.x - target.point.x, node.point.y - target.point.y) / maximumSpeed;

    const start = this.nodes.get(from)!;
    const open = new Map<string, number>([[from, heuristic(start)]]);
    const gScore = new Map<string, number>([[from, 0]]);
    const minutes = new Map<string, number>([[from, 0]]);
    const cameFrom = new Map<string, { readonly nodeId: string; readonly edge: GraphEdge }>();
    const closed = new Set<string>();

    while (open.size > 0) {
      let current: string | null = null;
      let currentScore = Infinity;
      for (const [nodeId, score] of open) {
        if (score < currentScore) {
          current = nodeId;
          currentScore = score;
        }
      }
      if (current === null) break;
      if (current === to) break;
      open.delete(current);
      closed.add(current);
      for (const entry of this.neighbours(current, mode, options)) {
        if (closed.has(entry.nodeId)) continue;
        const edgeMinutes = entry.edge.length / Math.max(1, effectiveSpeed(entry.edge, mode));
        const tentative = (gScore.get(current) ?? Infinity) + edgeMinutes;
        if (tentative >= (gScore.get(entry.nodeId) ?? Infinity)) continue;
        cameFrom.set(entry.nodeId, { nodeId: current, edge: entry.edge });
        gScore.set(entry.nodeId, tentative);
        minutes.set(entry.nodeId, (minutes.get(current) ?? 0) + edgeMinutes);
        open.set(entry.nodeId, tentative + heuristic(this.nodes.get(entry.nodeId)!));
        gScore.set(entry.nodeId, tentative);
      }
    }

    if (!cameFrom.has(to) && from !== to) return null;
    const nodeIds: string[] = [to];
    const edgeIds: string[] = [];
    let cursor = to;
    while (cursor !== from) {
      const step = cameFrom.get(cursor);
      if (step === undefined) return null;
      edgeIds.unshift(step.edge.id);
      nodeIds.unshift(step.nodeId);
      cursor = step.nodeId;
    }
    let distance = 0;
    let totalMinutes = 0;
    for (const edgeId of edgeIds) {
      const edge = this.edges.get(edgeId)!;
      distance += edge.length;
      totalMinutes += edge.length / Math.max(1, effectiveSpeed(edge, mode));
    }
    return {
      nodeIds,
      edgeIds,
      points: nodeIds.map((nodeId) => this.nodes.get(nodeId)!.point),
      distance,
      minutes: totalMinutes,
    };
  }

  /** Dijkstra sin heurística; sirve para comprobar A* y para rutas alternativas. */
  dijkstraPath(
    from: string,
    to: string,
    mode: AccessMode,
    options: PathOptions = {},
  ): GraphPath | null {
    const distance = new Map<string, number>([[from, 0]]);
    const cameFrom = new Map<string, { readonly nodeId: string; readonly edge: GraphEdge }>();
    const queue = new Set<string>([from]);
    while (queue.size > 0) {
      let current: string | null = null;
      let best = Infinity;
      for (const nodeId of queue) {
        const score = distance.get(nodeId) ?? Infinity;
        if (score < best) {
          best = score;
          current = nodeId;
        }
      }
      if (current === null) break;
      queue.delete(current);
      if (current === to) break;
      for (const entry of this.neighbours(current, mode, options)) {
        const candidate = (distance.get(current) ?? Infinity) + entry.edge.length;
        if (candidate >= (distance.get(entry.nodeId) ?? Infinity)) continue;
        distance.set(entry.nodeId, candidate);
        cameFrom.set(entry.nodeId, { nodeId: current, edge: entry.edge });
        queue.add(entry.nodeId);
      }
    }
    if (!cameFrom.has(to) && from !== to) return null;
    const nodeIds: string[] = [to];
    const edgeIds: string[] = [];
    let cursor = to;
    while (cursor !== from) {
      const step = cameFrom.get(cursor);
      if (step === undefined) return null;
      edgeIds.unshift(step.edge.id);
      nodeIds.unshift(step.nodeId);
      cursor = step.nodeId;
    }
    let totalDistance = 0;
    let totalMinutes = 0;
    for (const edgeId of edgeIds) {
      const edge = this.edges.get(edgeId)!;
      totalDistance += edge.length;
      totalMinutes += edge.length / Math.max(1, effectiveSpeed(edge, mode));
    }
    return {
      nodeIds,
      edgeIds,
      points: nodeIds.map((nodeId) => this.nodes.get(nodeId)!.point),
      distance: totalDistance,
      minutes: totalMinutes,
    };
  }

  reachableFrom(start: string, mode: AccessMode, options: PathOptions = {}): ReadonlySet<string> {
    const visited = new Set<string>([start]);
    const queue = [start];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const entry of this.neighbours(current, mode, options)) {
        if (visited.has(entry.nodeId)) continue;
        visited.add(entry.nodeId);
        queue.push(entry.nodeId);
      }
    }
    return visited;
  }
}
