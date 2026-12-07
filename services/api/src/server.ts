import path from 'node:path';
import { buildApp } from './app.js';
import { parseApiEnv } from './env.js';
import { createDenyAllPrincipalResolver } from './identity.js';
import { PlayerStateStore } from './player-store.js';
import {
  createPgPool,
  loadMigrations,
  migrationIdentities,
  redactConnectionString,
  waitForDatabase,
} from '@nemesis/runtime';

const { env, issues } = parseApiEnv(process.env);

if (!env) {
  for (const issue of issues) {
    console.error(`Variable de entorno inválida — ${issue.field}: ${issue.message}`);
  }
  process.exit(1);
}

// La lista esperada sale de los **mismos archivos** que ejecuta el migrador:
// no hay una segunda lista manual que pueda quedar desincronizada.
const migrationsDir =
  process.env['MIGRATIONS_DIR'] ?? path.resolve(process.cwd(), 'db', 'migrations');
const expectedMigrations = migrationIdentities(loadMigrations(migrationsDir));

const pool = createPgPool({
  connectionString: env.databaseUrl,
  maxConnections: env.dbPoolMax,
  connectionTimeoutMs: 5_000,
  statementTimeoutMs: 10_000,
  applicationName: 'nemesis-api',
});

const app = buildApp({
  pool,
  nodeEnv: env.nodeEnv,
  expectedMigrations,
  movement: {
    service: new PlayerStateStore({ pool }),
    // Sin proveedor de autenticación real, todas las peticiones de movimiento
    // reciben 401. No hay interruptor de desarrollo que lo desactive.
    principals: createDenyAllPrincipalResolver(),
  },
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  app.log.info({ event: 'shutdown.start', signal });

  const forceExit = setTimeout(() => {
    app.log.error({ event: 'shutdown.timeout', signal });
    process.exit(1);
  }, env!.shutdownTimeoutMs);
  forceExit.unref();

  try {
    // 1) Deja de aceptar conexiones y espera a las peticiones en vuelo.
    await app.close();
    // 2) Cierra el pool: ninguna conexión queda viva tras el apagado.
    await pool.end();
    app.log.info({ event: 'shutdown.done', signal });
    clearTimeout(forceExit);
    process.exit(0);
  } catch (error) {
    app.log.error({ event: 'shutdown.error', signal, error: String(error) });
    process.exit(1);
  }
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    void shutdown(signal);
  });
}

process.on('unhandledRejection', (reason) => {
  app.log.error({ event: 'unhandled_rejection', error: String(reason) });
});

try {
  // El proceso arranca aunque la base tarde: `/health` responde y `/ready`
  // informa del estado real. Así un orquestador puede distinguir «vivo» de
  // «listo para tráfico».
  const probe = await waitForDatabase(pool, { attempts: 1, delayMs: 0 }).catch(() => null);
  if (probe === null) {
    app.log.warn({
      event: 'database.not_ready',
      target: redactConnectionString(env.databaseUrl),
    });
  } else {
    app.log.info({
      event: 'database.connected',
      target: redactConnectionString(env.databaseUrl),
      database: probe.database,
      server: probe.serverVersion,
    });
  }

  const address = await app.listen({ port: env.port, host: '0.0.0.0' });
  app.log.info({
    event: 'api.listening',
    address,
    nodeEnv: env.nodeEnv,
    expectedMigrations: expectedMigrations.length,
  });
} catch (error) {
  app.log.error({ event: 'api.start_failed', error: String(error) });
  await pool.end().catch(() => undefined);
  process.exit(1);
}
