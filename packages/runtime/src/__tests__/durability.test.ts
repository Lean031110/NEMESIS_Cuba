import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

import {
  DurableWorker,
  EventError,
  EventLog,
  OptimisticConcurrencyError,
  PersistenceError,
  PostgresRuntimeStore,
  RuntimeEngine,
  applySchema,
  createJob,
  type HandlerMap,
  type ScheduledJob,
  type SqlClient,
} from '../index.js';

const SCHEMA_SQL = readFileSync(
  new URL('../../../../db/migrations/0001_runtime_core.sql', import.meta.url),
  'utf8',
);

const TICK_MS = 60_000;
const handlers: HandlerMap = {
  record: (job: ScheduledJob, ctx) => {
    ctx.emit({ type: 'job.ran', version: 1, payload: { id: job.id }, key: `evt-${job.id}` });
    ctx.publish({ topic: 'audit', payload: { id: job.id }, key: `out-${job.id}` });
  },
  boom: (job: ScheduledJob, ctx) => {
    ctx.emit({ type: 'job.ran', version: 1, payload: { id: job.id }, key: `evt-${job.id}` });
    ctx.publish({ topic: 'audit', payload: { id: job.id }, key: `out-${job.id}` });
    throw new Error(`fallo simulado de ${job.id}`);
  },
};

let pg: PGlite;
let store: PostgresRuntimeStore;

beforeAll(async () => {
  pg = new PGlite();
  const client = pg as unknown as SqlClient;
  await applySchema(client, SCHEMA_SQL);
  store = new PostgresRuntimeStore(client);
});

afterAll(async () => {
  await pg.close();
});

function worker(
  worldId: string,
  owner = 'worker-a',
  handlerMap: HandlerMap = handlers,
): DurableWorker {
  return new DurableWorker({ store, worldId, owner, handlers: handlerMap, leaseMs: 1 });
}

async function schedule(
  worldId: string,
  id: string,
  runAtTick: number,
  options: { handler?: string; maxAttempts?: number; dedupeKey?: string } = {},
): Promise<ScheduledJob> {
  const job = createJob({
    id,
    subsystem: 'test',
    handler: options.handler ?? 'record',
    runAtTick,
    payload: { id },
    dedupeKey: options.dedupeKey ?? id,
    ...(options.maxAttempts === undefined ? {} : { maxAttempts: options.maxAttempts }),
  });
  await store.upsertJob(worldId, job);
  return job;
}

