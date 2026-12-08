import { assert, makeClient, asSqlClient, runtime } from '../lib/harness-imports.mjs';

const { PostgresRuntimeStore, DurableWorker, createJob } = runtime;

async function withStore(env, fn) {
  const client = makeClient(env.server, env.database);
  await client.connect();
  const store = new PostgresRuntimeStore(asSqlClient(client));
  try {
    return await fn(store, client);
  } finally {
    await client.end();
  }
}

async function ensureWorld(env, worldId) {
  const w = new DurableWorker({
    store: new PostgresRuntimeStore(asSqlClient(await connect(env))),
    worldId,
    owner: 'setup',
    handlers: {},
  });
  // conexión dedicada sólo para crear el mundo
  await w.ensureWorld(`seed-${worldId}`);
  await w.loadEngine(); // no-op, mantiene la conexión viva hasta cerrarla abajo
}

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

async function insertJob(env, worldId, job) {
  await withStore(env, async (store) => {
    await store.upsertJob(worldId, job);
  });
}

export async function run(suite, env) {
  void ensureWorld;

  await suite.test('orden determinista: runAtTick asc, priority desc, id asc', async () => {
    const worldId = 'sched-order';
    await createWorld(env, worldId);
    await insertJob(
      env,
      worldId,
      createJob({
        id: 'b',
        subsystem: 's',
        handler: 'h',
        runAtTick: 2,
        priority: 5,
        payload: {},
        dedupeKey: 'b',
      }),
    );
    await insertJob(
      env,
      worldId,
      createJob({
        id: 'a',
        subsystem: 's',
        handler: 'h',
        runAtTick: 2,
        priority: 5,
        payload: {},
        dedupeKey: 'a',
      }),
    );
    await insertJob(
      env,
      worldId,
      createJob({
        id: 'c',
        subsystem: 's',
        handler: 'h',
        runAtTick: 2,
        priority: 0,
        payload: {},
        dedupeKey: 'c',
      }),
    );
    await insertJob(
      env,
      worldId,
      createJob({
        id: 'early',
        subsystem: 's',
        handler: 'h',
        runAtTick: 1,
        priority: 0,
        payload: {},
        dedupeKey: 'early',
      }),
    );

    const order = [];
    await withStore(env, async (store) => {
      for (;;) {
        const job = await store.claimNextJob(worldId, 10, 'w', 0, 1000);
        if (job === null) break;
        order.push(job.id);
        await store.finishJob(worldId, job.id, 'done', 'w');
      }
    });
    assert.deepEqual(order, ['early', 'a', 'b', 'c']);
  });

  await suite.test('dos conexiones independientes nunca reclaman el mismo trabajo', async () => {
    const worldId = 'sched-concurrent';
    await createWorld(env, worldId);
    for (let i = 0; i < 12; i += 1) {
      await insertJob(
        env,
        worldId,
        createJob({
          id: `j-${i}`,
          subsystem: 's',
          handler: 'h',
          runAtTick: 1,
          payload: {},
          dedupeKey: `j-${i}`,
        }),
      );
    }
    const claimed = [];
    const drain = async (owner) => {
      const client = await connect(env);
      const store = new PostgresRuntimeStore(asSqlClient(client));
      try {
        for (;;) {
          const job = await store.claimNextJob(worldId, 10, owner, 0, 100000);
          if (job === null) break;
          claimed.push(job.id);
          await store.finishJob(worldId, job.id, 'done', owner);
        }
      } finally {
        await client.end();
      }
    };
    await Promise.all([drain('wa'), drain('wb')]);
    assert.equal(claimed.length, 12);
    assert.equal(new Set(claimed).size, 12, 'ningún id debe repetirse');
  });

  await suite.test('lease vencido se recupera por otro worker', async () => {
    const worldId = 'sched-lease';
    await createWorld(env, worldId);
    await insertJob(
      env,
      worldId,
      createJob({
        id: 'lease',
        subsystem: 's',
        handler: 'h',
        runAtTick: 1,
        payload: {},
        dedupeKey: 'lease',
      }),
    );
    await withStore(env, async (store) => {
      const first = await store.claimNextJob(worldId, 10, 'wa', 0, 1000);
      assert.equal(first?.attempts, 1);
      assert.equal(first?.leaseOwner, 'wa');
      const second = await store.claimNextJob(worldId, 10, 'wb', 5000, 9000);
      assert.equal(second?.id, 'lease');
      assert.equal(second?.attempts, 2);
      assert.equal(second?.leaseOwner, 'wb');
    });
  });

  await suite.test('dead-letter: intentos agotados en lease vencido', async () => {
    const worldId = 'sched-dead';
    await createWorld(env, worldId);
    await insertJob(
      env,
      worldId,
      createJob({
        id: 'die',
        subsystem: 's',
        handler: 'h',
        runAtTick: 1,
        payload: {},
        dedupeKey: 'die',
        maxAttempts: 1,
      }),
    );
    await withStore(env, async (store) => {
      const first = await store.claimNextJob(worldId, 10, 'wa', 0, 1000);
      assert.equal(first?.attempts, 1);
      const second = await store.claimNextJob(worldId, 10, 'wb', 5000, 9000);
      assert.equal(second, null, 'no debe reclamarse: queda dead');
      const job = await store.loadJob(worldId, 'die');
      assert.equal(job?.status, 'dead');
      assert.equal(job?.attempts, 1);
    });
  });

  await suite.test('dead-letter: pending con intentos agotados pasa a dead', async () => {
    const worldId = 'sched-pending-dead';
    await createWorld(env, worldId);
    await insertJob(
      env,
      worldId,
      createJob({
        id: 'p',
        subsystem: 's',
        handler: 'h',
        runAtTick: 1,
        payload: {},
        dedupeKey: 'p',
        maxAttempts: 1,
      }),
    );
    await withStore(env, async (store) => {
      // Forzar attempts = max manteniendo pending.
      await store.upsertJob(worldId, {
        ...createJob({
          id: 'p',
          subsystem: 's',
          handler: 'h',
          runAtTick: 1,
          payload: {},
          dedupeKey: 'p',
          maxAttempts: 1,
        }),
        status: 'pending',
        attempts: 1,
      });
      const claimed = await store.claimNextJob(worldId, 10, 'w', 0, 1000);
      assert.equal(claimed, null);
      const job = await store.loadJob(worldId, 'p');
      assert.equal(job?.status, 'dead');
    });
  });
}
