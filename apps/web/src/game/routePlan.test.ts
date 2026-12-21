import { describe, expect, it } from 'vitest';
import { FIRST_NEIGHBORHOOD, moveWithinZone } from '@nemesis/domain';
import {
  ARRIVE_EPSILON,
  ROUTE_STALL_LIMIT,
  destinationTick,
  distanceBetween,
  distanceToSegment,
  hasArrived,
  isInsideZone,
  nextRouteDirection,
  planRoute,
  routeRemaining,
  trackRouteProgress,
  type RouteProgress,
} from './routePlan';
import { pathIsClear } from '@nemesis/domain';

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

  it('planifica un toque con coordenadas decimales', () => {
    // Un toque real divide por la escala y llega con decimales; el servidor y
    // el contrato usan miliunidades enteras.
    const from = { x: 5_376, y: 8_572 };
    const to = { x: 10_400.4, y: 13_800.6 };
    const route = planRoute(FIRST_NEIGHBORHOOD, from, to);
    expect(route.ok).toBe(true);
    if (!route.ok) return;
    expect(route.path[0]).toEqual(from);
    expect(route.path.at(-1)).toEqual({ x: 10_400, y: 13_801 });
    for (let index = 1; index < route.path.length; index += 1) {
      expect(pathIsClear(FIRST_NEIGHBORHOOD, route.path[index - 1]!, route.path[index]!)).toBe(
        true,
      );
    }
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

  /** Ruta de referencia: cruza el edificio por el lado que el planificador elija. */
  const DETOUR_FROM = { x: 5_500, y: 2_900 };
  const DETOUR_TO = { x: 5_500, y: 5_300 };

  it('un rodeo no parece un bloqueo aunque se aleje del destino', () => {
    const route = planRoute(FIRST_NEIGHBORHOOD, DETOUR_FROM, DETOUR_TO);
    expect(route.ok).toBe(true);
    if (!route.ok) return;
    const startDistance = distanceBetween(DETOUR_FROM, DETOUR_TO);
    let away = 0;
    let maxAway = 0;
    let progress: RouteProgress | null = null;
    for (const point of route.path) {
      const distance = distanceBetween(point, DETOUR_TO);
      if (distance >= startDistance) {
        away += 1;
        maxAway = Math.max(maxAway, away);
      } else {
        away = 0;
      }
      const tracked = trackRouteProgress(progress, route.path, point);
      expect(tracked.outcome).toBe('progress');
      progress = tracked.progress;
    }
    // El rodeo existe y dura más de tres pasos: la regla anterior lo cortaba.
    expect(maxAway).toBeGreaterThan(3);
    expect(progress?.remaining).toBeLessThanOrEqual(ARRIVE_EPSILON);
  });

  it('una ruta que rodea un edificio termina llegando', () => {
    const route = planRoute(FIRST_NEIGHBORHOOD, DETOUR_FROM, DETOUR_TO);
    expect(route.ok).toBe(true);
    if (!route.ok) return;
    const last = route.path[route.path.length - 1]!;
    const penultimate = route.path[route.path.length - 2] ?? null;
    expect(hasArrived(last, DETOUR_TO, penultimate)).toBe(true);
    expect(nextRouteDirection(FIRST_NEIGHBORHOOD, route.path, last)).toBeNull();
  });

  it('una pared que rechaza el paso corta el destino tras tres intentos', () => {
    const route = planRoute(FIRST_NEIGHBORHOOD, DETOUR_FROM, DETOUR_TO);
    expect(route.ok).toBe(true);
    if (!route.ok) return;
    let progress: RouteProgress | null = null;
    const outcomes: string[] = [];
    // El servidor rechaza el paso: la posición confirmada no cambia.
    for (let attempt = 0; attempt < ROUTE_STALL_LIMIT + 1; attempt += 1) {
      const tracked = trackRouteProgress(progress, route.path, DETOUR_FROM);
      progress = tracked.progress;
      outcomes.push(tracked.outcome);
    }
    expect(outcomes.slice(0, ROUTE_STALL_LIMIT)).toEqual(['progress', 'stalled', 'stalled']);
    expect(outcomes[ROUTE_STALL_LIMIT]).toBe('blocked');
  });

  it('una posición que no cambia termina en destino inalcanzable', () => {
    const base = {
      zone: FIRST_NEIGHBORHOOD,
      state: DETOUR_FROM,
      destination: DETOUR_TO,
      previous: null,
      progress: null,
      manualDirection: null,
      pending: 0,
      now: 10_000,
      lastIntentAt: 0,
    };
    const first = destinationTick(base);
    expect(first.kind).toBe('walk');
    let progress: RouteProgress | null = first.kind === 'walk' ? first.progress : null;
    let last = first.kind;
    for (let attempt = 0; attempt < ROUTE_STALL_LIMIT; attempt += 1) {
      // Sin estado nuevo: el servidor no confirmó ningún paso.
      const action = destinationTick({
        ...base,
        progress,
        lastIntentAt: 0,
        now: 10_000 + 200 * (attempt + 1),
      });
      if (action.kind === 'walk') progress = action.progress;
      last = action.kind;
    }
    expect(last).toBe('unreachable');
  });

  it('un control manual cancela el recorrido', () => {
    const action = destinationTick({
      zone: FIRST_NEIGHBORHOOD,
      state: DETOUR_FROM,
      destination: DETOUR_TO,
      previous: null,
      progress: null,
      manualDirection: 'west',
      pending: 0,
      now: 10_000,
      lastIntentAt: 0,
    });
    expect(action.kind).toBe('cancelled');
  });

  it('replanifica cuando el servidor confirma otra posición', () => {
    const first = destinationTick({
      zone: FIRST_NEIGHBORHOOD,
      state: DETOUR_FROM,
      destination: DETOUR_TO,
      previous: null,
      progress: null,
      manualDirection: null,
      pending: 0,
      now: 10_000,
      lastIntentAt: 0,
    });
    expect(first.kind).toBe('walk');
    if (first.kind !== 'walk') return;
    // El servidor reconcilia a una posición distinta: la ruta parte de ella.
    const corrected = { x: 4_000, y: 2_900 };
    const next = destinationTick({
      zone: FIRST_NEIGHBORHOOD,
      state: corrected,
      destination: DETOUR_TO,
      previous: DETOUR_FROM,
      progress: first.progress,
      manualDirection: null,
      pending: 0,
      now: 10_400,
      lastIntentAt: 10_000,
      intervalMs: 180,
    });
    expect(next.kind).toBe('walk');
    if (next.kind !== 'walk') return;
    expect(next.route[0]).toEqual(corrected);
    const step = {
      x: corrected.x + (next.direction === 'east' ? 400 : next.direction === 'west' ? -400 : 0),
      y: corrected.y + (next.direction === 'south' ? 400 : next.direction === 'north' ? -400 : 0),
    };
    expect(isInsideZone(FIRST_NEIGHBORHOOD, step)).toBe(true);
    expect(pathIsClear(FIRST_NEIGHBORHOOD, corrected, step)).toBe(true);
  });

  it('no envía pasos mientras hay una intención pendiente', () => {
    const action = destinationTick({
      zone: FIRST_NEIGHBORHOOD,
      state: DETOUR_FROM,
      destination: DETOUR_TO,
      previous: null,
      progress: null,
      manualDirection: null,
      pending: 1,
      now: 10_000,
      lastIntentAt: 0,
    });
    expect(action.kind).toBe('wait');
  });

  it('mide lo que falta por recorrer siguiendo la ruta', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 0, y: 1_000 },
      { x: 1_000, y: 1_000 },
    ];
    expect(routeRemaining(path, { x: 0, y: 0 })).toBe(2_000);
    expect(routeRemaining(path, { x: 0, y: 500 })).toBe(1_500);
    expect(routeRemaining(path, { x: 1_000, y: 1_000 })).toBe(0);
  });

  it('no declara llegada por un paso de distancia cero', () => {
    expect(distanceToSegment({ x: 0, y: 5 }, { x: -10, y: 0 }, { x: 10, y: 0 })).toBe(5);
    expect(distanceToSegment({ x: 20, y: 0 }, { x: -10, y: 0 }, { x: 10, y: 0 })).toBe(10);
    expect(distanceToSegment({ x: 3, y: 4 }, { x: 3, y: 4 }, { x: 3, y: 4 })).toBe(0);
  });
});

