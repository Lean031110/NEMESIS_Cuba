import { timingSafeEqual } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import type { Pool } from 'pg';
import type { KernelSnapshot } from '@nemesis/kernel';
import type { MigrationIdentity } from '@nemesis/runtime';
import { inspectReadiness } from './readiness.js';
import { registerAuthGuard, registerAuthRoutes, type AuthRouteOptions } from './auth.js';
import { registerPresenceRoutes, type PresenceRouteOptions } from './presence.js';
import { registerAdminAuthRoutes } from './adminAuth.js';
import { registerAdminApiRoutes, type AdminRouteOptions } from './adminApi.js';
import { registerAdminChatRoutes, type AdminChatRouteOptions } from './adminChat.js';
import { registerAdminStatusRoutes, type AdminStatusRouteOptions } from './adminStatus.js';
import { registerAdminSecurityRoutes, type AdminSecurityRouteOptions } from './adminSecurity.js';
import { registerAdminPlayerRoutes, type AdminPlayerRouteOptions } from './adminPlayers.js';
import { registerEditorialPublicRoutes, type EditorialRouteOptions } from './editorial.js';
import type { PlayerPrincipal, PlayerPrincipalResolver } from './identity.js';
import {
  registerEconomyRoutes,
  type EconomyAdminResolver,
  type EconomyService,
} from './economy.js';
import { registerEconomyWorldRoutes, type EconomyWorldRouteOptions } from './economy-world.js';
import { registerMovementRoutes, type MovementService } from './movement.js';
import { registerGameRoutes, type GameRouteOptions } from './game.js';
import { registerNpcRoutes, type NpcRouteOptions } from './npc.js';
import { registerDialogueRoutes, type DialogueRouteOptions } from './dialogue.js';
import { registerMissionRoutes, type MissionRouteOptions } from './missions.js';
import { registerEventRoutes, type EventRouteOptions } from './events.js';
import { registerSocialRoutes, type SocialRouteOptions } from './social.js';
import { registerSocialNetworkRoutes, type SocialNetworkRouteOptions } from './social-network.js';
import { registerPolicyRoutes, type PolicyRouteOptions } from './policies.js';
import { registerChatRoutes, type ChatRouteOptions } from './chat.js';
import { registerNotificationRoutes, type NotificationRouteOptions } from './notifications.js';
import { registerPortalRoutes, type PortalRouteOptions } from './portal.js';
import { registerOnboardingRoutes, type OnboardingRouteOptions } from './onboarding.js';

export const API_SERVICE_ID = 'nemesis-cuba-api';
export const API_VERSION = '0.1.0';

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  uptimeMs: number;
}

export interface ReadyResponse {
  status: 'ready';
  database: 'ok';
  migrations: { applied: number; expected: number };
}

export type NotReadyReason =
  | 'database_unavailable'
  | 'migrations_missing'
  | 'migrations_pending'
  | 'migrations_unknown'
  | 'migrations_incoherent'
  | 'migrations_not_configured'
  | 'kernel_failed'
  | 'kernel_not_ready';

export interface NotReadyResponse {
  status: 'not_ready';
  reason: NotReadyReason;
}

export interface MovementOptions {
  readonly service: MovementService;
  readonly principals: PlayerPrincipalResolver;
  /** Reloj del servidor inyectable; nunca el del cliente. */
  readonly now?: () => number;
}

export interface EdgeProxyOptions {
  /** Secreto compartido con el proxy de borde. Nunca se registra. */
  readonly secret: string;
}

