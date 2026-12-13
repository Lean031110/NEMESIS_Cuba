/**
 * Módulo I — lease durable del outbox contra PostgreSQL real (17 y 18).
 *
 * Cubre: migración 0002 desde cero y como actualización de 0001; reclamación
 * concurrente con contención real en el servidor; vencimiento del lease con el
 * mismo token y sin reclamación intermedia; fencing; reloj inyectable;
 * validación de parámetros; backoff determinista y dead-letter; caída del
 * publicador; heartbeat con envío más largo que el lease; pérdida del lease;
 * fallo de PostgreSQL durante el heartbeat; limpieza de temporizadores;
 * aislamiento entre mundos; y la carrera de un publicador lento.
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

const { DurableWorker, PersistenceError, PostgresRuntimeStore } = runtime;
void PersistenceError;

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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Cliente que falla solo en las consultas de renovación (fallo de BD simulado). */
function renewalFailingClient(client, state) {
  return {
    async query(text, params) {
      if (state.fail && /SET lease_until_ms/.test(text)) {
        throw new Error('conexión perdida (simulada en el límite del cliente)');
      }
      return client.query(text, params);
    },
    async exec(text) {
      await client.query(text);
    },
  };
}

function timeoutResources() {
  const info =
    typeof process.getActiveResourcesInfo === 'function' ? process.getActiveResourcesInfo() : [];
  return info.filter((name) => name === 'Timeout' || name === 'Immediate').length;
}

