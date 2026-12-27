import { describe, expect, it, vi } from 'vitest';
import {
  createJob,
  type JobContext,
  type OutboxMessage,
  type ScheduledJob,
} from '@nemesis/runtime';
import type { EconomyStore } from '@nemesis/economy-store';
import type { EconomyWorldStore } from '@nemesis/economy-world';
import {
  ECONOMY_CYCLE_TICKS,
  ECONOMY_WORLD_CYCLE_TICKS,
  createEconomyCycleHandlers,
  createEconomyOutboxPublisher,
  scheduleEconomyCycleJobs,
} from './economy.js';

function fakeStore(): { jobs: ScheduledJob[]; scheduleJob(job: ScheduledJob): Promise<boolean> } {
  const jobs: ScheduledJob[] = [];
  return {
    jobs,
    async scheduleJob(job: ScheduledJob) {
      jobs.push(job);
      return true;
    },
  };
}

describe('worker — programación de ciclos económicos', () => {
  it('programa la ventana actual y la siguiente de cada ciclo', async () => {
    const store = fakeStore();
    await scheduleEconomyCycleJobs(store, 'world', 0);
    expect(store.jobs).toHaveLength(10);
    expect(store.jobs.map((job) => job.runAtTick)).toEqual([
      0,
      ECONOMY_CYCLE_TICKS.restock,
      0,
      ECONOMY_CYCLE_TICKS.cadecaRate,
      0,
      ECONOMY_CYCLE_TICKS.treasuryPeriod,
      0,
      ECONOMY_WORLD_CYCLE_TICKS.logistics,
      0,
      ECONOMY_WORLD_CYCLE_TICKS.daily,
    ]);
    expect(store.jobs.every((job) => job.subsystem === 'economy')).toBe(true);
    expect(store.jobs.map((job) => job.payload)).toEqual([
      { cycle: 0 },
      { cycle: 1 },
      { cycle: 0 },
      { cycle: 1 },
      { cycle: 0 },
      { cycle: 1 },
      { cycle: 0 },
      { cycle: 1 },
      { cycle: 0 },
      { cycle: 1 },
    ]);
  });

  it('al avanzar el tick programa ciclos futuros sin perder la ventana actual', async () => {
    const store = fakeStore();
    await scheduleEconomyCycleJobs(store, 'world', ECONOMY_CYCLE_TICKS.restock);
    expect(store.jobs.map((job) => job.id)).toEqual([
      'economy-restock-1',
      'economy-restock-2',
      'economy-cadeca-0',
      'economy-cadeca-1',
      'economy-treasury-0',
      'economy-treasury-1',
      'economy-world-logistics-24',
      'economy-world-logistics-25',
      'economy-world-daily-1',
      'economy-world-daily-2',
    ]);
    expect(store.jobs[0]?.runAtTick).toBe(ECONOMY_CYCLE_TICKS.restock);
    expect(store.jobs[1]?.runAtTick).toBe(ECONOMY_CYCLE_TICKS.restock * 2);
  });

  it('ignora ticks inválidos', async () => {
    for (const tick of [-1, 1.5, Number.NaN]) {
      const store = fakeStore();
      await scheduleEconomyCycleJobs(store, 'world', tick);
      expect(store.jobs).toHaveLength(0);
    }
  });
});

describe('worker — reloj y ciclos atrasados', () => {
  it('el ciclo diario atrasado conserva la identidad y la fecha programadas', () => {
    const epochMs = 1_700_000_000_000;
    const tickMs = 120_000;
    const job = createJob({
      id: 'economy-world-daily-1',
      subsystem: 'economy',
      handler: 'economy.world.daily',
      runAtTick: ECONOMY_WORLD_CYCLE_TICKS.daily,
      payload: { cycle: 1 },
      dedupeKey: 'economy.world.daily:1',
    });
    const published: { topic: string; payload: Record<string, unknown>; key: string }[] = [];
    const ctx = {
      clock: { epochMs, tickMs, tick: 2_880 },
      rng: () => ({ nextUint32: () => 0 }),
      emit: vi.fn(),
      publish: (input: { topic: string; payload: Record<string, unknown>; key: string }) => {
        published.push(input);
        return input as unknown as OutboxMessage;
      },
    } as unknown as JobContext;

    createEconomyCycleHandlers()['economy.world.daily']?.(job, ctx);

    expect(published).toHaveLength(1);
    // El scheduler mueve runAtTick al reintentar, incluso a otro día.
    createEconomyCycleHandlers()['economy.world.daily']?.(
      { ...job, attempts: 2, runAtTick: 2_880 },
      ctx,
    );
    expect(published[1]).toEqual(published[0]);
    expect(published[0]?.payload).toMatchObject({
      cycle: 1,
      tick: 2_880,
      scheduledTick: ECONOMY_WORLD_CYCLE_TICKS.daily,
      day: new Date(epochMs + ECONOMY_WORLD_CYCLE_TICKS.daily * tickMs).toISOString().slice(0, 10),
    });
  });
});

