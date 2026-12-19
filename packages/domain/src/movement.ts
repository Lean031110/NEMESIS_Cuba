/**
 * Reglas puras de movimiento de jugador (P2).
 *
 * El servidor es la única autoridad: recibe una **intención** (dirección y
 * secuencia), no una posición. La distancia permitida se calcula con el tiempo
 * del servidor, la velocidad configurada y el estado persistido.
 *
 * Sin dependencias de red, motor gráfico ni framework: se puede probar sin
 * navegador ni base de datos.
 *
 * ## Configuración TEST_ONLY
 *
 * El registro de parámetros (doc 44) no tiene velocidades, geometría de mapa ni
 * coordenadas aprobadas: `GEO-001` está PENDING_SOURCE_VALIDATION y no existe
 * una zona productiva. `TEST_ZONE` es una zona sintética aislada para el
 * vertical slice, **no** un mapa de Cuba ni un valor de producción. Cualquier
 * valor numérico de este archivo debe sustituirse por el parámetro aprobado
 * antes de habilitar movimiento en producción.
 */

export type MovementDirection = 'north' | 'south' | 'east' | 'west';

export const MOVEMENT_DIRECTIONS: readonly MovementDirection[] = ['north', 'south', 'east', 'west'];

export interface ZoneRect {
  /** Esquina superior izquierda, en miliunidades. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /**
   * Id visual estable del obstáculo, cuando la zona tiene una escena dibujada.
   * No participa en las colisiones: sirve para asociar el edificio del dominio
   * con su descripción de escena por id, no por posición ni por orden.
   */
  readonly visualId?: string;
}

export interface MovementZone {
  readonly id: string;
  readonly testOnly: boolean;
  /** Ancho y alto transitables, en miliunidades (1 unidad = 1000). */
  readonly width: number;
  readonly height: number;
  readonly spawn: { readonly x: number; readonly y: number };
  readonly obstacles: readonly ZoneRect[];
  /** Velocidad máxima autorizada, en miliunidades por segundo. */
  readonly speedPerSecond: number;
  /**
   * Ventana máxima de tiempo que una sola intención puede justificar. Evita
   * que una petición con el reloj del cliente «acumule» minutos de movimiento.
   */
  readonly maxStepMs: number;
}

/** Zona sintética de prueba. No representa ninguna ciudad real. */
export const TEST_ZONE: MovementZone = Object.freeze({
  id: 'test-zone-01',
  testOnly: true,
  width: 24_000,
  height: 16_000,
  spawn: Object.freeze({ x: 2_000, y: 2_000 }),
  obstacles: Object.freeze([
    Object.freeze({ x: 8_000, y: 4_000, width: 4_000, height: 2_000 }),
    Object.freeze({ x: 16_000, y: 9_000, width: 3_000, height: 4_000 }),
  ]),
  speedPerSecond: 3_000,
  maxStepMs: 1_000,
});

export interface PlayerPosition {
  readonly x: number;
  readonly y: number;
}

export type MoveRejectionReason = 'out_of_bounds' | 'blocked' | 'invalid_elapsed';

export type MoveResult =
  | {
      readonly ok: true;
      readonly position: PlayerPosition;
      readonly distance: number;
      readonly elapsedMs: number;
    }
  | {
      readonly ok: false;
      readonly reason: MoveRejectionReason;
    };

const VECTORS: Readonly<Record<MovementDirection, PlayerPosition>> = Object.freeze({
  north: Object.freeze({ x: 0, y: -1 }),
  south: Object.freeze({ x: 0, y: 1 }),
  east: Object.freeze({ x: 1, y: 0 }),
  west: Object.freeze({ x: -1, y: 0 }),
});

function isSafeInt(value: number): boolean {
  return Number.isSafeInteger(value);
}

export function isMovementDirection(value: unknown): value is MovementDirection {
  return typeof value === 'string' && (MOVEMENT_DIRECTIONS as readonly string[]).includes(value);
}

