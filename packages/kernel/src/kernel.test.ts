import { describe, expect, it } from 'vitest';
import {
  CommandBus,
  EventBus,
  HealthManager,
  MemoryWorkflowStore,
  ModuleRegistry,
  TestOnlyConsumerQueue,
  TimeCoordinator,
  WorldOrchestrator,
  runTestOnlyCausalScenario,
} from './index.js';
import { createWorldClock } from '@nemesis/runtime';

describe('World Kernel — contratos centrales', () => {
  it('calcula orden y rechaza ciclos, ausencias e incompatibilidades', () => {
    const registry = new ModuleRegistry();
    registry.register({ id: 'energy', name: 'Energy', owner: 'world', version: '1.0.0' });
    registry.register({
      id: 'factory',
      name: 'Factory',
      owner: 'world',
      version: '1.0.0',
      dependencies: [{ id: 'energy', version: '1.0.0' }],
    });
    expect(registry.initializationOrder()).toEqual(['energy', 'factory']);
    registry.activate('energy');
    registry.activate('factory');
    expect(registry.get('factory')?.status).toBe('READY');
    expect(() =>
      registry.register({
        id: 'cycle',
        name: 'Cycle',
        owner: 'world',
        version: '1.0.0',
        dependencies: [{ id: 'cycle', version: '1.0.0' }],
      }),
    ).toThrow(/circular/);
    expect(() => {
      const r = new ModuleRegistry();
      r.register({
        id: 'x',
        name: 'X',
        owner: 'world',
        version: '1.0.0',
        dependencies: [{ id: 'missing', version: '1.0.0' }],
      });
    }).toThrow(/requiere/);
  });
  it('distribuye eventos tipados y deduplica por consumidor con causalidad', async () => {
    const bus = new EventBus();
    const seen: string[] = [];
    bus.registerSchema(
      'energy.outage.started',
      1,
      (p): p is { region: string } => typeof p === 'object' && p !== null && 'region' in p,
    );
    bus.subscribe('energy.outage.started', 'factory', (event) => {
      const payload = event.payload as { region: string };
      seen.push(`${event.causationId}:${payload.region}`);
    });
    const event = {
      eventId: 'e-1',
      type: 'energy.outage.started',
      version: 1,
      aggregateId: 'region:test',
      aggregateVersion: 1,
      occurredAt: '2026-12-07T00:00:00Z',
      correlationId: 'c-1',
      causationId: 'energy-command-1',
      producer: 'energy',
      visibility: 'internal' as const,
      payload: { region: 'test' },
    };
    expect(await bus.publish(event)).toBe(1);
    expect(await bus.publish(event)).toBe(0);
    expect(seen).toEqual(['energy-command-1:test']);
    await expect(bus.deliveredCount('factory')).resolves.toBe(1);
  });
  it('aplica comandos una sola vez y rechaza replay con payload diferente', async () => {
    const bus = new CommandBus();
    let executions = 0;
    bus.register(
      'inventory.reserve',
      async (command: any) => {
        executions += 1;
        return { ok: true, value: command.payload.quantity };
      },
      'inventory.write',
    );
    const context = {
      actorId: 'test',
      correlationId: 'c',
      permissions: new Set(['inventory.write']),
    };
    const base = { id: 'inventory.reserve', version: 1, idempotencyKey: 'key-1', context };
    expect(await bus.execute({ ...base, payload: { quantity: 2 } })).toEqual({
      ok: true,
      value: 2,
    });
    expect(await bus.execute({ ...base, payload: { quantity: 2 } })).toEqual({
      ok: true,
      value: 2,
    });
    expect(executions).toBe(1);
    await expect(bus.execute({ ...base, payload: { quantity: 3 } })).rejects.toThrow(
      /payload distinto/,
    );
  });
  it('reanuda workflows persistidos después de un fallo parcial', async () => {
    const store = new MemoryWorkflowStore();
    const orchestrator = new WorldOrchestrator(store);
    const first = await orchestrator.start('supply-1', [
      {
        id: 'energy',
        run: (s) => {
          s.energy = 'limited';
        },
      },
      {
        id: 'factory',
        run: (s) => {
          s.production = 'reduced';
        },
      },
    ]);
    expect(first.status).toBe('COMPLETED');
    expect(first.state).toEqual({ energy: 'limited', production: 'reduced' });
    const resumed = await orchestrator.start('supply-1', [
      {
        id: 'energy',
        run: () => {
          throw new Error('no debe repetirse');
        },
      },
      { id: 'factory', run: () => undefined },
    ]);
    expect(resumed.status).toBe('COMPLETED');
  });
  it('reutiliza el reloj del runtime y devuelve trabajos temporales debidos', () => {
    const registry = new ModuleRegistry();
    registry.register({ id: 'npc', name: 'NPC', owner: 'world', version: '1.0.0' });
    registry.activate('npc');
    const coordinator = new TimeCoordinator(
      createWorldClock({ epochMs: 0, tickMs: 1000 }),
      registry,
    );
    coordinator.register({ moduleId: 'npc', everyTicks: 5, priority: 1, nextTick: 5 });
    expect(coordinator.due()).toHaveLength(0);
    expect(coordinator.advance(5).tick).toBe(5);
    expect(coordinator.due().map(({ moduleId }) => moduleId)).toEqual(['npc']);
    const health = new HealthManager();
    health.report('npc', 'DEGRADED', 'TEST_ONLY queue');
    expect(health.get('npc')?.state).toBe('DEGRADED');
  });
  it('demuestra causalidad TEST_ONLY energía→fábrica→inventario→mercado→hogar→indicadores→gobierno', async () => {
    const result = await runTestOnlyCausalScenario();
    expect(result.events.map(({ type }) => type)).toEqual([
      'energy.outage.started',
      'factory.production.reduced',
      'inventory.stock.updated',
      'market.price.updated',
      'home.comfort.changed',
      'indicators.outage.counted',
      'government.response.opened',
    ]);
    expect(
      result.events
        .slice(1)
        .every((event, index) => event.causationId === result.events[index]!.eventId),
    ).toBe(true);
    expect(result.state).toEqual({
      energy: 'OUTAGE',
      factory: 'REDUCED',
      inventory: 1,
      marketPrice: 12,
      homeComfort: 80,
      territorialOutages: 1,
      governmentAction: 'RESPONSE_OPENED',
    });
  });
  it('rechaza eventos inválidos y no confunde un consumidor caído con un evento entregado', async () => {
    const bus = new EventBus();
    bus.registerSchema(
      'test.event',
      1,
      (payload): payload is { ok: true } =>
        typeof payload === 'object' &&
        payload !== null &&
        (payload as { ok?: unknown }).ok === true,
    );
    bus.subscribe('test.event', 'down-consumer', () => {
      throw new Error('consumer down');
    });
    const event = {
      eventId: 'invalid',
      type: 'test.event',
      version: 1,
      aggregateId: 'a',
      aggregateVersion: 1,
      occurredAt: '2026-12-07T00:00:00Z',
      correlationId: 'c',
      causationId: null,
      producer: 'test',
      visibility: 'internal' as const,
      payload: { ok: false },
    };
    await expect(bus.publish(event)).rejects.toThrow(/payload inválido/);
    const valid = { ...event, eventId: 'valid', payload: { ok: true as const } };
    await expect(bus.publish(valid)).rejects.toThrow('consumer down');
    await expect(bus.deliveredCount('down-consumer')).resolves.toBe(0);
  });
  it('persiste el evento aunque falle un consumidor y permite recuperarlo sin bloquear a los demás', async () => {
    const bus = new EventBus();
    let recovered = false;
    let healthy = 0;
    bus.registerSchema(
      'recovery.event',
      1,
      (payload): payload is { ok: true } =>
        typeof payload === 'object' &&
        payload !== null &&
        (payload as { ok?: unknown }).ok === true,
    );
    bus.subscribe('recovery.event', 'recovering', () => {
      if (!recovered) throw new Error('temporary failure');
    });
    bus.subscribe('recovery.event', 'healthy', () => {
      healthy += 1;
    });
    const event = {
      eventId: 'recovery-1',
      type: 'recovery.event',
      version: 1,
      aggregateId: 'a',
      aggregateVersion: 1,
      occurredAt: '2026-12-07T00:00:00Z',
      correlationId: 'c',
      causationId: null,
      producer: 'test',
      visibility: 'internal' as const,
      payload: { ok: true as const },
    };
    await expect(bus.publish(event)).rejects.toThrow(/fallaron 1 entregas/);
    expect(bus.events()).toHaveLength(1);
    await expect(bus.deliveredCount('healthy')).resolves.toBe(1);
    expect(healthy).toBe(1);
    const firstDeliveries = await bus.deliveries('recovery-1');
    expect(firstDeliveries.find((delivery) => delivery.consumer === 'recovering')?.state).toBe(
      'FAILED',
    );
    recovered = true;
    await new Promise((resolve) => setTimeout(resolve, 1_050));
    expect(await bus.publish(event)).toBe(1);
    await expect(bus.deliveredCount('healthy')).resolves.toBe(1);
    const secondDeliveries = await bus.deliveries('recovery-1');
    expect(secondDeliveries.find((delivery) => delivery.consumer === 'recovering')).toMatchObject({
      state: 'PROCESSED',
      attempts: 2,
    });
  });
  it('expone saturación, caída y recuperación de una cola acotada TEST_ONLY', () => {
    const queue = new TestOnlyConsumerQueue<string>(1);
    queue.enqueue('e-1');
    expect(() => queue.enqueue('e-2')).toThrow('cola saturada');
    queue.setAvailable(false);
    expect(() => queue.drain()).toThrow('consumidor caído');
    queue.setAvailable(true);
    expect(queue.drain()).toEqual(['e-1']);
  });
});
