import { assert, makeClient, asSqlClient, runtime } from '../lib/harness-imports.mjs';

const { DurableWorker, PostgresRuntimeStore, createJob } = runtime;

export async function run(suite, env) {
  const worldId = 'persist-mundo';

  await suite.test('crea mundo, guarda checkpoint, reinicia y restaura con hash estable', async () => {
    // Proceso 1: crear y avanzar.
    const c1 = makeClient(env.server, env.database);
    await c1.connect();
    const store1 = new PostgresRuntimeStore(asSqlClient(c1));
    const w1 = new DurableWorker({ store: store1, worldId, owner: 'w1', handlers: {}, leaseMs: 5000 });
    await w1.ensureWorld('semilla-persistente', 0, 60000);
    await w1.advanceTime(3);
    await store1.upsertJob(
      worldId,
      createJob({ id: 'later', subsystem: 's', handler: 'record', runAtTick: 10, payload: {}, dedupeKey: 'later' }),
    );
    const stateBefore = await w1.persistedState();
    const versionBefore = (await store1.loadWorld(worldId))?.version;
    await c1.end();

    // Proceso 2: nueva conexión, restaura.
    const c2 = makeClient(env.server, env.database);
    await c2.connect();
    const store2 = new PostgresRuntimeStore(asSqlClient(c2));
    const w2 = new DurableWorker({ store: store2, worldId, owner: 'w2', handlers: {}, leaseMs: 5000 });
    const { engine, version } = await w2.loadEngine();
    const stateAfter = await w2.persistedState();
    await c2.end();

    assert.equal(version, versionBefore);
    assert.equal(engine.clock.tick, 3);
    assert.equal(stateAfter?.clock.tick, stateBefore?.clock.tick);
    assert.deepEqual(stateAfter, stateBefore);
  });

  await suite.test('secuencia de eventos se restaura por mundo y encadena hashes', async () => {
    const client = makeClient(env.server, env.database);
    await client.connect();
    const store = new PostgresRuntimeStore(asSqlClient(client));
    const events = await store.loadEvents(worldId);
    await client.end();
    // Sin eventos aún: la secuencia arranca vacía y consistente.
    assert.ok(Array.isArray(events));
    // Encadenado: cada previousHash = hash anterior (si hubiera).
    for (let i = 1; i < events.length; i += 1) {
      assert.equal(events[i].previousHash, events[i - 1].hash);
    }
  });

  await suite.test('un checkpoint guardado no cambia tras recargar el motor', async () => {
    const client = makeClient(env.server, env.database);
    await client.connect();
    const store = new PostgresRuntimeStore(asSqlClient(client));
    const world = await store.loadWorld(worldId);
    await client.end();
    assert.ok(world);
    const restored = runtime.RuntimeEngine.restore({
      state: world.state,
      stateHash: world.stateHash,
      events: [],
    });
    assert.equal(restored.stateHash(), world.stateHash);
  });
}
