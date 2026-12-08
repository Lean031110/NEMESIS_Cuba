import { assert, makeClient, asSqlClient, runtime } from '../lib/harness-imports.mjs';

const { DurableWorker, EventLog, PostgresRuntimeStore } = runtime;

async function connect(env) {
  const client = makeClient(env.server, env.database);
  await client.connect();
  return client;
}

async function createWorld(env, worldId) {
  const client = await connect(env);
  const store = new PostgresRuntimeStore(asSqlClient(client));
  const w = new DurableWorker({ store, worldId, owner: 'setup', handlers: {} });
  await w.ensureWorld(`seed-${worldId}`);
  await client.end();
}

export async function run(suite, env) {
  await suite.test('evento idéntico repetido no duplica', async () => {
    const worldId = 'idem-event';
    await createWorld(env, worldId);
    const log = new EventLog(worldId);
    const { record } = log.append({
      type: 'x',
      version: 1,
      producer: 'p',
      tick: 0,
      payload: { a: 1 },
      idempotencyKey: 'k1',
    });
    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    const first = await store.appendEvents(worldId, [record]);
    const second = await store.appendEvents(worldId, [record]);
    const events = await store.loadEvents(worldId);
    await client.end();
    assert.equal(first, 1);
    assert.equal(second, 0);
    assert.equal(events.length, 1);
  });

  await suite.test('misma clave de evento con contenido distinto falla', async () => {
    const worldId = 'idem-event-bad';
    await createWorld(env, worldId);
    const log = new EventLog(worldId);
    const { record } = log.append({
      type: 'x',
      version: 1,
      producer: 'p',
      tick: 0,
      payload: { a: 1 },
      idempotencyKey: 'k2',
    });
    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    await store.appendEvents(worldId, [record]);
    const conflicting = { ...record, sequence: 2, id: 'otro-id', payload: { a: 2 } };
    let error = null;
    try {
      await store.appendEvents(worldId, [conflicting]);
    } catch (e) {
      error = e;
    }
    await client.end();
    assert.ok(error instanceof runtime.PersistenceError, 'debe lanzar PersistenceError');
  });

  await suite.test('outbox idéntico repetido no duplica', async () => {
    const worldId = 'idem-outbox';
    await createWorld(env, worldId);
    const msg = {
      id: 'm1',
      topic: 'audit',
      payload: { n: 1 },
      dedupeKey: 'ok1',
      createdAtMs: 0,
      attempts: 0,
    };
    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    const first = await store.appendOutbox(worldId, [msg]);
    const second = await store.appendOutbox(worldId, [msg]);
    const rows = await store.loadOutbox(worldId);
    await client.end();
    assert.equal(first, 1);
    assert.equal(second, 0);
    assert.equal(rows.length, 1);
  });

  await suite.test('misma clave de outbox con payload distinto falla', async () => {
    const worldId = 'idem-outbox-bad';
    await createWorld(env, worldId);
    const base = {
      id: 'm2',
      topic: 'audit',
      payload: { n: 1 },
      dedupeKey: 'ok2',
      createdAtMs: 0,
      attempts: 0,
    };
    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    await store.appendOutbox(worldId, [base]);
    let error = null;
    try {
      await store.appendOutbox(worldId, [{ ...base, payload: { n: 2 } }]);
    } catch (e) {
      error = e;
    }
    await client.end();
    assert.ok(error instanceof runtime.PersistenceError);
  });

  await suite.test('el mismo mensaje en mundos distintos es independiente', async () => {
    const wa = 'idem-world-a';
    const wb = 'idem-world-b';
    await createWorld(env, wa);
    await createWorld(env, wb);
    const msg = {
      id: 'same',
      topic: 'audit',
      payload: { n: 1 },
      dedupeKey: 'same-key',
      createdAtMs: 0,
      attempts: 0,
    };
    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    const a = await store.appendOutbox(wa, [msg]);
    const b = await store.appendOutbox(wb, [msg]);
    const rowsA = await store.loadOutbox(wa);
    const rowsB = await store.loadOutbox(wb);
    await client.end();
    assert.equal(a, 1);
    assert.equal(b, 1);
    assert.equal(rowsA.length, 1);
    assert.equal(rowsB.length, 1);
  });
}