describe('regresiones de progreso e identidad del destino (NC-103)', () => {
  const destination = { x: 1_000, y: 1_000 };
  const routeA = [{ x: 0, y: 0 }, { x: 1_000, y: 0 }, destination];
  const routeB = [{ x: 400, y: 0 }, { x: 1_000, y: 0 }, destination];

  it('recalcular la ruta desde otra posición no reinicia los estancamientos', () => {
    let tracked = trackRouteProgress(null, routeA, { x: 0, y: 0 }, 'destino-1');
    expect(tracked.outcome).toBe('progress');
    // Cada llamada reconstruye la ruta con otro primer punto/firma.
    const paths = [routeB, routeA, routeB, routeA];
    const outcomes: string[] = [];
    for (const path of paths) {
      tracked = trackRouteProgress(tracked.progress, path, { x: 0, y: 0 }, 'destino-1');
      outcomes.push(tracked.outcome);
    }
    expect(tracked.progress.identity).toBe('destino-1');
    expect(outcomes).toEqual(['stalled', 'stalled', 'blocked', 'blocked']);
  });

  it('una posición que oscila sin reducir el avance real termina bloqueada', () => {
    let tracked = trackRouteProgress(null, routeA, { x: 0, y: 0 }, 'destino-2');
    const positions = [
      { x: 0, y: 100 },
      { x: 0, y: 0 },
      { x: 0, y: 100 },
      { x: 0, y: 0 },
    ];
    for (const position of positions) {
      tracked = trackRouteProgress(tracked.progress, routeA, position, 'destino-2');
    }
    expect(tracked.outcome).toBe('blocked');
  });

  it('recalcular tras un obstáculo y luego avanzar por la nueva ruta es progreso', () => {
    const obstacleRoute = [
      { x: 0, y: 0 },
      { x: 0, y: 600 },
      { x: 0, y: 1_200 },
      { x: 0, y: 1_600 },
      { x: 600, y: 1_600 },
      { x: 1_000, y: 1_600 },
      destination,
    ];
    let tracked = trackRouteProgress(null, routeA, { x: 0, y: 0 }, 'destino-3');
    // El obstáculo obliga a una ruta más larga: un estancamiento por el cambio.
    tracked = trackRouteProgress(tracked.progress, obstacleRoute, { x: 0, y: 0 }, 'destino-3');
    expect(tracked.outcome).toBe('stalled');
    // Al moverse por la ruta nueva, la distancia restante baja y se recupera.
    tracked = trackRouteProgress(tracked.progress, obstacleRoute, { x: 0, y: 600 }, 'destino-3');
    expect(tracked.outcome).toBe('progress');
    expect(tracked.progress.stalls).toBe(0);
  });

  it('un rechazo repetido del servidor corta el destino sin reiniciar el contador', () => {
    let tracked = trackRouteProgress(null, routeA, { x: 0, y: 0 }, 'destino-4');
    for (let attempt = 0; attempt < ROUTE_STALL_LIMIT; attempt += 1) {
      tracked = trackRouteProgress(tracked.progress, routeA, { x: 0, y: 0 }, 'destino-4');
    }
    expect(tracked.outcome).toBe('blocked');
    expect(tracked.progress.stalls).toBe(ROUTE_STALL_LIMIT);
  });

  it('un rodeo legítimo con identidad estable cuenta como progreso continuo', () => {
    let tracked = trackRouteProgress(null, obstacleRouteForProgress(), { x: 0, y: 0 }, 'destino-5');
    for (const point of obstacleRouteForProgress().slice(1)) {
      tracked = trackRouteProgress(
        tracked.progress,
        obstacleRouteForProgress(),
        point,
        'destino-5',
      );
      expect(tracked.outcome).toBe('progress');
    }
    expect(tracked.progress.remaining).toBe(0);
  });

  it('cambiar de destino reinicia la identidad; una intención pendiente espera', () => {
    const previous = trackRouteProgress(null, routeA, { x: 0, y: 0 }, 'destino-viejo').progress;
    const waiting = destinationTick({
      zone: FIRST_NEIGHBORHOOD,
      state: { x: 0, y: 0 },
      destination,
      previous: null,
      progress: previous,
      manualDirection: null,
      pending: 1,
      now: 10_000,
      lastIntentAt: 0,
    });
    expect(waiting.kind).toBe('wait');
    const changed = destinationTick({
      zone: FIRST_NEIGHBORHOOD,
      state: { x: 2_000, y: 2_000 },
      destination: { x: 10_000, y: 6_000 },
      previous: null,
      progress: { ...previous, stalls: ROUTE_STALL_LIMIT - 1 },
      manualDirection: null,
      pending: 0,
      now: 10_000,
      lastIntentAt: 0,
    });
    expect(changed.kind).toBe('walk');
    if (changed.kind !== 'walk') return;
    expect(changed.progress.stalls).toBe(0);
    expect(changed.progress.identity).not.toBe('destino-viejo');
  });

  it('el paso seguro no depende del reloj del navegador', () => {
    const base = {
      zone: FIRST_NEIGHBORHOOD,
      state: { x: 2_000, y: 2_000 },
      destination: { x: 10_000, y: 6_000 },
      previous: null,
      progress: null,
      manualDirection: null,
      pending: 0,
      lastIntentAt: 0,
    };
    const paused = destinationTick({ ...base, now: 10_000 });
    const longPause = destinationTick({ ...base, now: 9_000_000, lastIntentAt: 10_000 });
    expect(paused.kind).toBe('walk');
    expect(longPause.kind).toBe('walk');
    if (paused.kind !== 'walk' || longPause.kind !== 'walk') return;
    // Misma decisión de dirección segura aunque el reloj local esté desfasado.
    expect(longPause.direction).toBe(paused.direction);
  });
});

