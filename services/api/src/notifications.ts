/**
 * API del centro de notificaciones.
 *
 * El personaje destinatario sale siempre del principal autenticado. Ninguna
 * ruta acepta un `characterId` del cliente. Las mutaciones pasan por la guardia
 * global de origen + CSRF; aquí solo se validan cuerpo y parámetros.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  isNotificationCategory,
  isNotificationEventStatus,
  isNotificationMode,
  isNotificationTopic,
  type NotificationArchiveReport,
  type NotificationCategory,
  type NotificationEventAdminView,
  type NotificationEventPage,
  type NotificationEventStatus,
  type NotificationMode,
  type NotificationPage,
  type NotificationPreferenceInput,
  type NotificationPreferenceView,
  type NotificationSyncPage,
  type NotificationView,
  type UnreadCountView,
} from '@nemesis/notifications';
import type { AdminResolver } from './admin.js';
import { GAME_WORLD_ID_PATTERN } from './game.js';
import type { PlayerPrincipalResolver } from './identity.js';

export interface NotificationService {
  list(
    worldId: string,
    characterId: string,
    options: {
      limit?: number;
      cursor?: string;
      category?: NotificationCategory;
      unreadOnly?: boolean;
      includeArchived?: boolean;
    },
  ): Promise<NotificationPage>;
  sync(
    worldId: string,
    characterId: string,
    options: { since?: string; limit?: number; category?: NotificationCategory },
  ): Promise<NotificationSyncPage>;
  unreadCount(worldId: string, characterId: string): Promise<UnreadCountView>;
  markRead(
    worldId: string,
    characterId: string,
    notificationId: string,
  ): Promise<NotificationView | null>;
  markManyRead(
    worldId: string,
    characterId: string,
    ids: readonly string[],
  ): Promise<{ updated: number; unreadCount: number }>;
  markAllRead(
    worldId: string,
    characterId: string,
  ): Promise<{ updated: number; unreadCount: number }>;
  archive(
    worldId: string,
    characterId: string,
    notificationId: string,
  ): Promise<NotificationView | null>;
  getPreferences(worldId: string, characterId: string): Promise<NotificationPreferenceView[]>;
  updatePreferences(
    worldId: string,
    characterId: string,
    inputs: readonly NotificationPreferenceInput[],
  ): Promise<NotificationPreferenceView[]>;
  adminStats(worldId: string): Promise<{
    notifications: number;
    unread: number;
    pendingEvents: number;
    processingEvents: number;
    deadEvents: number;
  }>;
  listEvents(
    worldId: string,
    options: { status?: NotificationEventStatus; limit?: number; offset?: number },
  ): Promise<NotificationEventPage>;
  retryEvent(
    worldId: string,
    eventId: string,
    adminId: string,
    reason: string,
  ): Promise<NotificationEventAdminView>;
  archiveProcessed(
    worldId: string,
    options: { doneRetentionDays?: number; deadRetentionDays?: number; limit?: number },
  ): Promise<NotificationArchiveReport>;
}

export interface NotificationRouteOptions {
  readonly service: NotificationService;
  readonly principals: PlayerPrincipalResolver;
  readonly admins?: AdminResolver;
  readonly enabled: boolean;
  /** Límite de ritmo respaldado por PostgreSQL; opcional en pruebas. */
  readonly consumeRateLimit?: (
    scope: string,
    limit: number,
    windowMs: number,
    nowMs: number,
  ) => Promise<boolean>;
  readonly now?: () => number;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type AuthOk = { ok: true; playerId: string };
type AuthFail = { ok: false; status: 401 | 403 };

async function authorize(
  request: FastifyRequest,
  principals: PlayerPrincipalResolver,
  worldId: string,
): Promise<AuthOk | AuthFail> {
  const principal = await principals.resolve(request);
  if (principal === null) return { ok: false, status: 401 };
  if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
    return { ok: false, status: 403 };
  }
  return { ok: true, playerId: principal.playerId };
}

function parseLimit(value: unknown, fallback: number, max: number): number | null {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d{1,3}$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 1 && parsed <= max ? parsed : null;
}

function parseBoolean(value: unknown): boolean | undefined | null {
  if (value === undefined) return undefined;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return null;
}

function errorStatus(code: string): number {
  if (code === 'invalid_cursor' || code === 'invalid_request' || code === 'duplicate_topic') {
    return 400;
  }
  if (code === 'mandatory_topic' || code === 'event_not_dead') return 409;
  if (code === 'event_not_found') return 404;
  return 400;
}

