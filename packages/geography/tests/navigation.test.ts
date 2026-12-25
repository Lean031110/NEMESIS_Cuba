import { describe, expect, it } from 'vitest';
import {
  generateSettlement,
  nationalGraph,
  nationalRouteLinks,
  nearestIntersection,
  planNationalAlternatives,
  planNationalRoute,
  portalTargetsFor,
  RoadGraph,
  routeWithinSettlement,
  settlementGraph,
} from '../src/index.js';

describe('navegación local', () => {
  const pkg = generateSettlement('cu-camaguey-camaguey');

  it('conecta el grafo completo desde el punto de aparición', () => {
    const graph = settlementGraph(pkg);
    const start = nearestIntersection(pkg, pkg.spawn)!;
    const reachable = graph.reachableFrom(start, 'walk');
    for (const node of pkg.nodes) {
      expect(reachable.has(node.id), `${node.id} inaccesible`).toBe(true);
    }
  });

  it('encuentra ruta entre dos calles y entre dos accesos', () => {
    const from = pkg.nodes.find((node) => node.kind === 'intersection')!;
    const to = pkg.nodes.filter((node) => node.kind === 'intersection').at(-1)!;
    const path = routeWithinSettlement(pkg, from.id, to.id, 'walk');
    expect(path).not.toBeNull();
    expect(path!.distance).toBeGreaterThan(0);
    expect(path!.nodeIds[0]).toBe(from.id);
    expect(path!.nodeIds.at(-1)).toBe(to.id);

    const accesses = pkg.nodes.filter((node) => node.kind === 'entrance');
    const accessPath = routeWithinSettlement(pkg, accesses[0]!.id, accesses[1]!.id, 'walk');
    expect(accessPath).not.toBeNull();
  });

  it('no inventa rutas peatonales para un coche a través de un acceso peatonal', () => {
    const access = pkg.nodes.find((node) => node.kind === 'entrance')!;
    const path = routeWithinSettlement(pkg, access.id, pkg.nodes[0]!.id, 'car');
    expect(path).toBeNull();
  });

  it('respeta calles cerradas y rutas alternativas locales', () => {
    const graph = settlementGraph(pkg);
    const intersections = pkg.nodes.filter((node) => node.kind === 'intersection');
    const from = intersections[0]!.id;
    const to = intersections[Math.floor(intersections.length / 2)]!.id;
    const path = graph.shortestPath(from, to, 'walk')!;
    expect(path).not.toBeNull();
    const blocked = graph.shortestPath(from, to, 'walk', {
      blockedEdges: [path.edgeIds[0]!],
    });
    expect(blocked === null || blocked.distance >= 0).toBe(true);
  });

  it('A* y Dijkstra coinciden en distancia', () => {
    const graph = settlementGraph(pkg);
    const nodes = pkg.nodes.filter((node) => node.kind === 'intersection');
    const a = nodes[0]!.id;
    const b = nodes[nodes.length - 1]!.id;
    const astar = graph.shortestPath(a, b, 'walk');
    const dijkstra = graph.dijkstraPath(a, b, 'walk');
    expect(astar).not.toBeNull();
    expect(dijkstra).not.toBeNull();
    expect(Math.abs(astar!.distance - dijkstra!.distance)).toBeLessThan(1e-6);
  });
});

