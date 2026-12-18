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
  economyCatchUpLimit,
  verifyDailyCoverage,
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
  it.each([3600000, 7000000, 86400000])(
    'recupera todos los días tras 72 ticks de %i ms',
    async (tickMs) => {
      const clock = { epochMs: Date.UTC(2031, 3, 8, 22), tickMs };
      const store = fakeStore();
      const limit = economyCatchUpLimit(1440, clock);
      expect(economyCatchUpLimit(1, clock)).toBe(1);
      for (let tick = 0; tick < 72; tick += limit)
        await scheduleEconomyCycleJobs(store, 'world', tick, clock);
      await scheduleEconomyCycleJobs(store, 'world', 72, clock);
      const keys = new Set(store.jobs.map((j) => j.dedupeKey));
      const end = Math.floor((22 * 3600000 + 72 * tickMs) / 86400000);
      for (let i = 0; i <= end + 1; i++) expect(keys.has(`economy.world.daily:${i}`)).toBe(true);
    },
  );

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
      { cycle: 0, scheduledTick: 0 },
      { cycle: 1, scheduledTick: 1440 },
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
    const epochMs = Date.UTC(2026, 0, 1);
    const tickMs = 60_000;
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
    expect(published[0]?.payload).toMatchObject({
      cycle: 1,
      tick: 2_880,
      scheduledTick: ECONOMY_WORLD_CYCLE_TICKS.daily,
      day: new Date(epochMs + ECONOMY_WORLD_CYCLE_TICKS.daily * tickMs).toISOString().slice(0, 10),
    });
  });
});

describe('worker — consumidor de la economía viva', () => {
  it('usa el tick programado para las etapas diarias y el actual para llegadas', async () => {
    const epochMs = Date.UTC(2026, 0, 1);
    const tickMs = 60_000;
    const world = {
      dailyClosed: vi.fn(async () => false),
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
        dedupeKey: 'economy.world.daily:1:apply',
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
  });

  it('aplica el ciclo diario en orden y sin duplicar', async () => {
    const calls: string[] = [];
    const world = {
      dailyClosed: vi.fn(async () => false),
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
      dedupeKey: 'economy.world.daily:1:apply',
      payload: { cycle: 1, scheduledTick: 1_440, tick: 1_440, day: '2026-01-02' },
    } as unknown as OutboxMessage;
    await expect(
      publish(
        { ...message, payload: { cycle: 2, tick: 2880, day: '2026-01-03' } },
        new AbortController().signal,
      ),
    ).rejects.toThrow('Conciliar');
    expect(calls).toEqual([]);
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
      dailyClosed: vi.fn(async () => false),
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
          dedupeKey: 'economy.world.daily:1:apply',
          payload: { cycle: 1, scheduledTick: 1_440, tick: 1_440, day: '2026-01-02' },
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
      dailyClosed: vi.fn(async () => false),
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
          dedupeKey: 'economy.world.daily:1:apply',
          payload: { cycle: 1, scheduledTick: 1_440, tick: 1_440, day: '2026-01-02' },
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
      dailyClosed: vi.fn(async () => false),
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
          dedupeKey: 'economy.world.daily:1:apply',
          payload: { cycle: 1, scheduledTick: 1_440, tick: 1_440, day: '2026-01-02' },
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
      dailyClosed: vi.fn(async () => false),
      advanceForeignTrade: vi.fn(async () => ({ arrived: 0, units: 0 })),
      advanceLogistics: vi.fn(async () => ({ delivered: 0, lost: 0 })),
    } as unknown as EconomyWorldStore;
    const publish = createEconomyOutboxPublisher({
      store: {} as EconomyStore,
      worldEpochMs: 10_000,
      tickMs: 500,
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
    expect(world.advanceForeignTrade).toHaveBeenCalledWith('world', 1_440, {
      tick: 1_440,
      nowMs: 730_000,
    });
    expect(world.advanceLogistics).toHaveBeenCalledWith('world', 1_440, {
      tick: 1_440,
      nowMs: 730_000,
    });
  });
});

it.each([
  [30000, 2880],
  [60000, 1440],
  [120000, 720],
  [70000, 1235],
] as const)(
  'fecha la nómina del primer día después de reintentos con tick de %i ms',
  async (tickMs, expectedTick) => {
    const publish = vi.fn();
    const clock = { epochMs: Date.UTC(2031, 3, 8), tickMs, tick: 5760 };
    const store = fakeStore();
    await scheduleEconomyCycleJobs(store, 'world', 0, clock);
    const job = store.jobs.find((j) => j.id === 'economy-world-daily-1')!;
    expect(job.runAtTick).toBe(expectedTick);
    await createEconomyCycleHandlers()['economy.world.daily']!(
      { ...job, runAtTick: expectedTick + 3 },
      { clock, publish, emit: vi.fn() } as unknown as JobContext,
    );
    expect(publish).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: { cycle: 1, scheduledTick: expectedTick, tick: clock.tick, day: '2031-04-09' },
      }),
    );
  },
);