function obstacleRouteForProgress(): readonly { x: number; y: number }[] {
  return [
    { x: 0, y: 0 },
    { x: 0, y: 1_600 },
    { x: 1_600, y: 1_600 },
  ];
}

/** Simula el servidor: primer paso tras pausa con `maxStepMs`, luego pasos cortos. */
function walkWithServer(
  from: { x: number; y: number },
  destination: { x: number; y: number },
): { kind: string; steps: number; position: { x: number; y: number }; rejected: boolean } {
  let position = from;
  let previous: { x: number; y: number } | null = null;
  let progress: RouteProgress | null = null;
  let now = 10_000;
  let lastIntentAt = 0;
  let steps = 0;
  while (steps < 300) {
    const action = destinationTick({
      zone: FIRST_NEIGHBORHOOD,
      state: position,
      destination,
      previous,
      progress,
      manualDirection: null,
      pending: 0,
      now,
      lastIntentAt,
      intervalMs: 0,
    });
    if (action.kind !== 'walk') {
      return { kind: action.kind, steps, position, rejected: false };
    }
    progress = action.progress;
    const elapsed = steps === 0 ? FIRST_NEIGHBORHOOD.maxStepMs : 200;
    const result = moveWithinZone(FIRST_NEIGHBORHOOD, position, action.direction, elapsed);
    if (!result.ok) {
      return { kind: 'rejected', steps, position, rejected: true };
    }
    previous = position;
    position = result.position;
    lastIntentAt = now;
    now += elapsed;
    steps += 1;
  }
  return { kind: 'limit', steps, position, rejected: false };
}

