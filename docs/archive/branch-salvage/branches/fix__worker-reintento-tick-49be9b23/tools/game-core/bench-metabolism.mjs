/**
 * Benchmark reproducible del metabolismo por lotes.
 *
 * Uso:
 *   npm run build
 *   node tools/game-core/bench-metabolism.mjs
 *   METABOLISM_BENCH_COUNTS=100,1000,10000 METABOLISM_BENCH_BATCH=500 \
 *     node tools/game-core/bench-metabolism.mjs
 *
 * Mide la ruta real: `LifeStore.processMetabolism` contra PostgreSQL, con
 * personajes desconectados. No es una garantía de producción ni una prueba de
 * usuarios concurrentes: es una referencia del contenedor de CI.
 */
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import pg from 'pg';
import {
  labDatabaseUrl as connectionString,
  startPostgres,
  REPO_ROOT,
} from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { LifeStore } from '../../packages/game-store/dist/index.js';

const COUNTS = (process.env['METABOLISM_BENCH_COUNTS'] ?? '100,1000,10000')
  .split(',')
  .map((raw) => {
    if (!/^[0-9]+$/.test(raw.trim())) throw Error('población inválida: ' + JSON.stringify(raw));
    const count = Number(raw.trim());
    if (!Number.isSafeInteger(count) || count < 1 || count > 2_147_483_647)
      throw Error('población inválida: ' + JSON.stringify(raw));
    return count;
  });
const rawBatch = (process.env['METABOLISM_BENCH_BATCH'] ?? '500').trim();
if (!/^[0-9]+$/.test(rawBatch)) throw Error('lote inválido');
const requestedBatch = Number(rawBatch);
if (!Number.isSafeInteger(requestedBatch) || requestedBatch < 1) throw Error('lote inválido');
const BATCH = Math.min(1000, requestedBatch);
const BACKLOG_MS = 5 * 60 * 1000;
const WORLD = 'metabolism-bench';
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;

async function openDatabase() {
  const base = process.env['NEMESIS_TEST_PG_URL']?.trim();
  const name = `metabolism_bench_${RUN_ID}`;
  if (base !== undefined && base.trim() !== '') {
    const admin = createPgPool({
      connectionString: base,
      maxConnections: 1,
      applicationName: 'metabolism-bench-admin',
    });
    admin.on('error', () => {
      process.exitCode = 1;
      console.error('Conexión administrativa inactiva interrumpida');
    });
    try {
      await admin.query(`CREATE DATABASE ${name}`);
    } catch (error) {
      await admin.end();
      throw error;
    }
    const url = new URL(base);
    url.pathname = `/${name}`;
    return {
      url: url.toString(),
      stop: async () => {
        try {
          await admin.query(`DROP DATABASE ${name}`);
        } finally {
          await admin.end();
        }
      },
    };
  }
  const server = await startPostgres({ database: name });
  return { url: connectionString(server, name), stop: () => server.stop() };
}

const QUERY_STATS = { queries: 0 };
const originalClientQuery = pg.Client.prototype.query;
pg.Client.prototype.query = function (...args) {
  QUERY_STATS.queries += 1;
  return originalClientQuery.apply(this, args);
};

async function seed(pool, count, now) {
  const prefix = `bench${count}`;
  await pool.query('TRUNCATE character, account CASCADE');
  await pool.query(
    `WITH acc AS (
       INSERT INTO account
         (account_id, username, username_normalized, email, email_normalized, password_hash)
       SELECT gen_random_uuid(), $1 || '_' || g, lower($1 || '_' || g),
              $1 || '_' || g || '@example.test', lower($1 || '_' || g || '@example.test'),
              repeat('x', 64)
         FROM generate_series(1, $2::integer) AS g
       RETURNING account_id
     )
     INSERT INTO character (character_id, account_id, name, world_id)
     SELECT gen_random_uuid(), account_id, 'Bench ' || left(account_id::text, 8), $3
       FROM acc`,
    [prefix, count, WORLD],
  );
  await pool.query(
    `INSERT INTO game_character_life (world_id, character_id, energy, hunger, last_applied_ms)
     SELECT world_id, character_id, 100, 100, $2
       FROM character WHERE world_id = $1`,
    [WORLD, now - BACKLOG_MS],
  );
}

async function main() {
  const files = loadMigrations(path.join(REPO_ROOT, 'db', 'migrations'));
  const database = await openDatabase();
  const pool = createPgPool({
    connectionString: database.url,
    maxConnections: 8,
    applicationName: 'metabolism-bench',
  });
  pool.on('error', () => {
    process.exitCode = 1;
    console.error('Conexión de benchmark inactiva interrumpida');
  });
  try {
    const client = await pool.connect();
    try {
      await runMigrations(sqlClientFrom(client), files);
    } finally {
      client.release();
    }

    const store = new LifeStore({ pool });
    const results = [];
    for (const count of COUNTS) {
      const now = Date.now();
      await seed(pool, count, now);
      QUERY_STATS.queries = 0;
      const memoryBefore = process.memoryUsage();
      const started = performance.now();
      let batches = 0;
      let processingMs = 0;
      let scanned = 0;
      let processed = 0;
      let skipped = 0;
      let errors = 0;
      let lagMs = 0;
      for (;;) {
        const batchStarted = performance.now();
        const report = await store.processMetabolism(WORLD, now, {
          batchSize: BATCH,
          minAgeMs: 1,
        });
        if (report.scanned > 0) {
          batches++;
          processingMs += performance.now() - batchStarted;
        }
        scanned += report.scanned;
        processed += report.processed;
        skipped += report.skipped;
        errors += report.errors;
        lagMs = Math.max(lagMs, report.lagMs);
        if (report.errors || (report.scanned && !report.processed))
          throw Error('lote sin avance: ' + JSON.stringify(report));
        if (report.scanned === 0) break;
      }
      if (processed !== count) throw Error(`población incompleta: ${processed}/${count}`);
      const elapsedMs = performance.now() - started;
      const memoryAfter = process.memoryUsage();
      const result = {
        characters: count,
        batchSize: BATCH,
        batches,
        scanned,
        processed,
        skipped,
        errors,
        elapsedMs: Math.round(elapsedMs),
        charactersPerSecond: Number((processed / (elapsedMs / 1000)).toFixed(1)),
        avgBatchMs: Number((processingMs / batches).toFixed(1)),
        queries: QUERY_STATS.queries,
        queriesPerCharacter: Number((QUERY_STATS.queries / count).toFixed(2)),
        maxLagMs: lagMs,
        rssMbBefore: Math.round(memoryBefore.rss / 1024 / 1024),
        rssMbAfter: Math.round(memoryAfter.rss / 1024 / 1024),
        heapUsedMbAfter: Math.round(memoryAfter.heapUsed / 1024 / 1024),
      };
      results.push(result);
      console.log(JSON.stringify({ event: 'metabolism.bench', ...result }));
    }
    console.log(
      JSON.stringify(
        {
          event: 'metabolism.bench.summary',
          counts: COUNTS,
          batchSize: BATCH,
          note: 'Referencia del contenedor; no demuestra usuarios concurrentes.',
          results,
        },
        null,
        2,
      ),
    );
  } finally {
    try {
      await pool.end();
    } finally {
      await database.stop();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
