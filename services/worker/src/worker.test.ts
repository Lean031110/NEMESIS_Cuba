import { describe, expect, it } from 'vitest';
import { describeWorker } from './index.js';
import { metabolismConnectionString, parseWorkerEnv } from './env.js';
import { PublishAbortedError, createJsonlPublisher } from './handlers.js';
import { runWorkerLoop } from './loop.js';

const VALID = { DATABASE_URL: 'postgres://user:pass@localhost:5432/nemesis' };

describe('services/worker — configuración', () => {
  it('limita la siembra incluso cuando la URL desactiva el plazo', () => {
    const config = new URL(metabolismConnectionString(VALID.DATABASE_URL, 200));
    expect(config.searchParams.has('statement_timeout')).toBe(false);
    expect(config.searchParams.get('query_timeout')).toBe('200');
    for (const [before, after] of [
      ['0', '200'],
      ['90', '90'],
      ['900', '200'],
    ]) {
      expect(
        new URL(
          metabolismConnectionString(VALID.DATABASE_URL + '?query_timeout=' + before, 200),
        ).searchParams.get('query_timeout'),
      ).toBe(after);
    }
    for (const [value, want] of [
      ['0', '200'],
      ['900', '200'],
      ['100', '100'],
      ['&statement_timeout=600000', '200'],
    ]) {
      const url = new URL(
        metabolismConnectionString(
          `postgres://localhost/game?statement_timeout=${value}&sslmode=require`,
          200,
        ),
      );
      expect(url.searchParams.get('statement_timeout')).toBe(want);
      expect(url.searchParams.get('sslmode')).toBe('require');
    }
  });
  it('conserva los sockets y evita reflejar entradas inválidas', () => {
    const socket = 'postgres://usuario@/game?host=%2Ftmp';
    expect(metabolismConnectionString(socket, 100)).toBe(socket + '&query_timeout=100');
    expect(() => metabolismConnectionString('dato inválido', 100)).toThrow(
      /^DATABASE_URL inválida$/,
    );
  });
  it('exige DATABASE_URL y acepta valores por defecto', () => {
    expect(parseWorkerEnv({}).env).toBeNull();

    const result = parseWorkerEnv(VALID);
    expect(result.issues).toEqual([]);
    expect(result.env).toMatchObject({
      worldId: 'nemesis-cuba',
      pollMs: 1_000,
      leaseMs: 30_000,
      maxMessages: 20,
      maxCatchUpTicks: 1_440,
      maxJobsPerIteration: 20,
    });
  });

  it('rechaza valores fuera de rango', () => {
    const result = parseWorkerEnv({
      ...VALID,
      WORKER_POLL_MS: '0',
      WORKER_LEASE_MS: 'x',
      WORKER_MAX_CATCHUP_TICKS: '0',
    });

    expect(result.env).toBeNull();
    expect(result.issues.map((issue) => issue.field)).toEqual([
      'WORKER_POLL_MS',
      'WORKER_LEASE_MS',
      'WORKER_MAX_CATCHUP_TICKS',
    ]);
  });

  it('nombra la variable de desgaste que aportó el valor inválido', () => {
    const alias = 'METABOLISM_HUNGER_GAIN_PER_HOUR';
    const canonical = 'METABOLISM_SATIETY_DECAY_PER_HOUR';
    for (const source of [{ [alias]: 'x' }, { [canonical]: 'x', [alias]: '0' }]) {
      expect(parseWorkerEnv({ ...VALID, ...source }).issues.map((i) => i.field)).toEqual([
        canonical in source ? canonical : alias,
      ]);
    }
  });
  it('acepta tasas de metabolismo y el alias antiguo de hambre', () => {
    const result = parseWorkerEnv({
      ...VALID,
      METABOLISM_ENERGY_DECAY_PER_HOUR: '5',
      METABOLISM_HUNGER_GAIN_PER_HOUR: '6',
    });

    expect(result.issues).toEqual([]);
    expect(result.env).toMatchObject({
      metabolismEnergyDecayPerHour: 5,
      metabolismSatietyDecayPerHour: 6,
    });
  });

  it('rechaza tasas de metabolismo fuera de rango', () => {
    const result = parseWorkerEnv({
      ...VALID,
      METABOLISM_ENERGY_DECAY_PER_HOUR: '21',
      METABOLISM_SATIETY_DECAY_PER_HOUR: '-1',
    });

    expect(result.env).toBeNull();
    expect(result.issues.map((issue) => issue.field)).toEqual([
      'METABOLISM_ENERGY_DECAY_PER_HOUR',
      'METABOLISM_SATIETY_DECAY_PER_HOUR',
    ]);
  });

  it('describe el worker sin prometer fases futuras', () => {
    expect(describeWorker()).toContain('scheduler durable');
  });
});

