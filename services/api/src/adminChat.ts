/**
 * Puente seguro entre la sesión administrativa con MFA y la moderación de chat.
 *
 * Las rutas históricas `/worlds/:worldId/admin/chat/*` se autorizan con
 * `ADMIN_TOKEN`, que nunca llega al navegador. El panel `/admin` usa su propia
 * sesión (cookie `__Host-`, CSRF y permisos). Estas rutas reutilizan esa sesión,
 * delegan la mutación en `ChatService` (dueño del dato) y registran la acción en
 * `admin_audit`. No existe ninguna ruta que acepte un token de despliegue.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { ChatModerationAction, ChatReportStatus } from '@nemesis/game-store';
import {
  requireAdmin,
  type AdminAuthRouteOptions,
  type AdminAuthStore,
  type AdminPermission,
  type AdminSession,
} from './adminAuth.js';
import type { ChatService } from './chat.js';

export const CHAT_REPORT_STATUSES: readonly ChatReportStatus[] = [
  'open',
  'reviewed',
  'dismissed',
  'actioned',
];
export const CHAT_RESOLUTION_STATUSES: readonly Exclude<ChatReportStatus, 'open'>[] = [
  'reviewed',
  'dismissed',
  'actioned',
];
export const CHAT_CHANNEL_KINDS = [
  'municipality',
  'province',
  'country',
  'group',
  'event',
] as const;
export type ChatChannelKind = (typeof CHAT_CHANNEL_KINDS)[number];
export const CHAT_CHANNEL_STATUSES = ['active', 'read_only', 'test_only'] as const;
export type ChatChannelStatus = (typeof CHAT_CHANNEL_STATUSES)[number];

export const CHAT_MODERATION_ACTIONS: readonly ChatModerationAction[] = [
  'mute',
  'unmute',
  'remove_message',
  'disable_conversation',
  'warn',
];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PAGE_SIZE = 20;
const MAX_MUTE_MINUTES = 60 * 24 * 30;

export interface AdminChatRouteOptions {
  readonly auth: AdminAuthStore;
  readonly authOptions: AdminAuthRouteOptions;
  readonly pool: Pool;
  readonly chat: ChatService;
  readonly worldId: string;
  readonly now?: () => number;
}

interface ModerationHistoryRow {
  id: string;
  kind: 'moderation' | 'report';
  action: string;
  reason: string;
  created_at: Date;
  conversation_id: string | null;
  conversation_title: string | null;
  target_character_id: string | null;
  target_name: string | null;
  actor_username: string | null;
  actor_role: string | null;
  outcome: string;
}

function bodyOf(body: unknown): Record<string, unknown> | null {
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;
}

function pageFrom(request: FastifyRequest): number {
  const raw = (request.query as Record<string, unknown>)['page'];
  const value = Number(raw ?? '1');
  return Number.isSafeInteger(value) && value >= 1 && value <= 1000 ? value : 1;
}

function stringQuery(request: FastifyRequest, key: string): string | null {
  const raw = (request.query as Record<string, unknown>)[key];
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  return value === '' ? null : value;
}

function isoQuery(request: FastifyRequest, key: string): string | null | 'invalid' {
  const value = stringQuery(request, key);
  if (value === null) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : 'invalid';
}

function chatErrorCode(error: unknown): string | null {
  if (error instanceof Error && 'code' in error) return String(error.code);
  return null;
}

function statusForChatError(code: string | null): number {
  switch (code) {
    case 'invalid_reason':
    case 'invalid_moderation':
    case 'invalid_report_status':
    case 'invalid_channel':
      return 400;
    case 'report_not_found':
    case 'message_not_found':
    case 'conversation_not_found':
    case 'member_not_found':
    case 'character_not_found':
      return 404;
    default:
      return 500;
  }
}

function moderationTargetType(action: ChatModerationAction): string {
  if (action === 'remove_message') return 'chat_message';
  if (action === 'disable_conversation') return 'chat_conversation';
  return 'character';
}

export function registerAdminChatRoutes(
  app: FastifyInstance,
  options: AdminChatRouteOptions,
): void {
  const now = options.now ?? (() => Date.now());
  const worldId = options.worldId;

  const guard = (
    request: FastifyRequest,
    reply: FastifyReply,
    permission: AdminPermission,
    mutate: boolean,
  ): Promise<AdminSession | null> =>
    requireAdmin(request, reply, options.authOptions, permission, mutate);

  const fail = (reply: FastifyReply, error: unknown): unknown => {
    const code = chatErrorCode(error);
    const status = statusForChatError(code);
    if (status === 500) return reply.code(500).send({ error: 'internal_error' });
    return reply.code(status).send({ error: code ?? 'invalid_request' });
  };

  app.get('/admin/chat/overview', async (request, reply) => {
    if ((await guard(request, reply, 'moderation.read', false)) === null) return reply;
    const nowMs = now();
    const [overview, reports, actions, recentModeration, recentReports] = await Promise.all([
      options.chat.chatAdminOverview(worldId, nowMs),
      options.pool.query<{
        open: string;
        reviewed: string;
        dismissed: string;
        actioned: string;
        total: string;
      }>(
        `SELECT count(*) FILTER (WHERE status = 'open')::text AS open,
                count(*) FILTER (WHERE status = 'reviewed')::text AS reviewed,
                count(*) FILTER (WHERE status = 'dismissed')::text AS dismissed,
                count(*) FILTER (WHERE status = 'actioned')::text AS actioned,
                count(*)::text AS total
           FROM chat_report WHERE world_id = $1`,
        [worldId],
      ),
      options.pool.query<{ total: string; last24h: string }>(
        `SELECT count(*)::text AS total,
                count(*) FILTER (
                  WHERE created_at >= to_timestamp($2 / 1000.0) - interval '24 hours'
                )::text AS last24h
           FROM chat_moderation_action WHERE world_id = $1`,
        [worldId, nowMs],
      ),
      options.pool.query<{
        action_id: string;
        action: ChatModerationAction;
        reason: string;
        created_at: Date;
        conversation_id: string | null;
        target_character_id: string | null;
        target_name: string | null;
        actor_username: string | null;
        actor_role: string | null;
      }>(
        `SELECT m.action_id, m.action, m.reason, m.created_at, m.conversation_id,
                m.target_character_id, c.name AS target_name,
                a.username AS actor_username, a.role AS actor_role
           FROM chat_moderation_action m
           LEFT JOIN character c
             ON c.character_id = m.target_character_id AND c.world_id = m.world_id
           LEFT JOIN admin_account a ON a.admin_id::text = m.admin_id
          WHERE m.world_id = $1
          ORDER BY m.created_at DESC LIMIT 8`,
        [worldId],
      ),
      options.pool.query<{
        report_id: string;
        reason: string;
        status: ChatReportStatus;
        created_at: Date;
        reporter_name: string;
      }>(
        `SELECT r.report_id, r.reason, r.status, r.created_at, c.name AS reporter_name
           FROM chat_report r
           JOIN character c ON c.character_id = r.reporter_id AND c.world_id = r.world_id
          WHERE r.world_id = $1
          ORDER BY r.created_at DESC LIMIT 8`,
        [worldId],
      ),
    ]);
    const reportRow = reports.rows[0];
    const actionRow = actions.rows[0];
    return reply.send({
      updatedAt: new Date(nowMs).toISOString(),
      worldId,
      conversations: overview.conversations,
      privateConversations: overview.privateConversations,
      messages24h: overview.messages24h,
      openReports: overview.openReports,
      mutedMembers: overview.mutedMembers,
      reports: {
        open: Number(reportRow?.open ?? '0'),
        reviewed: Number(reportRow?.reviewed ?? '0'),
        dismissed: Number(reportRow?.dismissed ?? '0'),
        actioned: Number(reportRow?.actioned ?? '0'),
        total: Number(reportRow?.total ?? '0'),
      },
      moderation: {
        total: Number(actionRow?.total ?? '0'),
        last24h: Number(actionRow?.last24h ?? '0'),
      },
      recentModeration: recentModeration.rows.map((row) => ({
        actionId: row.action_id,
        action: row.action,
        reason: row.reason,
        createdAt: row.created_at.toISOString(),
        conversationId: row.conversation_id,
        targetCharacterId: row.target_character_id,
        targetName: row.target_name,
        actor: row.actor_username ?? 'token de despliegue',
        actorRole: row.actor_role,
      })),
      recentReports: recentReports.rows.map((row) => ({
        reportId: row.report_id,
        reason: row.reason,
        status: row.status,
        createdAt: row.created_at.toISOString(),
        reporter: row.reporter_name,
      })),
    });
  });

  app.get('/admin/chat/reports', async (request, reply) => {
    if ((await guard(request, reply, 'moderation.read', false)) === null) return reply;
    const status = stringQuery(request, 'status');
    if (status !== null && !CHAT_REPORT_STATUSES.includes(status as ChatReportStatus)) {
      return reply.code(400).send({ error: 'invalid_status' });
    }
    const from = isoQuery(request, 'from');
    const to = isoQuery(request, 'to');
    if (from === 'invalid' || to === 'invalid') {
      return reply.code(400).send({ error: 'invalid_date' });
    }
    const q = stringQuery(request, 'q');
    const page = pageFrom(request);
    const params: unknown[] = [worldId];
    const conditions = ['r.world_id = $1'];
    if (status !== null) {
      params.push(status);
      conditions.push(`r.status = $${params.length}`);
    }
    if (from !== null) {
      params.push(from);
      conditions.push(`r.created_at >= $${params.length}::timestamptz`);
    }
    if (to !== null) {
      params.push(to);
      conditions.push(`r.created_at < $${params.length}::timestamptz`);
    }
    if (q !== null) {
      params.push(`%${q}%`);
      conditions.push(`r.reason ILIKE $${params.length}`);
    }
    params.push(PAGE_SIZE + 1, (page - 1) * PAGE_SIZE);
    const result = await options.pool.query<{
      report_id: string;
      conversation_id: string;
      message_id: string;
      reporter_id: string;
      reason: string;
      status: ChatReportStatus;
      created_at: Date;
      reviewed_at: Date | null;
      resolution: string | null;
      reporter_name: string;
      sender_id: string | null;
      sender_name: string | null;
      seq: string;
      body: string;
      message_created_at: Date;
      deleted_at: Date | null;
      conversation_kind: string;
      conversation_title: string | null;
      conversation_status: string;
      reviewed_by_username: string | null;
    }>(
      `SELECT r.report_id, r.conversation_id, r.message_id, r.reporter_id, r.reason, r.status,
              r.created_at, r.reviewed_at, r.resolution,
              reporter.name AS reporter_name,
              msg.sender_id, sender.name AS sender_name, msg.seq::text AS seq, msg.body,
              msg.created_at AS message_created_at, msg.deleted_at,
              conv.kind AS conversation_kind, conv.title AS conversation_title,
              conv.status AS conversation_status,
              reviewer.username AS reviewed_by_username
         FROM chat_report r
         JOIN chat_message msg ON msg.message_id = r.message_id
         JOIN chat_conversation conv ON conv.conversation_id = r.conversation_id
         JOIN character reporter
           ON reporter.character_id = r.reporter_id AND reporter.world_id = r.world_id
         LEFT JOIN character sender
           ON sender.character_id = msg.sender_id AND sender.world_id = msg.world_id
         LEFT JOIN admin_account reviewer ON reviewer.admin_id::text = r.reviewed_by
        WHERE ${conditions.join(' AND ')}
        ORDER BY r.created_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return reply.send({
      items: result.rows.slice(0, PAGE_SIZE).map((row) => ({
        reportId: row.report_id,
        conversationId: row.conversation_id,
        messageId: row.message_id,
        reason: row.reason,
        status: row.status,
        createdAt: row.created_at.toISOString(),
        reviewedAt: row.reviewed_at === null ? null : row.reviewed_at.toISOString(),
        reviewedBy: row.reviewed_by_username,
        resolution: row.resolution,
        reporter: { id: row.reporter_id, name: row.reporter_name },
        message: {
          id: row.message_id,
          seq: Number(row.seq),
          body: row.body,
          senderId: row.sender_id,
          senderName: row.sender_name,
          createdAt: row.message_created_at.toISOString(),
          deleted: row.deleted_at !== null,
        },
        conversation: {
          id: row.conversation_id,
          kind: row.conversation_kind,
          title: row.conversation_title,
          status: row.conversation_status,
        },
      })),
      page,
      pageSize: PAGE_SIZE,
      hasMore: result.rows.length > PAGE_SIZE,
    });
  });

  app.get<{ Params: { reportId: string } }>(
    '/admin/chat/reports/:reportId',
    async (request, reply) => {
      if ((await guard(request, reply, 'moderation.read', false)) === null) return reply;
      const { reportId } = request.params;
      if (!UUID_PATTERN.test(reportId)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const result = await options.pool.query<{
        report_id: string;
        conversation_id: string;
        message_id: string;
        reporter_id: string;
        reason: string;
        status: ChatReportStatus;
        created_at: Date;
        reviewed_at: Date | null;
        resolution: string | null;
        reporter_name: string;
        sender_id: string | null;
        sender_name: string | null;
        seq: string;
        body: string;
        message_created_at: Date;
        deleted_at: Date | null;
        conversation_kind: string;
        conversation_title: string | null;
        conversation_status: string;
        reviewed_by_username: string | null;
      }>(
        `SELECT r.report_id, r.conversation_id, r.message_id, r.reporter_id, r.reason, r.status,
                r.created_at, r.reviewed_at, r.resolution,
                reporter.name AS reporter_name,
                msg.sender_id, sender.name AS sender_name, msg.seq::text AS seq, msg.body,
                msg.created_at AS message_created_at, msg.deleted_at,
                conv.kind AS conversation_kind, conv.title AS conversation_title,
                conv.status AS conversation_status,
                reviewer.username AS reviewed_by_username
           FROM chat_report r
           JOIN chat_message msg ON msg.message_id = r.message_id
           JOIN chat_conversation conv ON conv.conversation_id = r.conversation_id
           JOIN character reporter
             ON reporter.character_id = r.reporter_id AND reporter.world_id = r.world_id
           LEFT JOIN character sender
             ON sender.character_id = msg.sender_id AND sender.world_id = msg.world_id
           LEFT JOIN admin_account reviewer ON reviewer.admin_id::text = r.reviewed_by
          WHERE r.world_id = $1 AND r.report_id = $2::uuid`,
        [worldId, reportId],
      );
      const row = result.rows[0];
      if (row === undefined) return reply.code(404).send({ error: 'report_not_found' });
      const history = await options.pool.query<ModerationHistoryRow>(
        `SELECT m.action_id::text AS id, 'moderation' AS kind, m.action AS action,
                m.reason, m.created_at, m.conversation_id, conv.title AS conversation_title,
                m.target_character_id, c.name AS target_name,
                a.username AS actor_username, a.role AS actor_role, m.action AS outcome
           FROM chat_moderation_action m
           LEFT JOIN character c
             ON c.character_id = m.target_character_id AND c.world_id = m.world_id
           LEFT JOIN chat_conversation conv ON conv.conversation_id = m.conversation_id
           LEFT JOIN admin_account a ON a.admin_id::text = m.admin_id
          WHERE m.world_id = $1 AND m.conversation_id = $2::uuid
          ORDER BY m.created_at DESC LIMIT 10`,
        [worldId, row.conversation_id],
      );
      return reply.send({
        reportId: row.report_id,
        conversationId: row.conversation_id,
        messageId: row.message_id,
        reason: row.reason,
        status: row.status,
        createdAt: row.created_at.toISOString(),
        reviewedAt: row.reviewed_at === null ? null : row.reviewed_at.toISOString(),
        reviewedBy: row.reviewed_by_username,
        resolution: row.resolution,
        reporter: { id: row.reporter_id, name: row.reporter_name },
        message: {
          id: row.message_id,
          seq: Number(row.seq),
          body: row.body,
          senderId: row.sender_id,
          senderName: row.sender_name,
          createdAt: row.message_created_at.toISOString(),
          deleted: row.deleted_at !== null,
        },
        conversation: {
          id: row.conversation_id,
          kind: row.conversation_kind,
          title: row.conversation_title,
          status: row.conversation_status,
        },
        relatedModeration: history.rows.map((entry) => ({
          id: entry.id,
          action: entry.action,
          reason: entry.reason,
          createdAt: entry.created_at.toISOString(),
          targetName: entry.target_name,
          actor: entry.actor_username ?? 'token de despliegue',
        })),
      });
    },
  );

  app.post<{ Params: { reportId: string }; Body: unknown }>(
    '/admin/chat/reports/:reportId/resolve',
    async (request, reply) => {
      const session = await guard(request, reply, 'moderation.write', true);
      if (session === null) return reply;
      const { reportId } = request.params;
      if (!UUID_PATTERN.test(reportId)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const body = bodyOf(request.body);
      const status = body?.['status'];
      const resolution = body?.['resolution'];
      if (
        typeof status !== 'string' ||
        !CHAT_RESOLUTION_STATUSES.includes(status as Exclude<ChatReportStatus, 'open'>)
      ) {
        return reply.code(400).send({ error: 'invalid_status' });
      }
      if (typeof resolution !== 'string' || resolution.trim().length < 3) {
        return reply.code(400).send({ error: 'invalid_resolution' });
      }
      if (resolution.trim().length > 280) {
        return reply.code(400).send({ error: 'invalid_resolution' });
      }
      const current = await options.pool.query<{ status: ChatReportStatus }>(
        `SELECT status FROM chat_report WHERE world_id = $1 AND report_id = $2::uuid`,
        [worldId, reportId],
      );
      const currentStatus = current.rows[0]?.status;
      if (currentStatus === undefined) {
        return reply.code(404).send({ error: 'report_not_found' });
      }
      if (currentStatus !== 'open') {
        return reply.code(409).send({ error: 'report_already_resolved' });
      }
      try {
        const report = await options.chat.resolveChatReport(
          worldId,
          session.actor.id,
          reportId,
          status as Exclude<ChatReportStatus, 'open'>,
          resolution.trim(),
        );
        await options.auth.audit(
          session.actor,
          'chat.report.resolve',
          'chat_report',
          reportId,
          resolution.trim(),
          { status: currentStatus },
          { status: report.status, reviewedBy: report.reviewedBy },
        );
        return reply.send({ report });
      } catch (error) {
        return fail(reply, error);
      }
    },
  );

  app.post<{ Body: unknown }>('/admin/chat/moderation', async (request, reply) => {
    const session = await guard(request, reply, 'moderation.write', true);
    if (session === null) return reply;
    const body = bodyOf(request.body);
    const action = body?.['action'];
    const reason = body?.['reason'];
    if (
      typeof action !== 'string' ||
      !CHAT_MODERATION_ACTIONS.includes(action as ChatModerationAction)
    ) {
      return reply.code(400).send({ error: 'invalid_action' });
    }
    if (typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 280) {
      return reply.code(400).send({ error: 'invalid_reason' });
    }
    const conversationId = body?.['conversationId'];
    const targetCharacterId = body?.['targetCharacterId'];
    const messageId = body?.['messageId'];
    for (const [value, name] of [
      [conversationId, 'conversationId'],
      [targetCharacterId, 'targetCharacterId'],
      [messageId, 'messageId'],
    ] as const) {
      if (value !== undefined && value !== null) {
        if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
          return reply.code(400).send({ error: `invalid_${name}` });
        }
      }
    }
    let untilMs: number | null = null;
    const untilMinutes = body?.['untilMinutes'];
    if (action === 'mute') {
      if (
        typeof untilMinutes !== 'number' ||
        !Number.isSafeInteger(untilMinutes) ||
        untilMinutes < 1 ||
        untilMinutes > MAX_MUTE_MINUTES
      ) {
        return reply.code(400).send({ error: 'invalid_mute_duration' });
      }
      untilMs = now() + untilMinutes * 60_000;
    }
    if (action === 'mute' || action === 'unmute') {
      if (typeof conversationId !== 'string' || typeof targetCharacterId !== 'string') {
        return reply.code(400).send({ error: 'invalid_target' });
      }
    }
    if (action === 'warn' && typeof targetCharacterId !== 'string') {
      return reply.code(400).send({ error: 'invalid_target' });
    }
    if (action === 'remove_message' && typeof messageId !== 'string') {
      return reply.code(400).send({ error: 'invalid_target' });
    }
    if (action === 'disable_conversation' && typeof conversationId !== 'string') {
      return reply.code(400).send({ error: 'invalid_target' });
    }
    try {
      const result = await options.chat.moderateChat(worldId, session.actor.id, {
        action: action as ChatModerationAction,
        reason: reason.trim(),
        conversationId: typeof conversationId === 'string' ? conversationId : null,
        targetCharacterId: typeof targetCharacterId === 'string' ? targetCharacterId : null,
        messageId: typeof messageId === 'string' ? messageId : null,
        untilMs,
      });
      const targetType = moderationTargetType(action as ChatModerationAction);
      const targetId =
        action === 'remove_message'
          ? (messageId as string)
          : action === 'disable_conversation'
            ? (conversationId as string)
            : (targetCharacterId as string);
      await options.auth.audit(
        session.actor,
        `chat.moderation.${action}`,
        targetType,
        targetId,
        reason.trim(),
        null,
        {
          actionId: result.actionId,
          action: result.action,
          conversationId: result.conversationId,
          targetCharacterId: result.targetCharacterId,
          createdAt: result.createdAt,
        },
      );
      return reply.code(201).send({ moderation: result });
    } catch (error) {
      return fail(reply, error);
    }
  });

  app.get('/admin/chat/history', async (request, reply) => {
    if ((await guard(request, reply, 'moderation.read', false)) === null) return reply;
    const page = pageFrom(request);
    const action = stringQuery(request, 'action');
    if (action !== null && !CHAT_MODERATION_ACTIONS.includes(action as ChatModerationAction)) {
      return reply.code(400).send({ error: 'invalid_action' });
    }
    const params: unknown[] = [worldId];
    const moderationFilter = action === null ? '' : `AND m.action = $${params.length + 1}`;
    if (action !== null) params.push(action);
    params.push(PAGE_SIZE + 1, (page - 1) * PAGE_SIZE);
    const result = await options.pool.query<ModerationHistoryRow>(
      `SELECT * FROM (
         SELECT m.action_id::text AS id, 'moderation' AS kind, m.action AS action,
                m.reason, m.created_at, m.conversation_id, conv.title AS conversation_title,
                m.target_character_id, c.name AS target_name,
                a.username AS actor_username, a.role AS actor_role, m.action AS outcome
           FROM chat_moderation_action m
           LEFT JOIN character c
             ON c.character_id = m.target_character_id AND c.world_id = m.world_id
           LEFT JOIN chat_conversation conv ON conv.conversation_id = m.conversation_id
           LEFT JOIN admin_account a ON a.admin_id::text = m.admin_id
          WHERE m.world_id = $1 ${moderationFilter}
         UNION ALL
         SELECT r.report_id::text AS id, 'report' AS kind, 'report.' || r.status AS action,
                COALESCE(r.resolution, r.reason) AS reason, r.reviewed_at AS created_at,
                r.conversation_id, conv.title AS conversation_title,
                NULL AS target_character_id, NULL AS target_name,
                a.username AS actor_username, a.role AS actor_role, r.status AS outcome
           FROM chat_report r
           LEFT JOIN chat_conversation conv ON conv.conversation_id = r.conversation_id
           LEFT JOIN admin_account a ON a.admin_id::text = r.reviewed_by
          WHERE r.world_id = $1 AND r.reviewed_at IS NOT NULL
       ) history
       ORDER BY created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return reply.send({
      items: result.rows.slice(0, PAGE_SIZE).map((row) => ({
        id: row.id,
        kind: row.kind,
        action: row.action,
        reason: row.reason,
        createdAt: row.created_at.toISOString(),
        conversationId: row.conversation_id,
        conversationTitle: row.conversation_title,
        targetCharacterId: row.target_character_id,
        targetName: row.target_name,
        actor: row.actor_username ?? 'token de despliegue',
        actorRole: row.actor_role,
        outcome: row.outcome,
      })),
      page,
      pageSize: PAGE_SIZE,
      hasMore: result.rows.length > PAGE_SIZE,
    });
  });

  app.get('/admin/chat/conversations', async (request, reply) => {
    if ((await guard(request, reply, 'moderation.read', false)) === null) return reply;
    const kind = stringQuery(request, 'kind');
    if (kind !== null && !CHAT_CHANNEL_KINDS.includes(kind as ChatChannelKind)) {
      return reply.code(400).send({ error: 'invalid_kind' });
    }
    const status = stringQuery(request, 'status');
    if (status !== null && !CHAT_CHANNEL_STATUSES.includes(status as ChatChannelStatus)) {
      return reply.code(400).send({ error: 'invalid_status' });
    }
    const page = pageFrom(request);
    const params: unknown[] = [worldId];
    const conditions = ['c.world_id = $1', "c.kind <> 'private'"];
    if (kind !== null) {
      params.push(kind);
      conditions.push(`c.kind = $${params.length}`);
    }
    if (status !== null) {
      params.push(status);
      conditions.push(`c.status = $${params.length}`);
    }
    params.push(PAGE_SIZE + 1, (page - 1) * PAGE_SIZE);
    const result = await options.pool.query<{
      conversation_id: string;
      kind: string;
      scope_id: string;
      title: string | null;
      status: string;
      created_at: Date;
      updated_at: Date;
      members: string;
      messages: string;
      last_message_at: Date | null;
    }>(
      `SELECT c.conversation_id, c.kind, c.scope_id, c.title, c.status,
              c.created_at, c.updated_at,
              (SELECT count(*) FROM chat_conversation_member m
                WHERE m.conversation_id = c.conversation_id)::text AS members,
              (SELECT count(*) FROM chat_message msg
                WHERE msg.conversation_id = c.conversation_id
                  AND msg.deleted_at IS NULL)::text AS messages,
              (SELECT max(msg.created_at) FROM chat_message msg
                WHERE msg.conversation_id = c.conversation_id) AS last_message_at
         FROM chat_conversation c
        WHERE ${conditions.join(' AND ')}
        ORDER BY c.updated_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return reply.send({
      items: result.rows.slice(0, PAGE_SIZE).map((row) => ({
        id: row.conversation_id,
        kind: row.kind,
        scopeId: row.scope_id,
        title: row.title,
        status: row.status,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
        members: Number(row.members),
        messages: Number(row.messages),
        lastMessageAt: row.last_message_at === null ? null : row.last_message_at.toISOString(),
      })),
      page,
      pageSize: PAGE_SIZE,
      hasMore: result.rows.length > PAGE_SIZE,
    });
  });

  app.post<{ Body: unknown }>('/admin/chat/conversations', async (request, reply) => {
    const session = await guard(request, reply, 'moderation.write', true);
    if (session === null) return reply;
    const body = bodyOf(request.body);
    const kind = body?.['kind'];
    const scopeId = body?.['scopeId'];
    const title = body?.['title'];
    const status = body?.['status'];
    if (
      typeof kind !== 'string' ||
      !CHAT_CHANNEL_KINDS.includes(kind as ChatChannelKind) ||
      typeof scopeId !== 'string' ||
      typeof title !== 'string' ||
      typeof status !== 'string' ||
      !CHAT_CHANNEL_STATUSES.includes(status as ChatChannelStatus)
    ) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    const scope = scopeId.trim();
    const channelTitle = title.trim();
    if (
      scope.length < 1 ||
      scope.length > 128 ||
      channelTitle.length < 1 ||
      channelTitle.length > 120
    ) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    if (kind === 'country' && status !== 'read_only') {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    try {
      const conversation = await options.chat.createChatChannel(worldId, session.actor.id, {
        kind: kind as ChatChannelKind,
        scopeId: scope,
        title: channelTitle,
        status: status as ChatChannelStatus,
      });
      await options.auth.audit(
        session.actor,
        'chat.channel.upsert',
        'chat_conversation',
        conversation.conversationId,
        null,
        null,
        { kind, scopeId: scope, title: channelTitle, status },
      );
      return reply.code(201).send({ conversation });
    } catch (error) {
      return fail(reply, error);
    }
  });

  app.get<{ Params: { conversationId: string } }>(
    '/admin/chat/conversations/:conversationId/members',
    async (request, reply) => {
      if ((await guard(request, reply, 'moderation.read', false)) === null) return reply;
      const { conversationId } = request.params;
      if (!UUID_PATTERN.test(conversationId)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      try {
        return reply.send({
          items: await options.chat.listChatMembers(worldId, conversationId),
        });
      } catch (error) {
        return fail(reply, error);
      }
    },
  );
}
