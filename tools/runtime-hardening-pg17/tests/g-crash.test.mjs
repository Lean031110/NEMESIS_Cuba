import { assert, makeClient, asSqlClient, runtime, waitFor } from '../lib/harness-imports.mjs';
import { spawnCrashWorker, waitForTag, killHard } from '../lib/child.mjs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const { DurableWorker, PostgresRuntimeStore, createJob } = runtime;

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
  await suite.test(
    'SIGKILL dentro de la transacción: nada parcial, lease permanece, replay recupera',
    async () => {
      const worldId = 'crash-world';
      await createWorld(env, worldId);

      const setup = await connect(env);
      const setupStore = new PostgresRuntimeStore(asSqlClient(setup));
      await setupStore.upsertJob(
        worldId,
        createJob({
          id: 'crashjob',
          subsystem: 's',
          handler: 'crash',
          runAtTick: 0,
          payload: {},
          dedupeKey: 'crashjob',
          maxAttempts: 3,
        }),
      );
      const before = await setupStore.loadWorld(worldId);
      await setup.end();

      const child = spawnCrashWorker(env, { mode: 'worker_crash', worldId, owner: 'crashed' });
      await waitForTag(child, 'IN_HANDLER');
      await killHard(child);

      // Tras la muerte: PostgreSQL revierte la transacción incompleta.
      const inspect = await connect(env);
      const store = new PostgresRuntimeStore(asSqlClient(inspect));
      const settled = await waitFor(
        async () => {
          const events = await store.loadEvents(worldId);
          const job = await store.loadJob(worldId, 'crashjob');
          return events.length === 0 && job?.status === 'leased' && job?.attempts === 1;
        },
        { timeoutMs: 15000 },
      );
      const afterCrash = await store.loadWorld(worldId);
      const eventsAfterCrash = await store.loadEvents(worldId);
      const outboxAfterCrash = await store.loadOutbox(worldId);
      const jobAfterCrash = await store.loadJob(worldId, 'crashjob');

      assert.ok(settled, 'la base debe quedar en estado coherente tras el crash');
      assert.equal(eventsAfterCrash.length, 0, 'sin eventos parcialmente confirmados');
      assert.equal(outboxAfterCrash.length, 0, 'sin outbox parcialmente confirmado');
      assert.equal(afterCrash?.version, before?.version, 'sin actualización parcial del mundo');
      assert.equal(afterCrash?.stateHash, before?.stateHash);
      assert.equal(jobAfterCrash?.status, 'leased', 'el lease permanece registrado');
      assert.equal(jobAfterCrash?.attempts, 1, 'el intento se consumió al reclamar');
      assert.equal(jobAfterCrash?.leaseOwner, 'crashed');
      assert.ok(typeof jobAfterCrash?.leaseUntilMs === 'number');

      // Nuevo worker: el lease venció (nowMs muy futuro) → recupera y ejecuta.
      const handlers = {
        crash: (job, ctx) => {
          ctx.emit({
            type: 'crash.ran',
            version: 1,
            payload: { id: job.id },
            key: `evt-${job.id}`,
          });
          ctx.publish({ topic: 'audit', payload: { id: job.id }, key: `out-${job.id}` });
        },
      };
      const recovery = new DurableWorker({
        store,
        worldId,
        owner: 'recovery',
        handlers,
        leaseMs: 60000,
      });
      const outcome = await recovery.runOnce(Date.now() + 120000);

      const finalEvents = await store.loadEvents(worldId);
      const finalOutbox = await store.loadOutbox(worldId);
      const finalJob = await store.loadJob(worldId, 'crashjob');
      const finalWorld = await store.loadWorld(worldId);
      await inspect.end();

      assert.equal(outcome, 'executed');
      assert.equal(finalEvents.length, 1, 'el efecto se aplicó exactamente una vez');
      assert.equal(finalEvents[0].idempotencyKey, 'evt-crashjob');
      assert.equal(finalOutbox.length, 1);
      assert.equal(finalJob?.status, 'done');
      assert.equal(finalJob?.attempts, 2, 'crash + recuperación = 2 intentos');
      assert.equal(finalWorld?.version, (before?.version ?? 0) + 1);
    },
  );

  await suite.test('SIGKILL con escrituras parciales directas: rollback total', async () => {
    const worldId = 'partial-world';
    await createWorld(env, worldId);
    const before = await (async () => {
      const c = await connect(env);
      const s = new PostgresRuntimeStore(asSqlClient(c));
      const w = await s.loadWorld(worldId);
      await c.end();
      return w;
    })();

    const child = spawnCrashWorker(env, { mode: 'partial_tx', worldId });
    await waitForTag(child, 'IN_TX');
    await killHard(child);

    const inspect = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(inspect));
    const settled = await waitFor(
      async () => {
        const rows = await inspect.query(
          `SELECT
           (SELECT count(*) FROM runtime_events WHERE world_id = $1 AND idempotency_key = 'crash-key') AS ev,
           (SELECT count(*) FROM runtime_outbox WHERE world_id = $1 AND dedupe_key = 'crash-out-key') AS ob`,
          [worldId],
        );
        return Number(rows.rows[0].ev) === 0 && Number(rows.rows[0].ob) === 0;
      },
      { timeoutMs: 15000 },
    );
    const after = await store.loadWorld(worldId);
    await inspect.end();

    assert.ok(settled, 'las escrituras no confirmadas deben desaparecer');
    assert.equal(after?.version, before?.version);
    assert.equal(after?.stateHash, before?.stateHash);
    void mkdtempSync;
    void tmpdir;
    void path;
  });
}
