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
 * - El progreso se mide sobre la **ruta planificada**, no sobre la distancia en
 *   línea recta: un rodeo válido se aleja del destino y no es un bloqueo.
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

/** Intenciones seguidas sin progreso antes de cortar un destino bloqueado. */
export const ROUTE_STALL_LIMIT = 3;

/** Mejora mínima, en unidades, que cuenta como avance real. */
export const ROUTE_PROGRESS_MIN = 1;

/**
 * Avance medido sobre la ruta planificada.
 *
 * `remaining` es lo que falta por recorrer **siguiendo la ruta**; baja aunque
 * el personaje se aleje del destino para rodear un edificio. `signature`
 * identifica la ruta para no confundir un plan nuevo con un atasco.
 */
export interface RouteProgress {
  readonly signature: string;
  readonly index: number;
  readonly remaining: number;
  readonly stalls: number;
}

export type RouteProgressOutcome = 'progress' | 'stalled' | 'blocked';

function routeSignature(path: readonly PlayerPosition[]): string {
  const first = path[0];
  const last = path[path.length - 1];
  if (first === undefined || last === undefined) {
    return 'empty';
  }
  return `${path.length}|${first.x},${first.y}|${last.x},${last.y}`;
}

/**
 * Punto de la ruta más cercano a la posición confirmada. En un empate gana el
 * índice mayor: en la esquina de dos tramos se avanza, nunca se retrocede.
 */
export function routeProgressIndex(path: readonly PlayerPosition[], from: PlayerPosition): number {
  let closest = 0;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < path.length; index += 1) {
    const distance = distanceBetween(from, path[index]!);
    if (distance <= closestDistance) {
      closestDistance = distance;
      closest = index;
    }
  }
  return closest;
}

/** Distancia que falta por recorrer siguiendo la ruta planificada. */
export function routeRemaining(path: readonly PlayerPosition[], from: PlayerPosition): number {
  if (path.length === 0) {
    return 0;
  }
  const index = routeProgressIndex(path, from);
  let remaining = distanceBetween(from, path[index]!);
  for (let cursor = index; cursor < path.length - 1; cursor += 1) {
    remaining += distanceBetween(path[cursor]!, path[cursor + 1]!);
  }
  return remaining;
}

/**
 * Actualiza el progreso y decide si el destino avanza, se estanca o se corta.
 *
 * - Un plan nuevo (o el primero) siempre cuenta como avance.
 * - Menos distancia restante que antes cuenta como avance, aunque el personaje
 *   esté más lejos del destino en línea recta.
 * - Repetir la misma distancia restante (paso rechazado o posición inmóvil)
 *   suma un estancamiento; al llegar al límite el destino queda bloqueado.
 */
export function trackRouteProgress(
  previous: RouteProgress | null,
  path: readonly PlayerPosition[],
  from: PlayerPosition,
): { readonly progress: RouteProgress; readonly outcome: RouteProgressOutcome } {
  const signature = routeSignature(path);
  const index = routeProgressIndex(path, from);
  const remaining = routeRemaining(path, from);
  if (previous === null || previous.signature !== signature) {
    return { progress: { signature, index, remaining, stalls: 0 }, outcome: 'progress' };
  }
  if (remaining < previous.remaining - ROUTE_PROGRESS_MIN) {
    return { progress: { signature, index, remaining, stalls: 0 }, outcome: 'progress' };
  }
  const stalls = previous.stalls + 1;
  return {
    progress: { signature, index, remaining, stalls },
    outcome: stalls >= ROUTE_STALL_LIMIT ? 'blocked' : 'stalled',
  };
}

/** Entradas del planificador de un destino ya fijado por el jugador. */
export interface DestinationTickInput {
  readonly zone: MovementZone;
  readonly state: PlayerPosition | null;
  readonly destination: PlayerPosition;
  /** Posición confirmada anterior, para detectar un paso que cruza el destino. */
  readonly previous: PlayerPosition | null;
  readonly progress: RouteProgress | null;
  /** Control direccional pulsado: cancela el destino automático. */
  readonly manualDirection: MovementDirection | null;
  readonly pending: number;
  readonly now: number;
  readonly lastIntentAt: number;
  readonly intervalMs?: number;
}

/** Decisión de un instante del recorrido por destino. */
export type DestinationAction =
  | { readonly kind: 'cancelled'; readonly point: PlayerPosition }
  | { readonly kind: 'wait' }
  | { readonly kind: 'not_synchronized'; readonly point: PlayerPosition }
  | { readonly kind: 'arrived'; readonly point: PlayerPosition }
  | { readonly kind: 'unreachable'; readonly point: PlayerPosition }
  | {
      readonly kind: 'walk';
      readonly point: PlayerPosition;
      readonly direction: MovementDirection;
      readonly route: readonly PlayerPosition[];
      readonly progress: RouteProgress;
    };

/**
 * Un instante del recorrido. Es la única lógica de avance, llegada, atasco y
 * cancelación: la escena solo aplica el resultado y envía la intención.
 */
export function destinationTick(input: DestinationTickInput): DestinationAction {
  const { destination, state } = input;
  if (input.manualDirection !== null) {
    return { kind: 'cancelled', point: destination };
  }
  if (state === null) {
    return { kind: 'not_synchronized', point: destination };
  }
  if (hasArrived(state, destination, input.previous)) {
    return { kind: 'arrived', point: destination };
  }
  if (input.pending > 0 || input.now - input.lastIntentAt < (input.intervalMs ?? 0)) {
    return { kind: 'wait' };
  }
  const plan = planRoute(input.zone, state, destination);
  if (!plan.ok) {
    return {
      kind: plan.reason === 'not_synchronized' ? 'not_synchronized' : 'unreachable',
      point: destination,
    };
  }
  const tracked = trackRouteProgress(input.progress, plan.path, state);
  if (tracked.outcome === 'blocked') {
    return { kind: 'unreachable', point: destination };
  }
  const direction = nextRouteDirection(input.zone, plan.path, state);
  if (direction === null) {
    return { kind: 'arrived', point: destination };
  }
  return {
    kind: 'walk',
    point: destination,
    direction,
    route: plan.path,
    progress: tracked.progress,
  };
}
