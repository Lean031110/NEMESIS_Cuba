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

/**
 * Avance máximo que el servidor puede aplicar en una intención: tras una
 * pausa, `moveWithinZone` usa hasta `maxStepMs`. Una dirección solo es segura
 * si ese tramo completo queda dentro del mapa y libre de edificios; así una
 * esquina no se cruza por un paso largo después de estar quieto.
 */
export function maxStepDistance(zone: MovementZone): number {
  return Math.max(0, Math.floor((zone.speedPerSecond * zone.maxStepMs) / 1_000));
}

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
  // La escena convierte pantalla → mundo con una división, así que el punto
  // puede llegar con decimales. El contrato y el servidor usan enteros.
  const origin = { x: Math.round(from.x), y: Math.round(from.y) };
  const destination = { x: Math.round(to.x), y: Math.round(to.y) };
  if (!isInsideZone(zone, destination) || !isInsideZone(zone, origin)) {
    return { ok: false, reason: 'out_of_bounds' };
  }
  from = origin;
  to = destination;
  let path = findPath(zone, from, to, ROUTE_GRID_STEP);
  if (path === null) {
    // La posición confirmada puede estar libre pero redondear a una celda
    // dentro de un edificio. Se prueba la celda libre más cercana como inicio
    // de la ruta de cuadrícula y se conserva la posición real como origen.
    for (const candidate of nearbyFreeGridPoints(zone, from)) {
      const snapped = findPath(zone, candidate, to, ROUTE_GRID_STEP);
      if (snapped === null || snapped.length < 2) continue;
      if (!pathIsClear(zone, from, snapped[1]!)) continue;
      path = [from, ...snapped.slice(1)];
      break;
    }
  }
  if (path === null) {
    return { ok: false, reason: 'blocked' };
  }
  return { ok: true, path };
}

/** Celdas de cuadrícula libres alrededor de un punto, de la más cercana a la más lejana. */
function nearbyFreeGridPoints(
  zone: MovementZone,
  point: PlayerPosition,
): readonly PlayerPosition[] {
  const step = ROUTE_GRID_STEP;
  const baseX = Math.round(point.x / step);
  const baseY = Math.round(point.y / step);
  const candidates: { point: PlayerPosition; distance: number }[] = [];
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const candidate = { x: (baseX + dx) * step, y: (baseY + dy) * step };
      if (!isInsideZone(zone, candidate)) continue;
      if (!pathIsClear(zone, candidate, candidate)) continue;
      candidates.push({ point: candidate, distance: distanceBetween(point, candidate) });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  return candidates.map((entry) => entry.point);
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
  stepLimit?: number,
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
  const safeDistance = Math.max(0, Math.floor(stepLimit ?? maxStepDistance(zone)));

  /** `true` si el tramo máximo del servidor cabe en el mapa sin obstáculos. */
  const safeRay = (direction: MovementDirection): boolean => {
    if (safeDistance === 0) return true;
    const target = step(from, direction, safeDistance);
    return isInsideZone(zone, target) && pathIsClear(zone, from, target);
  };
  const referenceStep = safeDistance === 0 ? 0 : Math.min(safeDistance, 600);
  const baseRemaining = routeRemaining(path, from);
  const gain = (direction: MovementDirection): number =>
    baseRemaining - routeRemaining(path, step(from, direction, referenceStep));
  const candidates = (['north', 'south', 'east', 'west'] as const).filter((direction) =>
    safeRay(direction),
  );
  if (candidates.length === 0) {
    return null;
  }
  // Tramo final: con menos de dos pasos de ruta por delante, la forma de la
  // polilínea ya no decide. Se elige la dirección segura que más acerca al
  // destino; sin esto, un paso largo puede oscilar alrededor del último
  // vértice sin entrar nunca en el margen de llegada.
  if (baseRemaining <= 2 * Math.max(referenceStep, 1)) {
    const target = path[path.length - 1]!;
    let closestDirection = candidates[0]!;
    let closestDistance = Number.POSITIVE_INFINITY;
    for (const direction of candidates) {
      const distance = distanceBetween(step(from, direction, referenceStep), target);
      if (distance < closestDistance - 0.5) {
        closestDirection = direction;
        closestDistance = distance;
      }
    }
    return closestDirection;
  }
  // Primero la dirección segura que más avanza sobre la ruta planificada.
  let best = candidates[0]!;
  let bestGain = gain(best);
  for (const direction of candidates.slice(1)) {
    const candidateGain = gain(direction);
    if (candidateGain > bestGain + 1) {
      best = direction;
      bestGain = candidateGain;
    }
  }
  if (bestGain > 1) {
    return best;
  }
  // Si el avance inmediato no se nota (un rodeo empieza alejándose), sigue
  // el orden de la ruta planificada entre las direcciones seguras.
  for (const direction of order) {
    if (candidates.includes(direction)) {
      const remaining =
        direction === 'east' ? dx : direction === 'west' ? -dx : direction === 'south' ? dy : -dy;
      if (remaining > 0) return direction;
    }
  }
  return best;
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
  /** Identidad estable del destino; no cambia al recalcular la ruta. */
  readonly identity: string;
  readonly signature: string;
  readonly index: number;
  readonly remaining: number;
  readonly stalls: number;
  readonly bestRemaining: number;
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
/**
 * Proyección de la posición confirmada sobre la polilínea de la ruta. Devuelve
 * el tramo, la distancia recorrida sobre la ruta y lo que falta hasta el final.
 * Medir sobre el segmento (y no solo sobre vértices) evita que un paso corto
 * parezca retroceso cuando los vértices están lejos.
 */
export function routeProjection(
  path: readonly PlayerPosition[],
  from: PlayerPosition,
): { readonly index: number; readonly remaining: number } {
  if (path.length === 0) return { index: 0, remaining: 0 };
  if (path.length === 1) {
    return { index: 0, remaining: distanceBetween(from, path[0]!) };
  }
  let total = 0;
  for (let index = 0; index < path.length - 1; index += 1) {
    total += distanceBetween(path[index]!, path[index + 1]!);
  }
  let bestIndex = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestRemaining = total;
  let before = 0;
  for (let index = 0; index < path.length - 1; index += 1) {
    const a = path[index]!;
    const b = path[index + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const segmentLength = Math.sqrt(lengthSquared);
    const t =
      lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, ((from.x - a.x) * dx + (from.y - a.y) * dy) / lengthSquared));
    const projection = { x: a.x + dx * t, y: a.y + dy * t };
    const distance = distanceBetween(from, projection);
    if (distance <= bestDistance) {
      bestDistance = distance;
      bestIndex = index;
      bestRemaining = total - (before + segmentLength * t) + distance;
    }
    before += segmentLength;
  }
  return { index: bestIndex, remaining: Math.max(0, bestRemaining) };
}