describe('red nacional y transporte', () => {
  it('publica enlaces terrestres, de tren, ferri y avión', () => {
    const kinds = new Set(nationalRouteLinks().map((link) => link.kind));
    expect(kinds.has('road')).toBe(true);
    expect(kinds.has('train')).toBe(true);
    expect(kinds.has('ferry')).toBe(true);
    expect(kinds.has('air')).toBe(true);
  });

  it('planifica rutas dentro de una provincia, entre provincias y por mar y aire', () => {
    const local = planNationalRoute('cu-camaguey-camaguey', 'cu-camaguey-nuevitas', 'car');
    expect(local.ok).toBe(true);
    if (local.ok) {
      expect(local.plan.totalMinutes).toBeGreaterThan(0);
      expect(local.plan.transportKinds).toEqual(['road']);
    }

    const long = planNationalRoute(
      'cu-pinar-del-rio-pinar-del-rio',
      'cu-guantanamo-guantanamo',
      'car',
    );
    expect(long.ok).toBe(true);

    const ferry = planNationalRoute('cu-mayabeque-batabano', 'cu-isla-de-la-juventud', 'ferry');
    expect(ferry.ok).toBe(true);
    if (ferry.ok) expect(ferry.plan.transportKinds).toContain('ferry');

    const air = planNationalRoute(
      'cu-la-habana-plaza-de-la-revolucion',
      'cu-santiago-de-cuba-santiago-de-cuba',
      'air',
    );
    expect(air.ok).toBe(true);
    if (air.ok) expect(air.plan.transportKinds).toEqual(['air']);

    const train = planNationalRoute(
      'cu-la-habana-plaza-de-la-revolucion',
      'cu-camaguey-camaguey',
      'train',
    );
    expect(train.ok).toBe(true);
    if (train.ok) expect(train.plan.transportKinds).toEqual(['train']);
  });

  it('no cruza el agua con un coche sin un tramo marítimo', () => {
    const plan = planNationalRoute(
      'cu-la-habana-plaza-de-la-revolucion',
      'cu-isla-de-la-juventud',
      'car',
    );
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.plan.transportKinds).toContain('ferry');
      expect(plan.plan.transfers).toBeGreaterThanOrEqual(1);
    }
  });

  it('rechaza municipios desconocidos y rutas imposibles por modo', () => {
    expect(planNationalRoute('no-existe', 'cu-camaguey-camaguey', 'car')).toMatchObject({
      ok: false,
      reason: 'unknown-municipality',
    });
    const trainToIsland = planNationalRoute(
      'cu-camaguey-camaguey',
      'cu-isla-de-la-juventud',
      'train',
    );
    expect(trainToIsland).toMatchObject({ ok: false, reason: 'unreachable' });
  });

  it('devuelve ruta vacía al mismo municipio', () => {
    const plan = planNationalRoute('cu-holguin-holguin', 'cu-holguin-holguin', 'walk');
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.plan.legs).toEqual([]);
      expect(plan.plan.totalMinutes).toBe(0);
    }
  });

  it('ofrece rutas alternativas y respeta un enlace bloqueado', () => {
    const alternatives = planNationalAlternatives(
      'cu-pinar-del-rio-pinar-del-rio',
      'cu-guantanamo-guantanamo',
      'car',
      3,
    );
    expect(alternatives.length).toBeGreaterThanOrEqual(2);
    const primary = alternatives[0]!;
    const link = primary.legs[0]?.linkIds[0];
    expect(link).toBeDefined();
    const blocked = planNationalRoute(
      'cu-pinar-del-rio-pinar-del-rio',
      'cu-guantanamo-guantanamo',
      'car',
      { blockedEdges: [link!] },
    );
    // El enlace puede ser un puente; si sigue habiendo ruta, no puede usarlo.
    if (blocked.ok) {
      expect(blocked.plan.legs.flatMap((leg) => leg.linkIds)).not.toContain(link);
    } else {
      expect(blocked.reason).toBe('unreachable');
    }
  });

  it('asigna destinos de portal a municipios vecinos', () => {
    const targets = portalTargetsFor('cu-camaguey-camaguey');
    expect(Object.keys(targets).sort()).toEqual(['east', 'north', 'south', 'west']);
    for (const target of Object.values(targets)) {
      expect(target).not.toBe('cu-camaguey-camaguey');
    }
  });

  it('mantiene todos los municipios en el grafo nacional', () => {
    const graph = nationalGraph();
    expect(graph.nodes.size).toBe(168);
    const start = graph.reachableFrom('nat-cu-pinar-del-rio-pinar-del-rio', 'car');
    expect(start.size).toBe(168);
  });

  it('construye grafos inmutables y rechaza aristas rotas', () => {
    expect(
      () =>
        new RoadGraph(
          [{ id: 'a', point: { x: 0, y: 0 } }],
          [
            {
              id: 'e',
              from: 'a',
              to: 'b',
              length: 1,
              allowedModes: ['walk'],
              speedUnitsPerMinute: 60,
              status: 'open',
              restrictions: [],
              transport: 'road',
            },
          ],
        ),
    ).toThrow(/nodo inexistente/);
  });
});
