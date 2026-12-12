import type { FastifyInstance, FastifyRequest } from 'fastify';
import type {
  ChatAdminOverview,
  ChatConversationView,
  ChatMemberView,
  ChatMessageView,
  ChatMessagePage,
  ChatModerationView,
  ChatReportStatus,
  ChatReportView,
  ChatSendPolicy,
} from '@nemesis/game-store';
import type { AdminResolver } from './admin.js';
import { GAME_WORLD_ID_PATTERN } from './game.js';
import type { PlayerPrincipalResolver } from './identity.js';

export interface ChatService {
  ensureNationalChatChannel(worldId: string): Promise<ChatConversationView>;
  listChatConversations(
    worldId: string,
    characterId: string,
    includeTestOnly?: boolean,
  ): Promise<ChatConversationView[]>;
  getChatConversation(
    worldId: string,
    characterId: string,
    conversationId: string,
    includeTestOnly?: boolean,
  ): Promise<ChatConversationView>;
  createPrivateChat(
    worldId: string,
    actorId: string,
    targetId: string,
  ): Promise<ChatConversationView>;
  listChatMessagePage(
    worldId: string,
    characterId: string,
    conversationId: string,
    options: {
      afterSeq?: number;
      beforeSeq?: number;
      limit?: number;
      includeTestOnly?: boolean;
    },
  ): Promise<ChatMessagePage>;
  sendChatAnnouncement(
    worldId: string,
    adminId: string,
    conversationId: string,
    body: string,
    idempotencyKey: string,
    nowMs: number,
    policy: ChatSendPolicy,
  ): Promise<ChatMessageView>;
  sendChatMessage(
    worldId: string,
    senderId: string,
    conversationId: string,
    body: string,
    idempotencyKey: string,
    nowMs: number,
    policy: ChatSendPolicy,
  ): Promise<ChatMessageView>;
  markChatRead(
    worldId: string,
    characterId: string,
    conversationId: string,
    seq: number,
    includeTestOnly?: boolean,
  ): Promise<ChatConversationView>;
  muteChat(
    worldId: string,
    characterId: string,
    conversationId: string,
    untilMs: number | null,
    includeTestOnly?: boolean,
  ): Promise<ChatConversationView>;
  setNotificationMute(
    worldId: string,
    characterId: string,
    conversationId: string,
    untilMs: number | null,
    options?: { includeTestOnly?: boolean },
  ): Promise<ChatConversationView>;
  reportChatMessage(
    worldId: string,
    reporterId: string,
    conversationId: string,
    messageId: string,
    reason: string,
  ): Promise<ChatReportView>;
  listChatReports(
    worldId: string,
    options?: { status?: ChatReportStatus; limit?: number },
  ): Promise<ChatReportView[]>;
  resolveChatReport(
    worldId: string,
    adminId: string,
    reportId: string,
    status: Exclude<ChatReportStatus, 'open'>,
    resolution: string,
  ): Promise<ChatReportView>;
  moderateChat(
    worldId: string,
    adminId: string,
    input: {
      conversationId?: string | null;
      targetCharacterId?: string | null;
      action: 'mute' | 'unmute' | 'remove_message' | 'disable_conversation' | 'warn';
      reason: string;
      untilMs?: number | null;
      messageId?: string | null;
    },
  ): Promise<ChatModerationView>;
  createChatChannel(
    worldId: string,
    adminId: string,
    input: {
      kind: 'municipality' | 'province' | 'country' | 'group' | 'event';
      scopeId: string;
      title: string;
      status: 'active' | 'read_only' | 'test_only';
    },
  ): Promise<ChatConversationView>;
  listChatMembers(worldId: string, conversationId: string): Promise<ChatMemberView[]>;
  chatAdminOverview(worldId: string, nowMs: number): Promise<ChatAdminOverview>;
}

export interface ChatRouteOptions {
  readonly service: ChatService;
  readonly principals: PlayerPrincipalResolver;
  readonly admins?: AdminResolver;
  readonly policy: ChatSendPolicy;
  readonly enabled: boolean;
  readonly privateEnabled: boolean;
  readonly includeTestOnly: boolean;
  /** Orígenes de navegador permitidos para WebSocket; normalmente `[APP_ORIGIN]`. */
  readonly allowedOrigins: readonly string[];
  /** Reválida periódica de sesión mientras el socket sigue abierto. */
  readonly sessionCheckIntervalMs?: number;
  readonly hub?: ChatHub;
  readonly now?: () => number;
}

