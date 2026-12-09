import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import websocket from '@fastify/websocket';
import type { Pool } from 'pg';
import type { KernelSnapshot } from '@nemesis/kernel';
import { MIGRATIONS_TABLE, type MigrationIdentity } from '@nemesis/runtime';
import { registerAuthGuard, registerAuthRoutes, type AuthRouteOptions } from './auth.js';
import type { PlayerPrincipal, PlayerPrincipalResolver } from './identity.js';
import {
  registerEconomyRoutes,
  type EconomyAdminResolver,
  type EconomyService,
} from './economy.js';
import { registerMovementRoutes, type MovementService } from './movement.js';
import { registerGameRoutes, type GameRouteOptions } from './game.js';
import {
  registerPlayerInstitutionRoutes,
  type PlayerInstitutionRouteOptions,
} from './institutions.js';
import { registerNpcRoutes, type NpcRouteOptions } from './npc.js';
import { registerMissionRoutes, type MissionRouteOptions } from './missions.js';
import { registerEventRoutes, type EventRouteOptions } from './events.js';
import { registerSocialRoutes, type SocialRouteOptions } from './social.js';
import { registerSocialNetworkRoutes, type SocialNetworkRouteOptions } from './social-network.js';
import { registerPolicyRoutes, type PolicyRouteOptions } from './policies.js';
import { registerChatRoutes, type ChatRouteOptions } from './chat.js';
import { registerNotificationRoutes, type NotificationRouteOptions } from './notifications.js';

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
  /** Vida, reloj, inventario y administración lúdica. */
  readonly game?: GameRouteOptions;
  /** Instituciones y membresías. */
  readonly institutions?: PlayerInstitutionRouteOptions;
  /** NPC: estado persistente, decisiones y acciones. */
  readonly npc?: NpcRouteOptions;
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

interface AppliedMigrationRow {
  version: string;
  name: string;
  checksum: string;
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

    try {
      await options.pool.query('SELECT 1');
    } catch {
      return reply.code(503).send({ status: 'not_ready', reason: 'database_unavailable' });
    }

    let applied: AppliedMigrationRow[];
    try {
      const table = await options.pool.query<{ exists: boolean }>(
        `SELECT to_regclass($1) IS NOT NULL AS exists`,
        [`public.${MIGRATIONS_TABLE}`],
      );
      if (table.rows[0]?.exists !== true) {
        return reply.code(503).send({ status: 'not_ready', reason: 'migrations_missing' });
      }
      const rows = await options.pool.query<AppliedMigrationRow>(
        `SELECT version, name, checksum FROM ${MIGRATIONS_TABLE} ORDER BY version`,
      );
      applied = rows.rows.map((row) => ({
        version: String(row.version),
        name: String(row.name),
        checksum: String(row.checksum),
      }));
    } catch (error) {
      request.log.error({ event: 'ready.query_failed', error: String(error) });
      return reply.code(503).send({ status: 'not_ready', reason: 'database_unavailable' });
    }

    const expectedByVersion = new Map(expected.map((migration) => [migration.version, migration]));
    const unknown = applied.filter((row) => !expectedByVersion.has(row.version));
    if (unknown.length > 0) {
      request.log.warn({
        event: 'ready.migrations_unknown',
        versions: unknown.map((row) => row.version),
      });
      return reply.code(503).send({ status: 'not_ready', reason: 'migrations_unknown' });
    }

    const appliedByVersion = new Map(applied.map((row) => [row.version, row]));
    const pending = expected.filter((migration) => !appliedByVersion.has(migration.version));
    if (pending.length > 0) {
      request.log.warn({
        event: 'ready.migrations_pending',
        versions: pending.map((migration) => migration.version),
      });
      return reply.code(503).send({ status: 'not_ready', reason: 'migrations_pending' });
    }

    const incoherent = expected.filter((migration) => {
      const row = appliedByVersion.get(migration.version);
      return (
        row === undefined || row.name !== migration.name || row.checksum !== migration.checksum
      );
    });
    if (incoherent.length > 0) {
      request.log.error({
        event: 'ready.migrations_incoherent',
        versions: incoherent.map((migration) => migration.version),
      });
      return reply.code(503).send({ status: 'not_ready', reason: 'migrations_incoherent' });
    }

    const kernel = options.kernel?.snapshot();
    if (kernel?.state === 'FAILED') {
      return reply.code(503).send({ status: 'not_ready', reason: 'kernel_failed' });
    }
    if (kernel !== undefined && kernel.state !== 'READY' && kernel.state !== 'DEGRADED') {
      return reply.code(503).send({ status: 'not_ready', reason: 'kernel_not_ready' });
    }
    const degraded =
      kernel?.modules.filter(
        (module) => module.kind !== 'declarative' && module.status !== 'READY',
      ) ?? [];

    return reply.send({
      status: 'ready',
      database: 'ok',
      migrations: { applied: applied.length, expected: expected.length },
      ...(kernel === undefined
        ? {}
        : {
            kernel: kernel.state,
            ...(degraded.length === 0
              ? {}
              : {
                  degradedModules: degraded.map((module) => ({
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

  if (options.movement !== undefined) {
    registerMovementRoutes(app, options.movement);
  }

  if (options.economy !== undefined) {
    registerEconomyRoutes(app, options.economy);
  }

  if (options.game !== undefined) {
    registerGameRoutes(app, options.game);
  }

  if (options.institutions !== undefined) {
    registerPlayerInstitutionRoutes(app, options.institutions);
  }

  if (options.npc !== undefined) {
    registerNpcRoutes(app, options.npc);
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

  if (options.chat !== undefined) {
    const chat = options.chat;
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
        registerChatRoutes(app, chat);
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
