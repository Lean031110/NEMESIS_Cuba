/**
 * Módulo I — lease durable del outbox contra PostgreSQL 17 real.
 *
 * Cubre: migración 0002 desde cero y como actualización de 0001; reclamación
 * concurrente; expiración y recuperación; fencing por token; fallo de
 * transporte con backoff y dead-letter; caída del publicador tras enviar y
 * antes de confirmar; aislamiento entre mundos, orden y rollback; y la carrera
 * de un publicador lento cuyo lease vence mientras publica.
 */
import {
  assert,
  makeClient,
  asSqlClient,
  readMigrationSql,
  runtime,
} from '../lib/harness-imports.mjs';
import { spawnCrashWorker, waitForTag, killHard } from '../lib/child.mjs';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const { DurableWorker, PostgresRuntimeStore } = runtime;

async function connect(env, database = env.database) {
  const client = makeClient(env.server, database);
  await client.connect();
  return client;
}

async function createWorld(env, worldId) {
  const client = await connect(env);
  const store = new PostgresRuntimeStore(asSqlClient(client));
  const worker = new DurableWorker({ store, worldId, owner: 'setup', handlers: {} });
  await worker.ensureWorld(`seed-${worldId}`);
  await client.end();
}

function message(id, createdAtMs, dedupeKey = id) {
  return { id, topic: 'audit', payload: { id }, dedupeKey, createdAtMs, attempts: 0 };
}

async function appendMessages(env, worldId, messages) {
  const client = await connect(env);
  try {
    const store = new PostgresRuntimeStore(asSqlClient(client));
    await store.appendOutbox(worldId, messages);
  } finally {
    await client.end();
  }
}

function leaseClient(env) {
  const client = makeClient(env.server, env.database);
  return { client, ready: client.connect() };
}