interface ChatSubscriber {
  readonly characterId: string;
  readonly worldId: string;
  readonly conversationId: string;
  /** `scope_id` de la conversación; permite cerrar solo el privado de una pareja. */
  scopeId?: string;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Publicador en memoria; la base es la fuente de verdad y el WS solo notifica. */
export class ChatHub {
  readonly #subscriptions = new Map<string, Set<ChatSubscriber>>();

  subscribe(subscriber: ChatSubscriber): void {
    const key = subscriber.conversationId;
    const current = this.#subscriptions.get(key) ?? new Set<ChatSubscriber>();
    current.add(subscriber);
    this.#subscriptions.set(key, current);
  }

  unsubscribe(subscriber: ChatSubscriber): void {
    const current = this.#subscriptions.get(subscriber.conversationId);
    if (current === undefined) return;
    current.delete(subscriber);
    if (current.size === 0) this.#subscriptions.delete(subscriber.conversationId);
  }

  publish(conversationId: string, payload: unknown): void {
    const current = this.#subscriptions.get(conversationId);
    if (current === undefined) return;
    const encoded = JSON.stringify(payload);
    for (const subscriber of [...current]) {
      try {
        subscriber.send(encoded);
      } catch {
        this.unsubscribe(subscriber);
      }
    }
  }

  connectionCount(conversationId: string): number {
    return this.#subscriptions.get(conversationId)?.size ?? 0;
  }