it.each(['economy.world.daily', 'economy.world.logistics'])(
  'no confirma %s sin almacén nacional',
  async (topic) => {
    const write = vi.fn();
    const publish = createEconomyOutboxPublisher({
      store: {} as EconomyStore,
      worldId: 'world',
      write,
    });
    await expect(
      publish(
        { topic, payload: { tick: 1440 } } as unknown as OutboxMessage,
        new AbortController().signal,
      ),
    ).rejects.toThrow(/OMEGA/);
    expect(write).not.toHaveBeenCalled();
  },
);

describe('relevo del calendario diario UTC', () => {
  const clock = { epochMs: Date.UTC(2031, 0, 1), tickMs: 240000, tick: 1440 };
  const job = (cycle: number) => ({
    id: `economy-world-daily-${cycle}`,
    cycle,
    tick: cycle * 360,
    attempts: 0,
    key: `economy.world.daily:${cycle}`,
    status: 'pending',
    message: null,
  });
  const verify = (rows: unknown[], tick = clock.tick) =>
    verifyDailyCoverage({ query: async () => ({ rows }) }, 'test', { ...clock, tick });
  it('no confunde los ciclos 0 y 1 legados con cuatro días completos', async () => {
    await expect(verify([job(0), job(1), job(4), job(5)])).rejects.toThrow('ciclo diario 2');
    await expect(verify([job(0), job(1), job(2), job(3)])).rejects.toThrow('ciclo diario 4');
    await expect(verify([0, 1, 2, 3, 4].map(job))).resolves.toBeUndefined();
    await expect(verify([], 0)).resolves.toBeUndefined();
    await expect(verify([], -1)).rejects.toThrow('fuera de rango');
    await expect(verify([], Number.MAX_SAFE_INTEGER)).rejects.toThrow('fuera de rango');
    await expect(verify([], 1)).rejects.toThrow('ciclo diario 0');
  });
  it('requiere un mensaje canónico para trabajos finalizados y rechaza mensajes huérfanos', async () => {
    const done = { ...job(0), status: 'done', attempts: 1 };
    await expect(verify([done], 1)).rejects.toThrow('sin evidencia');
    const message = 'economy.world.daily:0:apply';
    await expect(verify([{ message }], 1)).rejects.toThrow('Origen');
    await expect(verify([{ ...job(0), message }], 1)).rejects.toThrow('sin trabajo');
    await expect(
      verify(
        [{ ...done, message, payload: { cycle: 0, scheduledTick: 0, tick: 0, day: '2031-01-01' } }],
        1,
      ),
    ).rejects.toThrow('sin evidencia');
    const pair = {
      ...done,
      message,
      subject: done.id,
      executed: 0,
      evidence: { cycle: 0, scheduledTick: 0, tick: 0, day: '2031-01-01' },
      payload: { cycle: 0, scheduledTick: 0, tick: 0, day: '2031-01-01' },
    };
    await expect(verify([{ ...pair, dead: 12 }], 1)).rejects.toThrow('agotado');
    await expect(verify([pair], 1)).resolves.toBeUndefined();
    await expect(
      verify([{ ...pair, payload: { ...pair.payload, extra: true } }], 1),
    ).rejects.toThrow('Conciliar mensaje diario');
    await expect(verify([pair, pair], 1)).rejects.toThrow('duplicado');
    await expect(
      verify([{ ...pair, payload: { ...pair.payload, day: '2031-01-02' } }], 1),
    ).rejects.toThrow('Conciliar');
  });
});
