import { positionAlongRoute, type PlayerPosition } from '@nemesis/domain';
import type { AuthoritativeState, MovementDirection } from './movementClient';

/** Banda (4, 9) entre superficies y señales. Profundidad por apoyo, en px. */
export function footDepth(y: number): number {
  return 4 + (5 * Math.max(0, y)) / (1 + Math.max(0, y));
}

export function smoothing(deltaMs: number, fractionAt60Hz: number): number {
  return 1 - (1 - fractionAt60Hz) ** ((Math.max(0, deltaMs) * 60) / 1000);
}

/** Nunca extrapola. El primer snapshot y las correcciones sin tramo seguro
 * se colocan directamente, sin barrer edificios desde el punto de aparición. */
export class ConfirmedMotion {
  #target?: AuthoritativeState;
  #distance = 0;
  #position?: PlayerPosition;
  #onPath = false;

  sample(state: AuthoritativeState, deltaMs: number, reduced: boolean) {
    const previous = this.#position;
    const route = state.route;
    if (this.#target !== state) {
      this.#onPath =
        !!route &&
        route.path.length > 1 &&
        route.routeId === this.#target?.route?.routeId &&
        route.travelled >= this.#distance &&
        (route.status === 'active' || route.status === 'arrived');
      if (!this.#onPath) this.#distance = route?.travelled ?? 0;
      this.#target = state;
    }
    let position: PlayerPosition = state;
    let facing = state.facing;
    if (route && this.#onPath && !reduced && this.#distance < route.travelled) {
      this.#distance = Math.min(
        route.travelled,
        this.#distance + Math.max(1, (route.travelled - this.#distance) * smoothing(deltaMs, 0.13)),
      );
      if (this.#distance < route.travelled) {
        const sample = positionAlongRoute(route.path, this.#distance);
        position = sample.position;
        facing = sample.facing;
      }
    } else this.#distance = route?.travelled ?? 0;
    this.#position = position;
    return {
      x: position.x,
      y: position.y,
      facing,
      walking: !!previous && (previous.x !== position.x || previous.y !== position.y),
    };
  }
}

export function poseFrame(direction: MovementDirection, walking: boolean, time: number) {
  const step = walking ? [1, 0, 2, 0][Math.floor(time / 120) % 4] : 0;
  return direction + '-' + step;
}

/** La API devuelve el camino completo, incluida la parte ya recorrida. */
export function remainingPath(path: readonly PlayerPosition[], travelled: number) {
  let distance = travelled;
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1]!,
      to = path[i]!;
    distance -= Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
    if (distance < 0) return path.slice(i);
  }
  return [];
}