export function routeProgressIndex(path: readonly PlayerPosition[], from: PlayerPosition): number {
  return routeProjection(path, from).index;
}

/** Distancia que falta por recorrer siguiendo la ruta planificada. */
export function routeRemaining(path: readonly PlayerPosition[], from: PlayerPosition): number {
  return routeProjection(path, from).remaining;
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
  identity?: string,
): { readonly progress: RouteProgress; readonly outcome: RouteProgressOutcome } {
  const signature = routeSignature(path);
  const index = routeProgressIndex(path, from);
  const remaining = routeRemaining(path, from);
  const last = path[path.length - 1];
  const routeIdentity = identity ?? (last === undefined ? 'empty' : `${last.x},${last.y}`);
  if (previous === null || previous.identity !== routeIdentity) {
    return {
      progress: {
        identity: routeIdentity,
        signature,
        index,
        remaining,
        stalls: 0,
        bestRemaining: remaining,
      },
      outcome: 'progress',
    };
  }
  // Avance real: mejora el mejor resto visto, aunque la ruta se haya
  // recalculado desde la nueva posición (la firma cambie no importa).
  if (remaining < previous.bestRemaining - ROUTE_PROGRESS_MIN) {
    return {
      progress: {
        identity: routeIdentity,
        signature,
        index,
        remaining,
        stalls: 0,
        bestRemaining: remaining,
      },
      outcome: 'progress',
    };
  }
  const stalls = previous.stalls + 1;
  const routeChanged = signature !== previous.signature;
  return {
    progress: {
      identity: routeIdentity,
      signature,
      index,
      remaining,
      stalls,
      // Un replan legítimo (obstáculo) fija una referencia nueva; si la ruta
      // es la misma, se conserva el mejor resto para detectar oscilaciones.
      bestRemaining: routeChanged ? remaining : previous.bestRemaining,
    },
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
  // El reloj del navegador no decide cuánto puede avanzar el servidor: la
  // previsualización usa el paso continuo nominal (200 ms), sin mirar
  // `now - lastIntentAt`. El servidor valida cada paso y, en NC-103, calcula y
  // avanza la ruta autoritativa.
  const stepLimit = Math.min(maxStepDistance(input.zone), 600);
  const direction = nextRouteDirection(input.zone, plan.path, state, stepLimit);
  if (direction === null) {
    return { kind: 'unreachable', point: destination };
  }
  return {
    kind: 'walk',
    point: destination,
    direction,
    route: plan.path,
    progress: tracked.progress,
  };
}
