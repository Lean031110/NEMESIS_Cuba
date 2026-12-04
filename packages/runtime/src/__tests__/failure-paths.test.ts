import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

import {
  DurableWorker,
  EventError,
  EventLog,
  PersistenceError,
  PostgresRuntimeStore,
  applySchema,
  createJob,
  type SqlClient,
} from '../index.js';

const SCHEMA_SQL = readFileSync(
  new URL('../../../../db/migrations/0001_runtime_core.sql', import.meta.url),
  'utf8',
);

let pg: PGlite;
let store: PostgresRuntimeStore;

beforeAll(async () => {
  pg = new PGlite();
  await applySchema(pg as unknown as SqlClient, SCHEMA_SQL);
  store = new PostgresRuntimeStore(pg as unknown as SqlClient);
});

afterAll(async () => {
  await pg.close();
});

describe('caminos de error de la persistencia', () => {
  it('una transacción fallida no deja nada escrito', async () => {
    const worker = new DurableWorker({
      store,
      worldId: 'tx',
      owner: 'w',
      handlers: {},
      leaseMs: 1000,
    });
    await worker.ensureWorld('s');

    await expect(
      store.transaction(async () => {
        await store.saveWorld('tx', (await store.loadWorld('tx'))!.state, 'f'.repeat(64), 1);
        throw new Error('fallo a mitad');
      }),
    ).rejects.toThrow('fallo a mitad');

    const world = await store.loadWorld('tx');
    expect(world?.version).toBe(1);
    expect(world?.stateHash).not.toBe('f'.repeat(64));
  });

  it('rechaza operaciones sobre filas inexistentes', async () => {
    const worker = new DurableWorker({
      store,
      worldId: 'errores',
      owner: 'w',
      handlers: {},
      leaseMs: 1000,
    });
    await worker.ensureWorld('s');

    await expect(store.markOutboxPublished('errores', 'no-existe', 1)).rejects.toThrow(
      PersistenceError,
    );
    await expect(store.failOutbox('errores', 'no-existe')).rejects.toThrow(PersistenceError);
    await expect(store.finishJob('errores', 'no-existe', 'done')).rejects.toThrow(PersistenceError);
    await expect(store.deferJob('errores', 'no-existe', 5, 'x')).rejects.toThrow(PersistenceError);
    expect(await store.loadJob('errores', 'no-existe')).toBeNull();
    expect(await store.hasInbox('errores', 'no-existe')).toBe(false);
    expect(await worker.persistedState()).not.toBeNull();
  });

  it('el inbox acepta una sola vez y el worker exige un mundo existente', async () => {
    const worker = new DurableWorker({
      store,
      worldId: 'inbox',
      owner: 'w',
      handlers: {},
      leaseMs: 1000,
    });
    await worker.ensureWorld('s');
    expect(await store.recordInbox('inbox', 'm1')).toBe(true);
    expect(await store.recordInbox('inbox', 'm1')).toBe(false);

    const missing = new DurableWorker({
      store,
      worldId: 'no-existe',
      owner: 'w',
      handlers: {},
      leaseMs: 1000,
    });
    expect(await missing.persistedState()).toBeNull();
    await expect(missing.runOnce(0)).rejects.toThrow(PersistenceError);
    expect(await missing.drainOutbox(0, async () => undefined)).toEqual({ published: 0, failed: 0 });
  });

  it('ensureWorld es idempotente y valida sus argumentos', async () => {
    const worker = new DurableWorker({
      store,
      worldId: 'idem',
      owner: 'w',
      handlers: {},
      leaseMs: 1000,
    });
    await worker.ensureWorld('semilla');
    const first = await store.loadWorld('idem');
    await worker.ensureWorld('otra-semilla');
    const second = await store.loadWorld('idem');
    expect(second?.version).toBe(first?.version);

    expect(() => new DurableWorker({ store, worldId: ' ', owner: new DurableWorker({ store, worldId: 'ok', owner: 'w', handlers: {} }).worldId, handlers: {} })).toThrow(
      PersistenceError,
    );
    expect(() => new DurableWorker({ store, worldId: 'x', owner: '', handlers: {} })).toThrow(
      PersistenceError,
    );
  });

  it('un trabajo agotado no se reclama aunque siga pendiente', async () => {
    const worker = new DurableWorker({
      store,
      worldId: 'agotado',
      owner: 'w',
      handlers: {},
      leaseMs: 1000,
    });
    await worker.ensureWorld('s');
    await worker.advanceTime(1);
    await store.upsertJob(
      'agotado',
      createJob({
        id: 'tope',
        subsystem: 's',
        handler: 'cualquiera',
        runAtTick: 1,
        payload: {},
        dedupeKey: 'tope',
        maxAttempts: 1,
      }),
    );

    // El esquema impide superar max_attempts: el reclamo deja el trabajo en dead.
    expect(await worker.runOnce(60_000)).toBe('dead');
    const job = await store.loadJob('agotado', 'tope');
    expect(job?.status).toBe('dead');
    expect(job?.attempts).toBe(1);
  });
});

describe('caminos de error del log de eventos', () => {
  const draft = {
    type: 'x',
    version: 1,
    producer: 'p',
    tick: 0,
    payload: {},
    idempotencyKey: 'k',
  } as const;

  it('rechaza ámbitos vacíos y cargas incoherentes', () => {
    expect(() => new EventLog(' ')).toThrow(EventError);

    const log = new EventLog('w');
    const record = log.append(draft).record;

    expect(() => new EventLog('w').load([{ ...record, sequence: 7 }])).toThrow(EventError);
    expect(() => new EventLog('w').load([{ ...record, previousHash: 'a'.repeat(64) }])).toThrow(
      EventError,
    );
    expect(() =>
      new EventLog('w').load([record, { ...record, sequence: 2, idempotencyKey: 'k' }]),
    ).toThrow(EventError);
  });

  it('rechaza publicaciones y fallos de mensajes desconocidos', async () => {
    const { Outbox } = await import('../index.js');
    const outbox = new Outbox('w');
    expect(() => outbox.markPublished('nada', 0)).toThrow(EventError);
    expect(() => outbox.fail('nada')).toThrow(EventError);
    expect(() => outbox.truncate(9)).toThrow(EventError);
  });
});