describe('services/worker — transporte', () => {
  it('no publica si la señal ya está abortada', async () => {
    const lines: string[] = [];
    const publish = createJsonlPublisher({ write: (line) => lines.push(line) });
    const controller = new AbortController();
    controller.abort();

    await expect(publish(message(), controller.signal)).rejects.toBeInstanceOf(PublishAbortedError);
    expect(lines).toEqual([]);
  });

  it('cancela un envío en curso cuando se pierde el lease', async () => {
    const lines: string[] = [];
    const publish = createJsonlPublisher({ write: (line) => lines.push(line), latencyMs: 50 });
    const controller = new AbortController();
    const pending = publish(message(), controller.signal);
    setTimeout(() => controller.abort(), 5);

    await expect(pending).rejects.toBeInstanceOf(PublishAbortedError);
    expect(lines).toEqual([]);
  });

  it('escribe una línea JSON con el mensaje publicado', async () => {
    const lines: string[] = [];
    const publish = createJsonlPublisher({ write: (line) => lines.push(line) });

    await publish(message(), new AbortController().signal);

    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({ event: 'outbox.published', id: 'msg-1' });
  });
});

describe('services/worker — bucle', () => {
  it.each([true, false])(
    'reintenta world.tick antes del calendario (insertado al reintentar: %s)',
    async (inserted) => {
      const events: string[] = [];
      let tick = 0;
      let fail = true;
      const report = await runWorkerLoop({
        worker: {
          async advanceWorldToNow() {
            const previousTick = tick++;
            events.push(`advance:${tick}`);
            return { previousTick, tick, advanced: 1, targetTick: 2, catchUpPending: tick < 2 };
          },
          async scheduleWorldTick(value) {
            events.push(`schedule:${value}`);
            if (fail) {
              fail = false;
              throw new Error('confirmación perdida');
            }
            return inserted; // false si el primer intento ya persistió la clave.
          },
          async runOnce() {
            return 'idle';
          },
          async drainOutboxLeased() {
            return { published: 0, failed: 0, dead: 0, leasesLost: 0 };
          },
        },
        publish: async () => undefined,
        signal: new AbortController().signal,
        pollMs: 1,
        maxIterations: 2,
        async onTick(value) {
          events.push(`calendar:${value}`);
        },
      });
      expect(report.errors).toBe(1);
      expect(events).toEqual([
        'advance:1',
        'schedule:1',
        'schedule:1',
        'calendar:1',
        'advance:2',
        'schedule:2',
        'calendar:2',
      ]);
    },
  );

  it('reintenta la ventana fallida antes de volver a avanzar', async () => {
    const seen: number[] = [];
    let tick = 0;
    const report = await runWorkerLoop({
      worker: {
        async advanceWorldToNow() {
          const previousTick = tick++;
          return { previousTick, tick, advanced: 1, targetTick: 3, catchUpPending: true };
        },
        async scheduleWorldTick() {
          return true;
        },
        async runOnce() {
          return 'idle';
        },
        async drainOutboxLeased() {
          return { published: 0, failed: 0, dead: 0, leasesLost: 0 };
        },
      },
      publish: async () => undefined,
      signal: new AbortController().signal,
      pollMs: 1,
      maxIterations: 2,
      async onTick(value) {
        seen.push(value, tick);
        if (seen.length === 2) throw new Error('fallo temporal');
      },
    });
    expect(report.errors).toBe(1);
    expect(seen).toEqual([1, 1, 1, 1, 2, 2]);
  });

  it('sincroniza el reloj una vez por iteración y drena el outbox', async () => {
    const controller = new AbortController();
    let clock = 0;
    let scheduled = 0;
    const fake = {
      async advanceWorldToNow() {
        clock += 1;
        return {
          previousTick: clock - 1,
          tick: clock,
          advanced: 1,
          targetTick: clock,
          catchUpPending: false,
        };
      },
      async scheduleWorldTick() {
        scheduled += 1;
        return true;
      },
      async runOnce() {
        return 'idle';
      },
      async drainOutboxLeased() {
        return { published: 3, failed: 1, dead: 0, leasesLost: 1 };
      },
    } satisfies Parameters<typeof runWorkerLoop>[0]['worker'];

    const report = await runWorkerLoop({
      worker: fake,
      publish: async () => undefined,
      signal: controller.signal,
      pollMs: 1,
      maxIterations: 4,
    });

    expect(report).toMatchObject({
      iterations: 4,
      clockAdvanced: 4,
      executed: 0,
      published: 12,
      publishFailed: 4,
      leasesLost: 4,
      errors: 0,
    });
    expect(scheduled).toBe(4);
  });

  it('mantiene runOnce y outbox sirviendo durante un lote y espera el lote al apagar', async () => {
    const stop = new AbortController();
    let finishBatch!: () => void;
    const slow = new Promise<void>((resolve) => {
      finishBatch = resolve;
    });
    let drainedTwice!: () => void;
    const drained = new Promise<void>((resolve) => {
      drainedTwice = resolve;
    });
    let starts = 0;
    let completed = false;
    let jobs = 0;
    let drains = 0;
    const worker = {
      async advanceWorldToNow() {
        return { previousTick: 0, targetTick: 0, advanced: 0, tick: 0, catchUpPending: false };
      },
      async scheduleWorldTick() {
        throw Error('unexpected tick');
      },
      async runOnce() {
        jobs++;
        return 'idle';
      },
      async drainOutboxLeased() {
        if (++drains === 2) {
          stop.abort();
          drainedTwice();
        }
        return { dead: 0, published: 1, failed: 0, leasesLost: 0 };
      },
    } satisfies Parameters<typeof runWorkerLoop>[0]['worker'];
    const running = runWorkerLoop({
      worker,
      publish: async () => undefined,
      signal: stop.signal,
      pollMs: 1,
      onMetabolismTick: async () => {
        starts++;
        await slow;
      },
    }).then((result) => {
      completed = true;
      return result;
    });
    try {
      await drained;
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect({ starts, jobs, drains, completed }).toEqual({
        starts: 1,
        jobs: 2,
        drains: 2,
        completed: false,
      });
    } finally {
      stop.abort();
      finishBatch();
    }
    expect(await running).toMatchObject({ iterations: 2, published: 2 });
  });

  it('un error de base de datos no aborta el bucle ni confirma tiempo', async () => {
    let calls = 0;
    const fake = {
      async advanceWorldToNow() {
        calls += 1;
        if (calls === 1) {
          throw new Error('conexión perdida');
        }
        return {
          previousTick: 0,
          tick: 0,
          advanced: 0,
          targetTick: 0,
          catchUpPending: false,
        };
      },
      async scheduleWorldTick() {
        return true;
      },
      async runOnce() {
        return 'idle';
      },
      async drainOutboxLeased() {
        return { published: 0, failed: 0, dead: 0, leasesLost: 0 };
      },
    } satisfies Parameters<typeof runWorkerLoop>[0]['worker'];

    const report = await runWorkerLoop({
      worker: fake,
      publish: async () => undefined,
      signal: new AbortController().signal,
      pollMs: 1,
      maxIterations: 2,
    });

    expect(report.errors).toBe(1);
    expect(report.iterations).toBe(2);
    expect(report.clockAdvanced).toBe(0);
  });
});

function message() {
  return {
    id: 'msg-1',
    topic: 'audit.echo',
    payload: { jobId: 'job-1' },
    createdAtMs: 1,
    dedupeKey: 'out-1',
    attempts: 1,
  };
}
