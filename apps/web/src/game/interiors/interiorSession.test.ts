import { describe, expect, it } from 'vitest';
import {
  INTERIOR_SCENE_KEY,
  NEIGHBORHOOD_SCENE_KEY,
  closeInteriorScene,
  openInteriorAfterRouteCancel,
  openInteriorScene,
  type SceneManagerLike,
} from './interiorSession';

function fakeScenes() {
  const calls: { op: string; key: string; data?: unknown }[] = [];
  const scenes: SceneManagerLike = {
    pause: (key) => calls.push({ op: 'pause', key }),
    run: (key, data) => calls.push({ op: 'run', key, data }),
    stop: (key) => calls.push({ op: 'stop', key }),
    resume: (key) => calls.push({ op: 'resume', key }),
  };
  return { scenes, calls };
}

describe('sesión de interior sobre el barrio', () => {
  it('pausa el barrio y arranca el interior conservando la escena exterior', () => {
    const { scenes, calls } = fakeScenes();
    // Estado exterior que no debe cambiar al entrar (posición, cámara, lugar).
    const exterior = Object.freeze({ x: 7200, y: 9300, zoom: 1.5, placeId: 'bodega-la-esquina' });
    const before = JSON.stringify(exterior);
    const opened = openInteriorScene(scenes, {
      templateId: 'bodega',
      buildingId: 'edificio-bodega-la-esquina',
    });
    expect(opened).toBe(true);
    expect(calls).toEqual([
      { op: 'pause', key: NEIGHBORHOOD_SCENE_KEY },
      {
        op: 'run',
        key: INTERIOR_SCENE_KEY,
        data: { templateId: 'bodega', buildingId: 'edificio-bodega-la-esquina' },
      },
    ]);
    expect(JSON.stringify(exterior)).toBe(before);
    expect(calls.some((call) => call.key === NEIGHBORHOOD_SCENE_KEY && call.op === 'stop')).toBe(
      false,
    );
  });

  it('detiene el interior y reanuda el barrio, también en reentradas sucesivas', () => {
    const { scenes, calls } = fakeScenes();
    for (let cycle = 0; cycle < 3; cycle += 1) {
      expect(openInteriorScene(scenes, { templateId: 'casa' })).toBe(true);
      expect(closeInteriorScene(scenes)).toBe(true);
    }
    expect(calls).toHaveLength(12);
    expect(calls.filter((call) => call.op === 'pause')).toHaveLength(3);
    expect(calls.filter((call) => call.op === 'run')).toHaveLength(3);
    expect(calls.filter((call) => call.op === 'stop')).toHaveLength(3);
    expect(calls.filter((call) => call.op === 'resume')).toHaveLength(3);
    // Nunca se reinicia el barrio con `run` ni se destruye el interior con `pause`.
    expect(
      calls.filter((call) => call.op === 'run').every((c) => c.key === INTERIOR_SCENE_KEY),
    ).toBe(true);
    expect(
      calls.filter((call) => call.op === 'stop').every((c) => c.key === INTERIOR_SCENE_KEY),
    ).toBe(true);
  });

  it('si falla el arranque del interior reanuda el barrio y avisa', () => {
    const calls: string[] = [];
    const scenes: SceneManagerLike = {
      pause: (key) => calls.push(`pause:${key}`),
      run: () => {
        throw new Error('escena no disponible');
      },
      stop: () => undefined,
      resume: (key) => calls.push(`resume:${key}`),
    };
    expect(openInteriorScene(scenes, { templateId: 'escuela' })).toBe(false);
    expect(calls).toEqual([`pause:${NEIGHBORHOOD_SCENE_KEY}`, `resume:${NEIGHBORHOOD_SCENE_KEY}`]);
  });

  it('sin ruta activa también ejecuta y espera la barrera antes de abrir', async () => {
    const order: string[] = [];
    let settle: ((value: boolean) => void) | null = null;
    const pending = openInteriorAfterRouteCancel({
      cancelRoute: () => {
        order.push('barrier:start');
        return new Promise<boolean>((resolve) => {
          settle = resolve;
        });
      },
      open: () => {
        order.push('open');
        return true;
      },
    });
    expect(order).toEqual(['barrier:start']);
    settle!(true);
    await expect(pending).resolves.toBe(true);
    expect(order).toEqual(['barrier:start', 'open']);
  });

  it('con una ruta exterior activa cancela en el servidor y espera la confirmación antes de abrir', async () => {
    const order: string[] = [];
    let confirm: ((value: boolean) => void) | null = null;
    const pending = openInteriorAfterRouteCancel({
      cancelRoute: () => {
        order.push('cancel:start');
        return new Promise<boolean>((resolve) => {
          confirm = resolve;
        });
      },
      open: () => {
        order.push('open');
        return true;
      },
    });
    expect(order).toEqual(['cancel:start']);
    confirm!(true);
    await expect(pending).resolves.toBe(true);
    expect(order).toEqual(['cancel:start', 'open']);
  });

  it('si la barrera no confirma que no hay ruta activa no abre el interior', async () => {
    const order: string[] = [];
    const opened = await openInteriorAfterRouteCancel({
      cancelRoute: async () => {
        order.push('cancel:failed');
        return false;
      },
      open: () => {
        order.push('open');
        return true;
      },
    });
    expect(opened).toBe(false);
    expect(order).toEqual(['cancel:failed']);
  });
});