export async function run(suite, env) {
  await suite.test('0002 se aplica desde cero, actualiza 0001 sin perder mensajes y es idempotente', async () => {
    const client = await connect(env, env.migrationDatabase);
    try {
      const sql = asSqlClient(client);
      await sql.exec(readMigrationSql('0001_runtime_core.sql'));
      await client.query(
        `INSERT INTO runtime_world (id, version, tick, epoch_ms, tick_ms, seed, state_hash, state)
         VALUES ('mig-world', 1, 0, 0, 60000, 's', repeat('0', 64), '{}'::jsonb)`,
      );
      await client.query(
        `INSERT INTO runtime_outbox
           (world_id, id, topic, payload, dedupe_key, created_at_ms, attempts, published_at_ms)
         VALUES ('mig-world', 'm1', 'audit', '{"n":1}'::jsonb, 'k1', 10, 0, NULL),
                ('mig-world', 'm2', 'audit', '{"n":2}'::jsonb, 'k2', 20, 1, NULL)`,
      );
      const before = await client.query(
        `SELECT id, topic, payload, dedupe_key, created_at_ms, attempts, published_at_ms
           FROM runtime_outbox ORDER BY id`,
      );

      await sql.exec(readMigrationSql('0002_outbox_durable_lease.sql'));
      await sql.exec(readMigrationSql('0002_outbox_durable_lease.sql'));

      const after = await client.query(
        `SELECT id, topic, payload, dedupe_key, created_at_ms, attempts, published_at_ms
           FROM runtime_outbox ORDER BY id`,
      );
      assert.deepEqual(after.rows, before.rows, 'ningún mensaje cambia ni se pierde');

      const columns = await client.query(
        `SELECT column_name, is_nullable, column_default
           FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'runtime_outbox'`,
      );
      const byName = new Map(columns.rows.map((row) => [row.column_name, row]));
      for (const name of [
        'lease_owner',
        'lease_token',
        'lease_until_ms',
        'next_attempt_ms',
        'max_attempts',
        'last_error',
        'dead_lettered_at_ms',
      ]) {
        assert.ok(byName.has(name), `falta la columna ${name}`);
      }
      assert.equal(byName.get('next_attempt_ms').is_nullable, 'NO');
      assert.equal(byName.get('max_attempts').is_nullable, 'NO');

      const defaults = await client.query(
        `SELECT next_attempt_ms, max_attempts, lease_owner, lease_token, lease_until_ms,
                dead_lettered_at_ms, last_error
           FROM runtime_outbox WHERE id = 'm1'`,
      );
      const row = defaults.rows[0];
      assert.equal(Number(row.next_attempt_ms), 0, 'las filas existentes quedan reclamables ya');
      assert.equal(Number(row.max_attempts), 10);
      assert.equal(row.lease_owner, null);
      assert.equal(row.lease_token, null);
      assert.equal(row.lease_until_ms, null);
      assert.equal(row.dead_lettered_at_ms, null);
      assert.equal(row.last_error, null);
      assert.equal(Number(after.rows[1].attempts), 1, 'los intentos previos se conservan');

      const indexes = await client.query(
        `SELECT indexname FROM pg_indexes
          WHERE schemaname = 'public' AND tablename = 'runtime_outbox'`,
      );
      const names = indexes.rows.map((r) => r.indexname);
      assert.ok(names.includes('runtime_outbox_claim_idx'), 'falta el índice de reclamo');
      assert.ok(names.includes('runtime_outbox_dead_idx'), 'falta el índice de dead-letter');

      // COHERENCIA: dueño sin token ni vencimiento debe violar el CHECK.
      let partialRejected = false;
      try {
        await client.query(`UPDATE runtime_outbox SET lease_owner = 'x' WHERE id = 'm1'`);
      } catch (error) {
        partialRejected = /check/i.test(String(error.message));
      }
      assert.ok(partialRejected, 'un lease parcial (owner sin token/fecha) debe rechazarse');
    } finally {
      await client.end();
    }
  });

  await suite.test('dos publicadores concurrentes no reclaman el mismo mensaje (SKIP LOCKED)', async () => {
    const worldId = 'lease-concurrent';
    await createWorld(env, worldId);
    const ids = ['c0', 'c1', 'c2', 'c3', 'c4'];
    await appendMessages(env, worldId, ids.map((id, index) => message(id, index)));

    const claimed = [];
    const drain = async (owner) => {
      const client = await connect(env);
      const store = new PostgresRuntimeStore(asSqlClient(client));
      try {
        for (;;) {
          const token = `${owner}-tok-${claimed.length}`;
          const lease = await store.claimOutboxMessage({
            worldId,
            owner,
            token,
            nowMs: 0,
            leaseMs: 60_000,
          });
          if (lease === null) break;
          claimed.push(lease.message.id);
          const ok = await store.markOutboxDelivered({
            worldId,
            messageId: lease.message.id,
            owner,
            token,
            publishedAtMs: 10,
          });
          assert.ok(ok, `el dueño ${owner} debe poder confirmar su propio lease`);
        }
      } finally {
        await client.end();
      }
    };

    await Promise.all([drain('pub-a'), drain('pub-b')]);
    assert.equal(claimed.length, 5, 'se reclaman exactamente los 5 mensajes');
    assert.equal(new Set(claimed).size, 5, 'ningún mensaje se reclama dos veces');

    const inspect = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(inspect));
    const state = await store.loadOutboxLeaseState(worldId);
    await inspect.end();
    assert.equal(state.filter((row) => row.publishedAtMs !== undefined).length, 5);
    assert.deepEqual(
      state.map((row) => row.attempts),
      [1, 1, 1, 1, 1],
    );
  });

  await suite.test('un lease vigente bloquea el reclamo; uno vencido lo permite otro publicador', async () => {
    const worldId = 'lease-expiry';
    await createWorld(env, worldId);
    await appendMessages(env, worldId, [message('m', 0)]);

    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    try {
      const first = await store.claimOutboxMessage({
        worldId,
        owner: 'slow',
        token: 'tok-1',
        nowMs: 1_000,
        leaseMs: 500,
      });
      assert.equal(first?.message.id, 'm');
      assert.equal(first?.leaseUntilMs, 1_500);
      assert.equal(first?.message.attempts, 1);

      const blocked = await store.claimOutboxMessage({
        worldId,
        owner: 'other',
        token: 'tok-2',
        nowMs: 1_499,
        leaseMs: 500,
      });
      assert.equal(blocked, null, 'con el lease vigente nadie más lo reclama');

      const recovered = await store.claimOutboxMessage({
        worldId,
        owner: 'other',
        token: 'tok-3',
        nowMs: 1_500,
        leaseMs: 500,
      });
      assert.equal(recovered?.message.id, 'm');
      assert.equal(recovered?.message.attempts, 2, 'el intento se consume al reclamar');
      assert.equal(recovered?.owner, 'other');
      assert.notEqual(recovered?.token, first?.token, 'cada reclamo tiene su propio token');

      const state = await store.loadOutboxLeaseState(worldId);
      assert.equal(state[0].leaseOwner, 'other');
      assert.equal(state[0].leaseToken, 'tok-3');
      assert.equal(state[0].leaseUntilMs, 2_000);
      assert.equal(state[0].publishedAtMs, undefined);
    } finally {
      await client.end();
    }
  });

  await suite.test('fencing: el token viejo no renueva, confirma ni libera aunque reutilice el owner', async () => {
    const worldId = 'lease-fencing';
    await createWorld(env, worldId);
    await appendMessages(env, worldId, [message('f', 0)]);

    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    try {
      const first = await store.claimOutboxMessage({
        worldId,
        owner: 'same-owner',
        token: 'old-token',
        nowMs: 0,
        leaseMs: 100,
      });
      assert.ok(first);

      const second = await store.claimOutboxMessage({
        worldId,
        owner: 'same-owner',
        token: 'new-token',
        nowMs: 100,
        leaseMs: 1_000,
      });
      assert.equal(second?.token, 'new-token');

      assert.equal(
        await store.renewOutboxLease({
          worldId,
          messageId: 'f',
          owner: 'same-owner',
          token: 'old-token',
          nowMs: 150,
          leaseMs: 1_000,
        }),
        false,
        'el token viejo no puede renovar',
      );
      assert.equal(
        await store.markOutboxDelivered({
          worldId,
          messageId: 'f',
          owner: 'same-owner',
          token: 'old-token',
          publishedAtMs: 150,
        }),
        false,
        'el token viejo no puede confirmar',
      );
      assert.equal(
        await store.releaseFailedOutboxLease({
          worldId,
          messageId: 'f',
          owner: 'same-owner',
          token: 'old-token',
          nowMs: 150,
          nextAttemptMs: 1_000,
          lastError: 'obsoleto',
        }),
        'lost',
        'el token viejo no puede liberar',
      );

      const untouched = await store.loadOutboxLeaseState(worldId);
      assert.equal(untouched[0].publishedAtMs, undefined);
      assert.equal(untouched[0].leaseToken, 'new-token');
      assert.equal(untouched[0].lastError, undefined);

      assert.equal(
        await store.renewOutboxLease({
          worldId,
          messageId: 'f',
          owner: 'same-owner',
          token: 'new-token',
          nowMs: 500,
          leaseMs: 1_000,
        }),
        true,
        'el token vigente sí renueva',
      );
      assert.equal(
        await store.markOutboxDelivered({
          worldId,
          messageId: 'f',
          owner: 'same-owner',
          token: 'new-token',
          publishedAtMs: 600,
        }),
        true,
      );
      const done = await store.loadOutboxLeaseState(worldId);
      assert.equal(done[0].publishedAtMs, 600);
      assert.equal(done[0].leaseOwner, undefined);
      assert.equal(done[0].leaseToken, undefined);
    } finally {
      await client.end();
    }
  });

  await suite.test('fallo de transporte: backoff determinista, reintento y dead-letter', async () => {
    const worldId = 'lease-backoff';
    await createWorld(env, worldId);
    await appendMessages(env, worldId, [message('b', 0)]);

    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    try {
      const worker = new DurableWorker({ store, worldId, owner: 'pub', handlers: {} });
      let fail = true;
      const publish = async () => {
        if (fail) {
          fail = false;
          throw new Error('transporte caído');
        }
      };

      const r1 = await worker.drainOutboxLeased(1_000, publish, {
        leaseMs: 500,
        baseBackoffMs: 1_000,
        maxBackoffMs: 4_000,
      });
      assert.deepEqual(r1, { published: 0, failed: 1, dead: 0, leasesLost: 0 });

      const afterFailure = await store.loadOutboxLeaseState(worldId);
      assert.equal(afterFailure[0].attempts, 1);
      assert.equal(afterFailure[0].nextAttemptMs, 2_000, 'backoff = base * 2^(1-1)');
      assert.equal(afterFailure[0].leaseOwner, undefined, 'el lease se libera tras fallar');
      assert.match(String(afterFailure[0].lastError), /transporte: transporte caído/);
      assert.equal(afterFailure[0].publishedAtMs, undefined);

      const tooEarly = await worker.drainOutboxLeased(1_999, publish, {
        leaseMs: 500,
        baseBackoffMs: 1_000,
        maxBackoffMs: 4_000,
      });
      assert.deepEqual(tooEarly, { published: 0, failed: 0, dead: 0, leasesLost: 0 });

      const r2 = await worker.drainOutboxLeased(2_000, publish, {
        leaseMs: 500,
        baseBackoffMs: 1_000,
        maxBackoffMs: 4_000,
      });
      assert.deepEqual(r2, { published: 1, failed: 0, dead: 0, leasesLost: 0 });
      const published = await store.loadOutboxLeaseState(worldId);
      assert.equal(published[0].publishedAtMs, 2_000);
    } finally {
      await client.end();
    }

    // Dead-letter: max_attempts = 2, siempre falla.
    const deadWorld = 'lease-dead';
    await createWorld(env, deadWorld);
    await appendMessages(env, deadWorld, [message('d', 0)]);
    const deadClient = await connect(env);
    const deadStore = new PostgresRuntimeStore(asSqlClient(deadClient));
    try {
      await deadClient.query(
        `UPDATE runtime_outbox SET max_attempts = 2 WHERE world_id = $1 AND id = 'd'`,
        [deadWorld],
      );
      const worker = new DurableWorker({ store: deadStore, worldId: deadWorld, owner: 'pub', handlers: {} });
      const alwaysFail = async () => {
        throw new Error('transporte muerto');
      };
      const first = await worker.drainOutboxLeased(1_000, alwaysFail, {
        leaseMs: 100,
        baseBackoffMs: 100,
        maxBackoffMs: 1_000,
      });
      assert.equal(first.failed, 1);
      const second = await worker.drainOutboxLeased(2_000, alwaysFail, {
        leaseMs: 100,
        baseBackoffMs: 100,
        maxBackoffMs: 1_000,
      });
      assert.equal(second.dead, 1, 'al agotar max_attempts pasa a dead-letter');

      const state = (await deadStore.loadOutboxLeaseState(deadWorld))[0];
      assert.equal(state.attempts, 2);
      assert.equal(state.deadLetteredAtMs, 2_000);
      assert.match(String(state.lastError), /transporte muerto/);
      assert.equal(state.publishedAtMs, undefined);

      const exhausted = await deadStore.claimOutboxMessage({
        worldId: deadWorld,
        owner: 'pub',
        token: 'tok',
        nowMs: 9_999,
        leaseMs: 100,
      });
      assert.equal(exhausted, null, 'un mensaje en dead-letter no se vuelve a reclamar');
      const legacy = await deadStore.loadOutbox(deadWorld);
      assert.equal(legacy.length, 1, 'el mensaje sigue inspeccionable, no se borra');
    } finally {
      await deadClient.end();
    }
  });

  await suite.test('caída del publicador tras enviar y antes del ack: reentrega y efecto único', async () => {
    const worldId = 'lease-crash';
    await createWorld(env, worldId);
    await appendMessages(env, worldId, [message('crashmsg', 0)]);

    const markerDir = mkdtempSync(path.join(tmpdir(), 'nem-lease-'));
    const marker = path.join(markerDir, 'sent.marker');
    const child = spawnCrashWorker(env, {
      mode: 'publisher_lease_crash',
      worldId,
      owner: 'crasher',
      marker,
      leaseMs: 5_000,
      nowMs: 1_000,
    });
    await waitForTag(child, 'SENT');
    await killHard(child);

    assert.equal(readFileSync(marker, 'utf8'), 'sent:crashmsg');
    const inspect = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(inspect));
    const afterCrash = (await store.loadOutboxLeaseState(worldId))[0];
    assert.equal(afterCrash.publishedAtMs, undefined, 'sin ack no queda publicado');
    assert.equal(afterCrash.attempts, 1, 'el intento se consumió al reclamar');
    assert.equal(afterCrash.leaseOwner, 'crasher', 'el lease del proceso muerto permanece');
    assert.equal(afterCrash.leaseUntilMs, 6_000);

    const worker = new DurableWorker({ store, worldId, owner: 'recovery', handlers: {} });
    const delivered = [];
    const report = await worker.drainOutboxLeased(
      6_000,
      async (msg) => {
        delivered.push(msg.id);
      },
      { leaseMs: 1_000 },
    );
    assert.deepEqual(report, { published: 1, failed: 0, dead: 0, leasesLost: 0 });
    assert.deepEqual(delivered, ['crashmsg'], 'el mensaje se reentrega tras la caída');

    let applied = 0;
    const first = await worker.processIncoming('crashmsg', async () => {
      applied += 1;
      return 'ok';
    });
    const second = await worker.processIncoming('crashmsg', async () => {
      applied += 1;
      return 'duplicado';
    });
    await inspect.end();

    assert.equal(first, 'ok');
    assert.equal(second, null, 'la segunda entrega no aplica efecto');
    assert.equal(applied, 1, 'el efecto transaccional ocurre una sola vez');
  });

  await suite.test('aislamiento entre mundos, orden estable y rollback de confirmación', async () => {
    const worldA = 'lease-world-a';
    const worldB = 'lease-world-b';
    await createWorld(env, worldA);
    await createWorld(env, worldB);
    await appendMessages(env, worldA, [
      message('z', 30, 'key-z'),
      message('a', 10, 'key-a'),
      message('m', 20, 'key-m'),
    ]);
    // Mismo id y misma dedupe_key que en el mundo A: debe ser independiente.
    await appendMessages(env, worldB, [message('z', 30, 'key-z')]);

    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    try {
      const order = [];
      for (;;) {
        const lease = await store.claimOutboxMessage({
          worldId: worldA,
          owner: 'a',
          token: `a-${order.length}`,
          nowMs: 0,
          leaseMs: 1_000,
        });
        if (lease === null) break;
        order.push(lease.message.id);
        assert.equal(
          await store.markOutboxDelivered({
            worldId: worldA,
            messageId: lease.message.id,
            owner: 'a',
            token: `a-${order.length - 1}`,
            publishedAtMs: 1,
          }),
          true,
        );
      }
      assert.deepEqual(order, ['a', 'm', 'z'], 'orden por created_at_ms y luego id');

      const bState = await store.loadOutboxLeaseState(worldB);
      assert.equal(bState[0].attempts, 0, 'el mundo B no se toca');
      assert.equal(bState[0].publishedAtMs, undefined);

      // Rollback de confirmación: token incorrecto no marca nada.
      const leaseB = await store.claimOutboxMessage({
        worldId: worldB,
        owner: 'b',
        token: 'right',
        nowMs: 0,
        leaseMs: 1_000,
      });
      assert.equal(leaseB?.message.id, 'z');
      assert.equal(
        await store.markOutboxDelivered({
          worldId: worldB,
          messageId: 'z',
          owner: 'b',
          token: 'wrong',
          publishedAtMs: 5,
        }),
        false,
      );
      assert.equal((await store.loadOutboxLeaseState(worldB))[0].publishedAtMs, undefined);
    } finally {
      await client.end();
    }
  });

  await suite.test('carrera de publicador lento: el lease vence al publicar y otro confirma (at-least-once)', async () => {
    const worldId = 'lease-slow';
    await createWorld(env, worldId);
    await appendMessages(env, worldId, [message('slow-msg', 0)]);

    const slowClient = await connect(env);
    const fastClient = await connect(env);
    const slowStore = new PostgresRuntimeStore(asSqlClient(slowClient));
    const fastStore = new PostgresRuntimeStore(asSqlClient(fastClient));
    try {
      const worker = new DurableWorker({ store: slowStore, worldId, owner: 'slow', handlers: {} });
      const deliveries = [];
      let stolen = null;

      const report = await worker.drainOutboxLeased(
        1_000,
        async (msg) => {
          deliveries.push(msg.id);
          // El "envío" tarda más que el lease: otro publicador lo reclama.
          const other = await fastStore.claimOutboxMessage({
            worldId,
            owner: 'fast',
            token: 'fast-token',
            nowMs: 1_600,
            leaseMs: 1_000,
          });
          stolen = other?.message.id ?? null;
          assert.ok(other, 'el lease vencido permite reclamar a otro publicador');
          assert.equal(
            await fastStore.markOutboxDelivered({
              worldId,
              messageId: msg.id,
              owner: 'fast',
              token: 'fast-token',
              publishedAtMs: 1_600,
            }),
            true,
          );
        },
        { leaseMs: 500 },
      );

      assert.deepEqual(deliveries, ['slow-msg'], 'el publicador lento sí envió');
      assert.equal(stolen, 'slow-msg');
      assert.deepEqual(report, { published: 0, failed: 0, dead: 0, leasesLost: 1 });

      const state = (await slowStore.loadOutboxLeaseState(worldId))[0];
      assert.equal(state.publishedAtMs, 1_600, 'la confirmación válida es la del token vigente');
      assert.equal(state.attempts, 2);
      // Se envió dos veces (lento y rápido): entrega al-menos-una-vez, no exactamente-una.
      assert.equal(deliveries.length, 1);
    } finally {
      await slowClient.end();
      await fastClient.end();
    }
  });
}