function blocked(zone: MovementZone, point: PlayerPosition): boolean {
  return zone.obstacles.some(
    (rect) =>
      point.x >= rect.x &&
      point.x < rect.x + rect.width &&
      point.y >= rect.y &&
      point.y < rect.y + rect.height,
  );
}

/** Lado menor de los obstáculos; define el paso de muestreo mínimo seguro. */
function thinnestObstacleSide(zone: MovementZone): number | null {
  let smallest: number | null = null;
  for (const rect of zone.obstacles) {
    const side = Math.min(Math.abs(rect.width), Math.abs(rect.height));
    if (side > 0 && (smallest === null || side < smallest)) {
      smallest = side;
    }
  }
  return smallest;
}

const MAX_PATH_SAMPLES = 4_096;

/**
 * Comprueba la ruta completa, no solo el destino: un salto que atraviesa una
 * pared debe rechazarse aunque el punto final esté libre.
 *
 * El número de muestras se deriva de la longitud del segmento y del **lado
 * menor** de los obstáculos, de modo que el muestreo nunca sea más grueso que
 * la mitad del obstáculo más fino. Con un número fijo de muestras, reducir las
 * dimensiones de una zona permitía atravesar una pared sin detectarla.
 */
export function pathIsClear(
  zone: MovementZone,
  from: PlayerPosition,
  to: PlayerPosition,
  steps?: number,
): boolean {
  const length = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  const thinnest = thinnestObstacleSide(zone);
  const adaptiveStep =
    thinnest === null
      ? Math.max(1, Math.floor(length / 32))
      : Math.max(1, Math.floor(thinnest / 2));
  const needed = length === 0 ? 1 : Math.ceil(length / adaptiveStep);
  if (steps === undefined && needed > MAX_PATH_SAMPLES) {
    // Un segmento que exigiría más muestras de las permitidas se rechaza por
    // precaución: es preferible negar el paso a atravesar un obstáculo.
    return false;
  }
  const requested = steps ?? needed;
  const samples = Math.max(1, Math.min(requested, MAX_PATH_SAMPLES));
  for (let index = 1; index <= samples; index += 1) {
    const t = index / samples;
    const point = {
      x: Math.round(from.x + (to.x - from.x) * t),
      y: Math.round(from.y + (to.y - from.y) * t),
    };
    if (blocked(zone, point)) {
      return false;
    }
  }
  return true;
}

/**
 * Calcula el movimiento autorizado.
 *
 * `elapsedMs` debe venir del reloj del servidor menos el instante persistido.
 * Se recorta a `[0, maxStepMs]`: valores negativos no retroceden el mundo y un
 * salto temporal grande no concede velocidad extra.
 */
export function moveWithinZone(
  zone: MovementZone,
  from: PlayerPosition,
  direction: MovementDirection,
  elapsedMs: number,
): MoveResult {
  if (!isSafeInt(from.x) || !isSafeInt(from.y)) {
    return { ok: false, reason: 'invalid_elapsed' };
  }
  if (!Number.isFinite(elapsedMs)) {
    return { ok: false, reason: 'invalid_elapsed' };
  }

  const boundedElapsed = Math.max(0, Math.min(zone.maxStepMs, Math.floor(elapsedMs)));
  const distance = Math.floor((zone.speedPerSecond * boundedElapsed) / 1_000);
  const vector = VECTORS[direction];
  const target = {
    x: from.x + vector.x * distance,
    y: from.y + vector.y * distance,
  };

  if (target.x < 0 || target.y < 0 || target.x > zone.width || target.y > zone.height) {
    return { ok: false, reason: 'out_of_bounds' };
  }

  if (distance > 0 && !pathIsClear(zone, from, target)) {
    return { ok: false, reason: 'blocked' };
  }

  return { ok: true, position: target, distance, elapsedMs: boundedElapsed };
}

