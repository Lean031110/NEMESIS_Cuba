import { expect, it, vi } from 'vitest';
import type { AuthoritativeMovementClient } from './movementClient';
import { NeighborhoodScene } from './NeighborhoodScene';

vi.mock('phaser', () => ({
  default: {
    Scene: class {
      cameras = { main: { zoom: 1 } };
    },
  },
}));

it.each(['cancelled', 'arrived', 'active'] as const)(
  'no reabre la ruta entre el toque y la respuesta del servidor (%s)',
  async (status) => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const route = { routeId: 'r', status: 'active', destination: { x: 5000, y: 2000 }, path: [] };
    const client = {
      state: { x: 1000, y: 2000, route },
      cancelTravel: vi.fn(() => pending),
      refresh: vi.fn(async () => null),
    };
    const notify = vi.fn();
    const scene = new NeighborhoodScene(
      client as unknown as AuthoritativeMovementClient,
      undefined,
      undefined,
      [],
      undefined,
      notify,
    );
    scene.update(0);
    expect(scene.hasDestination).toBe(true);
    scene.setDestination(null);
    scene.update(16);
    expect(notify.mock.calls.at(-1)?.[0]).toBe('cancelling');
    scene.setDestination(null);
    expect(client.cancelTravel).toHaveBeenCalledTimes(1);
    route.status = status;
    finish();
    await pending;
    scene.update(32);
    expect(notify.mock.calls.at(-1)?.[0]).toBe(status === 'active' ? 'walking' : status);
    expect(scene.hasDestination).toBe(status === 'active');
  },
);

it('un toque fuera del barrio no detiene el seguimiento de la ruta aceptada', () => {
  const client = {
    state: {
      x: 1000,
      y: 2000,
      route: { routeId: 'r', status: 'active', destination: { x: 5000, y: 2000 }, path: [] },
    },
    refresh: vi.fn(async () => null),
    travelTo: vi.fn(),
  };
  const scene = new NeighborhoodScene(client as unknown as AuthoritativeMovementClient);
  scene.update(0);
  scene.setDestination({ x: -100, y: 2000 });
  scene.update(700);
  expect(client.travelTo).not.toHaveBeenCalled();
  expect(scene.hasDestination).toBe(true);
  expect(client.refresh).toHaveBeenCalledOnce();
});
