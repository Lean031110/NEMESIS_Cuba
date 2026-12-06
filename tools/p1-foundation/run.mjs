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
import { readdirSync } from 'node:fs';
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
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { buildApp } from '../../services/api/dist/app.js';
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
  async function group(name, fn) {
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
          expectedMigrations: files.map((f) => f.version),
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

          const versions = files.map((file) => file.version);
          const ready = buildApp({
            pool,
            nodeEnv: 'test',
            logger: false,
            expectedMigrations: versions,
          });
          const ok = await ready.inject({ method: 'GET', url: '/ready' });
          assert.equal(ok.statusCode, 200);
          assert.deepEqual(ok.json().migrations, {
            applied: versions.length,
            expected: versions.length,
          });
          await ready.close();

          const pending = buildApp({
            pool,
            nodeEnv: 'test',
            logger: false,
            expectedMigrations: [...versions, '9999_futura'],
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