describe('aislamiento entre mundos (PostgreSQL)', () => {
  it('mantiene secuencias por mundo y restaura tras eventos intercalados', async () => {
    const w1 = worker('mundo-1');
    const w2 = worker('mundo-2', 'worker-b');
    await w1.ensureWorld('semilla-1', 0, TICK_MS);
    await w2.ensureWorld('semilla-2', 0, TICK_MS);

    await w1.advanceTime(1);
    await w2.advanceTime(1);
    await schedule('mundo-1', 'job-1', 1);
    await schedule('mundo-2', 'job-2', 1);

    expect(await w1.runOnce(TICK_MS)).toBe('executed');
    expect(await w2.runOnce(TICK_MS)).toBe('executed');

    // Segundo evento en mundo-1: las secuencias no deben saltar por el otro mundo.
    await w1.advanceTime(1);
    await schedule('mundo-1', 'job-1b', 2);
    expect(await w1.runOnce(2 * TICK_MS)).toBe('executed');

    const events1 = await store.loadEvents('mundo-1');
    const events2 = await store.loadEvents('mundo-2');

    expect(events1.map((event) => event.sequence)).toEqual([1, 2]);
    expect(events2.map((event) => event.sequence)).toEqual([1]);
    // Misma clave `evt-…` en ambos mundos: identificadores distintos.
    expect(events1[0]?.id).not.toBe(events2[0]?.id);
    expect(events1[1]?.previousHash).toBe(events1[0]?.hash);

    // Restauración independiente y verificada.
    const { engine: restored1 } = await w1.loadEngine();
    const { engine: restored2 } = await w2.loadEngine();
    expect(restored1.events).toHaveLength(2);
    expect(restored2.events).toHaveLength(1);
    expect(restored1.clock.tick).toBe(2);
    expect(restored2.clock.tick).toBe(1);

    const log = new EventLog('mundo-1');
    expect(() => log.load(events1)).not.toThrow();
  });

  it('permite la misma clave de idempotencia en mundos distintos, pero no otro contenido', async () => {
    const w1 = worker('clave-1');
    const w2 = worker('clave-2');
    await w1.ensureWorld('s1', 0, TICK_MS);
    await w2.ensureWorld('s2', 0, TICK_MS);
    await w1.advanceTime(1);
    await w2.advanceTime(1);
    await schedule('clave-1', 'j', 1);
    await schedule('clave-2', 'j', 1);

    await w1.runOnce(TICK_MS);
    await w2.runOnce(TICK_MS);

    const [event1] = await store.loadEvents('clave-1');
    const [event2] = await store.loadEvents('clave-2');
    expect(event1?.idempotencyKey).toBe(event2?.idempotencyKey);
    expect(event1?.id).not.toBe(event2?.id);

    // Reutilizar la clave con otro payload en el mismo mundo es un error.
    await expect(
      store.appendEvents('clave-1', [{ ...event1!, payload: { otro: true } }]),
    ).rejects.toThrow(PersistenceError);
  });

  it('el mismo id de trabajo en dos mundos no se pisa', async () => {
    const w1 = worker('dup-1');
    const w2 = worker('dup-2');
    await w1.ensureWorld('s1', 0, TICK_MS);
    await w2.ensureWorld('s2', 0, TICK_MS);

    await schedule('dup-1', 'dup', 5, { handler: 'record' });
    await schedule('dup-2', 'dup', 5, { handler: 'boom' });

    await w1.advanceTime(5);
    const claimed = await store.claimNextJob('dup-1', 5, 'worker-a', 5 * TICK_MS, 5 * TICK_MS + 1);
    expect(claimed?.id).toBe('dup');
    expect(claimed?.handler).toBe('record');

    const other = await store.loadJob('dup-2', 'dup');
    expect(other?.handler).toBe('boom');
    expect(other?.status).toBe('pending');
    expect(other?.attempts).toBe(0);
  });
});

