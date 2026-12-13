/**
 * Planificación **visual** de una ruta por destino.
 *
 * El jugador puede tocar un punto caminable de la escena. El cliente no mueve
 * al personaje: calcula qué dirección cardinal conviene enviar como siguiente
 * intención y el servidor valida cada paso con `moveWithinZone`. La ruta es una
 * ayuda de presentación; la posición sigue siendo la confirmada por el
 * servidor y no se acepta ninguna coordenada impuesta por el cliente.
 *
 * Reglas (docs 16 §1, 47 §6.4 y 71):
 * - Tocar establece un destino, no una posición.
 * - La ruta usa `findPath` del dominio (cuadrícula ortogonal), el mismo
 *   planificador que ya usa la simulación de NPC. No hay un segundo motor.
 * - Cada intención es cardinal, como exige el contrato HTTP.
 * - Se descarta un destino dentro de un obstáculo o fuera del mapa.
 * - La llegada se detecta por distancia mínima o por haberse pasado del punto:
 *   el servidor puede avanzar más que la distancia restante en un solo paso.
 */
import {
  findPath,
  pathIsClear,
  type MovementDirection,
  type MovementZone,
  type PlayerPosition,
} from '@nemesis/domain';

/** Cuadrícula del planificador del dominio (miliunidades). */
export const ROUTE_GRID_STEP = 400;

/** Distancia a la que se da por alcanzado el destino (miliunidades). */
export const ARRIVE_EPSILON = 300;

/** Longitud máxima que se comprueba antes de enviar una intención. */
const PROBE_MAX = 900;

export type RouteFailure = 'out_of_bounds' | 'blocked' | 'not_synchronized';

export type RoutePlan =
  | { readonly ok: true; readonly path: readonly PlayerPosition[] }
  | { readonly ok: false; readonly reason: RouteFailure };

const VECTOR: Readonly<Record<MovementDirection, PlayerPosition>> = Object.freeze({
  north: Object.freeze({ x: 0, y: -1 }),
  south: Object.freeze({ x: 0, y: 1 }),
  east: Object.freeze({ x: 1, y: 0 }),
  west: Object.freeze({ x: -1, y: 0 }),
});

export function distanceBetween(from: PlayerPosition, to: PlayerPosition): number {
  return Math.hypot(from.x - to.x, from.y - to.y);
}

export function isInsideZone(zone: MovementZone, point: PlayerPosition): boolean {
  return point.x >= 0 && point.y >= 0 && point.x <= zone.width && point.y <= zone.height;
}

export function planRoute(
  zone: MovementZone,
  from: PlayerPosition | null,
  to: PlayerPosition,
): RoutePlan {
  if (from === null) {
    return { ok: false, reason: 'not_synchronized' };
  }
  if (!isInsideZone(zone, to) || !isInsideZone(zone, from)) {
    return { ok: false, reason: 'out_of_bounds' };
  }
  const path = findPath(zone, from, to, ROUTE_GRID_STEP);
  if (path === null) {
    return { ok: false, reason: 'blocked' };
  }
  return { ok: true, path };
}

function step(
  from: PlayerPosition,
  direction: MovementDirection,
  distance: number,
): PlayerPosition {
  const vector = VECTOR[direction];
  return { x: from.x + vector.x * distance, y: from.y + vector.y * distance };
}

/**
 * Siguiente dirección cardinal hacia el primer punto de la ruta que aún no
 * está al alcance. Prefiere el eje de mayor distancia y comprueba que el tramo
 * corto esté libre antes de proponerlo; si ese eje choca, prueba el otro.
 * Devuelve `null` si no queda ningún tramo pendiente (destino alcanzado) o si
 * ningún eje es transitable.
 */
export function nextRouteDirection(
  zone: MovementZone,
  path: readonly PlayerPosition[],
  from: PlayerPosition,
): MovementDirection | null {
  // Solo cuenta lo que queda por delante: se busca el punto de la ruta más
  // cercano a la posición confirmada y se avanza desde ahí. Si se mirase la
  // ruta desde el principio, el personaje volvería al punto de partida.
  let closest = 0;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < path.length; index += 1) {
    const distance = distanceBetween(from, path[index]!);
    if (distance < closestDistance) {
      closestDistance = distance;
      closest = index;
    }
  }
  let next: PlayerPosition | undefined;
  for (let index = closest; index < path.length; index += 1) {
    const point = path[index]!;
    if (distanceBetween(from, point) > ARRIVE_EPSILON) {
      next = point;
      break;
    }
  }
  if (next === undefined) {
    return null;
  }
  const dx = next.x - from.x;
  const dy = next.y - from.y;
  const horizontal: MovementDirection = dx >= 0 ? 'east' : 'west';
  const vertical: MovementDirection = dy >= 0 ? 'south' : 'north';
  const order: readonly MovementDirection[] =
    Math.abs(dx) >= Math.abs(dy) ? [horizontal, vertical] : [vertical, horizontal];

  for (const direction of order) {
    const remaining =
      direction === 'east' ? dx : direction === 'west' ? -dx : direction === 'south' ? dy : -dy;
    if (remaining <= 0) {
      continue;
    }
    const probe = Math.min(remaining, PROBE_MAX);
    const target = step(from, direction, probe);
    if (!isInsideZone(zone, target)) {
      continue;
    }
    if (pathIsClear(zone, from, target)) {
      return direction;
    }
  }
  return null;
}

/** Distancia de un punto al segmento `from → to`. */
export function distanceToSegment(
  point: PlayerPosition,
  from: PlayerPosition,
  to: PlayerPosition,
): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) {
    return distanceBetween(point, from);
  }
  const t = Math.max(
    0,
    Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared),
  );
  return distanceBetween(point, { x: from.x + dx * t, y: from.y + dy * t });
}

/**
 * `true` si el jugador ya está en el margen del destino o si el paso
 * confirmado lo cruzó.
 *
 * El servidor decide cuánto avanza cada intención, así que el último paso puede
 * rebasar el punto. Se comprueba el **segmento recorrido**, no que la distancia
 * aumente: una ruta que rodea un edificio se aleja del destino sin haber
 * llegado.
 */
export function hasArrived(
  from: PlayerPosition,
  to: PlayerPosition,
  previous: PlayerPosition | null,
): boolean {
  if (distanceBetween(from, to) <= ARRIVE_EPSILON) {
    return true;
  }
  if (previous === null) {
    return false;
  }
  return distanceToSegment(to, previous, from) <= ARRIVE_EPSILON;
}