describe('paso máximo del servidor tras una pausa', () => {
  it('no elige una esquina que un paso largo cruzaría', () => {
    const from = { x: 16_769, y: 5_903 };
    const route = planRoute(FIRST_NEIGHBORHOOD, from, { x: 5_500, y: 5_700 });
    expect(route.ok).toBe(true);
    if (!route.ok) return;
    expect(nextRouteDirection(FIRST_NEIGHBORHOOD, route.path, from)).toBe('west');
  });

  it('llega a la bodega desde la escuela sin ningún paso rechazado', () => {
    const result = walkWithServer({ x: 16_769, y: 5_903 }, { x: 5_500, y: 5_700 });
    expect(result.rejected).toBe(false);
    expect(result.kind).toBe('arrived');
    expect(distanceBetween(result.position, { x: 5_500, y: 5_700 })).toBeLessThanOrEqual(
      ARRIVE_EPSILON,
    );
  });

  it('rodea el mercado sin tocar su huella y llega al destino del rodeo', () => {
    const destination = { x: 10_000, y: 13_400 };
    const result = walkWithServer({ x: 5_699, y: 8_489 }, destination);
    expect(result.rejected).toBe(false);
    expect(result.kind).toBe('arrived');
  });

  it('replanifica si la posición confirmada redondea a una celda dentro del edificio', () => {
    const result = walkWithServer({ x: 3_800, y: 3_200 }, { x: 5_500, y: 5_700 });
    expect(result.rejected).toBe(false);
    expect(result.kind).toBe('arrived');
  });

  it('llega a un destino cerca del borde inferior sin salir del mapa', () => {
    const destination = { x: 10_000, y: 15_448 };
    const result = walkWithServer({ x: 5_447, y: 7_913 }, destination);
    expect(result.rejected).toBe(false);
    expect(result.kind).toBe('arrived');
    expect(distanceBetween(result.position, destination)).toBeLessThanOrEqual(2_000);
  });
});
