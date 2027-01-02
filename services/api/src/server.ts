import path from 'node:path';
import { API_VERSION, buildApp } from './app.js';
import { parseApiEnv, type ApiEnv } from './env.js';
import {
  BrevoApiEmailTransport,
  CaptureEmailTransport,
  DisabledEmailTransport,
  IdentityStore,
  SessionPrincipalResolver,
  SmtpEmailTransport,
  type EmailTransport,
} from './auth.js';
import { PlayerStateStore } from './player-store.js';
import { EconomyStore } from '@nemesis/economy-store';
import { EconomyWorldStore } from '@nemesis/economy-world';
import {
  NarrativeStore,
  NpcAutonomyStore,
  NpcEconomyStore,
  NpcDialogueStore,
  NpcHouseholdStore,
  NpcMarketIntelligenceStore,
  NpcSocialStore,
  PolicyGate,
  PolicyStore,
  StateIntelligenceStore,
  WorldSafetyStore,
} from '@nemesis/game-store';
import { createGameStore } from './wiring.js';
import { BearerTokenAdminResolver, DenyAllAdminResolver } from './admin.js';
import { ChatHub } from './chat.js';
import { NotificationEventPublisher, NotificationStore } from '@nemesis/notifications';
import { PublicPortalStore } from './portal.js';
import { CharacterOnboardingStore } from './onboarding.js';
import { PresenceStore } from './presence.js';
import { DialoguePresenceStore } from './dialoguePresence.js';
import { AdminAuthStore } from './adminAuth.js';
import { EditorialStore } from './editorial.js';
import { Kernel } from '@nemesis/kernel';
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
      if (config.mailFrom === null) {
        throw new Error('MAIL_FROM es obligatoria con MAIL_TRANSPORT=smtp');
      }
      return new SmtpEmailTransport(config.smtpUrl, config.mailFrom);
    case 'brevo_api':
      if (config.brevoApiKey === null) {
        throw new Error('BREVO_API_KEY es obligatoria con MAIL_TRANSPORT=brevo_api');
      }
      if (config.mailFrom === null) {
        throw new Error('MAIL_FROM es obligatoria con MAIL_TRANSPORT=brevo_api');
      }
      return new BrevoApiEmailTransport(config.brevoApiKey, config.mailFrom);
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
const notificationEvents = new NotificationEventPublisher();
const notificationStore = new NotificationStore({ pool });
const economyStore = new EconomyStore({
  pool,
  ruleSet: economyRuleSet,
  nodeEnv: env.nodeEnv,
  allowTestOnly: env.economyRuleSetAllowTestOnly,
  policyGate: new PolicyGate(policyStore),
  notifications: notificationEvents,
});

const economyWorldStore = new EconomyWorldStore({ pool, ledger: economyStore });
const npcEconomy = new NpcEconomyStore({ pool });
const npcSocial = new NpcSocialStore({ pool });
const npcHouseholds = new NpcHouseholdStore({ pool });
const npcDialogue = new NpcDialogueStore(pool);
const narrativeStore = new NarrativeStore({ pool });
const npcAutonomy = new NpcAutonomyStore({
  pool,
  owner: 'api-seed',
  leaseMs: 30_000,
  batchSize: 20,
  cycleMs: 60_000,
  economy: npcEconomy,
});
const worldSafety = new WorldSafetyStore({
  pool,
  autonomy: npcAutonomy,
  narrative: narrativeStore,
});
const npcMarket = new NpcMarketIntelligenceStore({ pool });
const stateIntelligence = new StateIntelligenceStore({ pool });
const gameStore = createGameStore({
  pool,
  economy: economyStore,
  policies: policyStore,
  notifications: notificationEvents,
});
const adminResolver =
  env.adminToken === null
    ? new DenyAllAdminResolver()
    : new BearerTokenAdminResolver(env.adminToken);

const identity = new IdentityStore(pool);
const chatHub = new ChatHub();
const onboarding = new CharacterOnboardingStore(pool);
const presence = new PresenceStore(pool);
const adminAuth =
  env.adminSecretKey === null ? null : new AdminAuthStore({ pool, secretKey: env.adminSecretKey });
const editorial = new EditorialStore(pool, adminAuth ?? undefined);
const auth = {
  store: identity,
  config: {
    nodeEnv: env.nodeEnv,
    appOrigin: env.appOrigin,
    mail: createMailTransport(env),
    emailVerificationRequired: env.emailVerificationRequired,
    now: () => new Date(),
    sessionTtlMs: env.sessionTtlMs,
    emailTokenTtlMs: env.emailTokenTtlMs,
    resetTokenTtlMs: env.resetTokenTtlMs,
    worldId: env.worldId,
  },
  onSessionRevoked: (sessionId: string) => presence.disconnectSession(sessionId, new Date()),
};