/**
 * Ruta ortogonal por una cuadrícula de 400 miliunidades. Devuelve waypoints
 * transitables o `null` si no existe ruta. La simulación NPC la usa para no
 * atravesar edificios; el jugador sigue usando movimiento autoritativo por
 * intención.
 */
/** Longitud acumulada de una ruta poligonal, en miliunidades. */
export function routeLength(path: readonly PlayerPosition[]): number {
  let total = 0;
  for (let index = 0; index < path.length - 1; index += 1) {
    const from = path[index]!;
    const to = path[index + 1]!;
    total += Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
  }
  return total;
}

export interface RoutePosition {
  readonly position: PlayerPosition;
  readonly facing: MovementDirection;
  readonly travelled: number;
  readonly remaining: number;
  readonly arrived: boolean;
}

/**
 * Posición determinista a una distancia recorrida sobre una ruta canónica.
 * La distancia se recorta a `[0, longitud]`; nunca usa reloj ni azar.
 */
export function positionAlongRoute(
  path: readonly PlayerPosition[],
  distance: number,
): RoutePosition {
  if (path.length === 0) {
    return {
      position: { x: 0, y: 0 },
      facing: 'south',
      travelled: 0,
      remaining: 0,
      arrived: true,
    };
  }
  const total = routeLength(path);
  const travelled = Math.max(0, Math.min(total, Math.floor(distance)));
  if (path.length === 1 || total === 0) {
    return {
      position: path[0]!,
      facing: 'south',
      travelled,
      remaining: Math.max(0, total - travelled),
      arrived: true,
    };
  }
  let remainingDistance = travelled;
  for (let index = 0; index < path.length - 1; index += 1) {
    const from = path[index]!;
    const to = path[index + 1]!;
    const segment = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
    if (segment === 0) continue;
    const facing: MovementDirection =
      Math.abs(to.x - from.x) >= Math.abs(to.y - from.y)
        ? to.x >= from.x
          ? 'east'
          : 'west'
        : to.y >= from.y
          ? 'south'
          : 'north';
    if (remainingDistance <= segment) {
      const ratio = remainingDistance / segment;
      return {
        position: {
          x: Math.round(from.x + (to.x - from.x) * ratio),
          y: Math.round(from.y + (to.y - from.y) * ratio),
        },
        facing,
        travelled,
        remaining: total - travelled,
        arrived: travelled >= total,
      };
    }
    remainingDistance -= segment;
  }
  return {
    position: path[path.length - 1]!,
    facing: 'south',
    travelled: total,
    remaining: 0,
    arrived: true,
  };
}

interface Cell {
  readonly x: number;
  readonly y: number;
}

function insideZone(zone: MovementZone, point: PlayerPosition): boolean {
  return point.x >= 0 && point.y >= 0 && point.x <= zone.width && point.y <= zone.height;
}

function samePoint(a: PlayerPosition, b: PlayerPosition): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * Une dos puntos con un tramo recto o con una «L» ortogonal cuyos dos tramos
 * están libres. Nunca devuelve una diagonal: el servidor interpola sobre la
 * polilínea, y una diagonal entre la posición real y la celda de la cuadrícula
 * puede recortar la esquina de un edificio.
 */
function bridge(
  zone: MovementZone,
  from: PlayerPosition,
  to: PlayerPosition,
): readonly PlayerPosition[] | null {
  if (samePoint(from, to)) return [from];
  if (from.x === to.x || from.y === to.y) {
    return pathIsClear(zone, from, to) ? [from, to] : null;
  }
  for (const corner of [
    { x: to.x, y: from.y },
    { x: from.x, y: to.y },
  ]) {
    if (!insideZone(zone, corner)) continue;
    if (pathIsClear(zone, from, corner) && pathIsClear(zone, corner, to)) {
      return [from, corner, to];
    }
  }
  return null;
}

function dedupePath(points: readonly PlayerPosition[]): PlayerPosition[] {
  const result: PlayerPosition[] = [];
  for (const point of points) {
    const last = result[result.length - 1];
    if (last === undefined || !samePoint(last, point)) result.push(point);
  }
  return result;
}