export interface BuildAppOptions {
  readonly pool: Pool;
  readonly nodeEnv: string;
  /**
   * Migraciones que este despliegue exige, con nombre y checksum. Se obtienen
   * de **la misma** fuente que usa el migrador (`loadMigrations`), no de una
   * lista manual duplicada.
   */
  readonly expectedMigrations: readonly MigrationIdentity[];
  /** Kernel de servicios; si está presente, `/ready` y `/health/kernel` lo reflejan. */
  readonly kernel?: { snapshot(): KernelSnapshot };
  /** Si se omite, la API no expone rutas de movimiento. */
  readonly movement?: MovementOptions;
  /** Identidad propia (registro, sesión, verificación y recuperación). */
  readonly auth?: AuthRouteOptions;
  /** Economía (ledger, CADECA, mercados). Si se omite, no hay rutas económicas. */
  readonly economy?: EconomyOptions;
  /** Economía nacional viva (producción, empresas, hogares, logística). */
  readonly economyWorld?: EconomyWorldRouteOptions;
  /** Vida, reloj, inventario y administración lúdica. */
  readonly game?: GameRouteOptions;
  /** NPC: estado persistente, decisiones y acciones. */
  readonly npc?: NpcRouteOptions;
  /** Conversación escrita con NPC, con presencia verificada. */
  readonly dialogue?: DialogueRouteOptions;
  /** Misiones y recompensas idempotentes. */
  readonly missions?: MissionRouteOptions;
  /** Log durable de eventos del mundo. */
  readonly events?: EventRouteOptions;
  /** Relaciones sociales unidireccionales. */
  readonly social?: SocialRouteOptions;
  /** Perfiles, solicitudes bilaterales, visitas y administración social. */
  readonly socialNetwork?: SocialNetworkRouteOptions;
  /** Políticas versionadas y evaluación explicable. */
  readonly policies?: PolicyRouteOptions;
  /** Chat privado, canales y WebSocket. */
  readonly chat?: ChatRouteOptions;
  /** Bandeja persistente, preferencias y sincronización (NC-022). */
  readonly notifications?: NotificationRouteOptions;
  /** Portal público: estado, estadísticas, debates, sugerencias y reportes. */
  readonly portal?: PortalRouteOptions;
  /** Configuración inicial del personaje existente. */
  readonly onboarding?: OnboardingRouteOptions;
  /** Presencia de jugadores por WebSocket y PostgreSQL. */
  readonly presence?: PresenceRouteOptions;
  /** CMS editorial y sus rutas públicas de lectura. */
  readonly editorial?: EditorialRouteOptions;
  /** Administración con MFA, permisos y auditoría. */
  readonly admin?: AdminRouteOptions;
  /** Moderación de chat a través de la sesión administrativa con MFA. */
  readonly adminChat?: AdminChatRouteOptions;
  /** Estado del mundo de solo lectura. */
  readonly adminStatus?: AdminStatusRouteOptions;
  /** Cuentas y sesiones administrativas. */
  readonly adminSecurity?: AdminSecurityRouteOptions;
  /** Consulta de soporte sobre jugadores. */
  readonly adminPlayers?: AdminPlayerRouteOptions;
  /** Si se define, toda ruta salvo liveness/readiness exige el secreto de borde. */
  readonly edgeProxy?: EdgeProxyOptions;
  readonly version?: string;
  readonly logger?: boolean;
}

export interface EconomyOptions {
  readonly service: EconomyService;
  readonly principals: PlayerPrincipalResolver;
  readonly admins?: EconomyAdminResolver;
  readonly now?: () => number;
}

const startedAt = Date.now();

const EDGE_PUBLIC_PATHS = new Set(['/health', '/health/live', '/ready']);

function secretsEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * La API pública solo acepta peticiones del proxy de borde. Liveness y
 * readiness quedan abiertos para que Render pueda comprobar el proceso sin
 * conocer el secreto. `/health/kernel` sí queda protegido.
 */
function registerEdgeGuard(app: FastifyInstance, secret: string): void {
  app.addHook('onRequest', async (request, reply) => {
    const path = request.url.split('?')[0] ?? request.url;
    if (EDGE_PUBLIC_PATHS.has(path)) return;
    const provided = request.headers['x-nemesis-edge-secret'];
    if (typeof provided !== 'string' || !secretsEqual(provided, secret)) {
      return reply.code(403).send({ error: 'forbidden' });
    }
  });
}

/**
 * Construye la instancia HTTP.
 *
 * - `/health` es **liveness**: solo dice que el proceso responde. No toca la
 *   base, para que un reinicio de PostgreSQL no reinicie la API en cascada.
 * - `/ready` es **readiness**: comprueba la conexión y que el historial
 *   coincida exactamente con las migraciones esperadas (versión, nombre y
 *   checksum). Devuelve 503 con un motivo enumerado, nunca el error interno ni
 *   la cadena de conexión.
 * - Una configuración de producción sin migraciones esperadas es un error de
 *   arranque: no puede quedarse «lista» por una lista vacía accidental.
 * - El manejador de errores responde `internal_error` con el id de petición y
 *   registra el detalle solo en el log del servidor.
 */
