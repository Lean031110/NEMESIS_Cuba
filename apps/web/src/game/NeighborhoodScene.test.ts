import { expect, it, vi } from 'vitest';
import type { AuthoritativeMovementClient } from './movementClient';
import type { DoorInfo } from './interiors/interiorTemplates';
import {
  NeighborhoodScene,
  entryDoorStillInReach,
  isSelectedDoorInReach,
} from './NeighborhoodScene';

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

it('serializa la entrada, sella destinos y pasos durante la barrera y la libera al terminar', async () => {
  let finish!: (settled: boolean) => void;
  const barrier = new Promise<boolean>((resolve) => {
    finish = resolve;
  });
  const client = {
    state: { x: 2000, y: 2000, route: null },
    hasPendingWork: true,
    intend: vi.fn(),
    travelTo: vi.fn(),
    settleForInteriorEntry: vi.fn(() => barrier),
  };
  const scene = new NeighborhoodScene(client as unknown as AuthoritativeMovementClient);
  const first = scene.cancelActiveRoute();
  const second = scene.cancelActiveRoute();
  await Promise.resolve();
  // Las dos entradas concurrentes comparten la misma cadena serializada.
  expect(client.settleForInteriorEntry).toHaveBeenCalledTimes(1);
  expect(scene.hasActiveRoute).toBe(true);
  // Mientras la entrada está pendiente no se aceptan destinos ni pasos.
  scene.setDestination({ x: 3000, y: 2000 });
  scene.manualStep('east');
  expect(client.travelTo).not.toHaveBeenCalled();
  expect(client.intend).not.toHaveBeenCalled();
  finish(true);
  await expect(first).resolves.toBe(true);
  await expect(second).resolves.toBe(true);
  expect(client.settleForInteriorEntry).toHaveBeenCalledTimes(2);
  // Si la entrada falla o el interior se cierra, el exterior vuelve a aceptar pasos.
  scene.setInteracting(true);
  scene.setInteracting(false);
  scene.manualStep('east');
  expect(client.intend).toHaveBeenCalledExactlyOnceWith('east');
});

it('una tecla con un comando retenido lo reanuda sin encolar un paso nuevo', () => {
  const client = {
    state: { x: 2000, y: 2000 },
    processing: false,
    pendingWork: {
      manual: 1,
      commandInFlight: false,
      commandRetained: true,
      destination: false,
      mutating: false,
      refreshing: false,
    },
    intend: vi.fn(),
    resume: vi.fn(async () => undefined),
  };
  const scene = new NeighborhoodScene(client as unknown as AuthoritativeMovementClient);
  scene.manualStep('east');
  expect(client.resume).toHaveBeenCalledTimes(1);
  expect(client.intend).not.toHaveBeenCalled();
  // Cuando ya no queda comando retenido, la tecla vuelve a enviar intención.
  client.pendingWork.commandRetained = false;
  scene.manualStep('east');
  expect(client.intend).toHaveBeenCalledExactlyOnceWith('east');
  expect(client.resume).toHaveBeenCalledTimes(1);
});

it('durante el descanso no envía pasos ni destinos y al despertar admite otra orden', () => {
  const client = {
    state: { x: 2000, y: 2000 },
    intend: vi.fn(),
    travelTo: vi.fn(),
  };
  const scene = new NeighborhoodScene(client as unknown as AuthoritativeMovementClient);
  scene.resting = true;
  scene.manualStep('east');
  scene.setDestination({ x: 3000, y: 2000 });
  expect(client.intend).not.toHaveBeenCalled();
  expect(client.travelTo).not.toHaveBeenCalled();
  scene.resting = false;
  scene.manualStep('east');
  expect(client.intend).toHaveBeenCalledExactlyOnceWith('east');
});

it('la puerta seleccionada debe seguir al alcance tras liquidar el movimiento', () => {
  const door: DoorInfo = {
    buildingId: 'edificio-bodega',
    archetype: 'bodega',
    templateId: 'bodega',
    label: 'Bodega',
    x: 5_000,
    y: 4_000,
    depth: 20,
  };
  expect(isSelectedDoorInReach([door], door, 5_000, 4_010)).toBe(true);
  // La sedimentación confirmó una posición fuera del radio de 30 px.
  expect(isSelectedDoorInReach([door], door, 5_040, 4_000)).toBe(false);
  // Otra puerta dentro del radio no autoriza la puerta seleccionada.
  const other: DoorInfo = { ...door, buildingId: 'otra', x: 5_040, y: 4_000 };
  expect(isSelectedDoorInReach([door, other], door, 5_040, 4_000)).toBe(false);
  expect(isSelectedDoorInReach([door], null, 5_040, 4_000)).toBe(true);
});

it('la puerta capturada se valida aunque la proximidad mutable se haya borrado', () => {
  const door: DoorInfo = {
    buildingId: 'edificio-bodega',
    archetype: 'bodega',
    templateId: 'bodega',
    label: 'Bodega',
    x: 5_000,
    y: 4_000,
    depth: 20,
  };
  // La proximidad quedó en null y la posición confirmada fuera del radio: una
  // proximidad borrada no autoriza a abrir la puerta capturada.
  expect(entryDoorStillInReach([door], door, null, 5_040, 4_000)).toBe(false);
  // La misma puerta capturada sigue al alcance: la entrada es válida.
  expect(entryDoorStillInReach([door], door, null, 5_000, 4_010)).toBe(true);
  // La proximidad mutable no sustituye a la puerta capturada.
  const other: DoorInfo = { ...door, buildingId: 'otra', x: 5_040, y: 4_000 };
  expect(entryDoorStillInReach([door, other], door, other, 5_040, 4_000)).toBe(false);
  // Sin puerta solicitada no hay entrada que validar.
  expect(entryDoorStillInReach([door], null, null, 5_040, 4_000)).toBe(true);
});

it('la barrera usa la puerta capturada y no la proximidad borrada', async () => {
  const client = {
    state: { x: 2_000, y: 2_000, route: null },
    hasPendingWork: false,
    settleForInteriorEntry: vi.fn(async () => true),
  };
  const scene = new NeighborhoodScene(client as unknown as AuthoritativeMovementClient);
  const door: DoorInfo = {
    buildingId: 'edificio-bodega',
    archetype: 'bodega',
    templateId: 'bodega',
    label: 'Bodega',
    x: 5_000,
    y: 4_000,
    depth: 20,
  };
  // La puerta capturada no está registrada en la escena: no se puede confirmar
  // su alcance y la entrada se rechaza. Sin capturarla, `#nearDoor` es null y
  // la barrera antigua habría devuelto true.
  await expect(scene.cancelActiveRoute(door)).resolves.toBe(false);
});