function segmentsAreClear(zone: MovementZone, path: readonly PlayerPosition[]): boolean {
  for (let index = 0; index < path.length - 1; index += 1) {
    if (!pathIsClear(zone, path[index]!, path[index + 1]!)) return false;
  }
  return true;
}

/**
 * Ruta ortogonal entre dos puntos con una cuadrícula de `step` miliunidades.
 *
 * Garantías que el servidor necesita para avanzar al jugador sobre la ruta:
 * - Todos los tramos son horizontales o verticales, de modo que `routeLength`
 *   y `positionAlongRoute` miden la misma distancia que se recorre.
 * - Todos los tramos, incluidos los que unen la posición real con la
 *   cuadrícula, pasan `pathIsClear`; un destino inalcanzable devuelve `null`
 *   en vez de una ruta que cruce una pared o el borde.
 * - La ruta empieza en `from` y termina en `to`.
 */
export function findPath(
  zone: MovementZone,
  startPoint: PlayerPosition,
  endPoint: PlayerPosition,
  step = 400,
): readonly PlayerPosition[] | null {
  let from = startPoint;
  let to = endPoint;
  if (!Number.isSafeInteger(step) || step <= 0) return null;
  // El contrato usa miliunidades enteras, pero un cliente puede calcular la
  // posición con una división (por ejemplo, pantalla → mundo). Se redondea en
  // vez de rechazar: un destino válido no debe fallar por una décima.
  if (
    !Number.isFinite(from.x) ||
    !Number.isFinite(from.y) ||
    !Number.isFinite(to.x) ||
    !Number.isFinite(to.y)
  ) {
    return null;
  }
  from = { x: Math.round(from.x), y: Math.round(from.y) };
  to = { x: Math.round(to.x), y: Math.round(to.y) };
  if (!insideZone(zone, from) || !insideZone(zone, to)) return null;
  // Un extremo dentro de un edificio no tiene ruta: el servidor no puede
  // colocar al jugador ahí, ni siquiera cuando origen y destino coinciden.
  if (blocked(zone, from) || blocked(zone, to)) return null;
  if (samePoint(from, to)) return [from, to];
  // Un trayecto corto y libre no necesita cuadrícula: evita una «L» de ida y
  // vuelta cuando los dos puntos caen en la misma celda. En trayectos largos se
  // mantiene la ruta de cuadrícula, que ya consume el cliente paso a paso.
  const direct = bridge(zone, from, to);
  if (direct !== null && routeLength(direct) <= 2 * step) return direct;
  const cols = Math.floor(zone.width / step) + 1;
  const rows = Math.floor(zone.height / step) + 1;
  const key = (x: number, y: number): string => `${x},${y}`;
  const walkable = (x: number, y: number): boolean =>
    x >= 0 &&
    y >= 0 &&
    x <= cols - 1 &&
    y <= rows - 1 &&
    !blocked(zone, { x: x * step, y: y * step });
  const pointOf = (x: number, y: number): PlayerPosition => ({ x: x * step, y: y * step });
  const start = { x: Math.round(from.x / step), y: Math.round(from.y / step) };
  const goal = { x: Math.round(to.x / step), y: Math.round(to.y / step) };

  /** Celdas libres alrededor de una base, de la más cercana al punto real. */
  const cellsAround = (base: { x: number; y: number }, target: PlayerPosition): Cell[] => {
    const found: { cell: Cell; distance: number }[] = [];
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const cell = { x: base.x + dx, y: base.y + dy };
        if (!walkable(cell.x, cell.y)) continue;
        const point = pointOf(cell.x, cell.y);
        found.push({ cell, distance: Math.hypot(point.x - target.x, point.y - target.y) });
      }
    }
    found.sort((a, b) => a.distance - b.distance || a.cell.y - b.cell.y || a.cell.x - b.cell.x);
    return found.map((entry) => entry.cell);
  };

  // El redondeo de un punto libre puede caer dentro de un edificio. Se aceptan
  // las celdas vecinas cuyo tramo de unión con la posición real esté libre: así
  // un destino junto a una esquina no se rechaza como bloqueado.
  // La celda principal se conserva cuando sirve: mantiene la ruta histórica de
  // la cuadrícula. Solo si está bloqueada o su unión no está libre se prueban
  // las vecinas.
  const usableOrigin = (cell: Cell): boolean =>
    walkable(cell.x, cell.y) && bridge(zone, from, pointOf(cell.x, cell.y)) !== null;
  const usableGoal = (cell: Cell): boolean =>
    walkable(cell.x, cell.y) && bridge(zone, pointOf(cell.x, cell.y), to) !== null;
  const origins = usableOrigin(start)
    ? [start]
    : cellsAround(start, from).filter(usableOrigin);
  const goals = usableGoal(goal) ? [goal] : cellsAround(goal, to).filter(usableGoal);
  if (origins.length === 0 || goals.length === 0) return null;
  const goalKeys = new Set(goals.map((cell) => key(cell.x, cell.y)));
  const heuristic = (x: number, y: number): number =>
    Math.min(...goals.map((cell) => Math.abs(cell.x - x) + Math.abs(cell.y - y)));

  const gridPath = (origin: Cell): PlayerPosition[] | null => {
    const open: { x: number; y: number; g: number; f: number }[] = [
      { ...origin, g: 0, f: heuristic(origin.x, origin.y) },
    ];
    const best = new Map<string, number>([[key(origin.x, origin.y), 0]]);
    const parent = new Map<string, string>();
    const closed = new Set<string>();
    while (open.length > 0) {
      open.sort((a, b) => a.f - b.f || a.y - b.y || a.x - b.x);
      const current = open.shift();
      if (current === undefined) break;
      const currentKey = key(current.x, current.y);
      if (closed.has(currentKey)) continue;
      closed.add(currentKey);
      if (goalKeys.has(currentKey)) {
        const path: PlayerPosition[] = [];
        let cursor: string | undefined = currentKey;
        while (cursor !== undefined) {
          const [x, y] = cursor.split(',').map(Number);
          path.push(pointOf(x ?? 0, y ?? 0));
          cursor = parent.get(cursor);
        }
        path.reverse();
        return path;
      }
      const neighbours = [
        { x: current.x + 1, y: current.y },
        { x: current.x - 1, y: current.y },
        { x: current.x, y: current.y + 1 },
        { x: current.x, y: current.y - 1 },
      ];
      for (const neighbour of neighbours) {
        if (!walkable(neighbour.x, neighbour.y)) continue;
        // Un obstáculo más fino que la cuadrícula puede cruzar el tramo entre
        // dos celdas libres: se comprueba cada arista, no solo sus extremos.
        if (
          !pathIsClear(zone, pointOf(current.x, current.y), pointOf(neighbour.x, neighbour.y))
        ) {
          continue;
        }
        const neighbourKey = key(neighbour.x, neighbour.y);
        const g = current.g + 1;
        if (g >= (best.get(neighbourKey) ?? Number.POSITIVE_INFINITY)) continue;
        best.set(neighbourKey, g);
        parent.set(neighbourKey, currentKey);
        open.push({ ...neighbour, g, f: g + heuristic(neighbour.x, neighbour.y) });
      }
    }
    return null;
  };

  for (const origin of origins) {
    const core = gridPath(origin);
    if (core === null || core.length === 0) continue;
    const head = bridge(zone, from, core[0]!);
    if (head === null) continue;
    const tail = bridge(zone, core[core.length - 1]!, to);
    if (tail === null) continue;
    const path = dedupePath([...head, ...core.slice(1), ...tail.slice(1)]);
    if (path.length === 0 || !segmentsAreClear(zone, path)) continue;
    if (!samePoint(path[0]!, from) || !samePoint(path[path.length - 1]!, to)) continue;
    return path;
  }
  return null;
}
