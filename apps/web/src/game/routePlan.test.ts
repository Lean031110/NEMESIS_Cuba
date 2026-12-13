import { describe, expect, it } from 'vitest';
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';
import {
  ARRIVE_EPSILON,
  distanceBetween,
  distanceToSegment,
  hasArrived,
  isInsideZone,
  nextRouteDirection,
  planRoute,
} from './routePlan';

/** Objeto pequeño en el barrio para la prueba de colisión. */
const BODEGA = FIRST_NEIGHBORHOOD.obstacles[0]!;

describe('planificación de ruta por destino', () => {
  it('rechaza un destino dentro de un edificio', () => {
    const route = planRoute(
      FIRST_NEIGHBORHOOD,
      { x: 2_000, y: 2_000 },
      {
        x: BODEGA.x + 100,
        y: BODEGA.y + 100,
      },
    );
    expect(route.ok).toBe(false);
    if (!route.ok) expect(route.reason).toBe('blocked');
  });

  it('rechaza un destino fuera del mapa', () => {
    const route = planRoute(
      FIRST_NEIGHBORHOOD,
      { x: 2_000, y: 2_000 },
      {
        x: FIRST_NEIGHBORHOOD.width + 1,
        y: 2_000,
      },
    );
    expect(route.ok).toBe(false);
    if (!route.ok) expect(route.reason).toBe('out_of_bounds');
  });

  it('sin posición confirmada no planifica', () => {
    const route = planRoute(FIRST_NEIGHBORHOOD, null, { x: 5_000, y: 5_000 });
    expect(route.ok).toBe(false);
    if (!route.ok) expect(route.reason).toBe('not_synchronized');
  });

  it('planifica una ruta transitable que no atraviesa edificios', () => {
    const from = { x: 5_500, y: 5_700 };
    const to = { x: 11_500, y: 8_000 };
    const route = planRoute(FIRST_NEIGHBORHOOD, from, to);
    expect(route.ok).toBe(true);
    if (!route.ok) return;
    expect(route.path[0]).toEqual(from);
    expect(route.path[route.path.length - 1]).toEqual(to);
    for (let index = 1; index < route.path.length; index += 1) {
      const previous = route.path[index - 1]!;
      const point = route.path[index]!;
      // Solo se mueve en un eje por tramo: es lo que el servidor acepta.
      const axisAligned = previous.x === point.x || previous.y === point.y;
      expect(axisAligned || index === 1 || index === route.path.length - 1).toBe(true);
      expect(isInsideZone(FIRST_NEIGHBORHOOD, point)).toBe(true);
    }
  });

  it('un destino inalcanzable por un edificio no devuelve ruta', () => {
    // Punto rodeado por el edificio de la bodega: no existe ruta peatonal.
    const route = planRoute(
      FIRST_NEIGHBORHOOD,
      { x: 2_000, y: 2_000 },
      {
        x: BODEGA.x + BODEGA.width / 2,
        y: BODEGA.y + BODEGA.height / 2,
      },
    );
    expect(route.ok).toBe(false);
  });

  it('propone la dirección cardinal hacia el primer punto pendiente', () => {
    const from = { x: 5_500, y: 5_700 };
    const route = planRoute(FIRST_NEIGHBORHOOD, from, { x: 5_500, y: 7_500 });
    expect(route.ok).toBe(true);
    if (!route.ok) return;
    expect(nextRouteDirection(FIRST_NEIGHBORHOOD, route.path, from)).toBe('south');
    expect(nextRouteDirection(FIRST_NEIGHBORHOOD, route.path, { x: 5_500, y: 6_900 })).toBe(
      'south',
    );
  });

  it('no propone ninguna dirección al llegar', () => {
    const from = { x: 5_500, y: 5_700 };
    const route = planRoute(FIRST_NEIGHBORHOOD, from, { x: 5_500, y: 5_700 });
    expect(route.ok).toBe(true);
    if (!route.ok) return;
    expect(nextRouteDirection(FIRST_NEIGHBORHOOD, route.path, from)).toBeNull();
    // A menos del margen de llegada tampoco hay paso que enviar.
    expect(nextRouteDirection(FIRST_NEIGHBORHOOD, route.path, { x: 5_500, y: 5_900 })).toBeNull();
  });

  it('no retrocede al principio de la ruta después de avanzar', () => {
    const from = { x: 5_500, y: 5_700 };
    const route = planRoute(FIRST_NEIGHBORHOOD, from, { x: 11_500, y: 8_000 });
    expect(route.ok).toBe(true);
    if (!route.ok) return;
    // A mitad de camino la dirección sigue siendo hacia el destino, nunca
    // hacia el punto de partida.
    const middle = { x: 8_000, y: 5_700 };
    expect(nextRouteDirection(FIRST_NEIGHBORHOOD, route.path, middle)).toBe('east');
  });

  it('nunca propone un paso que atraviese un edificio', () => {
    const from = { x: 5_500, y: 5_700 };
    const route = planRoute(FIRST_NEIGHBORHOOD, from, { x: 11_500, y: 8_000 });
    expect(route.ok).toBe(true);
    if (!route.ok) return;
    let position = from;
    for (let step = 0; step < 200; step += 1) {
      const direction = nextRouteDirection(FIRST_NEIGHBORHOOD, route.path, position);
      if (direction === null) break;
      const next = {
        x: position.x + (direction === 'east' ? 600 : direction === 'west' ? -600 : 0),
        y: position.y + (direction === 'south' ? 600 : direction === 'north' ? -600 : 0),
      };
      // El planificador del dominio confirma que el tramo es transitable.
      expect(isInsideZone(FIRST_NEIGHBORHOOD, next)).toBe(true);
      position = next;
    }
    expect(distanceBetween(position, { x: 11_500, y: 8_000 })).toBeLessThan(2_000);
  });
});

describe('llegada al destino', () => {
  const target = { x: 5_500, y: 5_700 };

  it('considera llegada dentro del margen', () => {
    expect(hasArrived({ x: 5_500, y: 5_700 + ARRIVE_EPSILON - 1 }, target, null)).toBe(true);
  });

  it('considera llegada cuando un paso cruza el punto', () => {
    expect(hasArrived({ x: 5_500, y: 6_200 }, target, { x: 5_500, y: 5_300 })).toBe(true);
  });

  it('no considera llegada mientras la distancia se reduce', () => {
    expect(hasArrived({ x: 5_500, y: 6_500 }, target, { x: 5_500, y: 8_000 })).toBe(false);
  });

  it('no declara llegada por un paso de distancia cero', () => {
    expect(hasArrived({ x: 5_500, y: 6_500 }, target, { x: 5_500, y: 6_500 })).toBe(false);
  });

  it('no declara llegada cuando la ruta rodea un edificio y se aleja', () => {
    const destino = { x: 8_600, y: 9_400 };
    expect(hasArrived({ x: 9_000, y: 6_221 }, destino, { x: 8_700, y: 6_100 })).toBe(false);
  });

  it('mide la distancia de un punto al segmento recorrido', () => {
    expect(distanceToSegment({ x: 0, y: 5 }, { x: -10, y: 0 }, { x: 10, y: 0 })).toBe(5);
    expect(distanceToSegment({ x: 20, y: 0 }, { x: -10, y: 0 }, { x: 10, y: 0 })).toBe(10);
    expect(distanceToSegment({ x: 3, y: 4 }, { x: 3, y: 4 }, { x: 3, y: 4 })).toBe(0);
  });
});