describe('reintentos, caídas y transacciones', () => {
  it('un worker que se cae repetidamente agota intentos y termina en dead', async () => {
    const w = worker('caidas');
    await w.ensureWorld('s', 0, TICK_MS);
    await w.advanceTime(1);
    await schedule('caidas', 'cae', 1, { maxAttempts: 2 });

    // Primer intento: el proceso "muere" tras reclamar (sin cerrar el trabajo).
    const first = await store.claimNextJob('caidas', 1, 'worker-a', TICK_MS, TICK_MS + 1);
    expect(first?.attempts).toBe(1);
    expect((await store.loadJob('caidas', 'cae'))?.status).toBe('leased');

    // El lease vence y otro worker lo reclama: consume el segundo intento.
    const second = await store.claimNextJob('caidas', 1, 'worker-b', 2 * TICK_MS, 2 * TICK_MS + 1);
    expect(second?.attempts).toBe(2);

    // Agotado: no se vuelve a reclamar, queda en dead-letter.
    const third = await store.claimNextJob('caidas', 1, 'worker-c', 3 * TICK_MS, 3 * TICK_MS + 1);
    expect(third).toBeNull();

    const dead = await store.loadJob('caidas', 'cae');
    expect(dead?.status).toBe('dead');
    expect(dead?.lastError).toMatch(/intentos agotados|fallo/);
  });

  it('revierte de verdad estado, eventos y outbox cuando el handler falla', async () => {
    const w = worker('rollback', 'worker-a', handlers);
    await w.ensureWorld('s', 0, TICK_MS);
    await w.advanceTime(1);
    const before = await store.loadWorld('rollback');
    await schedule('rollback', 'falla', 1, { handler: 'boom', maxAttempts: 3 });

    expect(await w.runOnce(TICK_MS)).toBe('failed');

    const after = await store.loadWorld('rollback');
    expect(await store.loadEvents('rollback')).toHaveLength(0);
    expect(await store.loadOutbox('rollback')).toHaveLength(0);
    expect(after?.version).toBe(before?.version);
    expect(after?.stateHash).toBe(before?.stateHash);

    const job = await store.loadJob('rollback', 'falla');
    expect(job?.status).toBe('pending');
    expect(job?.attempts).toBe(1);
    expect(job?.runAtTick).toBe(2);
    expect(job?.lastError).toContain('fallo simulado');
  });

  it('reintenta tras reiniciar el proceso sin duplicar el efecto', async () => {
    let attempts = 0;
    const flaky: HandlerMap = {
      flaky: (job, ctx) => {
        attempts += 1;
        ctx.emit({ type: 'job.ran', version: 1, payload: { id: job.id }, key: `evt-${job.id}` });
        if (attempts === 1) {
          throw new Error('primer intento falla');
        }
      },
    };

    const firstWorker = worker('reinicio', 'worker-a', flaky);
    await firstWorker.ensureWorld('s', 0, TICK_MS);
    await firstWorker.advanceTime(1);
    await schedule('reinicio', 'flaky', 1, { handler: 'flaky', maxAttempts: 3 });

    expect(await firstWorker.runOnce(TICK_MS)).toBe('failed');

    // Proceso nuevo: otra instancia de worker, mismo mundo y misma base.
    const secondWorker = worker('reinicio', 'worker-b', flaky);
    await secondWorker.advanceTime(1);
    expect(await secondWorker.runOnce(2 * TICK_MS)).toBe('executed');

    const events = await store.loadEvents('reinicio');
    expect(events).toHaveLength(1);
    const job = await store.loadJob('reinicio', 'flaky');
    expect(job?.status).toBe('done');
    expect(job?.attempts).toBe(2);
  });

  it('detecta conflicto de versión y deja el trabajo reintentable', async () => {
    const w = worker('conflicto');
    await w.ensureWorld('s', 0, TICK_MS);
    await w.advanceTime(1);

    const world = await store.loadWorld('conflicto');
    expect(world?.version).toBeGreaterThan(0);
    // Otro proceso guarda primero.
    await store.saveWorld('conflicto', world!.state, world!.stateHash, world!.version);

    await expect(
      store.saveWorld('conflicto', world!.state, world!.stateHash, world!.version),
    ).rejects.toThrow(OptimisticConcurrencyError);
  });
});

describe('orden global de ejecución', () => {
  it('un lease vencido de tick menor se reclama antes que un pendiente de tick mayor', async () => {
    const w = worker('orden');
    await w.ensureWorld('s', 0, TICK_MS);
    await w.advanceTime(1);

    await schedule('orden', 'viejo', 1, { handler: 'record' });
    await schedule('orden', 'nuevo', 5, { handler: 'record' });

    // El worker cae con "viejo" arrendado; su lease vence.
    const leased = await store.claimNextJob('orden', 1, 'worker-a', TICK_MS, TICK_MS + 1);
    expect(leased?.id).toBe('viejo');

    // En el tick 5 ambos son ejecutables: gana el de tick menor (orden global).
    const next = await store.claimNextJob('orden', 5, 'worker-b', 5 * TICK_MS, 5 * TICK_MS + 1);
    expect(next?.id).toBe('viejo');
    await store.finishJob('orden', 'viejo', 'done', 'worker-b');

    const after = await store.claimNextJob('orden', 5, 'worker-b', 5 * TICK_MS, 5 * TICK_MS + 1);
    expect(after?.id).toBe('nuevo');
  });

  it('el motor en memoria usa el comparador determinista para ambos índices', () => {
    const engine = RuntimeEngine.create({ seed: 'orden', worldId: 'orden-memoria' });
    engine.schedule({
      id: 'b',
      subsystem: 's',
      handler: 'record',
      runAtTick: 2,
      payload: {},
      dedupeKey: 'b',
      priority: 5,
    });
    engine.schedule({
      id: 'a',
      subsystem: 's',
      handler: 'record',
      runAtTick: 2,
      payload: {},
      dedupeKey: 'a',
      priority: 5,
    });
    engine.schedule({
      id: 'c',
      subsystem: 's',
      handler: 'record',
      runAtTick: 1,
      payload: {},
      dedupeKey: 'c',
      priority: 0,
    });

    const order: string[] = [];
    engine.advance(2, {
      record: (job) => {
        order.push(job.id);
      },
    });

    expect(order).toEqual(['c', 'a', 'b']);
  });
});