export async function run(suite, env) {
  await suite.test(
    '0002 se aplica desde cero, actualiza 0001 sin perder mensajes y es idempotente',
    async () => {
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
    },
  );

  await suite.test(
    'concurrencia real: dos publicadores se solapan en el servidor y no duplican mensajes',
    async () => {
      const worldId = 'lease-concurrent';
      await createWorld(env, worldId);
      const total = 12;
      const ids = Array.from({ length: total }, (_, i) => `c${String(i).padStart(2, '0')}`);
      await appendMessages(
        env,
        worldId,
        ids.map((id, index) => message(id, index)),
      );

      // Contención forzada del lado de PostgreSQL: cada UPDATE de una fila del
      // outbox tarda 120 ms. Sin solapamiento real, dos publicadores no podrían
      // repartirse los mensajes en el mismo intervalo.
      const ddl = await connect(env);
      await ddl.query(
        `CREATE OR REPLACE FUNCTION nemesis_test_slow_outbox() RETURNS trigger
       LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(0.12); RETURN NEW; END $$`,
      );
      await ddl.query('DROP TRIGGER IF EXISTS nemesis_test_slow_outbox_trg ON runtime_outbox');
      await ddl.query(
        `CREATE TRIGGER nemesis_test_slow_outbox_trg
         BEFORE UPDATE ON runtime_outbox
         FOR EACH ROW EXECUTE FUNCTION nemesis_test_slow_outbox()`,
      );

      const intervals = [];
      const claimedBy = new Map();

      const drain = async (owner) => {
        const client = await connect(env);
        const store = new PostgresRuntimeStore(asSqlClient(client));
        const mine = [];
        claimedBy.set(owner, mine);
        try {
          for (;;) {
            const started = Date.now();
            const token = `${owner}:${mine.length}`;
            const lease = await store.claimOutboxMessage({
              worldId,
              owner,
              token,
              nowMs: 0,
              leaseMs: 600_000,
            });
            if (lease === null) break;
            mine.push(lease.message.id);
            intervals.push({ owner, start: started, end: Date.now() });
            const ok = await store.markOutboxDelivered({
              worldId,
              messageId: lease.message.id,
              owner,
              token,
              nowMs: 1,
            });
            assert.ok(ok, `el dueño ${owner} debe poder confirmar su propio lease`);
          }
        } finally {
          await client.end();
        }
      };

      try {
        await Promise.all([drain('pub-a'), drain('pub-b')]);
      } finally {
        await ddl.query('DROP TRIGGER IF EXISTS nemesis_test_slow_outbox_trg ON runtime_outbox');
        await ddl.query('DROP FUNCTION IF EXISTS nemesis_test_slow_outbox()');
        await ddl.end();
      }

      const a = claimedBy.get('pub-a') ?? [];
      const b = claimedBy.get('pub-b') ?? [];
      assert.equal(a.length + b.length, total, 'se reclaman exactamente los mensajes');
      assert.equal(new Set([...a, ...b]).size, total, 'ningún mensaje se reclama dos veces');
      assert.ok(a.length > 0 && b.length > 0, 'ambos publicadores trabajaron a la vez');

      // Solapamiento temporal real entre publicadores distintos.
      const overlapped = intervals.some((left, i) =>
        intervals.some(
          (right, j) =>
            i < j && left.owner !== right.owner && left.start < right.end && right.start < left.end,
        ),
      );
      assert.ok(overlapped, 'las ventanas de reclamo de ambos publicadores deben solaparse');

      const inspect = await connect(env);
      const store = new PostgresRuntimeStore(asSqlClient(inspect));
      const state = await store.loadOutboxLeaseState(worldId);
      await inspect.end();
      assert.equal(state.filter((row) => row.publishedAtMs !== undefined).length, total);
      assert.deepEqual(
        state.map((row) => row.attempts),
        Array.from({ length: total }, () => 1),
        'cada fila se reclama una sola vez',
      );
      assert.equal(
        new Set(state.map((row) => row.leaseToken ?? `pub:${row.id}`)).size,
        total,
        'ninguna fila queda bajo dos tokens',
      );
    },
  );

  await suite.test('la nómina posterior espera el reintento y acuse del día anterior', async () => {
    const worldId = 'ordered-daily';
    await createWorld(env, worldId);
    await appendMessages(
      env,
      worldId,
      [2, 1].map((cycle) => ({
        ...message('m' + cycle, 0),
        topic: 'economy.world.daily',
        payload: { cycle },
      })),
    );
    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    try {
      const claim = (nowMs, token) =>
        store.claimOutboxMessage({ worldId, owner: 'daily', token, nowMs, leaseMs: 500 });
      await client.query(
        `INSERT INTO runtime_jobs(world_id,id,subsystem,handler,run_at_tick,payload,dedupe_key,status,lease_owner,lease_until_ms)
        VALUES($1,'earlier','economy','economy.world.daily',0,'{"cycle":0}','earlier','pending',null,null)`,
        [worldId],
      );
      for (const status of ['pending', 'leased', 'dead']) {
        await client.query(
          `UPDATE runtime_jobs SET status=$2,lease_owner='other',lease_until_ms=9999 WHERE world_id=$1`,
          [worldId, status],
        );
        assert.equal(await claim(950, 'blocked-' + status), null);
      }
      await client.query(
        `UPDATE runtime_jobs SET status='pending',lease_owner=NULL,lease_until_ms=NULL WHERE world_id=$1`,
        [worldId],
      );
      const failing = new DurableWorker({
        store,
        worldId,
        owner: 'failing',
        handlers: {
          'economy.world.daily': () => {
            throw new Error('induced');
          },
        },
      });
      assert.equal(await failing.runOnce(951), 'failed');
      await failing.advanceTime(1);
      assert.equal(await failing.runOnce(952), 'failed');
      await failing.advanceTime(2);
      assert.equal(await failing.runOnce(953), 'dead');
      const sql = readFileSync(new URL('../recover-daily-job.sql', import.meta.url), 'utf8');
      const retry = (cycle, tick = 3) =>
        client.query(sql, [worldId, 'earlier', cycle, 'earlier', 3, tick]);
      assert.equal((await retry(0, 0)).rowCount, 0);
      assert.equal((await retry(1)).rowCount, 0);
      assert.equal((await retry(0)).rowCount, 1);
      assert.equal((await retry(0)).rowCount, 0);
      const worker = new DurableWorker({
        store,
        worldId,
        owner: 'repair',
        handlers: {
          'economy.world.daily': (job, ctx) => {
            assert.equal(job.id, 'earlier');
            ctx.publish({
              topic: job.handler,
              payload: { cycle: 0, tick: job.payload.cycle * 1440 },
              key: `${job.dedupeKey}:apply`,
            });
          },
        },
      });
      assert.equal(await worker.runOnce(960), 'executed');
      const sent = [];
      await worker.drainOutboxLeased({
        maxMessages: 1,
        clock: () => 970,
        publish: async (m) => {
          sent.push([m.dedupeKey, m.payload.tick]);
        },
      });
      assert.deepEqual(sent, [['earlier:apply', 0]]);
      assert.equal((await claim(1000, 'first'))?.message.id, 'm1');
      assert.equal(await claim(1200, 'blocked'), null);
      // A terminal predecessor must be redelivered with its original identity, not skipped.
      await client.query(
        `UPDATE runtime_outbox SET attempts=max_attempts,dead_lettered_at_ms=1500,
        lease_owner=NULL,lease_token=NULL,lease_until_ms=NULL WHERE world_id=$1 AND id='m1'`,
        [worldId],
      );
      assert.equal(await claim(1550, 'terminal'), null);
      const recovered = await client.query(
        `UPDATE runtime_outbox SET max_attempts=attempts+1,
        dead_lettered_at_ms=NULL,next_attempt_ms=0 WHERE world_id=$1 AND id='m1' AND published_at_ms IS NULL
        AND lease_owner IS NULL AND dead_lettered_at_ms=1500 AND attempts=max_attempts`,
        [worldId],
      );
      assert.equal(recovered.rowCount, 1);
      assert.equal((await claim(1600, 'retry'))?.message.id, 'm1');
      assert.ok(
        await store.markOutboxDelivered({
          worldId,
          messageId: 'm1',
          owner: 'daily',
          token: 'retry',
          nowMs: 1650,
        }),
      );
      assert.equal((await claim(1700, 'second'))?.message.id, 'm2');
    } finally {
      await client.end();
    }
  });
  await suite.test(
    'un lease vigente bloquea el reclamo; uno vencido lo permite otro publicador',
    async () => {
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
    },
  );

  await suite.test(
    'un lease vencido con el mismo token no renueva, confirma ni libera (sin reclamación intermedia)',
    async () => {
      const worldId = 'lease-same-token-expiry';
      await createWorld(env, worldId);
      await appendMessages(env, worldId, [message('e', 0)]);

      const client = await connect(env);
      const store = new PostgresRuntimeStore(asSqlClient(client));
      const leaseInput = { worldId, messageId: 'e', owner: 'same', token: 'tok-same' };
      try {
        const lease = await store.claimOutboxMessage({
          worldId,
          owner: 'same',
          token: 'tok-same',
          nowMs: 1_000,
          leaseMs: 100,
        });
        assert.equal(lease?.leaseUntilMs, 1_100);

        // Frontera: 1.100 es vencido (<=), 1.099 es vigente (>).
        assert.equal(
          await store.renewOutboxLease({ ...leaseInput, nowMs: 1_100, leaseMs: 500 }),
          false,
          'renovar en el instante de vencimiento debe fallar',
        );
        assert.equal(
          await store.markOutboxDelivered({ ...leaseInput, nowMs: 1_100 }),
          false,
          'confirmar un lease vencido debe fallar',
        );
        assert.equal(
          await store.releaseFailedOutboxLease({
            ...leaseInput,
            nowMs: 1_100,
            nextAttemptMs: 5_000,
            lastError: 'tarde',
          }),
          'lost',
          'liberar un lease vencido debe fallar',
        );

        const untouched = (await store.loadOutboxLeaseState(worldId))[0];
        assert.equal(untouched.publishedAtMs, undefined, 'no se confirma con un lease vencido');
        assert.equal(untouched.leaseToken, 'tok-same', 'el token no cambia');
        assert.equal(untouched.leaseOwner, 'same', 'el dueño no cambia');
        assert.equal(untouched.leaseUntilMs, 1_100, 'la renovación rechazada no escribe la fila');
        assert.equal(untouched.nextAttemptMs, 0, 'la liberación rechazada no aplica backoff');
        assert.equal(untouched.lastError, undefined, 'la liberación rechazada no deja error');

        // Justo antes del vencimiento el mismo token sí conserva la autoridad.
        assert.equal(
          await store.renewOutboxLease({ ...leaseInput, nowMs: 1_099, leaseMs: 50 }),
          true,
        );
        assert.equal(
          await store.markOutboxDelivered({ ...leaseInput, nowMs: 1_100 }),
          true,
          'con el lease renovado hasta 1.149 la confirmación en 1.100 es válida',
        );
        const done = (await store.loadOutboxLeaseState(worldId))[0];
        assert.equal(done.publishedAtMs, 1_100);
      } finally {
        await client.end();
      }
    },
  );

  await suite.test(
    'fencing: el token viejo no renueva, confirma ni libera aunque reutilice el owner',
    async () => {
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
            nowMs: 150,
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
            nowMs: 600,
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
    },
  );

  await suite.test(
    'parámetros inválidos fallan antes de SQL y no alteran ninguna fila',
    async () => {
      const worldId = 'lease-validation';
      await createWorld(env, worldId);
      await appendMessages(env, worldId, [message('v', 0)]);

      const client = await connect(env);
      const store = new PostgresRuntimeStore(asSqlClient(client));
      try {
        const base = { worldId, owner: 'p', token: 't', nowMs: 100, leaseMs: 1_000 };
        await assert.rejects(store.claimOutboxMessage({ ...base, leaseMs: 0 }), /lease/i);
        await assert.rejects(store.claimOutboxMessage({ ...base, leaseMs: -5 }), /lease/i);
        await assert.rejects(store.claimOutboxMessage({ ...base, leaseMs: 1.5 }), /lease/i);
        await assert.rejects(store.claimOutboxMessage({ ...base, nowMs: -1 }), /reclamo/i);
        await assert.rejects(store.claimOutboxMessage({ ...base, nowMs: 1.25 }), /reclamo/i);
        await assert.rejects(
          store.claimOutboxMessage({ ...base, nowMs: Number.MAX_SAFE_INTEGER, leaseMs: 10 }),
          /desborda/i,
        );
        await assert.rejects(
          store.claimOutboxMessage({ ...base, owner: '   ' }),
          /owner no vacío|owner/i,
        );
        await assert.rejects(store.claimOutboxMessage({ ...base, token: '' }), /token/i);

        const worker = new DurableWorker({ store, worldId, owner: 'p', handlers: {} });
        const publish = async () => {};
        await assert.rejects(worker.drainOutboxLeased({ publish, leaseMs: 0 }), /lease/i);
        await assert.rejects(
          worker.drainOutboxLeased({ publish, maxMessages: -1 }),
          /maxMessages/i,
        );
        await assert.rejects(
          worker.drainOutboxLeased({ publish, baseBackoffMs: 500, maxBackoffMs: 100 }),
          /maxBackoffMs/i,
        );
        await assert.rejects(
          worker.drainOutboxLeased({ publish, heartbeatIntervalMs: 0 }),
          /heartbeatIntervalMs/i,
        );
        await assert.rejects(worker.drainOutboxLeased({ publish, clock: () => -1 }), /reloj/i);
        await assert.rejects(worker.drainOutboxLeased({ unicamenteInvalido: true }), /publish/i);

        // maxMessages = 0 no reclama nada.
        const report = await worker.drainOutboxLeased({ publish, maxMessages: 0 });
        assert.deepEqual(report, { published: 0, failed: 0, dead: 0, leasesLost: 0 });

        const state = (await store.loadOutboxLeaseState(worldId))[0];
        assert.equal(state.attempts, 0, 'ningún reclamo inválido consumió un intento');
        assert.equal(state.leaseOwner, undefined);
        assert.equal(state.nextAttemptMs, 0);
      } finally {
        await client.end();
      }
    },
  );

  await suite.test(
    'fallo de transporte: backoff determinista, reintento y dead-letter',
    async () => {
      const worldId = 'lease-backoff';
      await createWorld(env, worldId);
      await appendMessages(env, worldId, [message('b', 0)]);

      const client = await connect(env);
      const store = new PostgresRuntimeStore(asSqlClient(client));
      try {
        const worker = new DurableWorker({ store, worldId, owner: 'pub', handlers: {} });
        let now = 1_000;
        let fail = true;
        const publish = async () => {
          if (fail) {
            fail = false;
            throw new Error('transporte caído');
          }
        };
        const clock = () => now;
        const options = {
          publish,
          clock,
          leaseMs: 500,
          baseBackoffMs: 1_000,
          maxBackoffMs: 4_000,
        };

        const r1 = await worker.drainOutboxLeased(options);
        assert.deepEqual(r1, { published: 0, failed: 1, dead: 0, leasesLost: 0 });

        const afterFailure = await store.loadOutboxLeaseState(worldId);
        assert.equal(afterFailure[0].attempts, 1);
        assert.equal(afterFailure[0].nextAttemptMs, 2_000, 'backoff = base * 2^(1-1)');
        assert.equal(afterFailure[0].leaseOwner, undefined, 'el lease se libera tras fallar');
        assert.match(String(afterFailure[0].lastError), /transporte: transporte caído/);
        assert.equal(afterFailure[0].publishedAtMs, undefined);

        now = 1_999;
        const tooEarly = await worker.drainOutboxLeased(options);
        assert.deepEqual(tooEarly, { published: 0, failed: 0, dead: 0, leasesLost: 0 });

        now = 2_000;
        const r2 = await worker.drainOutboxLeased(options);
        assert.deepEqual(r2, { published: 1, failed: 0, dead: 0, leasesLost: 0 });
        const published = await store.loadOutboxLeaseState(worldId);
        assert.equal(
          published[0].publishedAtMs,
          2_000,
          'la confirmación usa el reloj actual, no la hora del primer reclamo',
        );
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
        const worker = new DurableWorker({
          store: deadStore,
          worldId: deadWorld,
          owner: 'pub',
          handlers: {},
        });
        const alwaysFail = async () => {
          throw new Error('transporte muerto');
        };
        let now = 1_000;
        const options = {
          publish: alwaysFail,
          clock: () => now,
          leaseMs: 100,
          baseBackoffMs: 100,
          maxBackoffMs: 1_000,
        };
        const first = await worker.drainOutboxLeased(options);
        assert.equal(first.failed, 1);
        now = 2_000;
        const second = await worker.drainOutboxLeased(options);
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
    },
  );

  await suite.test(
    'caída del publicador tras enviar y antes del ack: reentrega y efecto único',
    async () => {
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
      const report = await worker.drainOutboxLeased({
        clock: () => 6_000,
        publish: async (msg) => {
          delivered.push(msg.id);
        },
        leaseMs: 1_000,
      });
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
    },
  );

  await suite.test(
    'aislamiento entre mundos, orden estable y rollback de confirmación',
    async () => {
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
              nowMs: 1,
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
            nowMs: 5,
          }),
          false,
        );
        assert.equal((await store.loadOutboxLeaseState(worldB))[0].publishedAtMs, undefined);
      } finally {
        await client.end();
      }
    },
  );

  await suite.test(
    'heartbeat: un envío más largo que el lease se confirma y limpia sus temporizadores',
    async () => {
      const worldId = 'lease-heartbeat';
      await createWorld(env, worldId);
      await appendMessages(env, worldId, [message('hb', 0)]);

      const client = await connect(env);
      const store = new PostgresRuntimeStore(asSqlClient(client));
      try {
        const worker = new DurableWorker({ store, worldId, owner: 'hb', handlers: {} });
        const startedAt = Date.now();
        const baselineTimers = timeoutResources();
        const renewals = [];
        const originalRenew = store.renewOutboxLease.bind(store);
        store.renewOutboxLease = async (input) => {
          const ok = await originalRenew(input);
          renewals.push({ ok, nowMs: input.nowMs });
          return ok;
        };

        const report = await worker.drainOutboxLeased({
          clock: () => Date.now(),
          publish: async () => {
            // 1.8 s con lease de 600 ms: sin heartbeat el lease vencería. El
            // margen cubre la latencia de una renovación en CI lento.
            await sleep(1_800);
          },
          leaseMs: 600,
          heartbeatIntervalMs: 50,
        });

        assert.deepEqual(report, { published: 1, failed: 0, dead: 0, leasesLost: 0 });
        assert.ok(renewals.length >= 4, `debe renovar varias veces (${renewals.length})`);
        assert.ok(
          renewals.every((row) => row.ok),
          'todas las renovaciones conservan el token',
        );

        const state = (await store.loadOutboxLeaseState(worldId))[0];
        assert.ok(typeof state.publishedAtMs === 'number');
        assert.ok(state.publishedAtMs >= startedAt, 'la confirmación usa el reloj actual');
        assert.equal(state.leaseOwner, undefined, 'el lease se libera al confirmar');

        // Sin temporizadores residuales del heartbeat.
        await sleep(50);
        assert.ok(
          timeoutResources() <= baselineTimers,
          `quedaron temporizadores activos (${baselineTimers} → ${timeoutResources()})`,
        );
      } finally {
        await client.end();
      }
    },
  );

  await suite.test(
    'pérdida del lease durante el envío: aborta, no confirma y cuenta leasesLost',
    async () => {
      const worldId = 'lease-lost-heartbeat';
      await createWorld(env, worldId);
      await appendMessages(env, worldId, [message('lost', 0)]);

      const client = await connect(env);
      const store = new PostgresRuntimeStore(asSqlClient(client));
      try {
        const worker = new DurableWorker({ store, worldId, owner: 'loser', handlers: {} });
        let aborted = false;

        const report = await worker.drainOutboxLeased({
          clock: () => Date.now(),
          publish: async (_msg, signal) => {
            // Otro publicador roba la concesión (fencing) mientras enviamos y la
            // completa: el mensaje queda publicado por el token vigente.
            await sleep(100);
            await client.query(
              `UPDATE runtime_outbox
                SET lease_owner = 'thief', lease_token = 'thief-token',
                    lease_until_ms = $2
              WHERE world_id = $1 AND id = 'lost'`,
              [worldId, Date.now() + 5_000],
            );
            await client.query(
              `UPDATE runtime_outbox
                SET published_at_ms = $2, lease_owner = NULL, lease_token = NULL,
                    lease_until_ms = NULL
              WHERE world_id = $1 AND id = 'lost' AND lease_token = 'thief-token'`,
              [worldId, Date.now() + 5_001],
            );
            await sleep(200);
            aborted = signal.aborted;
          },
          leaseMs: 100,
          heartbeatIntervalMs: 25,
        });

        assert.deepEqual(report, { published: 0, failed: 0, dead: 0, leasesLost: 1 });
        assert.equal(aborted, true, 'el AbortSignal avisa al transporte');

        const state = (await store.loadOutboxLeaseState(worldId))[0];
        assert.ok(
          typeof state.publishedAtMs === 'number',
          'la confirmación es la del publicador que sí tenía el lease',
        );
        assert.equal(state.leaseToken, undefined, 'el ganador limpia su token al confirmar');
        assert.equal(
          state.nextAttemptMs,
          0,
          'quien pierde el lease no aplica backoff de transporte',
        );
        assert.equal(state.attempts, 1, 'un único intento: no se re-reclama en el mismo drenaje');
      } finally {
        await client.end();
      }
    },
  );

  await suite.test(
    'fallo de PostgreSQL durante el heartbeat: error de persistencia, no de transporte',
    async () => {
      const worldId = 'lease-heartbeat-db';
      await createWorld(env, worldId);
      await appendMessages(env, worldId, [message('hbd', 0)]);

      const client = await connect(env);
      const state = { fail: true };
      const flaky = renewalFailingClient(client, state);
      const store = new PostgresRuntimeStore(flaky);
      try {
        const worker = new DurableWorker({ store, worldId, owner: 'hbdb', handlers: {} });

        let error = null;
        try {
          await worker.drainOutboxLeased({
            clock: () => Date.now(),
            publish: async () => {
              await sleep(250);
            },
            leaseMs: 120,
            heartbeatIntervalMs: 30,
          });
        } catch (caught) {
          error = caught;
        }

        assert.ok(error, 'un fallo de base de datos en el heartbeat debe lanzar');
        assert.equal(error.name, 'PersistenceError', 'se propaga como error de persistencia');
        assert.match(String(error.message), /renovación del lease/);
        assert.doesNotMatch(
          String(error.message),
          /transporte:/,
          'no se disfraza de fallo de transporte',
        );

        state.fail = false;
        const row = (await store.loadOutboxLeaseState(worldId))[0];
        assert.equal(row.publishedAtMs, undefined, 'no se confirma a ciegas');
        assert.equal(row.attempts, 1, 'el intento del reclamo se conserva para el reintento');
        assert.equal(row.nextAttemptMs, 0, 'no se libera con un backoff de transporte');
        assert.equal(row.leaseOwner, 'hbdb', 'el lease queda para que venza y se reintente');
        assert.equal(row.lastError, undefined);
      } finally {
        await client.end();
      }
    },
  );

  await suite.test(
    'carrera de publicador lento: el lease vence al publicar y otro confirma (at-least-once)',
    async () => {
      const worldId = 'lease-slow';
      await createWorld(env, worldId);
      await appendMessages(env, worldId, [message('slow-msg', 0)]);

      const slowClient = await connect(env);
      const fastClient = await connect(env);
      const slowStore = new PostgresRuntimeStore(asSqlClient(slowClient));
      const fastStore = new PostgresRuntimeStore(asSqlClient(fastClient));
      try {
        const worker = new DurableWorker({
          store: slowStore,
          worldId,
          owner: 'slow',
          handlers: {},
        });
        const deliveries = [];
        let stolen = null;
        let now = 1_000;

        // Sin heartbeat (intervalo mayor que el envío): el lease vence mientras
        // se publica. Es el límite documentado at-least-once.
        const report = await worker.drainOutboxLeased({
          clock: () => now,
          publish: async (msg) => {
            deliveries.push(msg.id);
            now = 1_600;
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
                nowMs: 1_600,
              }),
              true,
            );
          },
          leaseMs: 500,
          heartbeatIntervalMs: 10_000,
        });

        assert.deepEqual(deliveries, ['slow-msg'], 'el publicador lento sí envió');
        assert.equal(stolen, 'slow-msg');
        assert.deepEqual(report, { published: 0, failed: 0, dead: 0, leasesLost: 1 });

        const state = (await slowStore.loadOutboxLeaseState(worldId))[0];
        assert.equal(state.publishedAtMs, 1_600, 'la confirmación válida es la del token vigente');
        assert.equal(state.attempts, 2);
        assert.equal(deliveries.length, 1);
      } finally {
        await slowClient.end();
        await fastClient.end();
      }
    },
  );
}
