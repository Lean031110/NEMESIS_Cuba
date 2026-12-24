/**
 * Máquina de estados visual del actor sobre el atlas de ciudadanos.
 *
 * Columnas del atlas (16x24):
 * 0-1 idle-south, 2-5 walk-south, 6-9 walk-north, 10-13 walk-east,
 * 14-17 walk-west, 18-19 interact, 20 sit, 21-22 phone,
 * 23-24 idle-north, 25-26 idle-east, 27-28 idle-west.
 *
 * Solo `idle` y `walk` responden a estados reales del juego (movimiento
 * confirmado por el servidor). `interact`, `sit` y `phone` tienen frames en el
 * atlas, pero el juego todavía no publica esos estados de actor: quedan
 * preparados y no se activan artificialmente.
 *
 * Cada orientación tiene poses de reposo propias (dos frames de respiración
 * ligera) que no son el primer frame de caminar. En reposo se conserva la
 * orientación actual.
 */
import type { MovementDirection } from './movementClient';

export type ActorVisualState = 'idle' | 'walk';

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

export const ACTOR_WALK_FRAMES_PER_DIRECTION = 4;
export const ACTOR_WALK_FRAME_MS = 120;
export const ACTOR_IDLE_FRAME_MS = 650;

export function actorVisualState(walking: boolean): ActorVisualState {
  return walking ? 'walk' : 'idle';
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
  if (state === 'walk' && animate) {
    const step =
      Math.floor(Math.max(0, time) / ACTOR_WALK_FRAME_MS) % ACTOR_WALK_FRAMES_PER_DIRECTION;
    return ACTOR_DIRECTION_BASE[direction] + step;
  }
  return actorIdleColumn(direction, time, state === 'idle' && animate);
}
