/**
 * Benchmark reproducible del movimiento autoritativo (P2).
 *
 * Mide lo que el laboratorio puede medir de verdad: latencia de la petición
 * HTTP completa (validación + transacción PostgreSQL), operaciones por segundo
 * en secuencia y conflictos bajo concurrencia. No extrapola a «miles de
 * jugadores»: la máquina, la versión de PostgreSQL y la configuración se
 * registran con el resultado.
 *
 * Ejecutar (tras `npm run build`):
 *   node tools/p2-movement/bench.mjs
 */
import { execFileSync } from 'node:child_process';
import { cpus } from 'node:os';
import path from 'node:path';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  migrationIdentities,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { TEST_ZONE } from '../../packages/domain/dist/index.js';
import { buildApp } from '../../services/api/dist/app.js';
import { createStaticTokenPrincipalResolver } from '../../services/api/dist/identity.js';
import { PlayerStateStore } from '../../services/api/dist/player-store.js';

const WORLD = TEST_ZONE.id;
const RUN_ID = `${Date.now().toString(36)}`;
const SEQUENTIAL = Number(process.env['BENCH_SEQUENTIAL'] ?? 300);
const CONCURRENCY = Number(process.env['BENCH_CONCURRENCY'] ?? 20);

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number((sorted[index] ?? 0).toFixed(3));
}

