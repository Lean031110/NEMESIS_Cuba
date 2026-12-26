/**
 * Red nacional de transporte.
 *
 * Los enlaces terrestres, marítimos, aéreos y ferroviarios son tipos distintos:
 * una ruta terrestre nunca cruza agua y un ferri nunca se confunde con una
 * carretera. Las distancias y los tiempos son valores de juego derivados de la
 * geometría estilizada, no medidas reales.
 */
import { ADMINISTRATIVE_CATALOG, provinceCapitalMunicipality } from '../administrative.js';
import { distance } from '../geometry.js';
import { nationalPlacements, provinceShapes } from '../national/catalog.js';
import { createRng } from '../rng.js';
import type {
  AccessMode,
  Point,
  RoadClass,
  RouteLeg,
  RouteLink,
  RoutePlan,
  SettlementPackage,
  StreetSegment,
} from '../types.js';
import {
  modeRoadSpeed,
  RoadGraph,
  type GraphEdge,
  type GraphNode,
  type GraphPath,
} from './graph.js';

const ROAD_FACTOR = 1.22;

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function speedForRoadClass(roadClass: RoadClass): number {
  switch (roadClass) {
    case 'highway':
      return 850;
    case 'rural-road':
      return 450;
    case 'avenue':
      return 500;
    default:
      return 350;
  }
}

