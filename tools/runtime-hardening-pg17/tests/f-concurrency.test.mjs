import { assert, makeClient, asSqlClient, runtime } from '../lib/harness-imports.mjs';

const { DurableWorker, PostgresRuntimeStore, createJob } = runtime;

function busy(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    /* retraso controlado dentro del handler */
  }
}

async function connect(env) {
  const client = makeClient(env.server, env.database);
  await client.connect();
  return client;
}

async function setupWorld(env, worldId, prefix) {
  const client = await connect(env);
  const store = new PostgresRuntimeStore(asSqlClient(client));
  const w = new DurableWorker({ store, worldId, owner: 'setup', handlers: {} });
  await w.ensureWorld(`seed-${worldId}`);
  await store.upsertJob(worldId, createJob({ id: `${prefix}-1`, subsystem: 's', handler: 'slow', runAtTick: 0, payload: {}, dedupeKey: `${prefix}-1` }));
  await store.upsertJob(worldId, createJob({ id: `${prefix}-2`, subsystem: 's', handler: 'slow', runAtTick: 0, payload: {}, dedupeKey: `${prefix}-2` }));
  await client.end();
}

function makeWorker(env, worldId, owner, client) {
  const store = new PostgresRuntimeStore(asSqlClient(client));
  const handlers = {
    slow: (job, ctx) => {
      ctx.emit({ type: 'job.ran', version: 1, payload: { id: job.id }, key: `evt-${job.id}` });
      ctx.publish({ topic: 'audit', payload: { id: job.id }, key: `out-${job.id}` });
      busy(20);
    },
  };
  return new DurableWorker({ store, worldId, owner, handlers, leaseMs: 30000 });
}

export async function run(suite, env) {
  await suite.test('dos workers en el mismo mundo: ambos terminan, sin conflicto de versión', async () => {
    const worldId = 'conc-same';
    await setupWorld(env, worldId, 'c');

    const ca = await connect(env);
    const cb = await connect(env);
    const wa = makeWorker(env, worldId, 'wa', ca);
    const wb = makeWorker(env, worldId, 'wb', cb);
    const [oa, ob] = await Promise.all([wa.runOnce(0), wb.runOnce(0)]);

    const inspect = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(inspect));
    const events = await store.loadEvents(worldId);
    const job1 = await store.loadJob(worldId, 'c-1');
    const job2 = await store.loadJob(worldId, 'c-2');
    await inspect.end();
    await ca.end();
    await cb.end();

    assert.equal(oa, 'executed');
    assert.equal(ob, 'executed');
    assert.equal(events.length, 2, 'dos efectos, cada uno una vez');
    assert.equal(new Set(events.map((e) => e.idempotencyKey)).size, 2);
    assert.equal(job1?.status, 'done');
    assert.equal(job2?.status, 'done');
    assert.equal(job1?.attempts, 1);
    assert.equal(job2?.attempts, 1);
  });

  await suite.test('dos mundos distintos concurren sin bloquearse entre sí', async () => {
    await setupWorld(env, 'conc-world-a', 'a');
    await setupWorld(env, 'conc-world-b', 'b');

    const ca = await connect(env);
    const cb = await connect(env);
    const wa = makeWorker(env, 'conc-world-a', 'wa', ca);
    const wb = makeWorker(env, 'conc-world-b', 'wb', cb);
    const [oa, ob] = await Promise.all([wa.runOnce(0), wb.runOnce(0)]);
    await ca.end();
    await cb.end();

    assert.equal(oa, 'executed');
    assert.equal(ob, 'executed');

    const inspect = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(inspect));
    const ea = await store.loadEvents('conc-world-a');
    const eb = await store.loadEvents('conc-world-b');
    await inspect.end();
    assert.equal(ea.length, 1);
    assert.equal(eb.length, 1);
    // Secuencias independientes por mundo.
    assert.equal(ea[0].sequence, 1);
    assert.equal(eb[0].sequence, 1);
  });
}
