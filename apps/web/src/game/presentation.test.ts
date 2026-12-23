import { expect, it } from 'vitest';
import { ConfirmedMotion, footDepth, poseFrame, remainingPath, smoothing } from './presentation';
import type { AuthoritativeState } from './movementClient';
import { projectClock } from './worldClock';
import { loadPlayableScene } from './territory/playableScenes';

const path = [
  { x: 0, y: 0 },
  { x: 400, y: 0 },
  { x: 400, y: 400 },
];
function state(distance: number): AuthoritativeState {
  return {
    worldId: 'test',
    playerId: 'p',
    version: 1,
    sequence: 1,
    updatedAtMs: distance,
    x: Math.min(400, distance),
    y: Math.max(0, distance - 400),
    facing: distance > 400 ? 'south' : 'east',
    route: {
      destination: { x: 400, y: 400 },
      path,
      routeLength: 800,
      routeId: 'r',
      travelled: distance,
      startedAtMs: 0,
      updatedAtMs: distance,
      remaining: 800 - distance,
      status: 'active',
      arrivedAtMs: null,
    },
  };
}
it('sigue la esquina, sin anticipar ni cruzar en diagonal aunque llegue un snapshot tardío', () => {
  const motion = new ConfirmedMotion();
  motion.sample(state(0), 16, false);
  const confirmed = state(700);
  for (let i = 0; i < 90; i++) {
    const point = motion.sample(confirmed, 16, false);
    expect(point.y === 0 || point.x === 400).toBe(true);
    expect(point.x + point.y).toBeLessThanOrEqual(700);
  }
  expect(motion.sample(confirmed, 16, false)).toMatchObject({ x: 400, y: 300, walking: false });
  expect(remainingPath(path, 700)).toEqual([{ x: 400, y: 400 }]);
});
it('respeta movimiento reducido y no mezcla recorridos de distintas órdenes', () => {
  const motion = new ConfirmedMotion();
  motion.sample(state(0), 16, false);
  expect(motion.sample(state(650), 16, true)).toMatchObject({ x: 400, y: 250 });
  expect(motion.sample({ ...state(0), route: null }, 16, false)).toMatchObject({ x: 0, y: 0 });
});
it('el orden de apoyo no invade señales ni suelo y la marcha vuelve a reposo', () => {
  expect(footDepth(299)).toBeLessThan(footDepth(300));
  expect(footDepth(301)).toBeGreaterThan(footDepth(300));
  expect(footDepth(640)).toBeLessThan(9);
  expect(footDepth(0)).toBeGreaterThan(3);
  expect(poseFrame('west', true, 0)).not.toEqual(poseFrame('west', true, 240));
  expect(poseFrame('west', false, 240)).toEqual('west-0');
});
it('el zoom converge igual a 30 y 60 Hz y el reloj no cuenta frames', () => {
  expect(1 - smoothing(1000 / 30, 0.22)).toBeCloseTo((1 - smoothing(1000 / 60, 0.22)) ** 2);
  expect(projectClock({ worldTimeMs: 2000, sampledAt: 100 }, 60100)).toEqual(62000);
});
it('una escena desconocida no reemplaza al barrio validado', () => {
  const pilot = loadPlayableScene('barrio-primer-encuentro');
  expect(() => loadPlayableScene('no-existe')).toThrow(/desconocida/);
  expect(loadPlayableScene(pilot.sceneId)).toBe(pilot);
});