  /**
   * Cierra las suscripciones del privado de una pareja. Se usa al bloquear:
   * el historial y los envíos ya se deniegan en la base, y el socket abierto
   * deja de recibir notificaciones sin esperar a la reválida periódica.
   */
  closePair(worldId: string, firstId: string, secondId: string, reason = 'chat_blocked'): number {
    const pair = [firstId, secondId].sort().join(':');
    let closed = 0;
    for (const [conversationId, subscribers] of [...this.#subscriptions]) {
      for (const subscriber of [...subscribers]) {
        if (
          subscriber.worldId === worldId &&
          subscriber.scopeId === pair &&
          (subscriber.characterId === firstId || subscriber.characterId === secondId)
        ) {
          try {
            subscriber.close(1008, reason);
          } catch {
            // El socket ya estaba cerrado; la suscripción se elimina igual.
          }
          subscribers.delete(subscriber);
          closed += 1;
        }
      }
      if (subscribers.size === 0) this.#subscriptions.delete(conversationId);
    }
    return closed;
  }
}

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

function errorStatus(code: string): number {
  if (
    code === 'conversation_not_found' ||
    code === 'message_not_found' ||
    code === 'character_not_found' ||
    code === 'report_not_found'
  ) {
    return 404;
  }
  if (
    code === 'conversation_forbidden' ||
    code === 'friendship_required' ||
    code === 'chat_muted' ||
    code === 'account_too_new'
  ) {
    return 403;
  }
  if (code === 'member_not_found') return 404;
  if (code === 'rate_limited') return 429;
  if (
    code === 'chat_self' ||
    code === 'chat_blocked' ||
    code === 'idempotency_conflict' ||
    code === 'conversation_disabled' ||
    code === 'conversation_read_only'
  ) {
    return 409;
  }
  return 400;
}

function errorCode(error: unknown): string {
  return error instanceof Error && 'code' in error ? String(error.code) : 'invalid';
}

function parseLimit(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function invalidInteger(value: unknown, minimum: number, maximum: number): boolean {
  if (value === undefined) return false;
  const parsed = Number(value);
  return !Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum;
}

const TERMINAL_CHAT_ERRORS = new Set([
  'invalid_json',
  'unsupported',
  'invalid_conversation',
  'too_many_subscriptions',
  'friendship_required',
  'chat_blocked',
  'conversation_not_found',
  'conversation_disabled',
  'forbidden',
  'unauthenticated',
]);

export function registerChatRoutes(app: FastifyInstance, options: ChatRouteOptions): void {
  const now = options.now ?? (() => Date.now());
  const hub = options.hub ?? new ChatHub();

  const guard = async (
    request: FastifyRequest,
    reply: { code: (status: number) => { send: (body: unknown) => unknown } },
    worldId: string,
  ): Promise<AuthOk | null> => {
    if (!options.enabled) {
      reply.code(503).send({ error: 'chat_disabled' });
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
    return auth;
  };

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/chat/conversations',
    async (request, reply) => {
      const auth = await guard(request, reply, request.params.worldId);
      if (auth === null) return;
      try {
        return {
          items: await options.service.listChatConversations(
            request.params.worldId,
            auth.playerId,
            options.includeTestOnly,
          ),
        };
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/chat/private',
    async (request, reply) => {
      const { worldId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      if (!options.privateEnabled) {
        return reply.code(503).send({ error: 'private_chat_disabled' });
      }
      const body = request.body as Record<string, unknown> | null;
      const targetId = body?.['targetId'];
      if (typeof targetId !== 'string' || !UUID_PATTERN.test(targetId)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        return await options.service.createPrivateChat(worldId, auth.playerId, targetId);
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.get<{ Params: { worldId: string; conversationId: string } }>(
    '/worlds/:worldId/chat/conversations/:conversationId',
    async (request, reply) => {
      const { worldId, conversationId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      try {
        return await options.service.getChatConversation(
          worldId,
          auth.playerId,
          conversationId,
          options.includeTestOnly,
        );
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.get<{
    Params: { worldId: string; conversationId: string };
    Querystring: { afterSeq?: string; beforeSeq?: string; limit?: string };
  }>('/worlds/:worldId/chat/conversations/:conversationId/messages', async (request, reply) => {
    const { worldId, conversationId } = request.params;
    const auth = await guard(request, reply, worldId);
    if (auth === null) return;
    if (request.query.afterSeq !== undefined && request.query.beforeSeq !== undefined) {
      return reply.code(400).send({ error: 'invalid_cursor' });
    }
    if (
      invalidInteger(request.query.afterSeq, 0, Number.MAX_SAFE_INTEGER) ||
      invalidInteger(request.query.beforeSeq, 0, Number.MAX_SAFE_INTEGER) ||
      invalidInteger(request.query.limit, 1, 100)
    ) {
      return reply.code(400).send({ error: 'invalid_cursor' });
    }
    const afterSeq = parseLimit(request.query.afterSeq);
    const beforeSeq = parseLimit(request.query.beforeSeq);
    const limit = parseLimit(request.query.limit) ?? 50;
    try {
      return await options.service.listChatMessagePage(worldId, auth.playerId, conversationId, {
        ...(afterSeq === undefined ? {} : { afterSeq }),
        ...(beforeSeq === undefined ? {} : { beforeSeq }),
        limit,
        includeTestOnly: options.includeTestOnly,
      });
    } catch (error) {
      return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
    }
  });

  app.post<{ Params: { worldId: string; conversationId: string }; Body: unknown }>(
    '/worlds/:worldId/chat/conversations/:conversationId/messages',
    async (request, reply) => {
      const { worldId, conversationId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      const body = request.body as Record<string, unknown> | null;
      const text = body?.['body'];
      const headerKey = request.headers['idempotency-key'];
      const key = typeof headerKey === 'string' ? headerKey : body?.['idempotencyKey'];
      if (typeof text !== 'string' || typeof key !== 'string') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        const message = await options.service.sendChatMessage(
          worldId,
          auth.playerId,
          conversationId,
          text,
          key,
          now(),
          options.policy,
        );
        hub.publish(conversationId, { type: 'message', message });
        return reply.code(201).send(message);
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.post<{ Params: { worldId: string; conversationId: string }; Body: unknown }>(
    '/worlds/:worldId/chat/conversations/:conversationId/read',
    async (request, reply) => {
      const { worldId, conversationId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      const seq = (request.body as Record<string, unknown> | null)?.['seq'];
      if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        return await options.service.markChatRead(
          worldId,
          auth.playerId,
          conversationId,
          seq,
          options.includeTestOnly,
        );
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.post<{ Params: { worldId: string; conversationId: string }; Body: unknown }>(
    '/worlds/:worldId/chat/conversations/:conversationId/mute',
    async (request, reply) => {
      const { worldId, conversationId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      const raw = (request.body as Record<string, unknown> | null)?.['until'];
      let untilMs: number | null = null;
      if (raw !== null && raw !== undefined) {
        if (typeof raw !== 'string') return reply.code(400).send({ error: 'invalid_request' });
        const parsed = Date.parse(raw);
        if (!Number.isFinite(parsed) || parsed <= now()) {
          return reply.code(400).send({ error: 'invalid_request' });
        }
        untilMs = parsed;
      }
      try {
        return await options.service.muteChat(
          worldId,
          auth.playerId,
          conversationId,
          untilMs,
          options.includeTestOnly,
        );
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.post<{ Params: { worldId: string; conversationId: string }; Body: unknown }>(
    '/worlds/:worldId/chat/conversations/:conversationId/notifications/mute',
    async (request, reply) => {
      const { worldId, conversationId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      if (!UUID_PATTERN.test(conversationId)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const raw = (request.body as Record<string, unknown> | null)?.['until'];
      let untilMs: number | null = null;
      if (raw !== null && raw !== undefined) {
        if (typeof raw !== 'string') return reply.code(400).send({ error: 'invalid_request' });
        const parsed = Date.parse(raw);
        if (!Number.isFinite(parsed) || parsed <= now()) {
          return reply.code(400).send({ error: 'invalid_request' });
        }
        untilMs = parsed;
      }
      try {
        return await options.service.setNotificationMute(
          worldId,
          auth.playerId,
          conversationId,
          untilMs,
          { includeTestOnly: options.includeTestOnly },
        );
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.post<{
    Params: { worldId: string; conversationId: string; messageId: string };
    Body: unknown;
  }>(
    '/worlds/:worldId/chat/conversations/:conversationId/messages/:messageId/report',
    async (request, reply) => {
      const { worldId, conversationId, messageId } = request.params;
      const auth = await guard(request, reply, worldId);
      if (auth === null) return;
      const reason = (request.body as Record<string, unknown> | null)?.['reason'];
      if (typeof reason !== 'string') return reply.code(400).send({ error: 'invalid_request' });
      try {
        return await options.service.reportChatMessage(
          worldId,
          auth.playerId,
          conversationId,
          messageId,
          reason,
        );
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.get<{ Params: { worldId: string } }>(
    '/worlds/:worldId/admin/chat/overview',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const admin = await options.admins?.resolve(request);
      if (admin === null || admin === undefined)
        return reply.code(403).send({ error: 'forbidden' });
      return options.service.chatAdminOverview(worldId, now());
    },
  );

  app.get<{ Params: { worldId: string }; Querystring: { status?: string; limit?: string } }>(
    '/worlds/:worldId/admin/chat/reports',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const admin = await options.admins?.resolve(request);
      if (admin === null || admin === undefined)
        return reply.code(403).send({ error: 'forbidden' });
      const status = request.query.status;
      if (
        status !== undefined &&
        status !== 'open' &&
        status !== 'reviewed' &&
        status !== 'dismissed' &&
        status !== 'actioned'
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const limit = parseLimit(request.query.limit);
      return {
        items: await options.service.listChatReports(worldId, {
          ...(status === undefined ? {} : { status }),
          ...(limit === undefined ? {} : { limit }),
        }),
      };
    },
  );

  app.post<{ Params: { worldId: string; reportId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/chat/reports/:reportId/resolve',
    async (request, reply) => {
      const { worldId, reportId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const admin = await options.admins?.resolve(request);
      if (admin === null || admin === undefined)
        return reply.code(403).send({ error: 'forbidden' });
      const body = request.body as Record<string, unknown> | null;
      const status = body?.['status'];
      const resolution = body?.['resolution'];
      if (
        (status !== 'reviewed' && status !== 'dismissed' && status !== 'actioned') ||
        typeof resolution !== 'string'
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        return await options.service.resolveChatReport(
          worldId,
          admin,
          reportId,
          status,
          resolution,
        );
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/chat/announcements',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      if (!options.enabled) return reply.code(503).send({ error: 'chat_disabled' });
      const admin = await options.admins?.resolve(request);
      if (admin === null || admin === undefined)
        return reply.code(403).send({ error: 'forbidden' });
      const body = request.body as Record<string, unknown> | null;
      const conversationId = body?.['conversationId'];
      const text = body?.['body'];
      const headerKey = request.headers['idempotency-key'];
      const key = typeof headerKey === 'string' ? headerKey : body?.['idempotencyKey'];
      if (
        typeof conversationId !== 'string' ||
        typeof text !== 'string' ||
        typeof key !== 'string'
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        return await options.service.sendChatAnnouncement(
          worldId,
          admin,
          conversationId,
          text,
          key,
          now(),
          options.policy,
        );
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/chat/moderation',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const admin = await options.admins?.resolve(request);
      if (admin === null || admin === undefined)
        return reply.code(403).send({ error: 'forbidden' });
      const body = request.body as Record<string, unknown> | null;
      const action = body?.['action'];
      const reason = body?.['reason'];
      if (
        (action !== 'mute' &&
          action !== 'unmute' &&
          action !== 'remove_message' &&
          action !== 'disable_conversation' &&
          action !== 'warn') ||
        typeof reason !== 'string'
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const until = body?.['until'];
      const untilMs =
        typeof until === 'string' && Number.isFinite(Date.parse(until)) ? Date.parse(until) : null;
      try {
        return await options.service.moderateChat(worldId, admin, {
          action,
          reason,
          conversationId:
            typeof body?.['conversationId'] === 'string' ? body['conversationId'] : null,
          targetCharacterId:
            typeof body?.['targetCharacterId'] === 'string' ? body['targetCharacterId'] : null,
          messageId: typeof body?.['messageId'] === 'string' ? body['messageId'] : null,
          untilMs,
        });
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.post<{ Params: { worldId: string }; Body: unknown }>(
    '/worlds/:worldId/admin/chat/channels',
    async (request, reply) => {
      const { worldId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const admin = await options.admins?.resolve(request);
      if (admin === null || admin === undefined)
        return reply.code(403).send({ error: 'forbidden' });
      const body = request.body as Record<string, unknown> | null;
      const kind = body?.['kind'];
      const scopeId = body?.['scopeId'];
      const title = body?.['title'];
      const status = body?.['status'];
      if (
        (kind !== 'municipality' &&
          kind !== 'province' &&
          kind !== 'country' &&
          kind !== 'group' &&
          kind !== 'event') ||
        typeof scopeId !== 'string' ||
        typeof title !== 'string' ||
        (status !== 'active' && status !== 'read_only' && status !== 'test_only')
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      if (kind === 'country' && status !== 'read_only') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        return await options.service.createChatChannel(worldId, admin, {
          kind,
          scopeId,
          title,
          status,
        });
      } catch (error) {
        return reply.code(errorStatus(errorCode(error))).send({ error: errorCode(error) });
      }
    },
  );

  app.get<{ Params: { worldId: string; conversationId: string } }>(
    '/worlds/:worldId/admin/chat/conversations/:conversationId/members',
    async (request, reply) => {
      const { worldId, conversationId } = request.params;
      if (!GAME_WORLD_ID_PATTERN.test(worldId)) {
        return reply.code(404).send({ error: 'world_not_found' });
      }
      const admin = await options.admins?.resolve(request);
      if (admin === null || admin === undefined)
        return reply.code(403).send({ error: 'forbidden' });
      return { items: await options.service.listChatMembers(worldId, conversationId) };
    },
  );

  app.get<{ Querystring: { worldId?: string } }>(
    '/ws/chat',
    { websocket: true },
    async (socket, request) => {
      if (!options.enabled) {
        socket.close(1008, 'chat_disabled');
        return;
      }
      // El cliente puede enviar `subscribe` antes de que termine la consulta de
      // sesión. Se guarda para no perder el primer mensaje del socket.
      const earlyMessages: unknown[] = [];
      const bufferEarly = (raw: unknown): void => {
        if (earlyMessages.length >= 8) {
          socket.close(1009, 'too_many_early_messages');
          return;
        }
        earlyMessages.push(raw);
      };
      socket.on('message', bufferEarly);
      const origin = request.headers.origin;
      if (typeof origin !== 'string' || !options.allowedOrigins.includes(origin)) {
        socket.close(1008, 'origin_forbidden');
        return;
      }
      const worldId = request.query.worldId;
      if (typeof worldId !== 'string' || !GAME_WORLD_ID_PATTERN.test(worldId)) {
        socket.close(1008, 'invalid_world');
        return;
      }
      const auth = await authorize(request, options.principals, worldId);
      if (!auth.ok) {
        socket.close(1008, auth.status === 401 ? 'unauthenticated' : 'forbidden');
        return;
      }

      interface SyncState {
        ready: boolean;
        seen: Set<number>;
        pending: Map<number, ChatMessageView>;
      }
      const subscriptions = new Map<string, ChatSubscriber>();
      const syncing = new Map<string, { afterSeq: number }>();
      let closed = false;
      const cleanup = (): void => {
        for (const subscriber of subscriptions.values()) hub.unsubscribe(subscriber);
        subscriptions.clear();
        syncing.clear();
      };
      const sessionTimer = setInterval(() => {
        if (closed) return;
        void options.principals
          .resolve(request)
          .then((current) => {
            if (closed) return;
            if (current === null || current.playerId !== auth.playerId) {
              closed = true;
              clearInterval(sessionTimer);
              cleanup();
              socket.close(1008, 'session_revoked');
            }
          })
          .catch(() => {
            if (!closed) {
              closed = true;
              clearInterval(sessionTimer);
              cleanup();
              socket.close(1011, 'session_check_failed');
            }
          });
      }, options.sessionCheckIntervalMs ?? 30_000);
      sessionTimer.unref?.();
      socket.on('close', () => {
        closed = true;
        clearInterval(sessionTimer);
        cleanup();
      });
      socket.on('error', () => {
        closed = true;
        clearInterval(sessionTimer);
        cleanup();
      });
      const handleMessage = (raw: unknown): void => {
        void (async () => {
          let message: Record<string, unknown>;
          try {
            message = JSON.parse(String(raw)) as Record<string, unknown>;
          } catch {
            socket.send(JSON.stringify({ type: 'error', error: 'invalid_json', terminal: true }));
            return;
          }
          if (message['type'] === 'ping') {
            socket.send(JSON.stringify({ type: 'pong' }));
            return;
          }
          if (message['type'] !== 'subscribe') {
            socket.send(JSON.stringify({ type: 'error', error: 'unsupported', terminal: true }));
            return;
          }
          const current = await options.principals.resolve(request);
          if (current === null || current.playerId !== auth.playerId) {
            closed = true;
            clearInterval(sessionTimer);
            cleanup();
            socket.close(1008, 'session_revoked');
            return;
          }
          const conversationId = message['conversationId'];
          if (typeof conversationId !== 'string' || !UUID_PATTERN.test(conversationId)) {
            socket.send(
              JSON.stringify({
                type: 'error',
                error: 'invalid_conversation',
                terminal: true,
              }),
            );
            return;
          }
          const afterSeq =
            typeof message['afterSeq'] === 'number' && Number.isSafeInteger(message['afterSeq'])
              ? Math.max(0, message['afterSeq'])
              : 0;
          if (closed || syncing.get(conversationId)?.afterSeq === afterSeq) return;
          const existing = subscriptions.get(conversationId);
          if (
            (existing === undefined && subscriptions.size >= 50) ||
            (!syncing.has(conversationId) && syncing.size >= 50)
          ) {
            socket.send(
              JSON.stringify({
                type: 'error',
                error: 'too_many_subscriptions',
                conversationId,
                terminal: true,
              }),
            );
            return;
          }
          // A retry at the same cursor shares the outstanding acknowledgement.
          // A new cursor supersedes it; only its owner may install or retire it.
          const attempt = { afterSeq };
          syncing.set(conversationId, attempt);
          const state: SyncState = {
            ready: false,
            seen: new Set<number>(),
            pending: new Map<number, ChatMessageView>(),
          };

          let subscriberActive = true;
          const subscriber: ChatSubscriber = {
            characterId: auth.playerId,
            worldId,
            conversationId,
            send: (data) => {
              // Keep the old listener registered for revocation, but don't let
              // live frames advance the client cursor while replacing its backlog.
              const currentSync = syncing.get(conversationId);
              if (!subscriberActive || closed || (currentSync && currentSync !== attempt)) return;
              let payload: Record<string, unknown> | null = null;
              try {
                payload = JSON.parse(data) as Record<string, unknown>;
              } catch {
                // El hub solo publica JSON; se descarta un payload corrupto.
                return;
              }
              const incoming = payload['message'];
              if (
                payload['type'] === 'message' &&
                typeof incoming === 'object' &&
                incoming !== null &&
                Number.isSafeInteger((incoming as Record<string, unknown>)['seq'])
              ) {
                const view = incoming as unknown as ChatMessageView;
                if (!state.ready) {
                  state.pending.set(view.seq, view);
                  return;
                }
                if (state.seen.has(view.seq)) return;
                state.seen.add(view.seq);
              }
              if (!closed && subscriberActive && subscriptions.get(conversationId) === subscriber)
                socket.send(data);
            },
            close: (code, reason) => {
              closed = true;
              subscriberActive = false;
              clearInterval(sessionTimer);
              cleanup();
              socket.close(code, reason);
            },
          };
          try {
            // La autorización se obtiene antes de publicar el socket en el hub.
            // Así un bloqueo concurrente ve el `scopeId` y puede cerrarlo.
            const conversation = await options.service.getChatConversation(
              worldId,
              auth.playerId,
              conversationId,
              options.includeTestOnly,
            );
            if (closed || syncing.get(conversationId) !== attempt) return;
            // Keep the active subscription visible to block notifications until
            // its replacement is authorized. Swap both entries synchronously.
            const previous = subscriptions.get(conversationId);
            if (previous !== undefined) hub.unsubscribe(previous);
            else if (subscriptions.size >= 50) {
              socket.send(
                JSON.stringify({
                  type: 'error',
                  error: 'too_many_subscriptions',
                  conversationId,
                  terminal: true,
                }),
              );
              return;
            }
            subscriber.scopeId = conversation.scopeId;
            subscriptions.set(conversationId, subscriber);
            hub.subscribe(subscriber);
            // Revalidar después de suscribir cierra la ventana entre la
            // comprobación de amistad y la entrada en el hub.
            await options.service.getChatConversation(
              worldId,
              auth.playerId,
              conversationId,
              options.includeTestOnly,
            );
            const backlog = await options.service.listChatMessagePage(
              worldId,
              auth.playerId,
              conversationId,
              {
                afterSeq,
                limit: 100,
                includeTestOnly: options.includeTestOnly,
              },
            );
            for (const item of backlog.items) state.seen.add(item.seq);
            state.ready = true;
            if (!closed && subscriberActive && subscriptions.get(conversationId) === subscriber) {
              socket.send(
                JSON.stringify({
                  type: 'subscribed',
                  conversationId,
                  lastSeq: conversation.lastSeq,
                  messages: backlog.items,
                  hasMore: backlog.hasMore,
                }),
              );
            }
            const pending = [...state.pending.values()]
              .filter((item) => !state.seen.has(item.seq))
              .sort((a, b) => a.seq - b.seq);
            for (const item of pending) {
              state.seen.add(item.seq);
              if (!closed && subscriberActive && subscriptions.get(conversationId) === subscriber) {
                socket.send(JSON.stringify({ type: 'message', message: item }));
              }
            }
            state.pending.clear();
          } catch (error) {
            subscriberActive = false;
            hub.unsubscribe(subscriber);
            if (closed || syncing.get(conversationId) !== attempt) return;
            const active = subscriptions.get(conversationId);
            if (active !== undefined && (active === subscriber || active === existing)) {
              // A failed reauthorization must also retire the previous listener.
              hub.unsubscribe(active);
              subscriptions.delete(conversationId);
            }
            if (!closed) {
              const code = errorCode(error);
              socket.send(
                JSON.stringify({
                  type: 'error',
                  error: code,
                  conversationId,
                  terminal: TERMINAL_CHAT_ERRORS.has(code),
                }),
              );
            }
          } finally {
            if (syncing.get(conversationId) === attempt) syncing.delete(conversationId);
          }
        })().catch(() => {
          // El socket ya se cerró; la limpieza la hace el evento close.
        });
      };
      socket.off('message', bufferEarly);
      for (const raw of earlyMessages) handleMessage(raw);
      earlyMessages.length = 0;
      socket.on('message', handleMessage);
    },
  );
}