function buildLinks(): readonly RouteLink[] {
  const links: RouteLink[] = [];
  const seen = new Set<string>();
  const add = (link: Omit<RouteLink, 'id'> & { readonly id?: string }): void => {
    const key = `${pairKey(link.fromMunicipalityId, link.toMunicipalityId)}|${link.kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({
      ...link,
      id:
        link.id ??
        `link-${link.kind}-${pairKey(link.fromMunicipalityId, link.toMunicipalityId).replace('|', '-')}`,
    });
  };

  const anchorOf = new Map(
    nationalPlacements().map((placement) => [placement.municipality.id, placement.anchor]),
  );
  const distanceBetween = (a: string, b: string): number => {
    const anchorA = anchorOf.get(a);
    const anchorB = anchorOf.get(b);
    if (anchorA === undefined || anchorB === undefined) return 0;
    return Math.round(distance(anchorA, anchorB) * ROAD_FACTOR);
  };

  // Carreteras locales: cadena municipal dentro de cada provincia.
  for (const province of ADMINISTRATIVE_CATALOG.provinces) {
    const municipalities = nationalPlacements()
      .filter((placement) => placement.province?.record.id === province.id)
      .sort((a, b) =>
        (a.municipality.administrativeCode ?? '').localeCompare(
          b.municipality.administrativeCode ?? '',
        ),
      );
    for (let index = 0; index < municipalities.length - 1; index += 1) {
      const from = municipalities[index]!.municipality.id;
      const to = municipalities[index + 1]!.municipality.id;
      add({
        fromMunicipalityId: from,
        toMunicipalityId: to,
        kind: 'road',
        roadClass: 'rural-road',
        distanceUnits: distanceBetween(from, to),
        allowedModes: ['walk', 'bike', 'motorcycle', 'car', 'bus'],
        bidirectional: true,
        restrictions: ['sin-peaje'],
      });
    }
    const capital = provinceCapitalMunicipality(province.administrativeCode ?? '');
    if (capital !== null) {
      for (const municipality of municipalities) {
        if (municipality.municipality.id === capital.id) continue;
        add({
          fromMunicipalityId: capital.id,
          toMunicipalityId: municipality.municipality.id,
          kind: 'road',
          roadClass: 'rural-road',
          distanceUnits: distanceBetween(capital.id, municipality.municipality.id),
          allowedModes: ['walk', 'bike', 'motorcycle', 'car', 'bus'],
          bidirectional: true,
          restrictions: ['sin-peaje'],
        });
      }
    }
  }

  // Columna vertebral interprovincial.
  const capitalOrder = [...provinceShapes()].sort((a, b) => a.code.localeCompare(b.code));
  const capitals = capitalOrder
    .map((province) => provinceCapitalMunicipality(province.code)?.id ?? null)
    .filter((id): id is string => id !== null);
  for (let index = 0; index < capitals.length - 1; index += 1) {
    const from = capitals[index]!;
    const to = capitals[index + 1]!;
    add({
      fromMunicipalityId: from,
      toMunicipalityId: to,
      kind: 'road',
      roadClass: 'highway',
      distanceUnits: distanceBetween(from, to),
      allowedModes: ['walk', 'bike', 'motorcycle', 'car', 'bus'],
      bidirectional: true,
      restrictions: ['carretera-nacional'],
    });
  }

  // Ferrocarril: la misma columna, pero solo admite tren.
  for (let index = 0; index < capitals.length - 1; index += 1) {
    add({
      fromMunicipalityId: capitals[index]!,
      toMunicipalityId: capitals[index + 1]!,
      kind: 'train',
      roadClass: 'highway',
      distanceUnits: distanceBetween(capitals[index]!, capitals[index + 1]!),
      allowedModes: ['train'],
      bidirectional: true,
      restrictions: ['servicio-ferroviario'],
    });
  }

  // Ferris. La Isla de la Juventud solo se alcanza por mar o aire.
  const specialId = ADMINISTRATIVE_CATALOG.specialMunicipality.id;
  for (const port of [
    'cu-mayabeque-batabano',
    'cu-la-habana-plaza-de-la-revolucion',
    'cu-cienfuegos-cienfuegos',
  ]) {
    if (!ADMINISTRATIVE_CATALOG.byId.has(port)) continue;
    add({
      fromMunicipalityId: specialId,
      toMunicipalityId: port,
      kind: 'ferry',
      roadClass: 'ferry',
      distanceUnits: distanceBetween(specialId, port),
      allowedModes: ['walk', 'bike', 'car', 'bus', 'ferry', 'boat'],
      bidirectional: true,
      restrictions: ['horario-marítimo'],
    });
  }

  // Aviación: la capital del país conecta con las capitales provinciales.
  const hub = provinceCapitalMunicipality('23')?.id ?? null;
  if (hub !== null) {
    for (const capital of capitals) {
      if (capital === hub) continue;
      add({
        fromMunicipalityId: hub,
        toMunicipalityId: capital,
        kind: 'air',
        roadClass: 'air-route',
        distanceUnits: distanceBetween(hub, capital),
        allowedModes: ['air'],
        bidirectional: true,
        restrictions: ['horario-aéreo'],
      });
    }
    add({
      fromMunicipalityId: hub,
      toMunicipalityId: specialId,
      kind: 'air',
      roadClass: 'air-route',
      distanceUnits: distanceBetween(hub, specialId),
      allowedModes: ['air'],
      bidirectional: true,
      restrictions: ['horario-aéreo'],
    });
  }

  return links;
}

const LINKS = buildLinks();

export function nationalRouteLinks(): readonly RouteLink[] {
  return LINKS;
}

function transportFor(link: RouteLink): GraphEdge['transport'] {
  if (link.kind === 'ferry') return 'ferry';
  if (link.kind === 'air') return 'air';
  if (link.kind === 'train') return 'train';
  return 'road';
}

function legTransportFor(link: RouteLink): RouteLeg['transport'] {
  if (link.kind === 'ferry') return 'ferry';
  if (link.kind === 'air') return 'air';
  if (link.kind === 'train') return 'train';
  return 'road';
}

function buildNationalGraph(): RoadGraph {
  const nodes: GraphNode[] = nationalPlacements().map((placement) => ({
    id: `nat-${placement.municipality.id}`,
    point: placement.anchor,
  }));
  const edges: GraphEdge[] = LINKS.map((link) => ({
    id: link.id,
    from: `nat-${link.fromMunicipalityId}`,
    to: `nat-${link.toMunicipalityId}`,
    length: link.distanceUnits,
    allowedModes: link.allowedModes,
    speedUnitsPerMinute: speedForRoadClass(link.roadClass),
    status: 'open',
    restrictions: link.restrictions,
    transport: transportFor(link),
  }));
  return new RoadGraph(nodes, edges);
}

const NATIONAL_GRAPH = buildNationalGraph();

export function nationalGraph(): RoadGraph {
  return NATIONAL_GRAPH;
}

export type NationalRouteResult =
  | { readonly ok: true; readonly plan: RoutePlan }
  | {
      readonly ok: false;
      readonly reason: 'unknown-municipality' | 'unreachable' | 'invalid-mode';
    };

const TRANSPORT_BOARDING_MINUTES: Readonly<Record<RouteLeg['transport'], number>> = Object.freeze({
  road: 0,
  train: 12,
  ferry: 18,
  air: 35,
});

function nodeMunicipality(nodeId: string): string {
  return nodeId.startsWith('nat-') ? nodeId.slice(4) : nodeId;
}

function toPlan(from: string, to: string, mode: AccessMode, path: GraphPath): RoutePlan {
  const legs: RouteLeg[] = [];
  let currentTransport: RouteLeg['transport'] | null = null;
  let legStart = 0;
  for (let index = 0; index < path.edgeIds.length; index += 1) {
    const edgeId = path.edgeIds[index]!;
    const link = LINKS.find((candidate) => candidate.id === edgeId);
    if (link === undefined) continue;
    const transport = legTransportFor(link);
    if (currentTransport === null) {
      currentTransport = transport;
      legStart = index;
      continue;
    }
    if (transport !== currentTransport) {
      legs.push(makeLeg(path, legStart, index, currentTransport, mode));
      currentTransport = transport;
      legStart = index;
    }
  }
  if (currentTransport !== null && path.edgeIds.length > 0) {
    legs.push(makeLeg(path, legStart, path.edgeIds.length, currentTransport, mode));
  }

  const totalDistanceUnits = legs.reduce((sum, leg) => sum + leg.distanceUnits, 0);
  const totalMinutes = Math.max(
    0,
    Math.round(legs.reduce((sum, leg) => sum + leg.travelMinutes, 0)),
  );
  return {
    from,
    to,
    mode,
    legs,
    totalDistanceUnits,
    totalMinutes,
    transfers: Math.max(0, legs.length - 1),
    transportKinds: [...new Set(legs.map((leg) => leg.transport))],
  };
}

function makeLeg(
  path: GraphPath,
  start: number,
  end: number,
  transport: RouteLeg['transport'],
  mode: AccessMode,
): RouteLeg {
  const edgeIds = path.edgeIds.slice(start, end);
  let distanceUnits = 0;
  for (const edgeId of edgeIds) {
    const link = LINKS.find((candidate) => candidate.id === edgeId);
    if (link !== undefined) distanceUnits += link.distanceUnits;
  }
  const fromNode = path.nodeIds[start]!;
  const toNode = path.nodeIds[end] ?? path.nodeIds[path.nodeIds.length - 1]!;
  const speed =
    transport === 'ferry'
      ? 550
      : transport === 'air'
        ? 12_000
        : transport === 'train'
          ? 1_200
          : modeRoadSpeed(mode);
  return {
    fromMunicipalityId: nodeMunicipality(fromNode),
    toMunicipalityId: nodeMunicipality(toNode),
    mode,
    transport,
    linkIds: edgeIds,
    distanceUnits,
    travelMinutes: distanceUnits / Math.max(1, speed) + TRANSPORT_BOARDING_MINUTES[transport],
  };
}

export function planNationalRoute(
  fromMunicipalityId: string,
  toMunicipalityId: string,
  mode: AccessMode,
  options: { readonly blockedEdges?: readonly string[] } = {},
): NationalRouteResult {
  if (
    !ADMINISTRATIVE_CATALOG.byId.has(fromMunicipalityId) ||
    !ADMINISTRATIVE_CATALOG.byId.has(toMunicipalityId)
  ) {
    return { ok: false, reason: 'unknown-municipality' };
  }
  if (fromMunicipalityId === toMunicipalityId) {
    return {
      ok: true,
      plan: {
        from: fromMunicipalityId,
        to: toMunicipalityId,
        mode,
        legs: [],
        totalDistanceUnits: 0,
        totalMinutes: 0,
        transfers: 0,
        transportKinds: [],
      },
    };
  }
  const path = NATIONAL_GRAPH.shortestPath(
    `nat-${fromMunicipalityId}`,
    `nat-${toMunicipalityId}`,
    mode,
    options.blockedEdges === undefined ? {} : { blockedEdges: options.blockedEdges },
  );
  if (path === null) return { ok: false, reason: 'unreachable' };
  return { ok: true, plan: toPlan(fromMunicipalityId, toMunicipalityId, mode, path) };
}

/** Rutas alternativas: bloquea cada tramo de la mejor ruta y replanifica. */
export function planNationalAlternatives(
  fromMunicipalityId: string,
  toMunicipalityId: string,
  mode: AccessMode,
  count = 3,
): readonly RoutePlan[] {
  const primary = planNationalRoute(fromMunicipalityId, toMunicipalityId, mode);
  if (!primary.ok) return [];
  const plans: RoutePlan[] = [primary.plan];
  const signatures = new Set([primary.plan.legs.flatMap((leg) => leg.linkIds).join('>')]);
  outer: for (const leg of primary.plan.legs) {
    for (const edgeId of leg.linkIds) {
      if (plans.length >= count) break outer;
      const alternative = planNationalRoute(fromMunicipalityId, toMunicipalityId, mode, {
        blockedEdges: [edgeId],
      });
      if (!alternative.ok) continue;
      const signature = alternative.plan.legs.flatMap((item) => item.linkIds).join('>');
      if (signatures.has(signature)) continue;
      signatures.add(signature);
      plans.push(alternative.plan);
    }
  }
  return plans;
}

function streetTransport(street: StreetSegment): GraphEdge['transport'] {
  if (street.roadClass === 'ferry') return 'ferry';
  if (street.roadClass === 'air-route') return 'air';
  if (street.roadClass === 'pedestrian') return 'pedestrian';
  return 'road';
}

export function settlementGraph(pkg: SettlementPackage): RoadGraph {
  const nodes: GraphNode[] = pkg.nodes.map((node) => ({ id: node.id, point: node.point }));
  const edges: GraphEdge[] = pkg.streets.map((street) => ({
    id: street.id,
    from: street.from,
    to: street.to,
    length: street.lengthUnits,
    allowedModes: street.allowedModes,
    speedUnitsPerMinute: street.speedUnitsPerMinute,
    status: street.status,
    restrictions: street.restrictions,
    transport: streetTransport(street),
  }));
  return new RoadGraph(nodes, edges);
}

export function routeWithinSettlement(
  pkg: SettlementPackage,
  fromNodeId: string,
  toNodeId: string,
  mode: AccessMode = 'walk',
): GraphPath | null {
  return settlementGraph(pkg).shortestPath(fromNodeId, toNodeId, mode);
}

export function nearestIntersection(pkg: SettlementPackage, target: Point): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const node of pkg.nodes) {
    if (node.kind !== 'intersection') continue;
    const candidate = distance(node.point, target);
    if (candidate < bestDistance) {
      best = node.id;
      bestDistance = candidate;
    }
  }
  return best;
}

/** Objetivo de cada portal: el municipio vecino más cercano de la provincia. */
export function portalTargetsFor(
  municipalityId: string,
): Partial<Record<'north' | 'south' | 'east' | 'west', string>> {
  const placement = nationalPlacements().find((item) => item.municipality.id === municipalityId);
  if (placement === undefined) return {};
  const peers = nationalPlacements().filter(
    (item) =>
      item.municipality.id !== municipalityId &&
      item.municipality.parentId === placement.municipality.parentId,
  );
  if (peers.length === 0) return {};
  const rng = createRng(`portals|${placement.municipality.administrativeCode}`);
  const shuffled = rng.shuffle(peers);
  const sorted = [...peers].sort(
    (a, b) => distance(a.anchor, placement.anchor) - distance(b.anchor, placement.anchor),
  );
  return {
    north: shuffled[0]!.municipality.id,
    south: shuffled[Math.min(1, shuffled.length - 1)]!.municipality.id,
    east: sorted[0]!.municipality.id,
    west: sorted[Math.min(1, sorted.length - 1)]!.municipality.id,
  };
}
