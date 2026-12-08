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
      manifest: {
        id: 'database',
        name: 'Database',
        owner: 'infra',
        version: '1.0.0',
        kind: 'critical',
      },
      start: () => undefined,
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

describe('Kernel — recuperación, semántica y concurrencia', () => {
  it('reintenta una dependencia temporal y solo publica READY al conseguirlo', async () => {
    let attempts = 0;
    const kernel = new Kernel({ defaultRetry: { attempts: 3, delayMs: 0, maxDelayMs: 0 } });
    kernel.register({
      manifest: { id: 'database', name: 'Database', owner: 'infra', version: '1.0.0' },
      start: () => {
        attempts += 1;
        if (attempts < 3) throw new Error('postgres no disponible');
      },
    });
    const snapshot = await kernel.start();
    expect(snapshot.state).toBe('READY');
    expect(attempts).toBe(3);
    expect(snapshot.modules[0]?.attempts).toBe(3);
  });

  it('detecta un fallo de salud posterior y se recupera sin reiniciar el proceso', async () => {
    let healthy = true;
    let starts = 0;
    const kernel = new Kernel();
    kernel.register({
      manifest: { id: 'database', name: 'Database', owner: 'infra', version: '1.0.0' },
      start: () => {
        starts += 1;
      },
      health: () => ({ state: healthy ? 'READY' : 'FAILED', detail: 'conexión perdida' }),
    });
    await kernel.start();
    healthy = false;
    const failed = await kernel.refreshHealth();
    expect(failed.state).toBe('FAILED');
    expect(failed.modules[0]?.status).toBe('FAILED');
    healthy = true;
    const recovered = await kernel.recover();
    expect(recovered.state).toBe('READY');
    expect(starts).toBe(2);
  });

  it('un módulo crítico que falla al arrancar limpia los ya iniciados', async () => {
    const stopped: string[] = [];
    const kernel = new Kernel();
    kernel.register({
      manifest: { id: 'database', name: 'Database', owner: 'infra', version: '1.0.0' },
      start: () => undefined,
      stop: () => {
        stopped.push('database');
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
    await expect(kernel.start()).rejects.toThrow(/economy/);
    expect(stopped).toEqual(['database']);
    expect(kernel.state()).toBe('FAILED');
  });

  it('un módulo opcional degradado no impide el READY de los críticos', async () => {
    const kernel = new Kernel();
    kernel.register({
      manifest: {
        id: 'database',
        name: 'Database',
        owner: 'infra',
        version: '1.0.0',
        kind: 'critical',
      },
      start: () => undefined,
    });
    kernel.register({
      manifest: {
        id: 'search',
        name: 'Search',
        owner: 'search',
        version: '1.0.0',
        kind: 'optional',
      },
      start: () => {
        throw new Error('índice no disponible');
      },
    });
    const snapshot = await kernel.start();
    expect(snapshot.state).toBe('DEGRADED');
    expect(snapshot.modules.find((m) => m.id === 'search')?.status).toBe('DEGRADED');
  });

  it('un health que lanza actualiza el registro, no solo el reporte', async () => {
    const kernel = new Kernel();
    kernel.register({
      manifest: { id: 'database', name: 'Database', owner: 'infra', version: '1.0.0' },
      start: () => undefined,
      health: () => {
        throw new Error('pool agotado');
      },
    });
    await kernel.start();
    const snapshot = await kernel.refreshHealth();
    expect(snapshot.state).toBe('FAILED');
    expect(snapshot.modules[0]?.status).toBe('FAILED');
    expect(snapshot.modules[0]?.lastError).toBe('pool agotado');
  });

  it('dos start concurrentes no arrancan dos veces los módulos', async () => {
    let starts = 0;
    const kernel = new Kernel();
    kernel.register({
      manifest: { id: 'database', name: 'Database', owner: 'infra', version: '1.0.0' },
      start: async () => {
        starts += 1;
        await new Promise((resolve) => setTimeout(resolve, 10));
      },
    });
    const [a, b] = await Promise.all([kernel.start(), kernel.start()]);
    expect(starts).toBe(1);
    expect(a.state).toBe('READY');
    expect(b.state).toBe('READY');
  });

  it('stop durante un arranque espera y termina en STOPPED sin carrera', async () => {
    let started = false;
    const kernel = new Kernel();
    kernel.register({
      manifest: { id: 'database', name: 'Database', owner: 'infra', version: '1.0.0' },
      start: async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        started = true;
      },
      stop: () => {
        started = false;
      },
    });
    const starting = kernel.start();
    const stopping = kernel.stop();
    await starting;
    const stopped = await stopping;
    expect(stopped.state).toBe('STOPPED');
    expect(started).toBe(false);
  });

  it('recover reintenta tras un fallo temporal de arranque', async () => {
    let available = false;
    const kernel = new Kernel();
    kernel.register({
      manifest: { id: 'database', name: 'Database', owner: 'infra', version: '1.0.0' },
      start: () => {
        if (!available) throw new Error('sin postgres');
      },
    });
    await expect(kernel.start()).rejects.toThrow(/sin postgres/);
    expect(kernel.state()).toBe('FAILED');
    available = true;
    const recovered = await kernel.recover();
    expect(recovered.state).toBe('READY');
  });

  it('no activa un módulo antes de que su dependencia crítica esté READY', async () => {
    let dependencyWasReady = false;
    const kernel = new Kernel();
    kernel.register({
      manifest: { id: 'database', name: 'Database', owner: 'infra', version: '1.0.0' },
      start: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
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
        dependencyWasReady = kernel.registry.get('database')?.status === 'READY';
      },
    });
    const snapshot = await kernel.start();
    expect(dependencyWasReady).toBe(true);
    expect(snapshot.state).toBe('READY');
  });

  it('un módulo declarativo queda REGISTERED y no finge READY', async () => {
    const kernel = new Kernel();
    kernel.register({
      manifest: {
        id: 'catalog',
        name: 'Catálogo declarativo',
        owner: 'content',
        version: '1.0.0',
        kind: 'declarative',
      },
    });
    const snapshot = await kernel.start();
    expect(snapshot.state).toBe('STOPPED');
    expect(snapshot.modules[0]?.status).toBe('REGISTERED');
    expect(snapshot.modules[0]?.kind).toBe('declarative');
  });
});
