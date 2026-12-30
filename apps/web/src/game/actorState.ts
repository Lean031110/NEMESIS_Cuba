/**
 * Máquina de estados visual del actor sobre el atlas de ciudadanos.
 *
 * Columnas del atlas (16x24):
 * 0-1 idle-south, 2-5 walk-south, 6-9 walk-north, 10-13 walk-east,
 * 14-17 walk-west, 18-19 interact, 20 sit, 21-22 phone,
 * 23-24 idle-north, 25-26 idle-east, 27-28 idle-west.
 *
 * Todos los estados responden a acciones reales del juego:
 * - `idle` / `walk`: movimiento confirmado por el servidor o interior.
 * - `interact`: el jugador usa una puerta o un objeto interactivo.
 * - `sit`: siesta confirmada por el servidor (jugador) o actividad
 *   `Descansando`/`Comiendo` confirmada para un NPC.
 * - `phone`: el teléfono está abierto (la app tapa la escena; el estado se
 *   conserva para que el actor quede de pie con el teléfono al volver).
 *
 * Cada orientación tiene poses de reposo propias (dos frames de respiración
 * ligera) que no son el primer frame de caminar. En reposo se conserva la
 * orientación actual.
 */
import type { MovementDirection } from './movementClient';

export type ActorVisualState = 'idle' | 'walk' | 'interact' | 'sit' | 'phone';

/** Estados con frames propios y activación real en el juego. */
export const ACTOR_PREPARED_STATES = Object.freeze(['interact', 'sit', 'phone'] as const);

export const ACTOR_DIRECTION_BASE: Readonly<Record<MovementDirection, number>> = Object.freeze({
  south: 2,
  north: 6,
  east: 10,
  west: 14,
});

/** Primer frame de reposo por orientación; cada dirección tiene 2 frames propios. */
export const ACTOR_IDLE_COLUMNS: Readonly<Record<MovementDirection, number>> = Object.freeze({
  south: 0,
  north: 23,
  east: 25,
  west: 27,
});

export const ACTOR_IDLE_FRAMES: Readonly<Record<MovementDirection, readonly [number, number]>> =
  Object.freeze({
    south: Object.freeze([0, 1] as const),
    north: Object.freeze([23, 24] as const),
    east: Object.freeze([25, 26] as const),
    west: Object.freeze([27, 28] as const),
  });

/** Columnas de los estados de interacción, sentado y teléfono. */
export const ACTOR_STATE_FRAMES: Readonly<Record<'interact' | 'sit' | 'phone', readonly number[]>> =
  Object.freeze({
    interact: Object.freeze([18, 19]),
    sit: Object.freeze([20]),
    phone: Object.freeze([21, 22]),
  });

export const ACTOR_WALK_FRAMES_PER_DIRECTION = 4;
export const ACTOR_WALK_FRAME_MS = 120;
export const ACTOR_IDLE_FRAME_MS = 650;
export const ACTOR_STATE_FRAME_MS = 420;

export function actorVisualState(walking: boolean): ActorVisualState {
  return walking ? 'walk' : 'idle';
}

/** Acciones reales del juego que deciden el estado visual del actor. */
export interface ActorActivityInput {
  readonly walking: boolean;
  readonly resting?: boolean;
  readonly interacting?: boolean;
  readonly phone?: boolean;
}

/**
 * Estado visual derivado de acciones reales. Prioridad: sentarse (siesta o
 * descanso confirmado) > interactuar > caminar > teléfono > reposo.
 */
export function actorVisualStateFor({
  walking,
  resting = false,
  interacting = false,
  phone = false,
}: ActorActivityInput): ActorVisualState {
  if (resting) return 'sit';
  if (interacting) return 'interact';
  if (walking) return 'walk';
  if (phone) return 'phone';
  return 'idle';
}

/**
 * Actividad de un NPC confirmada por el servidor. Solo las actividades de
 * descanso o comida se representan sentado; el resto permanece en reposo.
 */
export function npcVisualState(activityLabel: string): ActorVisualState {
  return /^(Descansando|Comiendo)\b/i.test(activityLabel.trim()) ? 'sit' : 'idle';
}

function safeFacing(facing: MovementDirection): MovementDirection {
  return facing in ACTOR_IDLE_FRAMES ? facing : 'south';
}

/** Columna de reposo de la orientación actual; alterna 2 frames si `animate`. */
export function actorIdleColumn(facing: MovementDirection, time: number, animate = true): number {
  const frames = ACTOR_IDLE_FRAMES[safeFacing(facing)];
  if (!animate) return frames[0];
  const step = Math.floor(Math.max(0, time) / ACTOR_IDLE_FRAME_MS) % frames.length;
  return frames[step] ?? frames[0];
}

export interface ActorFrameInput {
  readonly state: ActorVisualState;
  readonly facing: MovementDirection;
  readonly time: number;
  readonly animate?: boolean;
}

/** Columna del atlas que corresponde al estado visual actual. */
export function actorFrameColumn({ state, facing, time, animate = true }: ActorFrameInput): number {
  const direction = safeFacing(facing);
  if (state === 'interact' || state === 'sit' || state === 'phone') {
    const frames = ACTOR_STATE_FRAMES[state];
    if (!animate || frames.length === 1) return frames[0] ?? 0;
    const step = Math.floor(Math.max(0, time) / ACTOR_STATE_FRAME_MS) % frames.length;
    return frames[step] ?? frames[0] ?? 0;
  }
  if (state === 'walk' && animate) {
    const step =
      Math.floor(Math.max(0, time) / ACTOR_WALK_FRAME_MS) % ACTOR_WALK_FRAMES_PER_DIRECTION;
    return ACTOR_DIRECTION_BASE[direction] + step;
  }
  return actorIdleColumn(direction, time, state === 'idle' && animate);
}