async function main() {
  const server = await startPostgres({ database: `p2_bench_admin_${RUN_ID}` });
  const admin = createPgPool({
    connectionString: connectionString(server, 'postgres'),
    maxConnections: 1,
    applicationName: 'nemesis-p2-bench',
  });
  const database = `p2_bench_${RUN_ID}`;
  let pool;
  try {
    await admin.query(`CREATE DATABASE ${database}`);
    pool = createPgPool({
      connectionString: connectionString(server, database),
      maxConnections: 16,
      applicationName: 'nemesis-p2-bench',
    });
    const client = await pool.connect();
    try {
      await runMigrations(
        sqlClientFrom(client),
        loadMigrations(path.join(REPO_ROOT, 'db', 'migrations')),
      );
    } finally {
      client.release();
    }

    let now = 1_000_000;
    const principals = createStaticTokenPrincipalResolver({
      token: { playerId: 'bench-player', worldIds: [WORLD] },
    });
    const app = buildApp({
      pool,
      nodeEnv: 'test',
      logger: false,
      expectedMigrations: migrationIdentities(
        loadMigrations(path.join(REPO_ROOT, 'db', 'migrations')),
      ),
      movement: {
        service: new PlayerStateStore({ environment: 'test', allowTestOnly: true, pool }),
        principals,
        now: () => now,
      },
    });

    // Instrumentación explícita: cuenta las sentencias reales que ejecuta el
    // servicio por operación (el pool es el único acceso a PostgreSQL).
    let selects = 0;
    let writes = 0;
    let transactions = 0;
    const instrumented = new WeakSet();
    const originalConnect = pool.connect.bind(pool);
    pool.connect = async () => {
      const client = await originalConnect();
      // El pool reutiliza el objeto cliente: se envuelve una sola vez para no
      // multiplicar el conteo en cada adquisición.
      if (!instrumented.has(client)) {
        instrumented.add(client);
        const originalQuery = client.query.bind(client);
        client.query = (...args) => {
          const text = String(args[0] ?? '');
          if (/^\s*(BEGIN|COMMIT|ROLLBACK)/i.test(text)) {
            transactions += 1;
          } else if (/^\s*(INSERT|UPDATE|DELETE)/i.test(text)) {
            writes += 1;
          } else if (/^\s*SELECT/i.test(text)) {
            selects += 1;
          }
          return originalQuery(...args);
        };
      }
      return client;
    };

    const spawn = await app.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/players/me/position`,
      headers: { authorization: 'Bearer token' },
    });
    if (spawn.statusCode !== 200) {
      throw new Error(`no se pudo obtener la posición inicial: ${spawn.statusCode}`);
    }

    const latencies = [];
    let version = spawn.json().version;
    let sequence = 1;
    const wallStart = process.hrtime.bigint();
    for (let index = 0; index < SEQUENTIAL; index += 1) {
      now += 1_000;
      // Ida y vuelta dentro de la zona de prueba: la medición no sale de los
      // límites ni mide un rechazo por mapa.
      const direction = index % 2 === 0 ? 'east' : 'west';
      const started = process.hrtime.bigint();
      const response = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/players/me/movement`,
        headers: {
          authorization: 'Bearer token',
          'if-match': `"${version}"`,
          'idempotency-key': `bench-${String(index).padStart(8, '0')}`,
        },
        payload: { direction, sequence },
      });
      const elapsed = Number(process.hrtime.bigint() - started) / 1e6;
      if (response.statusCode !== 200) {
        throw new Error(`movimiento ${index} falló: ${response.statusCode} ${response.body}`);
      }
      latencies.push(elapsed);
      version = response.json().version;
      sequence += 1;
    }
    const wallMs = Number(process.hrtime.bigint() - wallStart) / 1e6;
    const measured = { selects, writes, transactions };

    const conflictVersion = version;
    const concurrentStart = process.hrtime.bigint();
    const results = await Promise.all(
      Array.from({ length: CONCURRENCY }, (_, index) =>
        app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/movement`,
          headers: {
            authorization: 'Bearer token',
            'if-match': `"${conflictVersion}"`,
            'idempotency-key': `bench-race-${String(index).padStart(6, '0')}`,
          },
          payload: { direction: 'east', sequence },
        }),
      ),
    );
    const concurrentMs = Number(process.hrtime.bigint() - concurrentStart) / 1e6;
    const statuses = results.reduce((counts, response) => {
      counts[response.statusCode] = (counts[response.statusCode] ?? 0) + 1;
      return counts;
    }, {});

    const payloadBytes = Buffer.byteLength(JSON.stringify({ direction: 'east', sequence: 1 }));
    const responseBytes = Buffer.byteLength(results[0]?.body ?? '');

    console.log(
      JSON.stringify(
        {
          environment: {
            node: process.version,
            postgres: server.version,
            postgresSource: server.source,
            platform: process.platform,
            cpuCount: cpus().length,
            fsync: 'off (laboratorio desechable)',
            commit: execFileSync('git', ['rev-parse', 'HEAD'], {
              cwd: REPO_ROOT,
              encoding: 'utf8',
            }).trim(),
          },
          sequential: {
            operations: SEQUENTIAL,
            wallMs: Number(wallMs.toFixed(2)),
            opsPerSecond: Number(((SEQUENTIAL / wallMs) * 1000).toFixed(2)),
            latencyMs: {
              p50: percentile(latencies, 50),
              p95: percentile(latencies, 95),
              p99: percentile(latencies, 99),
              max: Number(Math.max(...latencies).toFixed(3)),
            },
            statementsPerOperation: {
              select: Number((measured.selects / SEQUENTIAL).toFixed(2)),
              write: Number((measured.writes / SEQUENTIAL).toFixed(2)),
              transactionControl: Number((measured.transactions / SEQUENTIAL).toFixed(2)),
            },
            payloadBytes,
            responseBytes,
          },
          concurrency: {
            clients: CONCURRENCY,
            wallMs: Number(concurrentMs.toFixed(2)),
            statuses,
            expected: '1 × 200 y el resto 409 version_conflict',
          },
          caveat:
            'Medición local de un proceso y una base desechable; no es una promesa de capacidad de producción (SERVER-001 sigue PENDING_BENCHMARK).',
        },
        null,
        2,
      ),
    );
    await app.close();
  } finally {
    if (pool !== undefined) {
      await pool.end().catch(() => undefined);
    }
    await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`).catch(() => undefined);
    await admin.end().catch(() => undefined);
    await server.stop().catch(() => undefined);
  }
}

main().catch((error) => {
  console.error('FATAL', error);
  process.exitCode = 1;
});
