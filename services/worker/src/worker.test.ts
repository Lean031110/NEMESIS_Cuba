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
    });
  });

  it('rechaza valores fuera de rango', () => {
    const result = parseWorkerEnv({ ...VALID, WORKER_POLL_MS: '0', WORKER_LEASE_MS: 'x' });

    expect(result.env).toBeNull();
    expect(result.issues.map((issue) => issue.field)).toEqual([
      'WORKER_POLL_MS',
      'WORKER_LEASE_MS',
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
  it('cuenta ejecuciones, publicaciones y se detiene al abortar', async () => {
    const controller = new AbortController();
    let runs = 0;
    const fake = {
      async advanceTime() {
        return 1;
      },
      async runOnce() {
        runs += 1;
        return runs === 2 ? 'dead' : 'executed';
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
      executed: 3,
      dead: 1,
      published: 12,
      publishFailed: 4,
      leasesLost: 4,
      errors: 0,
    });
  });

  it('un error de base de datos no aborta el bucle', async () => {
    let calls = 0;
    const fake = {
      async advanceTime() {
        calls += 1;
        if (calls === 1) {
          throw new Error('conexión perdida');
        }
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
