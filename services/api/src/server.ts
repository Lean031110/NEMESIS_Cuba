import path from 'node:path';
import { buildApp } from './app.js';
import { parseApiEnv, type ApiEnv } from './env.js';
import {
  CaptureEmailTransport,
  DisabledEmailTransport,
  IdentityStore,
  SessionPrincipalResolver,
  SmtpEmailTransport,
  type EmailTransport,
} from './auth.js';
import { PlayerStateStore } from './player-store.js';
import { EconomyStore } from '@nemesis/economy-store';
import { PolicyGate, PolicyStore } from '@nemesis/game-store';
import { createGameStore } from './wiring.js';
import { BearerTokenAdminResolver, DenyAllAdminResolver } from './admin.js';
import { ECONOMY_RULE_SET_V0, resolveEconomyRuleSet } from '@nemesis/economy';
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

let economyRuleSet;
try {
  economyRuleSet = resolveEconomyRuleSet(ECONOMY_RULE_SET_V0, {
    nodeEnv: env.nodeEnv,
    allowTestOnly: env.economyRuleSetAllowTestOnly,
  });
} catch (error) {
  console.error(`Política económica inválida: ${String(error)}`);
  process.exit(1);
}

function createMailTransport(config: ApiEnv): EmailTransport {
  switch (config.mailTransport) {
    case 'capture':
      return new CaptureEmailTransport();
    case 'smtp':
      if (config.smtpUrl === null) {
        // parseApiEnv ya lo habría rechazado; se evita un fallback silencioso.
        throw new Error('SMTP_URL es obligatoria con MAIL_TRANSPORT=smtp');
      }
      return new SmtpEmailTransport(
        config.smtpUrl,
        `no-reply@${new URL(config.appOrigin).hostname}`,
      );
    case 'disabled':
      return new DisabledEmailTransport();
  }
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

const policyStore = new PolicyStore({ pool });
const economyStore = new EconomyStore({
  pool,
  ruleSet: economyRuleSet,
  nodeEnv: env.nodeEnv,
  allowTestOnly: env.economyRuleSetAllowTestOnly,
  policyGate: new PolicyGate(policyStore),
});

const gameStore = createGameStore({
  pool,
  economy: economyStore,
  policies: policyStore,
});
const adminResolver =
  env.adminToken === null
    ? new DenyAllAdminResolver()
    : new BearerTokenAdminResolver(env.adminToken);

const identity = new IdentityStore(pool);
const auth = {
  store: identity,
  config: {
    nodeEnv: env.nodeEnv,
    appOrigin: env.appOrigin,
    mail: createMailTransport(env),
    now: () => new Date(),
    sessionTtlMs: env.sessionTtlMs,
    emailTokenTtlMs: env.emailTokenTtlMs,
    resetTokenTtlMs: env.resetTokenTtlMs,
    worldId: env.worldId,
  },
};

const app = buildApp({
  pool,
  nodeEnv: env.nodeEnv,
  expectedMigrations,
  auth,
  movement: {
    service: new PlayerStateStore({ pool }),
    // El personaje de la sesión autenticada es la única fuente del playerId.
    principals: new SessionPrincipalResolver(identity, () => new Date()),
  },
  economy: {
    // El ledger es la única autoridad de saldos; el personaje de la sesión
    // autenticada es la única fuente de identidad económica.
    service: economyStore,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
    // Sin ADMIN_TOKEN, los endpoints de administración responden 403.
    admins: adminResolver,
  },
  game: {
    service: gameStore,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
    admins: adminResolver,
  },
  npc: {
    service: gameStore,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
    admins: adminResolver,
    audit: gameStore,
  },
  missions: {
    service: gameStore,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
    admins: adminResolver,
    audit: gameStore,
  },
  events: {
    service: gameStore,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
  },
  social: {
    service: gameStore,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
    audit: gameStore,
  },
  policies: {
    service: gameStore,
    admins: adminResolver,
    audit: gameStore,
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
    try {
      await economyStore.bootstrap(env.worldId);
      app.log.info({
        event: 'economy.bootstrapped',
        worldId: env.worldId,
        ruleSet: economyRuleSet.ruleSet,
        ruleVersion: economyRuleSet.version,
        ruleStatus: economyRuleSet.status,
      });
    } catch (error) {
      app.log.error({ event: 'economy.bootstrap_failed', error: String(error) });
    }
  }

  const address = await app.listen({ port: env.port, host: '0.0.0.0' });
  app.log.info({
    event: 'api.listening',
    address,
    nodeEnv: env.nodeEnv,
    expectedMigrations: expectedMigrations.length,
    mailTransport: env.mailTransport,
  });
} catch (error) {
  app.log.error({ event: 'api.start_failed', error: String(error) });
  await pool.end().catch(() => undefined);
  process.exit(1);
}