describe('worker — consumidor de la economía viva', () => {
  it.each([60_000, 120_000])(
    'usa el tick programado para las etapas diarias y el actual para llegadas (%i ms)',
    async (tickMs) => {
      const epochMs = 1_700_000_000_000;
      const world = {
        advanceForeignTrade: vi.fn(async () => ({ arrived: 0, units: 0 })),
        advanceLogistics: vi.fn(async () => ({ delivered: 0, lost: 0 })),
        runForeignTradeCycle: vi.fn(async () => ({ orders: 0, units: 0, paidMinor: 0 })),
        runProductionCycle: vi.fn(async () => ({ completed: 0, waiting: 0, units: 0 })),
        runReplenishmentCycle: vi.fn(async () => ({ orders: 0, units: 0 })),
        runPayrollCycle: vi.fn(async () => ({ companies: 0, paidMinor: 0, unpaidLines: 0 })),
        runHouseholdCycle: vi.fn(async () => ({
          purchasedUnits: 0,
          unsatisfiedUnits: 0,
          spentMinor: 0,
        })),
        updatePrices: vi.fn(async () => ({ updated: 0 })),
        snapshotIndicators: vi.fn(async () => ({ cycleNo: 1 })),
      } as unknown as EconomyWorldStore;
      const publish = createEconomyOutboxPublisher({
        store: {} as EconomyStore,
        world,
        worldId: 'world',
        write: () => undefined,
        now: () => new Date(0),
        worldEpochMs: epochMs,
        tickMs,
      });
      await publish(
        {
          topic: 'economy.world.daily',
          dedupeKey: 'economy.world.daily:1',
          payload: { cycle: 1, tick: 2_880, scheduledTick: 1_440, day: '2026-01-02' },
        } as unknown as OutboxMessage,
        new AbortController().signal,
      );
      expect(world.advanceForeignTrade).toHaveBeenCalledWith('world', 2_880, {
        nowMs: epochMs + 2_880 * tickMs,
        tick: 2_880,
      });
      expect(world.runProductionCycle).toHaveBeenCalledWith('world', 1, {
        nowMs: epochMs + 1_440 * tickMs,
        tick: 1_440,
      });
      expect(world.runForeignTradeCycle).toHaveBeenCalledWith('world', 1, 2_880, {
        nowMs: epochMs + 2_880 * tickMs,
        tick: 2_880,
      });
    },
  );

  it('aplica el ciclo diario en orden y sin duplicar', async () => {
    const calls: string[] = [];
    const world = {
      advanceForeignTrade: vi.fn(async () => {
        calls.push('foreign-arrive');
        return { arrived: 0, units: 0 };
      }),
      advanceLogistics: vi.fn(async () => {
        calls.push('logistics-arrive');
        return { delivered: 0, lost: 0 };
      }),
      runForeignTradeCycle: vi.fn(async () => {
        calls.push('foreign-cycle');
        return { orders: 0, units: 0, paidMinor: 0 };
      }),
      runProductionCycle: vi.fn(async () => {
        calls.push('production');
        return { completed: 0, waiting: 0, units: 0 };
      }),
      runReplenishmentCycle: vi.fn(async () => {
        calls.push('replenishment');
        return { orders: 0, units: 0 };
      }),
      runPayrollCycle: vi.fn(async () => {
        calls.push('payroll');
        return { companies: 0, paidMinor: 0, unpaidLines: 0 };
      }),
      runHouseholdCycle: vi.fn(async () => {
        calls.push('households');
        return { purchasedUnits: 0, unsatisfiedUnits: 0, spentMinor: 0 };
      }),
      updatePrices: vi.fn(async () => {
        calls.push('prices');
        return { updated: 0 };
      }),
      snapshotIndicators: vi.fn(async () => {
        calls.push('indicators');
        return { cycleNo: 1 };
      }),
    } as unknown as EconomyWorldStore;
    const lines: string[] = [];
    const publish = createEconomyOutboxPublisher({
      store: {} as EconomyStore,
      world,
      worldId: 'world',
      write: (line) => lines.push(line),
      now: () => new Date(0),
    });
    const message = {
      topic: 'economy.world.daily',
      dedupeKey: 'economy.world.daily:1',
      payload: { cycle: 1, tick: 1_440, day: '2026-01-02' },
    } as unknown as OutboxMessage;
    await publish(message, new AbortController().signal);
    expect(calls).toEqual([
      'foreign-arrive',
      'logistics-arrive',
      'foreign-cycle',
      'production',
      'replenishment',
      'payroll',
      'households',
      'prices',
      'indicators',
    ]);
    expect(lines).toHaveLength(1);
  });

  it('no procesa ni publica si la señal ya está abortada', async () => {
    const world = {
      advanceForeignTrade: vi.fn(),
      advanceLogistics: vi.fn(),
    } as unknown as EconomyWorldStore;
    const lines: string[] = [];
    const publish = createEconomyOutboxPublisher({
      store: {} as EconomyStore,
      world,
      worldId: 'world',
      write: (line) => lines.push(line),
    });
    const controller = new AbortController();
    controller.abort();

    await expect(
      publish(
        {
          topic: 'economy.world.daily',
          dedupeKey: 'economy.world.daily:1',
          payload: { cycle: 1, tick: 1_440, day: '2026-01-02' },
        } as unknown as OutboxMessage,
        controller.signal,
      ),
    ).rejects.toThrow(/cancelada/i);
    expect(world.advanceForeignTrade).not.toHaveBeenCalled();
    expect(lines).toEqual([]);
  });

  it('cancela las etapas pendientes y no escribe JSONL si el lease se pierde', async () => {
    const controller = new AbortController();
    const calls: string[] = [];
    const world = {
      advanceForeignTrade: vi.fn(async () => {
        calls.push('foreign-arrive');
        controller.abort();
        return { arrived: 0, units: 0 };
      }),
      advanceLogistics: vi.fn(async () => {
        calls.push('logistics-arrive');
        return { delivered: 0, lost: 0 };
      }),
    } as unknown as EconomyWorldStore;
    const lines: string[] = [];
    const publish = createEconomyOutboxPublisher({
      store: {} as EconomyStore,
      world,
      worldId: 'world',
      write: (line) => lines.push(line),
    });

    await expect(
      publish(
        {
          topic: 'economy.world.daily',
          dedupeKey: 'economy.world.daily:1',
          payload: { cycle: 1, tick: 1_440, day: '2026-01-02' },
        } as unknown as OutboxMessage,
        controller.signal,
      ),
    ).rejects.toThrow(/cancelada/i);
    expect(calls).toEqual(['foreign-arrive']);
    expect(world.advanceLogistics).not.toHaveBeenCalled();
    expect(lines).toEqual([]);
  });

  it('no publica si la cancelación llega después de aplicar la última etapa', async () => {
    const controller = new AbortController();
    const world = {
      advanceForeignTrade: vi.fn(async () => ({ arrived: 0, units: 0 })),
      advanceLogistics: vi.fn(async () => ({ delivered: 0, lost: 0 })),
      runForeignTradeCycle: vi.fn(async () => ({ orders: 0, units: 0, paidMinor: 0 })),
      runProductionCycle: vi.fn(async () => ({ completed: 0, waiting: 0, units: 0 })),
      runReplenishmentCycle: vi.fn(async () => ({ orders: 0, units: 0 })),
      runPayrollCycle: vi.fn(async () => ({ companies: 0, paidMinor: 0, unpaidLines: 0 })),
      runHouseholdCycle: vi.fn(async () => ({
        purchasedUnits: 0,
        unsatisfiedUnits: 0,
        spentMinor: 0,
      })),
      updatePrices: vi.fn(async () => ({ updated: 0 })),
      snapshotIndicators: vi.fn(async () => {
        controller.abort();
        return { cycleNo: 1 };
      }),
    } as unknown as EconomyWorldStore;
    const lines: string[] = [];
    const publish = createEconomyOutboxPublisher({
      store: {} as EconomyStore,
      world,
      worldId: 'world',
      write: (line) => lines.push(line),
    });

    await expect(
      publish(
        {
          topic: 'economy.world.daily',
          dedupeKey: 'economy.world.daily:1',
          payload: { cycle: 1, tick: 1_440, day: '2026-01-02' },
        } as unknown as OutboxMessage,
        controller.signal,
      ),
    ).rejects.toThrow(/cancelada/i);
    expect(world.snapshotIndicators).toHaveBeenCalledTimes(1);
    expect(lines).toEqual([]);
  });

  it('publica un mensaje ya aplicado cuando el ledger devuelve conflicto de idempotencia', async () => {
    const store = {
      rules: { cadeca: { bandBp: 100 } },
      getCadecaRate: vi.fn(async () => ({
        rateVersion: 1,
        rateMinor: 12_600,
        spreadBp: 0,
        minNem: 1,
        maxNem: 10,
        dailyCapNem: 100,
        quoteTtlMs: 60_000,
      })),
      getMarketPressureBp: vi.fn(async () => 500),
      applyCadecaRate: vi.fn(async () => {
        throw Object.assign(new Error('misma clave con otro contenido'), {
          code: 'idempotency_conflict',
        });
      }),
    } as unknown as EconomyStore;
    const lines: string[] = [];
    const publish = createEconomyOutboxPublisher({
      store,
      worldId: 'world',
      write: (line) => lines.push(line),
    });
    await publish(
      {
        topic: 'economy.cadeca.rate-review',
        dedupeKey: 'economy.cadeca.rate-review:1',
        payload: {},
      } as unknown as OutboxMessage,
      new AbortController().signal,
    );
    expect(store.applyCadecaRate).toHaveBeenCalledTimes(1);
    expect(lines).toHaveLength(1);
  });

  it('no oculta errores distintos del conflicto de idempotencia', async () => {
    const store = {
      rules: { cadeca: { bandBp: 100 } },
      getCadecaRate: vi.fn(async () => ({
        rateVersion: 1,
        rateMinor: 12_600,
        spreadBp: 0,
        minNem: 1,
        maxNem: 10,
        dailyCapNem: 100,
        quoteTtlMs: 60_000,
      })),
      getMarketPressureBp: vi.fn(async () => 500),
      applyCadecaRate: vi.fn(async () => {
        throw Object.assign(new Error('fallo de base de datos'), { code: 'internal' });
      }),
    } as unknown as EconomyStore;
    const lines: string[] = [];
    const publish = createEconomyOutboxPublisher({
      store,
      worldId: 'world',
      write: (line) => lines.push(line),
    });
    await expect(
      publish(
        {
          topic: 'economy.cadeca.rate-review',
          dedupeKey: 'economy.cadeca.rate-review:1',
          payload: {},
        } as unknown as OutboxMessage,
        new AbortController().signal,
      ),
    ).rejects.toThrow(/fallo de base de datos/);
    expect(lines).toEqual([]);
  });

  it('el ciclo logístico solo mueve llegadas', async () => {
    const world = {
      advanceForeignTrade: vi.fn(async () => ({ arrived: 0, units: 0 })),
      advanceLogistics: vi.fn(async () => ({ delivered: 0, lost: 0 })),
    } as unknown as EconomyWorldStore;
    const publish = createEconomyOutboxPublisher({
      store: {} as EconomyStore,
      world,
      worldId: 'world',
      write: () => undefined,
    });
    await publish(
      {
        topic: 'economy.world.logistics',
        dedupeKey: 'economy.world.logistics:24',
        payload: { tick: 1_440 },
      } as unknown as OutboxMessage,
      new AbortController().signal,
    );
    expect(world.advanceForeignTrade).toHaveBeenCalledWith('world', 1_440, expect.any(Object));
    expect(world.advanceLogistics).toHaveBeenCalledWith('world', 1_440, expect.any(Object));

    const late = (executionTick: number) =>
      publish(
        {
          topic: 'economy.world.logistics',
          dedupeKey: 'economy.world.logistics:25',
          payload: { tick: 1500, executionTick },
        } as unknown as OutboxMessage,
        new AbortController().signal,
      );
    await late(2880);
    expect(world.advanceForeignTrade).toHaveBeenLastCalledWith(
      'world',
      2880,
      expect.objectContaining({ tick: 2880 }),
    );
    expect(world.advanceLogistics).toHaveBeenLastCalledWith(
      'world',
      2880,
      expect.objectContaining({ tick: 2880 }),
    );
    await expect(late(Number.MAX_SAFE_INTEGER)).rejects.toThrow(/fuera de rango/);
    expect(world.advanceForeignTrade).toHaveBeenCalledTimes(2);
    expect(world.advanceLogistics).toHaveBeenCalledTimes(2);
  });
});
