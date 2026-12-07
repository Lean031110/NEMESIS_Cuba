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

/**
 * Comprueba la ruta completa, no solo el destino: un salto que atraviesa una
 * pared debe rechazarse aunque el punto final esté libre.
 */
export function pathIsClear(
  zone: MovementZone,
  from: PlayerPosition,
  to: PlayerPosition,
  steps = 32,
): boolean {
  const samples = Math.max(1, Math.min(steps, 512));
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
