/**
 * Módulo F — concurrencia con bloqueo real de PostgreSQL.
 *
 * No se usa ningún bucle ocupado en JavaScript para fabricar solapamiento: el
 * primer escenario demuestra que un segundo worker espera de verdad a que el
 * primero libere la fila del mundo (`SELECT ... FOR UPDATE` + `pg_sleep` del
 * lado del servidor).
 */
import { assert, makeClient, asSqlClient, runtime } from '../lib/harness-imports.mjs';

const { DurableWorker, PostgresRuntimeStore, createJob } = runtime;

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
  await store.upsertJob(
    worldId,
    createJob({
      id: `${prefix}-1`,
      subsystem: 's',
      handler: 'emit',
      runAtTick: 0,
      payload: {},
      dedupeKey: `${prefix}-1`,
    }),
  );
  await store.upsertJob(
    worldId,
    createJob({
      id: `${prefix}-2`,
      subsystem: 's',
      handler: 'emit',
      runAtTick: 0,
      payload: {},
      dedupeKey: `${prefix}-2`,
    }),
  );
  await client.end();
}

function makeWorker(worldId, owner, client) {
  const store = new PostgresRuntimeStore(asSqlClient(client));
  const handlers = {
    emit: (job, ctx) => {
      ctx.emit({ type: 'job.ran', version: 1, payload: { id: job.id }, key: `evt-${job.id}` });
      ctx.publish({ topic: 'audit', payload: { id: job.id }, key: `out-${job.id}` });
    },
  };
  return new DurableWorker({ store, worldId, owner, handlers, leaseMs: 30000 });
}

export async function run(suite, env) {
  await suite.test(
    'dos workers en el mismo mundo se serializan con un bloqueo real de PostgreSQL',
    async () => {
      const worldId = 'conc-same';
      await setupWorld(env, worldId, 'c');

      const holder = await connect(env);
      const contender = await connect(env);
      const wa = makeWorker(worldId, 'wa', holder);
      const wb = makeWorker(worldId, 'wb', contender);

      try {
        // A bloquea la fila del mundo del lado del servidor durante 250 ms.
        await holder.query('BEGIN');
        await holder.query('SELECT version FROM runtime_world WHERE id = $1 FOR UPDATE', [worldId]);
        const held = holder.query('SELECT pg_sleep(0.25)');

        // B intenta ejecutar mientras A mantiene el bloqueo.
        await new Promise((resolve) => setTimeout(resolve, 25));
        const started = Date.now();
        const outcomeB = wb.runOnce(0);
        await held;
        await holder.query('COMMIT');
        const ob = await outcomeB;
        const waited = Date.now() - started;

        assert.equal(ob, 'executed', 'B ejecuta tras esperar el bloqueo');
        assert.ok(waited >= 150, `B debió esperar el bloqueo del servidor (esperó ${waited} ms)`);

        const oa = await wa.runOnce(0);
        assert.equal(oa, 'executed');

        const inspect = await connect(env);
        const store = new PostgresRuntimeStore(asSqlClient(inspect));
        const events = await store.loadEvents(worldId);
        const job1 = await store.loadJob(worldId, 'c-1');
        const job2 = await store.loadJob(worldId, 'c-2');
        await inspect.end();

        assert.equal(events.length, 2, 'dos efectos, cada uno una vez');
        assert.equal(new Set(events.map((e) => e.idempotencyKey)).size, 2);
        assert.equal(job1?.status, 'done');
        assert.equal(job2?.status, 'done');
        assert.equal(job1?.attempts, 1);
        assert.equal(job2?.attempts, 1);
      } finally {
        await holder.end();
        await contender.end();
      }
    },
  );

  await suite.test('dos mundos distintos concurren sin bloquearse entre sí', async () => {
    await setupWorld(env, 'conc-world-a', 'a');
    await setupWorld(env, 'conc-world-b', 'b');

    const ca = await connect(env);
    const cb = await connect(env);
    const wa = makeWorker('conc-world-a', 'wa', ca);
    const wb = makeWorker('conc-world-b', 'wb', cb);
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
