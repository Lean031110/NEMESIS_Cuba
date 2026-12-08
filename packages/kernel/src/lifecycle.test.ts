import { describe, expect, it } from 'vitest';
import { Kernel } from './lifecycle.js';

describe('Kernel — ciclo de vida', () => {
  it('arranca en orden de dependencias y detiene en orden inverso', async () => {
    const order: string[] = [];
    const kernel = new Kernel();
    kernel.register({
      manifest: { id: 'database', name: 'Database', owner: 'infra', version: '1.0.0' },
      start: () => {
        order.push('database:start');
      },
      stop: () => {
        order.push('database:stop');
      },
    });
    kernel.register({
      manifest: {
        id: 'economy',
        name: 'Economy',
        owner: 'economy',
        version: '1.0.0',
        dependencies: [{ id: 'database', version: '1.0.0' }],
      },
      start: () => {
        order.push('economy:start');
      },
      stop: () => {
        order.push('economy:stop');
      },
    });

    const started = await kernel.start();
    expect(started.state).toBe('READY');
    expect(order).toEqual(['database:start', 'economy:start']);
    expect(kernel.registry.get('economy')?.status).toBe('READY');

    const stopped = await kernel.stop();
    expect(stopped.state).toBe('STOPPED');
    expect(order).toEqual(['database:start', 'economy:start', 'economy:stop', 'database:stop']);
  });

  it('si falla un módulo detiene los ya arrancados y conserva el diagnóstico', async () => {
    const order: string[] = [];
    const kernel = new Kernel();
    kernel.register({
      manifest: { id: 'database', name: 'Database', owner: 'infra', version: '1.0.0' },
      start: () => {
        order.push('database:start');
      },
      stop: () => {
        order.push('database:stop');
      },
    });
    kernel.register({
      manifest: {
        id: 'economy',
        name: 'Economy',
        owner: 'economy',
        version: '1.0.0',
        dependencies: [{ id: 'database', version: '1.0.0' }],
      },
      start: () => {
        throw new Error('bootstrap roto');
      },
    });

    await expect(kernel.start()).rejects.toThrow(/economy: bootstrap roto/);
    expect(order).toEqual(['database:start', 'database:stop']);
    expect(kernel.snapshot().state).toBe('FAILED');
    expect(
      kernel.snapshot().modules.find((module) => module.id === 'economy')?.health,
    ).toMatchObject({ state: 'FAILED', detail: 'bootstrap roto' });
  });

  it('si falla una parada no finge un apagado limpio', async () => {
    const kernel = new Kernel();
    kernel.register({
      manifest: { id: 'database', name: 'Database', owner: 'infra', version: '1.0.0' },
      stop: () => {
        throw new Error('no se pudo cerrar');
      },
    });
    await kernel.start();
    const snapshot = await kernel.stop();
    expect(snapshot.state).toBe('FAILED');
    expect(snapshot.modules[0]?.health).toMatchObject({ state: 'FAILED' });
  });

  it('agrega salud DEGRADED sin fingir READY', async () => {
    const kernel = new Kernel();
    kernel.register({
      manifest: { id: 'social', name: 'Social', owner: 'social', version: '1.0.0' },
      health: () => ({ state: 'DEGRADED', detail: 'sin moderación' }),
    });
    await kernel.start();
    const snapshot = await kernel.refreshHealth();
    expect(snapshot.state).toBe('DEGRADED');
    expect(snapshot.modules[0]?.health?.state).toBe('DEGRADED');
  });
});
