import type { DurableWorker } from '@nemesis/runtime';
import { describe, expect, it } from 'vitest';
import { describeWorker } from './index.js';
import { parseWorkerEnv } from './env.js';
import { PublishAbortedError, createJsonlPublisher } from './handlers.js';
import { runWorkerLoop } from './loop.js';

const VALID = { DATABASE_URL: 'postgres://user:pass@localhost:5432/nemesis' };

describe('services/worker — configuración', () => {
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
    } as unknown as DurableWorker;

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
    } as unknown as DurableWorker;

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