function errorCode(error: unknown): string {
  return error instanceof Error && 'code' in error ? String(error.code) : 'invalid_request';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePreferenceItems(value: unknown): NotificationPreferenceInput[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 32) return null;
  const items: NotificationPreferenceInput[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) return null;
    const topic = raw['topic'];
    if (!isNotificationTopic(topic)) return null;
    const enabled = raw['enabled'];
    const popup = raw['popup'];
    const mode = raw['mode'];
    const mutedUntil = raw['mutedUntil'];
    if (enabled !== undefined && typeof enabled !== 'boolean') return null;
    if (popup !== undefined && typeof popup !== 'boolean') return null;
    if (mode !== undefined && !isNotificationMode(mode)) return null;
    if (
      mutedUntil !== undefined &&
      mutedUntil !== null &&
      (typeof mutedUntil !== 'string' || mutedUntil.length > 40)
    ) {
      return null;
    }
    items.push({
      topic,
      ...(enabled === undefined ? {} : { enabled }),
      ...(popup === undefined ? {} : { popup }),
      ...(mode === undefined ? {} : { mode: mode as NotificationMode }),
      ...(mutedUntil === undefined ? {} : { mutedUntil: mutedUntil as string | null }),
    });
  }
  return items;
}

export function registerNotificationRoutes(
  app: FastifyInstance,
  options: NotificationRouteOptions,
): void {
  const now = options.now ?? (() => Date.now());

  const guard = async (
    request: FastifyRequest,
    reply: { code: (status: number) => { send: (body: unknown) => unknown } },
    worldId: string,
  ): Promise<AuthOk | null> => {
    if (!options.enabled) {
      reply.code(503).send({ error: 'notifications_disabled' });
      return null;
    }
    if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
      reply.code(404).send({ error: 'world_not_found' });
      return null;
    }
    const auth = await authorize(request, options.principals, worldId);
    if (!auth.ok) {
      reply
        .code(auth.status)
        .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      return null;
    }
    if (options.consumeRateLimit !== undefined) {
      const allowed = await options.consumeRateLimit(
        `notifications:${worldId}:${auth.playerId}`,
        240,
        60_000,
        now(),
      );
      if (!allowed) {
        reply.code(429).send({ error: 'rate_limited' });
        return null;
      }
    }
    return auth;
  };

  app.get<{
    Params: { worldId: string };
    Querystring: {
      limit?: string;
      cursor?: string;
      category?: string;
      unread?: string;
      archived?: string;
    };
  }>('/worlds/:worldId/notifications', async (request, reply) => {
    const { worldId } = request.params;
    const auth = await guard(request, reply, worldId);
    if (auth === null) return;
    const limit = parseLimit(request.query.limit, 20, 100);
    const unreadOnly = parseBoolean(request.query.unread);
    const includeArchived = parseBoolean(request.query.archived);
    const category = request.query.category;
    if (
      limit === null ||
      unreadOnly === null ||
      includeArchived === null ||
      (category !== undefined && !isNotificationCategory(category))
    ) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    try {
      return await options.service.list(worldId, auth.playerId, {
        limit,
        ...(request.query.cursor === undefined ? {} : { cursor: request.query.cursor }),
        ...(category === undefined ? {} : { category }),
        ...(unreadOnly === undefined ? {} : { unreadOnly }),
        ...(includeArchived === undefined ? {} : { includeArchived }),
      });
    } catch (error) {
      return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
    }
  });

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/notifications/unread-count',
    async (request, reply) => {
      const { worldId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      return options.service.unreadCount(worldId, auth.playerId);
    },
  );

  app.get<{
    Params: { worldId: string };
    Querystring: { since?: string; limit?: string; category?: string };
  }>('/worlds/:worldId/notifications/sync', async (request, reply) => {
    const { worldId } = request.params;
    const auth = await guard(request, reply, worldId);
    if (auth === null) return;
    const limit = parseLimit(request.query.limit, 50, 100);
    const category = request.query.category;
    if (limit === null || (category !== undefined && !isNotificationCategory(category))) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    try {
      return await options.service.sync(worldId, auth.playerId, {
        limit,
        ...(request.query.since === undefined ? {} : { since: request.query.since }),
        ...(category === undefined ? {} : { category }),
      });
    } catch (error) {
      return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
    }
  });

  app.post<{ Params: { worldId: string; notificationId: string } }>(
    '/worlds/:worldId/notifications/:notificationId/read',
    async (request, reply) => {
      const { worldId, notificationId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      if (!UUID_PATTERN.test(notificationId)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const view = await options.service.markRead(worldId, auth.playerId, notificationId);
      if (view === null) return reply.code(404).send({ error: 'notification_not_found' });
      return view;
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/notifications/read',
    async (request, reply) => {
      const { worldId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      const body = request.body;
      const ids = isRecord(body) ? body['ids'] : undefined;
      if (
        !Array.isArray(ids) ||
        ids.length === 0 ||
        ids.length > 100 ||
        ids.some((id) => typeof id !== 'string' || !UUID_PATTERN.test(id))
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      return options.service.markManyRead(worldId, auth.playerId, ids as string[]);
    },
  );

  app.post<{ Params: { worldId: string } }>(
    '/worlds/:worldId/notifications/read-all',
    async (request, reply) => {
      const { worldId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      return options.service.markAllRead(worldId, auth.playerId);
    },
  );

  app.post<{ Params: { worldId: string; notificationId: string } }>(
    '/worlds/:worldId/notifications/:notificationId/archive',
    async (request, reply) => {
      const { worldId, notificationId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      if (!UUID_PATTERN.test(notificationId)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const view = await options.service.archive(worldId, auth.playerId, notificationId);
      if (view === null) return reply.code(404).send({ error: 'notification_not_found' });
      return view;
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/notifications/preferences',
    async (request, reply) => {
      const { worldId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      return { items: await options.service.getPreferences(worldId, auth.playerId) };
    },
  );

  app.put<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/notifications/preferences',
    async (request, reply) => {
      const { worldId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      const body = request.body;
      const items = isRecord(body) ? parsePreferenceItems(body['items']) : null;
      if (items === null) return reply.code(400).send({ error: 'invalid_request' });
      try {
        return { items: await options.service.updatePreferences(worldId, auth.playerId, items) };
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/admin/notifications/overview',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const admin = await options.admins?.resolve(request);
      if (admin === null || admin === undefined) {
        return reply.code(403).send({ error: 'forbidden' });
      }
      return options.service.adminStats(worldId);
    },
  );

  app.get<{
    Params: { worldId: string };
    Querystring: { status?: string; limit?: string; offset?: string };
  }>('/worlds/:worldId/admin/notification-events', async (request, reply) => {
    const { worldId } = request.params;
    if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
      return reply.code(404).send({ error: 'world_not_found' });
    }
    const admin = await options.admins?.resolve(request);
    if (admin === null || admin === undefined) {
      return reply.code(403).send({ error: 'forbidden' });
    }
    const status = request.query.status;
    if (status !== undefined && !isNotificationEventStatus(status)) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    const limit = parseLimit(request.query.limit, 50, 100);
    const offsetRaw = request.query.offset;
    const offset =
      offsetRaw === undefined
        ? 0
        : typeof offsetRaw === 'string' && /^\d{1,6}$/.test(offsetRaw)
          ? Number(offsetRaw)
          : null;
    if (limit === null || offset === null) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    return options.service.listEvents(worldId, {
      limit,
      offset,
      ...(status === undefined ? {} : { status }),
    });
  });

  app.post<{ Params: { worldId: string; eventId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/notification-events/:eventId/retry',
    async (request, reply) => {
      const { worldId, eventId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId) || !UUID_PATTERN.test(eventId)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const admin = await options.admins?.resolve(request);
      if (admin === null || admin === undefined) {
        return reply.code(403).send({ error: 'forbidden' });
      }
      const body = request.body;
      const reason = isRecord(body) ? body['reason'] : undefined;
      if (typeof reason !== 'string' || reason.trim().length < 3 || reason.length > 280) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        return await options.service.retryEvent(worldId, eventId, admin, reason.trim());
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/notification-events/archive',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const admin = await options.admins?.resolve(request);
      if (admin === null || admin === undefined) {
        return reply.code(403).send({ error: 'forbidden' });
      }
      const body = request.body;
      const doneDays = isRecord(body) ? body['doneRetentionDays'] : undefined;
      const deadDays = isRecord(body) ? body['deadRetentionDays'] : undefined;
      if (
        (doneDays !== undefined &&
          (typeof doneDays !== 'number' ||
            !Number.isInteger(doneDays) ||
            doneDays < 1 ||
            doneDays > 365)) ||
        (deadDays !== undefined &&
          (typeof deadDays !== 'number' ||
            !Number.isInteger(deadDays) ||
            deadDays < 7 ||
            deadDays > 3650))
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      return options.service.archiveProcessed(worldId, {
        ...(doneDays === undefined ? {} : { doneRetentionDays: doneDays }),
        ...(deadDays === undefined ? {} : { deadRetentionDays: deadDays }),
      });
    },
  );
}
