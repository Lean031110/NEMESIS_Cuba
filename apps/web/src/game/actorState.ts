/**
 * Máquina de estados visual del actor sobre el atlas de ciudadanos.
 *
 * Columnas del atlas (16x24): 0-1 idle frontal, 2-5 walk-south, 6-9 walk-north,
 * 10-13 walk-east, 14-17 walk-west, 18-19 interact, 20 sit, 21-22 phone.
 *
 * Solo `idle` y `walk` responden a estados reales del juego (movimiento
 * confirmado por el servidor). `interact`, `sit` y `phone` tienen frames en el
 * atlas, pero el juego todavía no publica esos estados de actor: quedan
 * preparados y no se activan artificialmente.
 *
 * En reposo se conserva la orientación: cada dirección usa una columna estable
 * de su propia orientación y el frame no alterna con el tiempo.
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

/** Columna estable de reposo por orientación (misma dirección que el caminar). */
export const ACTOR_IDLE_COLUMNS: Readonly<Record<MovementDirection, number>> = Object.freeze({
  south: 0,
  north: 6,
  east: 10,
  west: 14,
});

export const ACTOR_WALK_FRAMES_PER_DIRECTION = 4;
export const ACTOR_WALK_FRAME_MS = 120;

export function actorVisualState(walking: boolean): ActorVisualState {
  return walking ? 'walk' : 'idle';
}

export interface ActorFrameInput {
  readonly state: ActorVisualState;
  readonly facing: MovementDirection;
  readonly time: number;
  readonly animate?: boolean;
}

/** Columna del atlas que corresponde al estado visual actual. */
export function actorFrameColumn({ state, facing, time, animate = true }: ActorFrameInput): number {
  const safeFacing: MovementDirection = facing in ACTOR_IDLE_COLUMNS ? facing : 'south';
  if (state === 'walk' && animate) {
    const step =
      Math.floor(Math.max(0, time) / ACTOR_WALK_FRAME_MS) % ACTOR_WALK_FRAMES_PER_DIRECTION;
    return ACTOR_DIRECTION_BASE[safeFacing] + step;
  }
  return ACTOR_IDLE_COLUMNS[safeFacing];
}