export function buildApp(options: BuildAppOptions): FastifyInstance {
  const expected = options.expectedMigrations;
  if (options.nodeEnv === 'production' && expected.length === 0) {
    throw new Error(
      'configuración inválida: producción exige al menos una migración esperada verificable',
    );
  }

  const app = Fastify({
    logger:
      options.logger === false ? false : { level: options.nodeEnv === 'test' ? 'silent' : 'info' },
    bodyLimit: 64 * 1024,
    // Solo se confía en X-Forwarded-* cuando la petición viene del borde.
    trustProxy: options.edgeProxy !== undefined,
  });

  if (options.edgeProxy !== undefined) {
    registerEdgeGuard(app, options.edgeProxy.secret);
  }

  app.addHook('onSend', async (request, reply, payload) => {
    const path = request.url.split('?')[0] ?? request.url;
    const privateSurface =
      /^\/(?:auth|admin)(?:\/|$)/.test(path) ||
      /^\/worlds\/[^/]+\/players\/me(?:\/|$)/.test(path) ||
      /^\/public\/(?:reports|suggestions)(?:\/|$)/.test(path) ||
      /^\/public\/debates\/[^/]+$/.test(path);
    if (privateSurface) reply.header('cache-control', 'no-store');
    return payload;
  });

  if (options.auth !== undefined) {
    registerAuthGuard(app, options.auth);
  }

  const liveness = async (): Promise<HealthResponse> => ({
    status: 'ok',
    service: API_SERVICE_ID,
    version: options.version ?? API_VERSION,
    uptimeMs: Date.now() - startedAt,
  });

  const readiness = async (request: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
    if (options.nodeEnv === 'production' && expected.length === 0) {
      return reply.code(503).send({ status: 'not_ready', reason: 'migrations_not_configured' });
    }

    const inspection = await inspectReadiness(options.pool, expected, options.kernel);
    if (inspection.database === 'unavailable') {
      return reply.code(503).send({ status: 'not_ready', reason: 'database_unavailable' });
    }
    if (inspection.migrations === 'missing') {
      return reply.code(503).send({ status: 'not_ready', reason: 'migrations_missing' });
    }
    if (inspection.migrations === 'unreadable') {
      request.log.error({ event: 'ready.query_failed' });
      return reply.code(503).send({ status: 'not_ready', reason: 'database_unavailable' });
    }
    if (inspection.migrations === 'unknown') {
      request.log.warn({ event: 'ready.migrations_unknown' });
      return reply.code(503).send({ status: 'not_ready', reason: 'migrations_unknown' });
    }
    if (inspection.migrations === 'pending') {
      request.log.warn({ event: 'ready.migrations_pending' });
      return reply.code(503).send({ status: 'not_ready', reason: 'migrations_pending' });
    }
    if (inspection.migrations === 'incoherent') {
      request.log.error({ event: 'ready.migrations_incoherent' });
      return reply.code(503).send({ status: 'not_ready', reason: 'migrations_incoherent' });
    }

    const kernel = inspection.kernel;
    if (kernel?.state === 'FAILED') {
      return reply.code(503).send({ status: 'not_ready', reason: 'kernel_failed' });
    }
    if (kernel !== null && kernel.state !== 'READY' && kernel.state !== 'DEGRADED') {
      return reply.code(503).send({ status: 'not_ready', reason: 'kernel_not_ready' });
    }

    return reply.send({
      status: 'ready',
      database: 'ok',
      migrations: { applied: inspection.applied, expected: inspection.expected },
      ...(kernel === null
        ? {}
        : {
            kernel: kernel.state,
            ...(kernel.notReady.length === 0
              ? {}
              : {
                  degradedModules: kernel.notReady.map((module) => ({
                    id: module.id,
                    kind: module.kind,
                    status: module.status,
                  })),
                }),
          }),
    });
  };

  app.get<{ Reply: HealthResponse }>('/health', liveness);
  app.get<{ Reply: HealthResponse }>('/health/live', liveness);
  app.get('/ready', readiness);
  app.get('/health/ready', readiness);
  app.get('/health/kernel', async (_request, reply) => {
    if (options.kernel === undefined) {
      return reply.code(404).send({ error: 'kernel_not_configured' });
    }
    return options.kernel.snapshot();
  });

  if (options.auth !== undefined) {
    registerAuthRoutes(app, options.auth);
  }
  if (options.editorial !== undefined) {
    registerEditorialPublicRoutes(app, options.editorial);
  }
  const hasAdminRoutes =
    options.admin !== undefined ||
    options.adminChat !== undefined ||
    options.adminStatus !== undefined ||
    options.adminSecurity !== undefined ||
    options.adminPlayers !== undefined;
  if (hasAdminRoutes) {
    // Límite por IP para toda la superficie administrativa. Las rutas ya
    // exigen sesión MFA y permisos; esto acota además el abuso automatizado.
    app.register(async (scope) => {
      await scope.register(rateLimit, { max: 600, timeWindow: '1 minute' });
      if (options.admin !== undefined) {
        registerAdminAuthRoutes(scope, options.admin.authOptions);
        registerAdminApiRoutes(scope, options.admin);
      }
      if (options.adminChat !== undefined) {
        registerAdminChatRoutes(scope, options.adminChat);
      }
      if (options.adminStatus !== undefined) {
        registerAdminStatusRoutes(scope, options.adminStatus);
      }
      if (options.adminSecurity !== undefined) {
        registerAdminSecurityRoutes(scope, options.adminSecurity);
      }
      if (options.adminPlayers !== undefined) {
        registerAdminPlayerRoutes(scope, options.adminPlayers);
      }
    });
  }

  if (options.movement !== undefined) {
    registerMovementRoutes(app, options.movement);
  }

  if (options.onboarding !== undefined) {
    registerOnboardingRoutes(app, options.onboarding);
  }

  if (options.portal !== undefined) {
    registerPortalRoutes(app, { ...options.portal, pool: options.pool });
  }

  if (options.economy !== undefined) {
    registerEconomyRoutes(app, options.economy);
  }
  if (options.economyWorld !== undefined) {
    registerEconomyWorldRoutes(app, options.economyWorld);
  }

  if (options.game !== undefined) {
    registerGameRoutes(app, options.game);
  }

  if (options.npc !== undefined) {
    registerNpcRoutes(app, options.npc);
  }

  if (options.dialogue !== undefined) {
    registerDialogueRoutes(app, options.dialogue);
  }

  if (options.missions !== undefined) {
    registerMissionRoutes(app, options.missions);
  }

  if (options.events !== undefined) {
    registerEventRoutes(app, options.events);
  }

  if (options.social !== undefined) {
    registerSocialRoutes(app, options.social);
  }

  if (options.socialNetwork !== undefined) {
    registerSocialNetworkRoutes(app, options.socialNetwork);
  }

  if (options.policies !== undefined) {
    registerPolicyRoutes(app, options.policies);
  }

  if (options.notifications !== undefined) {
    registerNotificationRoutes(app, options.notifications);
  }

  if (options.chat !== undefined || options.presence !== undefined) {
    const chat = options.chat;
    const presence = options.presence;
    void app
      .register(websocket, {
        errorHandler: (
          error: Error,
          socket: { terminate: () => void },
          request: { log: { error: (payload: unknown, message: string) => void } },
        ) => {
          request.log.error({ err: error }, 'chat.ws_error');
          socket.terminate();
        },
      })
      .after(() => {
        if (presence !== undefined) registerPresenceRoutes(app, presence);
        if (chat !== undefined) registerChatRoutes(app, chat);
      });
  }

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({ error: 'not_found' });
  });

  app.setErrorHandler(async (error: unknown, request, reply) => {
    // Nunca se devuelve el mensaje interno: puede citar SQL, rutas o configuración.
    request.log.error({ event: 'request.error', error: String(error), url: request.url });
    const declared = (error as { statusCode?: unknown }).statusCode;
    const statusCode =
      typeof declared === 'number' && declared >= 400 && declared < 500 ? declared : 500;
    return reply.code(statusCode).send({
      error: statusCode >= 500 ? 'internal_error' : 'bad_request',
      requestId: request.id,
    });
  });

  return app;
}

export type { PlayerPrincipal, PlayerPrincipalResolver };