async function databaseProbe(): Promise<void> {
  const probe = await waitForDatabase(pool, { attempts: 1, delayMs: 0 });
  if (probe === null) throw new Error('la base de datos no está disponible');
}

async function databaseHealth(): Promise<{ state: 'READY' }> {
  await pool.query('SELECT 1');
  return { state: 'READY' };
}

const kernel = new Kernel({
  defaultRetry: {
    attempts: env.kernelStartAttempts,
    delayMs: env.kernelRetryDelayMs,
    maxDelayMs: env.kernelRetryMaxDelayMs,
    backoff: 2,
  },
});

const portal = new PublicPortalStore({
  pool,
  kernel,
  expectedMigrations,
});
kernel.register({
  manifest: {
    id: 'database',
    name: 'PostgreSQL',
    owner: 'infrastructure',
    version: '1.0.0',
    kind: 'critical',
  },
  start: databaseProbe,
  health: databaseHealth,
});
kernel.register({
  manifest: {
    id: 'economy',
    name: 'Economía y ledger',
    owner: 'economy',
    version: '1.0.0',
    kind: 'critical',
    dependencies: [{ id: 'database', version: '1.0.0' }],
  },
  start: async () => {
    await databaseProbe();
    await economyStore.bootstrap(env.worldId);
    await npcAutonomy.ensureFirstNeighborhood(env.worldId);
  },
  health: databaseHealth,
});
const kernelServices = [
  ['identity', 'Identidad y sesiones', 'identity', 'database'],
  ['game', 'Núcleo lúdico', 'game', 'economy'],
  ['policies', 'Políticas y gobierno', 'governance', 'database'],
  ['social', 'Red social', 'social', 'identity'],
  ['npc', 'NPC', 'game', 'game'],
  ['missions', 'Misiones', 'game', 'game'],
  ['events', 'Eventos', 'game', 'game'],
] as const;
for (const [id, name, owner, dependency] of kernelServices) {
  kernel.register({
    manifest: {
      id,
      name,
      owner,
      version: '1.0.0',
      kind: 'critical',
      dependencies: [{ id: dependency, version: '1.0.0' }],
    },
    start: databaseProbe,
    health: databaseHealth,
  });
}

const app = buildApp({
  pool,
  nodeEnv: env.nodeEnv,
  ...(env.edgeProxySecret === null ? {} : { edgeProxy: { secret: env.edgeProxySecret } }),
  expectedMigrations,
  kernel,
  auth,
  onboarding: {
    service: onboarding,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
  },
  presence: {
    service: presence,
    identity,
    allowedOrigins: [env.appOrigin],
  },
  editorial: { service: editorial },
  ...(adminAuth === null
    ? {}
    : {
        admin: {
          auth: adminAuth,
          authOptions: {
            store: adminAuth,
            appOrigin: env.appOrigin,
            nodeEnv: env.nodeEnv,
            adminEnabled: true,
          },
          portal,
          editorial,
          pool,
        },
        // El panel usa su sesión MFA; la moderación de chat no depende de
        // ADMIN_TOKEN ni lo recibe nunca.
        adminChat: {
          auth: adminAuth,
          authOptions: {
            store: adminAuth,
            appOrigin: env.appOrigin,
            nodeEnv: env.nodeEnv,
            adminEnabled: true,
          },
          pool,
          chat: gameStore,
          worldId: env.worldId,
          now: () => Date.now(),
        },
        adminSecurity: {
          auth: adminAuth,
          authOptions: {
            store: adminAuth,
            appOrigin: env.appOrigin,
            nodeEnv: env.nodeEnv,
            adminEnabled: true,
          },
          pool,
        },
        adminPlayers: {
          auth: adminAuth,
          authOptions: {
            store: adminAuth,
            appOrigin: env.appOrigin,
            nodeEnv: env.nodeEnv,
            adminEnabled: true,
          },
          pool,
          worldId: env.worldId,
        },
        adminStatus: {
          auth: adminAuth,
          authOptions: {
            store: adminAuth,
            appOrigin: env.appOrigin,
            nodeEnv: env.nodeEnv,
            adminEnabled: true,
          },
          pool,
          portal,
          expectedMigrations,
          worldId: env.worldId,
          version: API_VERSION,
          kernel,
          economy: economyStore,
          chat: gameStore,
          now: () => Date.now(),
        },
      }),
  portal: {
    service: portal,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
    kernel,
    expectedMigrations,
  },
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
  economyWorld: {
    service: economyWorldStore,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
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
    autonomy: npcAutonomy,
    institutions: npcAutonomy,
    social: npcSocial,
    households: npcHouseholds,
    narrative: narrativeStore,
    safety: worldSafety,
    market: npcMarket,
    state: stateIntelligence,
  },
  dialogue: {
    service: npcDialogue,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
    presence: new DialoguePresenceStore({ pool }),
    now: () => Date.now(),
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
    onBlocked: (worldId, ownerId, targetId) =>
      chatHub.closePair(worldId, ownerId, targetId, 'chat_blocked'),
  },
  socialNetwork: {
    service: gameStore,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
    admins: adminResolver,
    audit: gameStore,
    now: () => Date.now(),
  },
  notifications: {
    service: notificationStore,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
    admins: adminResolver,
    enabled: env.notificationsEnabled,
    consumeRateLimit: (scope, limit, windowMs, nowMs) =>
      identity.consumeRateLimit(scope, limit, windowMs, new Date(nowMs)),
    now: () => Date.now(),
  },
  chat: {
    service: gameStore,
    principals: new SessionPrincipalResolver(identity, () => new Date()),
    admins: adminResolver,
    hub: chatHub,
    enabled: env.chatEnabled,
    privateEnabled: env.chatPrivateEnabled,
    includeTestOnly: env.chatTestChannelsEnabled,
    allowedOrigins: [env.appOrigin],
    now: () => Date.now(),
    policy: {
      maxMessageLength: env.chatMaxMessageLength,
      rateLimitPerMinute: env.chatRateLimitPerMinute,
      playerRateLimitPerMinute: env.chatPlayerRateLimitPerMinute,
      allowLinks: env.chatAllowLinks,
      newAccountMinAgeMs: env.chatNewAccountMinAgeMs,
      allowPublicWrite: env.chatNationalWriteEnabled,
    },
  },
  policies: {
    service: gameStore,
    admins: adminResolver,
    audit: gameStore,
  },
});