describe('outbox e inbox durables', () => {
  it('publica una vez, reintenta el fallo y deduplica la entrega repetida', async () => {
    const w = worker('outbox');
    await w.ensureWorld('s', 0, TICK_MS);
    await w.advanceTime(1);
    await schedule('outbox', 'msg', 1);
    expect(await w.runOnce(TICK_MS)).toBe('executed');

    const published: string[] = [];
    let failsOnce = true;
    const publish = async (message: { id: string }): Promise<void> => {
      if (failsOnce) {
        failsOnce = false;
        throw new Error('transporte caído');
      }
      published.push(message.id);
    };

    expect(await w.drainOutbox(TICK_MS, publish)).toEqual({ published: 0, failed: 1 });
    expect(await w.drainOutbox(TICK_MS, publish)).toEqual({ published: 1, failed: 0 });
    expect(await w.drainOutbox(TICK_MS, publish)).toEqual({ published: 0, failed: 0 });
    expect(published).toHaveLength(1);

    const [message] = await store.loadOutbox('outbox');
    expect(message?.attempts).toBe(1);
    expect(message?.publishedAtMs).toBe(TICK_MS);

    // Inbox: la segunda entrega no vuelve a aplicar el efecto.
    let applied = 0;
    const first = await w.processIncoming('mensaje-1', async () => {
      applied += 1;
      return 'ok';
    });
    const second = await w.processIncoming('mensaje-1', async () => {
      applied += 1;
      return 'otra vez';
    });
    expect(first).toBe('ok');
    expect(second).toBeNull();
    expect(applied).toBe(1);
    expect(await store.hasInbox('outbox', 'mensaje-1')).toBe(true);
  });

  it('rechaza reutilizar una clave de evento con otro contenido en memoria', () => {
    const log = new EventLog('mundo-x');
    const draft = {
      type: 'x',
      version: 1,
      producer: 'p',
      tick: 0,
      payload: { a: 1 },
      idempotencyKey: 'k',
    } as const;

    log.append(draft);
    expect(() => log.append({ ...draft, payload: { a: 2 } })).toThrow(EventError);
    expect(() => log.append({ ...draft, type: 'y' })).toThrow(EventError);
    expect(log.append(draft).duplicate).toBe(true);
    expect(log.length).toBe(1);
  });
});

it('conserva el cursor relativo al origen persistido tras reinicio y corrección del reloj', async () => {
  const epoch = 1_767_225_600_123;
  const first = worker('clock-origin');
  await first.ensureWorld('seed', epoch, TICK_MS);
  expect(await first.advanceWorldToNow(epoch + 5 * TICK_MS)).toMatchObject({
    tick: 5,
    targetTick: 5,
  });
  const next = worker('clock-origin', 'worker-b');
  for (const now of [epoch + TICK_MS, epoch - 1, epoch + 6 * TICK_MS - 1]) {
    expect(await next.advanceWorldToNow(now)).toMatchObject({ tick: 5, advanced: 0 });
  }
  expect(await next.advanceWorldToNow(epoch + 6 * TICK_MS)).toMatchObject({ tick: 6, advanced: 1 });
});
