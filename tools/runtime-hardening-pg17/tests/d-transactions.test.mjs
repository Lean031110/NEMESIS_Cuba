import { assert, makeClient, asSqlClient, runtime } from '../lib/harness-imports.mjs';

const { DurableWorker, PostgresRuntimeStore, createJob } = runtime;

async function connect(env) {
  const client = makeClient(env.server, env.database);
  await client.connect();
  return client;
}

export async function run(suite, env) {
  await suite.test('un handler que falla revierte estado, eventos y outbox juntos', async () => {
    const worldId = 'tx-rollback';
    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    const handlers = {
      boom: (job, ctx) => {
        ctx.emit({ type: 'job.ran', version: 1, payload: { id: job.id }, key: `evt-${job.id}` });
        ctx.publish({ topic: 'audit', payload: { id: job.id }, key: `out-${job.id}` });
        throw new Error('fallo controlado');
      },
    };
    const worker = new DurableWorker({ store, worldId, owner: 'tx', handlers, leaseMs: 5000 });
    await worker.ensureWorld('seed-tx');
    await store.upsertJob(
      worldId,
      createJob({
        id: 'j',
        subsystem: 's',
        handler: 'boom',
        runAtTick: 0,
        payload: {},
        dedupeKey: 'j',
      }),
    );

    const before = await store.loadWorld(worldId);
    const outcome = await worker.runOnce(0);
    const after = await store.loadWorld(worldId);
    const events = await store.loadEvents(worldId);
    const outbox = await store.loadOutbox(worldId);
    const job = await store.loadJob(worldId, 'j');
    await client.end();

    assert.equal(outcome, 'failed');
    assert.equal(events.length, 0, 'no debe quedar ningún evento');
    assert.equal(outbox.length, 0, 'no debe quedar ningún mensaje de outbox');
    assert.equal(after?.version, before?.version, 'la versión del mundo no debe cambiar');
    assert.equal(after?.stateHash, before?.stateHash);
    assert.equal(job?.status, 'pending');
    assert.equal(job?.attempts, 1);
    assert.equal(job?.runAtTick, 1, 'reintento determinista runAtTick + attempts');
    assert.match(String(job?.lastError), /fallo controlado/);
  });

  await suite.test(
    'ejecución correcta confirma estado, evento, outbox y cierre atómicamente',
    async () => {
      const worldId = 'tx-success';
      const client = await connect(env);
      const store = new PostgresRuntimeStore(asSqlClient(client));
      const handlers = {
        ok: (job, ctx) => {
          ctx.emit({ type: 'job.ran', version: 1, payload: { id: job.id }, key: `evt-${job.id}` });
          ctx.publish({ topic: 'audit', payload: { id: job.id }, key: `out-${job.id}` });
        },
      };
      const worker = new DurableWorker({ store, worldId, owner: 'tx', handlers, leaseMs: 5000 });
      await worker.ensureWorld('seed-tx-ok');
      await store.upsertJob(
        worldId,
        createJob({
          id: 'k',
          subsystem: 's',
          handler: 'ok',
          runAtTick: 0,
          payload: {},
          dedupeKey: 'k',
        }),
      );
      const before = await store.loadWorld(worldId);

      const outcome = await worker.runOnce(0);
      const after = await store.loadWorld(worldId);
      const events = await store.loadEvents(worldId);
      const outbox = await store.loadOutbox(worldId);
      const job = await store.loadJob(worldId, 'k');
      await client.end();

      assert.equal(outcome, 'executed');
      assert.equal(after?.version, (before?.version ?? 0) + 1);
      assert.equal(events.length, 1);
      assert.equal(outbox.length, 1);
      assert.equal(job?.status, 'done');
      assert.equal(job?.attempts, 1);
    },
  );
}
