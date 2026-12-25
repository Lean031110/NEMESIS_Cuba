/**
 * Laboratorio de integración P1: API + migraciones + worker contra un
 * PostgreSQL **real**.
 *
 * Reutiliza el arranque de PostgreSQL del laboratorio de runtime (binarios
 * locales o `NEMESIS_TEST_PG_URL`). Cada prueba usa una base desechable
 * creada y borrada por el propio laboratorio; no hay datos reales.
 *
 * Ejecutar (desde la raíz, tras `npm run build`):
 *   node tools/p1-foundation/run.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import net from 'node:net';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import { createSuite } from '../runtime-hardening-pg17/lib/harness.mjs';
import {
  DurableWorker,
  MIGRATION_LOCK_KEY,
  MigrationError,
  PostgresRuntimeStore,
  createJob,
  createPgPool,
  loadMigrations,
  migrationIdentities,
  parseMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { buildApp } from '../../services/api/dist/app.js';
import { EconomyStore } from '../../packages/economy-store/dist/index.js';
import { EconomyWorldStore } from '../../packages/economy-world/dist/index.js';
import {
  createEconomyOutboxPublisher,
  economyWindows,
} from '../../services/worker/dist/economy.js';
import { createHandlers, createJsonlPublisher } from '../../services/worker/dist/handlers.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;

function admin(server) {
  return createPgPool({
    connectionString: connectionString(server, 'postgres'),
    maxConnections: 1,
    applicationName: 'nemesis-p1-admin',
  });
}

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

async function freshDatabase(server, suffix) {
  const name = `p1_${suffix}_${RUN_ID}`;
  assert.match(name, /^[a-z_][a-z0-9_]*$/, 'nombre de base seguro');
  const pool = admin(server);
  try {
    await pool.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await pool.query(`CREATE DATABASE ${name}`);
  } finally {
    await pool.end();
  }
  return { name, url: connectionString(server, name) };
}

async function dropDatabase(server, name) {
  const pool = admin(server);
  try {
    await pool.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  } finally {
    await pool.end();
  }
}

function poolFor(url, extra = {}) {
  return createPgPool({
    connectionString: url,
    maxConnections: 2,
    applicationName: 'nemesis-p1-test',
    ...extra,
  });
}

async function main() {
  assert.ok(
    readdirSync(MIGRATIONS_DIR).some((name) => name.endsWith('_runtime_core.sql')),
    'faltan las migraciones del runtime',
  );

  const server = await startPostgres({ database: `p1_admin_${RUN_ID}` });
  const created = [];
  console.log(`PostgreSQL: ${server.version} (${server.source})`);

  const files = loadMigrations(MIGRATIONS_DIR);
  console.log(`Migraciones: ${files.map((file) => file.version).join(', ')}`);
  assert.ok(files.length >= 2, 'se esperan al menos dos migraciones versionadas');
  assert.equal(MIGRATION_LOCK_KEY > 0, true);

  let passed = 0;
  let failed = 0;
  // Filtro opcional para depurar un grupo sin repetir todo el laboratorio.
  const only = (process.env['P1_LAB_ONLY'] ?? '').trim().toLowerCase();
  async function group(name, fn) {
    if (only !== '' && !name.toLowerCase().includes(only)) {
      return;
    }
    const suite = createSuite(name);
    console.log(`\n▶ ${name}`);
    try {
      await fn(suite);
    } catch (error) {
      console.log(`  ✗ el grupo lanzó fuera de una prueba: ${error.message}`);
      suite.results.push({ title: 'grupo', status: 'fail', ms: 0, error: error.message });
    }
    passed += suite.results.filter((r) => r.status === 'pass').length;
    failed += suite.results.filter((r) => r.status === 'fail').length;
  }

  try {
    await group('migraciones', async (suite) => {
      await suite.test('aplica el esquema desde cero y es idempotente', async () => {
        const { name, url } = await freshDatabase(server, 'migrate');
        created.push(name);
        const pool = poolFor(url);
        const client = await pool.connect();
        try {
          const first = await runMigrations(sqlClientFrom(client), files);
          assert.equal(first.applied.length, files.length);
          assert.equal(first.pending.length, 0);

          const second = await runMigrations(sqlClientFrom(client), files);
          assert.equal(second.applied.length, 0);
          assert.equal(second.alreadyApplied.length, files.length);
        } finally {
          client.release();
          await pool.end();
        }
      });

      await suite.test('dry-run no escribe nada', async () => {
        const { name, url } = await freshDatabase(server, 'dry');
        created.push(name);
        const pool = poolFor(url);
        try {
          const client = await pool.connect();
          const report = await runMigrations(sqlClientFrom(client), files, { dryRun: true });
          client.release();
          assert.equal(report.applied.length, 0);
          assert.equal(report.pending.length, files.length);
          const table = await pool.query(
            `SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists`,
          );
          assert.equal(table.rows[0].exists, false, 'dry-run no crea el historial');
        } finally {
          await pool.end();
        }
      });

      await suite.test('detecta un checksum alterado sin filtrar credenciales', async () => {
        const { name, url } = await freshDatabase(server, 'checksum');
        created.push(name);
        const pool = poolFor(url);
        try {
          const client = await pool.connect();
          await runMigrations(sqlClientFrom(client), files);
          await pool.query(
            `UPDATE schema_migrations SET checksum = 'deadbeef' WHERE version = $1`,
            [files[0].version],
          );
          await assert.rejects(
            () => runMigrations(sqlClientFrom(client), files),
            (error) => {
              assert.ok(error instanceof MigrationError, 'debe ser MigrationError');
              assert.match(error.message, /checksum/i);
              assert.match(error.message, new RegExp(files[0].version));
              return true;
            },
          );
          client.release();
        } finally {
          await pool.end();
        }
      });

      await suite.test('dos migradores concurrentes no duplican el historial', async () => {
        const { name, url } = await freshDatabase(server, 'concurrent');
        created.push(name);
        const a = poolFor(url);
        const b = poolFor(url);
        try {
          const [ca, cb] = await Promise.all([a.connect(), b.connect()]);
          const [ra, rb] = await Promise.all([
            runMigrations(sqlClientFrom(ca), files),
            runMigrations(sqlClientFrom(cb), files),
          ]);
          ca.release();
          cb.release();
          assert.equal(ra.applied.length + rb.applied.length, files.length);
          const rows = await a.query(`SELECT count(*)::int AS n FROM schema_migrations`);
          assert.equal(rows.rows[0].n, files.length, 'una fila por versión');
        } finally {
          await a.end();
          await b.end();
        }
      });
    });

    await group('api', async (suite) => {
      await suite.test('/ready responde 503 migrations_missing en base sin esquema', async () => {
        const { name, url } = await freshDatabase(server, 'api_empty');
        created.push(name);
        const pool = poolFor(url);
        const app = buildApp({
          pool,
          nodeEnv: 'test',
          logger: false,
          expectedMigrations: migrationIdentities(files),
        });
        try {
          const response = await app.inject({ method: 'GET', url: '/ready' });
          assert.equal(response.statusCode, 503);
          assert.equal(response.json().reason, 'migrations_missing');
          const health = await app.inject({ method: 'GET', url: '/health' });
          assert.equal(health.statusCode, 200, '/health no depende del esquema');
        } finally {
          await app.close();
          await pool.end();
        }
      });

      await suite.test('/ready distingue pendientes de listo', async () => {
        const { name, url } = await freshDatabase(server, 'api_ready');
        created.push(name);
        const pool = poolFor(url);
        try {
          const client = await pool.connect();
          await runMigrations(sqlClientFrom(client), files);
          client.release();

          const identities = migrationIdentities(files);
          const ready = buildApp({
            pool,
            nodeEnv: 'test',
            logger: false,
            expectedMigrations: identities,
          });
          const ok = await ready.inject({ method: 'GET', url: '/ready' });
          assert.equal(ok.statusCode, 200);
          assert.deepEqual(ok.json().migrations, {
            applied: identities.length,
            expected: identities.length,
          });
          await ready.close();

          const pending = buildApp({
            pool,
            nodeEnv: 'test',
            logger: false,
            expectedMigrations: [
              ...identities,
              { version: '9999', name: '9999_futura.sql', checksum: 'f'.repeat(64) },
            ],
          });
          const notReady = await pending.inject({ method: 'GET', url: '/ready' });
          assert.equal(notReady.statusCode, 503);
          assert.equal(notReady.json().reason, 'migrations_pending');
          await pending.close();
        } finally {
          await pool.end();
        }
      });
    });

    await group('worker', async (suite) => {
      await suite.test('ejecuta un trabajo, persiste el evento y publica el outbox', async () => {
        const { name, url } = await freshDatabase(server, 'worker');
        created.push(name);
        const pool = poolFor(url, { maxConnections: 1 });
        try {
          const client = await pool.connect();
          await runMigrations(sqlClientFrom(client), files);
          const store = new PostgresRuntimeStore(sqlClientFrom(client));
          const worldId = 'p1-world';
          const worker = new DurableWorker({
            store,
            worldId,
            owner: 'p1-test',
            handlers: createHandlers(),
            leaseMs: 5_000,
          });
          await worker.ensureWorld('semilla-p1');
          await store.upsertJob(
            worldId,
            createJob({
              id: 'echo-1',
              subsystem: 'audit',
              handler: 'audit.echo',
              runAtTick: 0,
              payload: {},
              dedupeKey: 'echo-1',
            }),
          );

          await worker.advanceTime(1);
          const outcome = await worker.runOnce(Date.now());
          assert.equal(outcome, 'executed');

          const events = await store.loadEvents(worldId);
          assert.equal(events.filter((event) => event.type === 'audit.echoed').length, 1);

          const lines = [];
          const publish = createJsonlPublisher({ write: (line) => lines.push(line) });
          const drained = await worker.drainOutboxLeased({ publish, maxMessages: 10 });
          assert.equal(drained.published, 1);
          assert.equal(lines.length, 1);
          assert.equal(JSON.parse(lines[0]).topic, 'audit.echo');

          const again = await worker.drainOutboxLeased({ publish, maxMessages: 10 });
          assert.equal(again.published, 0, 'el outbox no se republica');

          const state = await worker.persistedState();
          assert.equal(state?.clock.tick, 1);
          client.release();
        } finally {
          await pool.end();
        }
      });

      await suite.test('un proceso nuevo continúa el estado persistido', async () => {
        const { name, url } = await freshDatabase(server, 'restart');
        created.push(name);
        const pool = poolFor(url, { maxConnections: 1 });
        try {
          const client = await pool.connect();
          await runMigrations(sqlClientFrom(client), files);
          const store = new PostgresRuntimeStore(sqlClientFrom(client));
          const first = new DurableWorker({
            store,
            worldId: 'p1-restart',
            owner: 'a',
            handlers: createHandlers(),
            leaseMs: 5_000,
          });
          await first.ensureWorld('semilla-reinicio');
          await first.advanceTime(3);
          const before = await first.persistedState();
          client.release();

          const second = new DurableWorker({
            store,
            worldId: 'p1-restart',
            owner: 'b',
            handlers: createHandlers(),
            leaseMs: 5_000,
          });
          const after = await second.persistedState();
          assert.equal(after?.clock.tick, 3);
          assert.deepEqual(after, before);
        } finally {
          await pool.end();
        }
      });
    });
    await group('migraciones — atomicidad y autoridad transaccional', async (suite) => {
      await suite.test(
        'un archivo con BEGIN/COMMIT se rechaza antes de tocar la base',
        async () => {
          assert.throws(
            () =>
              parseMigrations([
                { name: '0004_bad.sql', sql: 'BEGIN; CREATE TABLE bad (id int); COMMIT;' },
              ]),
            /control de transacciones/,
          );
          for (const file of files) {
            assert.doesNotMatch(file.sql, /(^|;)\s*(BEGIN|COMMIT)\s*;/i, file.name);
          }
        },
      );

      await suite.test(
        'una secuencia con hueco (0001 → 0003) se rechaza antes de tocar la base',
        async () => {
          assert.throws(
            () =>
              parseMigrations([
                { name: '0001_a.sql', sql: 'CREATE TABLE a (id int);' },
                { name: '0003_c.sql', sql: 'CREATE TABLE c (id int);' },
              ]),
            /secuencia de migraciones incompleta/,
          );
          // Las migraciones reales del repositorio son contiguas desde 0001.
          assert.deepEqual(
            files.map((file) => file.version),
            files.map((_, index) => String(index + 1).padStart(4, '0')),
          );
        },
      );

      await suite.test(
        'un fallo a mitad revierte el DDL y el historial, conserva lo anterior y reintenta',
        async () => {
          const { name, url } = await freshDatabase(server, 'atomic');
          created.push(name);
          const pool = poolFor(url);
          try {
            const client = await pool.connect();
            try {
              const base = sqlClientFrom(client);
              await runMigrations(base, files);
              const nextVersion = String(files.length + 1).padStart(4, '0');
              const probeName = `${nextVersion}_atomic_probe.sql`;
              const all = parseMigrations([
                ...files,
                { name: probeName, sql: 'CREATE TABLE atomic_probe (id integer);' },
              ]);
              const failing = {
                query: (text, params) => base.query(text, params),
                exec: async (text) => {
                  await client.query(text);
                  throw new Error('fallo simulado entre el SQL y el historial');
                },
              };

              await assert.rejects(
                () => runMigrations(failing, all),
                (error) => error instanceof MigrationError,
              );

              const probe = await client.query(
                `SELECT to_regclass('public.atomic_probe') IS NOT NULL AS exists`,
              );
              assert.equal(
                probe.rows[0].exists,
                false,
                'el DDL de la migración fallida se revierte',
              );
              const history = await client.query(
                'SELECT version FROM schema_migrations ORDER BY version',
              );
              assert.deepEqual(
                history.rows.map((row) => row.version),
                files.map((file) => file.version),
                'no queda fila para la migración fallida',
              );
              const world = await client.query(
                `SELECT to_regclass('public.runtime_world') IS NOT NULL AS exists`,
              );
              assert.equal(
                world.rows[0].exists,
                true,
                'las migraciones anteriores siguen intactas',
              );

              const retry = await runMigrations(base, all);
              assert.deepEqual(retry.applied, [probeName]);
              const after = await client.query(
                `SELECT to_regclass('public.atomic_probe') IS NOT NULL AS exists`,
              );
              assert.equal(after.rows[0].exists, true, 'el reintento aplica la migración');
            } finally {
              client.release();
            }
          } finally {
            await pool.end();
          }
        },
      );

      await suite.test('un fallo al registrar el historial revierte el SQL aplicado', async () => {
        const { name, url } = await freshDatabase(server, 'history_fail');
        created.push(name);
        const pool = poolFor(url);
        try {
          const client = await pool.connect();
          try {
            const base = sqlClientFrom(client);
            await runMigrations(base, files);
            const nextVersion = String(files.length + 1).padStart(4, '0');
            const probeName = `${nextVersion}_history_probe.sql`;
            const all = parseMigrations([
              ...files,
              { name: probeName, sql: 'CREATE TABLE history_probe (id integer);' },
            ]);
            const failing = {
              query: async (text, params) => {
                if (text.includes('INSERT INTO schema_migrations') && params?.[0] === nextVersion) {
                  throw new Error('fallo simulado al registrar el historial');
                }
                return base.query(text, params);
              },
              exec: (text) => base.exec(text),
            };

            await assert.rejects(() => runMigrations(failing, all));
            const probe = await client.query(
              `SELECT to_regclass('public.history_probe') IS NOT NULL AS exists`,
            );
            assert.equal(probe.rows[0].exists, false, 'sin historial no queda DDL confirmado');
            const count = await client.query('SELECT count(*)::int AS n FROM schema_migrations');
            assert.equal(count.rows[0].n, files.length);
          } finally {
            client.release();
          }
        } finally {
          await pool.end();
        }
      });
    });

    await group('reloj — escala 1:1 y concurrencia', async (suite) => {
      const clockDatabase = await freshDatabase(server, 'clock');
      created.push(clockDatabase.name);
      const pool = poolFor(clockDatabase.url, { maxConnections: 4 });
      try {
        const setup = await pool.connect();
        await runMigrations(sqlClientFrom(setup), files);
        setup.release();

        await suite.test('un segundo real no produce un tick de 60 s', async () => {
          const client = await pool.connect();
          try {
            const worker = new DurableWorker({
              store: new PostgresRuntimeStore(sqlClientFrom(client)),
              worldId: 'p11-clock',
              owner: 'clock-a',
              handlers: createHandlers(),
            });
            await worker.ensureWorld('semilla-reloj', 0, 60_000);

            for (const [nowMs, expected] of [
              [1_000, 0],
              [30_000, 0],
              [59_999, 0],
              [60_000, 1],
              [120_000, 2],
              [120_999, 2],
            ]) {
              const report = await worker.advanceWorldToNow(nowMs);
              assert.equal(report.tick, expected, `tick tras ${nowMs} ms`);
            }

            const state = await worker.persistedState();
            assert.equal(state?.clock.tick, 2, 'el reloj persistido coincide');
          } finally {
            client.release();
          }
        });

        await suite.test('un reinicio recupera el tiempo real sin duplicarlo', async () => {
          const first = await pool.connect();
          const before = await new DurableWorker({
            store: new PostgresRuntimeStore(sqlClientFrom(first)),
            worldId: 'p11-clock',
            owner: 'clock-b',
            handlers: createHandlers(),
          }).advanceWorldToNow(180_000);
          assert.equal(before.tick, 3);
          first.release();

          const second = await pool.connect();
          try {
            const worker = new DurableWorker({
              store: new PostgresRuntimeStore(sqlClientFrom(second)),
              worldId: 'p11-clock',
              owner: 'clock-c',
              handlers: createHandlers(),
            });
            const after = await worker.advanceWorldToNow(180_500);
            assert.equal(after.tick, 3, 'no avanza dos veces el mismo intervalo');
            assert.equal(after.advanced, 0);
          } finally {
            second.release();
          }
        });

        await suite.test('dos workers simultáneos no duplican el reloj', async () => {
          const a = await pool.connect();
          const b = await pool.connect();
          try {
            const workerA = new DurableWorker({
              store: new PostgresRuntimeStore(sqlClientFrom(a)),
              worldId: 'p11-clock',
              owner: 'worker-a',
              handlers: createHandlers(),
            });
            const workerB = new DurableWorker({
              store: new PostgresRuntimeStore(sqlClientFrom(b)),
              worldId: 'p11-clock',
              owner: 'worker-b',
              handlers: createHandlers(),
            });
            const [ra, rb] = await Promise.all([
              workerA.advanceWorldToNow(600_000),
              workerB.advanceWorldToNow(600_000),
            ]);
            assert.equal(
              ra.advanced + rb.advanced,
              7,
              'se aplican exactamente los ticks que faltan',
            );
            const persisted = await workerA.persistedState();
            assert.equal(persisted?.clock.tick, 10);
          } finally {
            a.release();
            b.release();
          }
        });

        await suite.test(
          'el retraso no genera deriva y el avance se acota por bloque',
          async () => {
            const client = await pool.connect();
            try {
              const worker = new DurableWorker({
                store: new PostgresRuntimeStore(sqlClientFrom(client)),
                worldId: 'p11-clock',
                owner: 'clock-late',
                handlers: createHandlers(),
              });
              const first = await worker.advanceWorldToNow(1_800_000, { maxCatchUpTicks: 5 });
              assert.equal(first.advanced, 5);
              assert.equal(first.catchUpPending, true);

              let pending = true;
              let guard = 0;
              while (pending && guard < 20) {
                const report = await worker.advanceWorldToNow(1_800_000, { maxCatchUpTicks: 5 });
                pending = report.catchUpPending;
                guard += 1;
              }
              const state = await worker.persistedState();
              assert.equal(state?.clock.tick, 30, 'recupera el tiempo real total, sin deriva');
              assert.equal(pending, false);
            } finally {
              client.release();
            }
          },
        );

        await suite.test('un fallo de PostgreSQL no confirma avance', async () => {
          const client = await pool.connect();
          try {
            const base = sqlClientFrom(client);
            const before = await base.query('SELECT tick FROM runtime_world WHERE id = $1', [
              'p11-clock',
            ]);
            const failing = {
              query: async (text, params) => {
                if (text.includes('UPDATE runtime_world')) {
                  throw new Error('fallo de persistencia simulado');
                }
                return base.query(text, params);
              },
              exec: (text) => base.exec(text),
            };
            const worker = new DurableWorker({
              store: new PostgresRuntimeStore(failing),
              worldId: 'p11-clock',
              owner: 'clock-fail',
              handlers: createHandlers(),
            });
            await assert.rejects(
              () => worker.advanceWorldToNow(2_400_000),
              /fallo de persistencia/,
            );
            const after = await base.query('SELECT tick FROM runtime_world WHERE id = $1', [
              'p11-clock',
            ]);
            assert.equal(String(after.rows[0].tick), String(before.rows[0].tick));
          } finally {
            client.release();
          }
        });

        await suite.test(
          'world.tick: caída antes de insertar, respuesta perdida y replay',
          async () => {
            const client = await pool.connect();
            try {
              const store = new PostgresRuntimeStore(sqlClientFrom(client));
              const worldId = 'atomic-clock';
              const worker = new DurableWorker({
                store,
                worldId,
                owner: 'recovery',
                handlers: createHandlers(),
              });
              await worker.ensureWorld('recovery', 0, 60000);
              for (const mode of ['before', 'after']) {
                const child = spawnSync(
                  process.execPath,
                  [path.join(import.meta.dirname, 'interrupt-tick.mjs'), mode],
                  {
                    env: { ...process.env, NEMESIS_CLOCK_TEST_URL: clockDatabase.url },
                    timeout: 15000,
                    encoding: 'utf8',
                  },
                );
                assert.equal(child.signal, 'SIGKILL', child.stderr);
                assert.equal((await store.loadClock(worldId)).tick, mode === 'before' ? 0 : 1);
                assert.equal(
                  (await store.loadJob(worldId, 'world-tick-1')) !== null,
                  mode === 'after',
                );
              }
              assert.equal(
                (await worker.advanceWorldToNow(60000, { scheduleTick: true })).advanced,
                0,
              );
              await worker.advanceWorldToNow(120000, { scheduleTick: true });
              assert.equal(await worker.runOnce(120000), 'executed');
              assert.equal(await worker.runOnce(120000), 'executed');
              assert.equal(await worker.runOnce(120000), 'idle');
              assert.deepEqual(
                (await store.loadEvents(worldId))
                  .filter((e) => e.type === 'world.ticked')
                  .map((e) => e.payload.tick),
                [1, 2],
              );
              const occupied = createJob({
                id: 'legacy',
                subsystem: 'audit',
                handler: 'audit.echo',
                runAtTick: 3,
                payload: {},
                dedupeKey: 'world.tick:3',
              });
              await store.insertJobIfAbsent(worldId, occupied);
              await assert.rejects(
                () => worker.advanceWorldToNow(180000, { scheduleTick: true }),
                /conflicto/,
              );
              assert.equal((await store.loadClock(worldId)).tick, 2);
              assert.equal((await store.loadJob(worldId, 'legacy')).handler, 'audit.echo');
            } finally {
              client.release();
            }
          },
        );

        await suite.test(
          'world.tick recupera un lease perdido y bloquea efectos heredados',
          async () => {
            const client = await pool.connect();
            try {
              const store = new PostgresRuntimeStore(sqlClientFrom(client));
              const worldId = 'tick-handoff';
              const worker = new DurableWorker({
                store,
                worldId,
                owner: 'next',
                handlers: createHandlers(),
              });
              await worker.ensureWorld('handoff', 0, 60000);
              await worker.advanceWorldToNow(60000, { scheduleTick: true });
              const claimed = await store.claimNextJob(worldId, 1, 'lost', 60000, 61000);
              assert.equal(claimed.id, 'world-tick-1');
              assert.equal(await worker.runOnce(60999), 'idle');
              assert.equal(await worker.runOnce(61000), 'executed');
              assert.equal(await worker.runOnce(61001), 'idle');
              assert.equal((await store.loadJob(worldId, claimed.id)).attempts, 2);
              assert.equal(
                (await store.loadEvents(worldId)).filter((e) => e.type === 'world.ticked').length,
                1,
              );
              await client.query(
                `INSERT INTO runtime_outbox(world_id,id,topic,payload,dedupe_key,created_at_ms)
              VALUES($1,'legacy','world.tick','{"tick":2}','world-tick:2',1)`,
                [worldId],
              );
              await assert.rejects(
                worker.advanceWorldToNow(120000, { scheduleTick: true }),
                /Conciliar la clave/,
              );
              assert.equal((await store.loadClock(worldId)).tick, 1);
              assert.equal(await store.loadJob(worldId, 'world-tick-2'), null);
              await worker.scheduleWorldTick(2);
              await assert.rejects(store.verifyTickKeys(worldId), /Conciliar la clave/);
            } finally {
              client.release();
            }
          },
        );

        await suite.test(
          'relevo sobre historial discontinuo sin revivir una ventana agotada',
          async () => {
            const client = await pool.connect();
            try {
              const store = new PostgresRuntimeStore(sqlClientFrom(client));
              const worldId = 'legacy-periods';
              const worker = new DurableWorker({
                store,
                worldId,
                owner: 'next',
                handlers: createHandlers(),
              });
              const epoch = Date.UTC(2026, 0, 1);
              await worker.ensureWorld('legacy', epoch, 60000);
              await worker.advanceWorldToNow(epoch + 125 * 60000, { maxCatchUpTicks: 200 });
              const future = [...economyWindows(125, 125)].find((j) => j.runAtTick === 180);
              await worker.scheduleJob(future);
              await client.query(
                "UPDATE runtime_jobs SET status='dead' WHERE world_id=$1 AND id=$2",
                [worldId, future.id],
              );
              const sync = await worker.advanceWorldToNow(epoch + 181 * 60000, {
                periodicJobs: economyWindows,
                scheduleTick: true,
              });
              assert.equal(sync.tick, 181);
              assert.equal(await store.loadJob(worldId, 'economy-world-logistics-2'), null);
              assert.equal((await store.loadJob(worldId, future.id)).status, 'dead');
              assert.ok(await store.loadJob(worldId, 'economy-world-logistics-4'));
              assert.equal(await worker.runOnce(epoch + 181 * 60000), 'executed');
            } finally {
              client.release();
            }
          },
        );
        await suite.test(
          'cuatro reinicios concurrentes recuperan un día sin duplicar ventanas',
          async () => {
            const worldId = 'restart-race';
            const epoch = Date.UTC(2026, 0, 1);
            const now = epoch + 1440 * 60000;
            const options = {
              scheduleTick: true,
              periodicJobs: economyWindows,
              maxCatchUpTicks: 120,
            };
            const make = (client, owner) =>
              new DurableWorker({
                store: new PostgresRuntimeStore(sqlClientFrom(client)),
                worldId,
                owner,
                handlers: createHandlers(),
              });
            const setup = await pool.connect();
            try {
              await make(setup, 'initial').ensureWorld('restart', epoch, 60000);
            } finally {
              setup.release();
            }
            const totals = await Promise.all(
              Array.from({ length: 4 }, async (_, i) => {
                let total = 0;
                for (let n = 0; n < 12; n++) {
                  const client = await pool.connect();
                  try {
                    total += (
                      await make(client, 'worker-' + i + '-' + n).advanceWorldToNow(now, options)
                    ).advanced;
                  } finally {
                    client.release();
                  }
                }
                return total;
              }),
            );
            assert.equal(
              totals.reduce((a, b) => a + b, 0),
              1440,
            );
            const { rows } = await pool.query('SELECT id FROM runtime_jobs WHERE world_id=$1', [
              worldId,
            ]);
            const ids = rows.map((r) => r.id).sort();
            const expected = [
              ...new Set(
                Array.from({ length: 12 }, (_, i) => [
                  'world-tick-' + (i + 1) * 120,
                  ...Array.from(economyWindows(i * 120, (i + 1) * 120), (job) => job.id),
                ]).flat(),
              ),
            ].sort();
            assert.deepEqual(ids, expected);
          },
        );
        await suite.test(
          'pausa de ocho días: cada ciclo conserva su identidad al reanudar',
          async () => {
            const client = await pool.connect();
            try {
              const store = new PostgresRuntimeStore(sqlClientFrom(client));
              const worldId = 'catchup-week';
              const worker = new DurableWorker({
                store,
                worldId,
                owner: 'catchup',
                handlers: createHandlers(),
              });
              await worker.ensureWorld('catchup', Date.UTC(2026, 0, 1), 60000);
              const now = Date.UTC(2026, 0, 9);
              const options = {
                scheduleTick: true,
                periodicJobs: economyWindows,
                maxCatchUpTicks: 5000,
              };
              for (const tick of [5000, 10000, 11520]) {
                assert.equal((await worker.advanceWorldToNow(now, options)).tick, tick);
              }
              assert.equal((await worker.advanceWorldToNow(now, options)).advanced, 0);
              // 193 horas, 9 días x 2, 2 semanas, 1 período de tesorería, 3 avisos.
              for (let i = 0; i < 217; i++) assert.equal(await worker.runOnce(now), 'executed');
              assert.equal(await worker.runOnce(now), 'idle');
              const messages = await store.loadOutbox(worldId);
              const values = (topic, key) =>
                messages
                  .filter((m) => m.topic === topic)
                  .map((m) => m.payload[key])
                  .sort((a, b) => a - b);
              assert.deepEqual(
                values('economy.world.logistics', 'executionTick'),
                Array(193).fill(11520),
              );
              assert.deepEqual(values('world.tick', 'tick'), [5000, 10000, 11520]);
              assert.deepEqual(
                values('economy.world.logistics', 'tick'),
                Array.from({ length: 193 }, (_, i) => 60 * i),
              );
              assert.deepEqual(
                values('economy.world.daily', 'day').sort(),
                Array.from({ length: 9 }, (_, i) => '2026-01-0' + (i + 1)),
              );
              assert.deepEqual(
                values('economy.state-market.restock', 'cycle'),
                [0, 1, 2, 3, 4, 5, 6, 7, 8],
              );
              assert.deepEqual(values('economy.cadeca.rate-review', 'cycle'), [0, 1]);
              assert.deepEqual(values('economy.treasury.period', 'cycle'), [0]);
              const ledger = new EconomyStore({ pool });
              const world = new EconomyWorldStore({ pool, ledger });
              await ledger.bootstrap(worldId);
              await world.bootstrap(worldId);
              const publish = createEconomyOutboxPublisher({
                store: ledger,
                world,
                worldId,
                now: () => new Date(now),
                worldEpochMs: Date.UTC(2026, 0, 1),
                tickMs: 60000,
                write: () => {},
              });
              const signal = new AbortController().signal;
              for (const message of messages) await publish(message, signal);
              const payroll = async () =>
                (
                  await client.query(
                    `SELECT day::text, company_id, paid_minor, journal_id FROM economy_payroll_run
                 WHERE world_id = $1 ORDER BY day, company_id`,
                    [worldId],
                  )
                ).rows;
              const beforeReplay = await payroll();
              assert.deepEqual(
                [...new Set(beforeReplay.map((row) => row.day))],
                values('economy.world.daily', 'day').sort(),
              );
              assert.ok(beforeReplay.some((row) => Number(row.paid_minor) > 0 && row.journal_id));
              const cycles = await client.query(
                'SELECT cycle_no::int FROM economy_indicator_snapshot WHERE world_id = $1 ORDER BY cycle_no',
                [worldId],
              );
              assert.deepEqual(
                cycles.rows.map((row) => row.cycle_no),
                [0, 1, 2, 3, 4, 5, 6, 7, 8],
              );
              // Respuesta perdida tras aplicar efectos: la repetición conserva los asientos.
              for (const message of messages.filter((m) => m.topic === 'economy.world.daily'))
                await publish(message, signal);
              assert.deepEqual(await payroll(), beforeReplay);
              for (const query of [
                'SELECT 1 FROM economy_ledger_reconciliation WHERE world_id = $1 AND drift_minor <> 0',
                'SELECT 1 FROM economy_inventory_lot_reconciliation WHERE world_id = $1 AND drift_units <> 0',
              ])
                assert.equal((await client.query(query, [worldId])).rowCount, 0);
              // Una clave ajena en una ventana futura aborta también el cursor y el aviso.
              await worker.scheduleJob(
                createJob({
                  id: 'legacy-logistics',
                  subsystem: 'economy',
                  handler: 'audit.echo',
                  runAtTick: 11640,
                  payload: {},
                  dedupeKey: 'economy.world.logistics:194',
                }),
              );
              await assert.rejects(
                () => worker.advanceWorldToNow(now + 3600000, options),
                /conflicto de ciclo/,
              );
              assert.equal((await store.loadClock(worldId)).tick, 11520);
              assert.equal(await store.loadJob(worldId, 'world-tick-11580'), null);
              assert.ok(await store.loadJob(worldId, 'legacy-logistics'));
              const absent = await store.loadJob(worldId, 'economy-world-daily-4');
              await client.query('DELETE FROM runtime_jobs WHERE world_id = $1 AND id = $2', [
                worldId,
                absent.id,
              ]);
              await assert.rejects(
                () => store.requirePeriodicJob(worldId, absent),
                /conflicto de ciclo/,
              );
              assert.equal(await store.loadJob(worldId, absent.id), null);
            } finally {
              client.release();
            }
          },
        );

        await suite.test('world.tick se ejecuta una sola vez por tick programado', async () => {
          const client = await pool.connect();
          try {
            const store = new PostgresRuntimeStore(sqlClientFrom(client));
            const worker = new DurableWorker({
              store,
              worldId: 'p11-clock',
              owner: 'clock-tick',
              handlers: createHandlers(),
            });
            const sync = await worker.advanceWorldToNow(1_860_000);
            assert.ok(sync.advanced > 0);
            assert.equal(await worker.scheduleWorldTick(sync.tick), true);
            assert.equal(await worker.scheduleWorldTick(sync.tick), false, 'no duplica el trabajo');
            assert.equal(await worker.runOnce(1_860_000), 'executed');
            assert.equal(await worker.runOnce(1_860_000), 'idle');

            const events = (await store.loadEvents('p11-clock')).filter(
              (event) => event.type === 'world.ticked',
            );
            assert.equal(events.length, 1);
          } finally {
            client.release();
          }
        });
      } finally {
        await pool.end();
      }
    });

    await group('arranque real de la API', async (suite) => {
      await suite.test(
        'server.ts arranca, /ready verifica y movimiento sin auth da 401',
        async () => {
          const { name, url } = await freshDatabase(server, 'server');
          created.push(name);
          const setup = poolFor(url);
          const client = await setup.connect();
          await runMigrations(sqlClientFrom(client), files);
          client.release();
          await setup.end();

          const probe = net.createServer();
          await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
          const port = probe.address().port;
          await new Promise((resolve) => probe.close(resolve));

          const child = spawn(process.execPath, ['services/api/dist/server.js'], {
            cwd: REPO_ROOT,
            env: {
              ...process.env,
              NODE_ENV: 'test',
              PORT: String(port),
              DATABASE_URL: url,
              MIGRATIONS_DIR,
            },
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          let logs = '';
          child.stdout.on('data', (chunk) => {
            logs += String(chunk);
          });
          child.stderr.on('data', (chunk) => {
            logs += String(chunk);
          });

          try {
            let ready = null;
            for (let attempt = 0; attempt < 50; attempt += 1) {
              try {
                const response = await fetch(`http://127.0.0.1:${port}/ready`);
                if (response.status === 200) {
                  ready = await response.json();
                  break;
                }
              } catch {
                // El proceso todavía no escucha.
              }
              await new Promise((resolve) => setTimeout(resolve, 200));
            }
            assert.ok(ready !== null, `la API no quedó lista: ${logs.slice(-500)}`);
            assert.equal(ready.status, 'ready');

            const movement = await fetch(
              `http://127.0.0.1:${port}/worlds/test-zone-01/players/me/movement`,
              {
                method: 'POST',
                headers: {
                  'content-type': 'application/json',
                  'if-match': '"1"',
                  'idempotency-key': 'server-probe-0001',
                },
                body: JSON.stringify({ direction: 'east', sequence: 1 }),
              },
            );
            assert.equal(
              movement.status,
              401,
              'sin proveedor de identidad real todo movimiento falla',
            );
          } finally {
            child.kill('SIGTERM');
            const code = await new Promise((resolve) => {
              const timer = setTimeout(() => resolve('timeout'), 10_000);
              child.on('exit', (value) => {
                clearTimeout(timer);
                resolve(value);
              });
            });
            assert.equal(code, 0, 'apagado ordenado con SIGTERM');
          }
        },
      );
    });
  } finally {
    for (const name of created) {
      await dropDatabase(server, name).catch((error) => {
        console.error(`no se pudo borrar ${name}: ${String(error)}`);
      });
    }
    await server.stop();
  }

  console.log('\n════════════════════════════════════════════');
  console.log(`RESULTADO: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  console.log('════════════════════════════════════════════');
  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error('FATAL', error);
  process.exitCode = 2;
});