let shuttingDown = false;
let kernelHealthTimer: NodeJS.Timeout | null = null;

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
    // 2) Detiene los módulos en orden inverso al arranque.
    if (kernelHealthTimer !== null) {
      clearInterval(kernelHealthTimer);
      kernelHealthTimer = null;
    }
    await kernel.stop();
    // 3) Cierra el pool: ninguna conexión queda viva tras el apagado.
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
  // El proceso arranca aunque la base tarde: `/health` responde, `/health/kernel`
  // publica el estado de cada módulo y `/ready` informa del estado real. Así un
  // orquestador puede distinguir «vivo» de «listo para tráfico».
  try {
    const snapshot = await kernel.start();
    if (env.chatEnabled) {
      await gameStore.ensureNationalChatChannel(env.worldId).catch((error) => {
        app.log.error({ event: 'chat.national_channel_failed', error: String(error) });
      });
    }
    app.log.info({
      event: 'kernel.started',
      state: snapshot.state,
      modules: snapshot.modules.map((module) => ({
        id: module.id,
        status: module.status,
      })),
      target: redactConnectionString(env.databaseUrl),
      worldId: env.worldId,
      ruleSet: economyRuleSet.ruleSet,
      ruleVersion: economyRuleSet.version,
      ruleStatus: economyRuleSet.status,
    });
  } catch (error) {
    app.log.error({
      event: 'kernel.start_failed',
      error: String(error),
      snapshot: kernel.snapshot(),
    });
  }

  const address = await app.listen({ port: env.port, host: '0.0.0.0' });
  app.log.info({
    event: 'api.listening',
    address,
    nodeEnv: env.nodeEnv,
    expectedMigrations,
    mailTransport: env.mailTransport,
  });
  kernelHealthTimer = setInterval(() => {
    if (shuttingDown) return;
    void kernel
      .recover()
      .then((snapshot) => {
        if (snapshot.state !== 'READY') {
          app.log.warn({
            event: 'kernel.health',
            state: snapshot.state,
            modules: snapshot.modules
              .filter((module) => module.status !== 'READY')
              .map((module) => ({
                id: module.id,
                kind: module.kind,
                status: module.status,
                attempts: module.attempts,
                error: module.lastError,
              })),
          });
        }
      })
      .catch((error) => {
        app.log.error({ event: 'kernel.recovery_failed', error: String(error) });
      });
  }, env.kernelRecoveryIntervalMs);
  kernelHealthTimer.unref();
} catch (error) {
  app.log.error({ event: 'api.start_failed', error: String(error) });
  await pool.end().catch(() => undefined);
  process.exit(1);
}
