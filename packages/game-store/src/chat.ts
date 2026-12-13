import type { Pool, PoolClient } from 'pg';
import type { NotificationEventPort } from '@nemesis/notifications';
import { insertAudit, type AppendAuditInput } from './audit.js';

export type ChatConversationKind =
  'private' | 'municipality' | 'province' | 'country' | 'group' | 'event';
export type ChatConversationStatus = 'active' | 'read_only' | 'disabled' | 'test_only';
export type ChatMemberRole = 'owner' | 'member' | 'moderator';
export type ChatReportStatus = 'open' | 'reviewed' | 'dismissed' | 'actioned';
export type ChatModerationAction =
  'mute' | 'unmute' | 'remove_message' | 'disable_conversation' | 'warn';

export interface ChatMemberView {
  readonly characterId: string;
  readonly name: string;
  readonly role: ChatMemberRole;
  readonly joinedAt: string;
  readonly mutedUntil: string | null;
  readonly lastReadSeq: number;
}

export interface ChatConversationView {
  readonly conversationId: string;
  readonly worldId: string;
  readonly kind: ChatConversationKind;
  readonly scopeId: string;
  readonly title: string | null;
  readonly status: ChatConversationStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly lastSeq: number;
  readonly lastReadSeq: number;
  readonly unreadCount: number;
  readonly mutedUntil: string | null;
  readonly role: ChatMemberRole | null;
}

export interface ChatMessageView {
  readonly messageId: string;
  readonly conversationId: string;
  readonly worldId: string;
  /** `admin:<id>` para avisos oficiales; nunca se presenta como personaje. */
  readonly senderId: string;
  readonly senderKind: 'player' | 'admin';
  readonly senderName: string;
  readonly adminId: string | null;
  readonly seq: number;
  readonly body: string;
  readonly createdAt: string;
  readonly editedAt: string | null;
  readonly deletedAt: string | null;
}

export interface ChatMessagePage {
  readonly items: ChatMessageView[];
  readonly hasMore: boolean;
}

export interface ChatReportView {
  readonly reportId: string;
  readonly worldId: string;
  readonly conversationId: string;
  readonly messageId: string;
  readonly reporterId: string;
  readonly reason: string;
  readonly status: ChatReportStatus;
  readonly createdAt: string;
  readonly reviewedAt: string | null;
  readonly reviewedBy: string | null;
  readonly resolution: string | null;
}

export interface ChatModerationView {
  readonly actionId: string;
  readonly worldId: string;
  readonly conversationId: string | null;
  readonly targetCharacterId: string | null;
  readonly adminId: string;
  readonly action: ChatModerationAction;
  readonly reason: string;
  readonly createdAt: string;
}

export interface ChatAdminOverview {
  readonly worldId: string;
  readonly conversations: number;
  readonly privateConversations: number;
  readonly messages24h: number;
  readonly openReports: number;
  readonly mutedMembers: number;
}

export interface ChatSendPolicy {
  readonly maxMessageLength: number;
  /** Límite por conversación y remitente. */
  readonly rateLimitPerMinute: number;
  /** Límite global por personaje y mundo, todas las conversaciones. */
  readonly playerRateLimitPerMinute: number;
  readonly allowLinks: boolean;
  readonly newAccountMinAgeMs: number;
  /** Solo un canal público habilitado explícitamente admite escritura. */
  readonly allowPublicWrite: boolean;
}

export interface ChatAuditInput {
  readonly actorId: string;
  readonly actorKind: AppendAuditInput['actorKind'];
  readonly action: string;
  readonly subject?: string;
  readonly details?: Record<string, unknown>;
}

interface ConversationRow {
  conversation_id: string;
  world_id: string;
  kind: ChatConversationKind;
  scope_id: string;
  title: string | null;
  status: ChatConversationStatus;
  created_at: Date;
  updated_at: Date;
  last_seq: string;
  last_read_seq: string | null;
  unread_count: string;
  muted_until: Date | null;
  role: ChatMemberRole | null;
}

interface MessageRow {
  message_id: string;
  conversation_id: string;
  world_id: string;
  sender_id: string | null;
  sender_kind: 'player' | 'admin';
  sender_name: string;
  admin_id: string | null;
  seq: string;
  body: string;
  created_at: Date;
  edited_at: Date | null;
  deleted_at: Date | null;
}

interface ReportRow {
  report_id: string;
  world_id: string;
  conversation_id: string;
  message_id: string;
  reporter_id: string;
  reason: string;
  status: ChatReportStatus;
  created_at: Date;
  reviewed_at: Date | null;
  reviewed_by: string | null;
  resolution: string | null;
}

interface ModerationRow {
  action_id: string;
  world_id: string;
  conversation_id: string | null;
  target_character_id: string | null;
  admin_id: string;
  action: ChatModerationAction;
  reason: string;
  created_at: Date;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const LINK_PATTERN = /(?:https?:\/\/|www\.)/i;
function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (
      (code >= 0 && code <= 8) ||
      code === 11 ||
      code === 12 ||
      (code >= 14 && code <= 31) ||
      code === 127
    ) {
      return true;
    }
  }
  return false;
}

export class ChatError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ChatError';
    this.code = code;
  }
}

function toConversationView(row: ConversationRow): ChatConversationView {
  const lastSeq = Number(row.last_seq);
  const lastReadSeq = row.last_read_seq === null ? 0 : Number(row.last_read_seq);
  return {
    conversationId: row.conversation_id,
    worldId: row.world_id,
    kind: row.kind,
    scopeId: row.scope_id,
    title: row.title,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    lastSeq,
    lastReadSeq,
    unreadCount: Math.max(0, Number(row.unread_count)),
    mutedUntil: row.muted_until === null ? null : row.muted_until.toISOString(),
    role: row.role,
  };
}

function toMessageView(row: MessageRow): ChatMessageView {
  const admin = row.sender_kind === 'admin';
  return {
    messageId: row.message_id,
    conversationId: row.conversation_id,
    worldId: row.world_id,
    senderId: admin ? `admin:${row.admin_id ?? 'unknown'}` : (row.sender_id ?? ''),
    senderKind: row.sender_kind,
    senderName: row.sender_name,
    adminId: row.admin_id,
    seq: Number(row.seq),
    body: row.body,
    createdAt: row.created_at.toISOString(),
    editedAt: row.edited_at === null ? null : row.edited_at.toISOString(),
    deletedAt: row.deleted_at === null ? null : row.deleted_at.toISOString(),
  };
}

function toReportView(row: ReportRow): ChatReportView {
  return {
    reportId: row.report_id,
    worldId: row.world_id,
    conversationId: row.conversation_id,
    messageId: row.message_id,
    reporterId: row.reporter_id,
    reason: row.reason,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    reviewedAt: row.reviewed_at === null ? null : row.reviewed_at.toISOString(),
    reviewedBy: row.reviewed_by,
    resolution: row.resolution,
  };
}

function toModerationView(row: ModerationRow): ChatModerationView {
  return {
    actionId: row.action_id,
    worldId: row.world_id,
    conversationId: row.conversation_id,
    targetCharacterId: row.target_character_id,
    adminId: row.admin_id,
    action: row.action,
    reason: row.reason,
    createdAt: row.created_at.toISOString(),
  };
}

function normalizeBody(body: string, policy: ChatSendPolicy): string {
  if (typeof body !== 'string') throw new ChatError('invalid_message', 'mensaje inválido');
  const trimmed = body.trim();
  if (trimmed.length === 0) throw new ChatError('invalid_message', 'mensaje vacío');
  if (trimmed.length > policy.maxMessageLength) {
    throw new ChatError('message_too_long', 'mensaje demasiado largo');
  }
  if (hasControlCharacters(trimmed)) {
    throw new ChatError('invalid_message', 'el mensaje contiene caracteres de control');
  }
  if (!policy.allowLinks && LINK_PATTERN.test(trimmed)) {
    throw new ChatError('links_not_allowed', 'los enlaces no están permitidos en este canal');
  }
  return trimmed;
}

function normalizeReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < 3 || trimmed.length > 280) {
    throw new ChatError('invalid_reason', 'motivo entre 3 y 280 caracteres');
  }
  return trimmed;
}

export interface ChatStoreOptions {
  readonly pool: Pool;
  /** Puerto durable de notificaciones; ausente en pruebas unitarias. */
  readonly notifications?: NotificationEventPort;
}

export class ChatStore {
  readonly #pool: Pool;
  readonly #notifications: NotificationEventPort | undefined;

  constructor(options: ChatStoreOptions) {
    this.#pool = options.pool;
    this.#notifications = options.notifications;
  }

  async #publishNotification(
    client: PoolClient,
    worldId: string,
    draft: {
      eventType: string;
      actorId: string;
      aggregateId: string;
      dedupeKey: string;
      payload: Record<string, unknown>;
    },
  ): Promise<void> {
    if (this.#notifications === undefined) return;
    await this.#notifications.publish(client, { worldId, ...draft });
  }

  async #audit(
    client: PoolClient,
    worldId: string,
    audit: ChatAuditInput | undefined,
  ): Promise<void> {
    if (audit === undefined) {
      throw new ChatError('audit_required', 'la mutación de chat exige auditoría');
    }
    await insertAudit(client, { ...audit, worldId });
  }

  async #assertPrivateAccess(
    queryable: Pool | PoolClient,
    worldId: string,
    characterId: string,
    conversationId: string,
  ): Promise<void> {
    const members = await queryable.query<{ character_id: string }>(
      `SELECT character_id FROM chat_conversation_member
        WHERE world_id = $1 AND conversation_id = $2::uuid`,
      [worldId, conversationId],
    );
    const ids = members.rows.map((row) => row.character_id);
    if (!ids.includes(characterId) || ids.length !== 2) {
      throw new ChatError('conversation_forbidden', 'no perteneces a esta conversación');
    }
    const otherId = ids.find((id) => id !== characterId);
    if (otherId === undefined) {
      throw new ChatError('conversation_forbidden', 'no perteneces a esta conversación');
    }
    const blocked = await queryable.query(
      `SELECT 1 FROM game_relationship
        WHERE world_id = $1 AND kind = 'blocked'
          AND ((owner_id = $2 AND target_id = $3) OR (owner_id = $3 AND target_id = $2))`,
      [worldId, characterId, otherId],
    );
    if (blocked.rowCount !== 0) throw new ChatError('chat_blocked', 'hay un bloqueo entre ambos');
    const friends = await queryable.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM game_relationship
        WHERE world_id = $1 AND kind = 'friend'
          AND ((owner_id = $2 AND target_id = $3) OR (owner_id = $3 AND target_id = $2))`,
      [worldId, characterId, otherId],
    );
    if (Number(friends.rows[0]?.n ?? 0) !== 2) {
      throw new ChatError('friendship_required', 'se requiere una amistad aceptada');
    }
  }

  async ensureNationalChannel(worldId: string): Promise<ChatConversationView> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const inserted = await client.query<ConversationRow>(
        `INSERT INTO chat_conversation
           (conversation_id, world_id, kind, scope_id, title, status)
         VALUES (gen_random_uuid(), $1, 'country', 'CU', 'Avisos nacionales', 'read_only')
         ON CONFLICT (world_id, kind, scope_id) DO UPDATE
           SET updated_at = chat_conversation.updated_at
         RETURNING conversation_id, world_id, kind, scope_id, title, status,
                   created_at, updated_at,
                   (SELECT COALESCE(max(seq), 0)::text FROM chat_message
                     WHERE conversation_id = chat_conversation.conversation_id) AS last_seq,
                   NULL::bigint AS last_read_seq, '0'::text AS unread_count,
                   NULL::timestamptz AS muted_until, NULL::text AS role`,
        [worldId],
      );
      const row = inserted.rows[0];
      if (row === undefined) throw new ChatError('conversation_not_found', 'canal no creado');
      await client.query('COMMIT');
      return toConversationView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listConversations(
    worldId: string,
    characterId: string,
    options: { includeTestOnly?: boolean } = {},
  ): Promise<ChatConversationView[]> {
    const result = await this.#pool.query<ConversationRow>(
      `SELECT c.conversation_id, c.world_id, c.kind, c.scope_id, c.title, c.status,
              c.created_at, c.updated_at,
              COALESCE((SELECT max(seq)::text FROM chat_message m
                         WHERE m.conversation_id = c.conversation_id AND m.deleted_at IS NULL), '0') AS last_seq,
              member.last_read_seq::text,
              COALESCE((SELECT count(*)::text FROM chat_message um
                         WHERE um.conversation_id = c.conversation_id
                           AND um.deleted_at IS NULL
                           AND um.seq > COALESCE(member.last_read_seq, 0)
                           AND um.sender_id IS DISTINCT FROM $2::uuid), '0') AS unread_count,
              member.muted_until, member.role
         FROM chat_conversation c
         LEFT JOIN chat_conversation_member member
           ON member.conversation_id = c.conversation_id
          AND member.character_id = $2::uuid
        WHERE c.world_id = $1
          AND (c.status IN ('active', 'read_only') OR ($3 AND c.status = 'test_only'))
          AND (c.kind = 'country' OR member.character_id IS NOT NULL OR ($3 AND c.status = 'test_only'))
          AND (
            c.kind <> 'private'
            OR (
              member.character_id IS NOT NULL
              AND EXISTS (
                SELECT 1
                  FROM chat_conversation_member other
                 WHERE other.conversation_id = c.conversation_id
                   AND other.character_id <> $2::uuid
                   AND EXISTS (
                     SELECT 1 FROM game_relationship f1
                      WHERE f1.world_id = c.world_id AND f1.kind = 'friend'
                        AND f1.owner_id = $2::text AND f1.target_id = other.character_id::text
                   )
                   AND EXISTS (
                     SELECT 1 FROM game_relationship f2
                      WHERE f2.world_id = c.world_id AND f2.kind = 'friend'
                        AND f2.owner_id = other.character_id::text AND f2.target_id = $2::text
                   )
                   AND NOT EXISTS (
                     SELECT 1 FROM game_relationship b
                      WHERE b.world_id = c.world_id AND b.kind = 'blocked'
                        AND ((b.owner_id = $2::text AND b.target_id = other.character_id::text)
                          OR (b.owner_id = other.character_id::text AND b.target_id = $2::text))
                   )
              )
            )
          )
        ORDER BY c.updated_at DESC, c.conversation_id`,
      [worldId, characterId, options.includeTestOnly === true],
    );
    return result.rows.map(toConversationView);
  }

  async getConversation(
    worldId: string,
    characterId: string,
    conversationId: string,
    options: { includeTestOnly?: boolean } = {},
  ): Promise<ChatConversationView> {
    if (!UUID_PATTERN.test(conversationId)) {
      throw new ChatError('conversation_not_found', 'la conversación no existe');
    }
    const result = await this.#pool.query<ConversationRow>(
      `SELECT c.conversation_id, c.world_id, c.kind, c.scope_id, c.title, c.status,
              c.created_at, c.updated_at,
              COALESCE((SELECT max(seq)::text FROM chat_message m
                         WHERE m.conversation_id = c.conversation_id AND m.deleted_at IS NULL), '0') AS last_seq,
              member.last_read_seq::text,
              COALESCE((SELECT count(*)::text FROM chat_message um
                         WHERE um.conversation_id = c.conversation_id
                           AND um.deleted_at IS NULL
                           AND um.seq > COALESCE(member.last_read_seq, 0)
                           AND um.sender_id IS DISTINCT FROM $2::uuid), '0') AS unread_count,
              member.muted_until, member.role
         FROM chat_conversation c
         LEFT JOIN chat_conversation_member member
           ON member.conversation_id = c.conversation_id
          AND member.character_id = $2::uuid
        WHERE c.world_id = $1 AND c.conversation_id = $3::uuid`,
      [worldId, characterId, conversationId],
    );
    const row = result.rows[0];
    if (row === undefined)
      throw new ChatError('conversation_not_found', 'la conversación no existe');
    if (row.status === 'disabled')
      throw new ChatError('conversation_disabled', 'conversación cerrada');
    if (row.status === 'test_only' && options.includeTestOnly !== true) {
      throw new ChatError('conversation_not_found', 'la conversación no existe');
    }
    if (row.kind === 'private') {
      await this.#assertPrivateAccess(this.#pool, worldId, characterId, conversationId);
    } else if (row.kind !== 'country' && row.role === null) {
      throw new ChatError('conversation_forbidden', 'no perteneces a esta conversación');
    }
    return toConversationView(row);
  }

  async createPrivateConversation(
    worldId: string,
    actorId: string,
    targetId: string,
    audit?: ChatAuditInput,
  ): Promise<ChatConversationView> {
    if (!UUID_PATTERN.test(actorId) || !UUID_PATTERN.test(targetId)) {
      throw new ChatError('character_not_found', 'personaje inválido');
    }
    if (actorId === targetId) throw new ChatError('chat_self', 'no puedes hablar contigo mismo');
    const pair = [actorId, targetId].sort().join(':');
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
        worldId,
        `chat:${pair}`,
      ]);
      const characters = await client.query<{ character_id: string }>(
        `SELECT character_id FROM character
          WHERE world_id = $1 AND character_id = ANY($2::uuid[])`,
        [worldId, [actorId, targetId]],
      );
      if (characters.rowCount !== 2) {
        throw new ChatError('character_not_found', 'uno de los personajes no existe en el mundo');
      }
      const blocked = await client.query(
        `SELECT 1 FROM game_relationship
          WHERE world_id = $1 AND kind = 'blocked'
            AND ((owner_id = $2 AND target_id = $3) OR (owner_id = $3 AND target_id = $2))`,
        [worldId, actorId, targetId],
      );
      if (blocked.rowCount !== 0) throw new ChatError('chat_blocked', 'hay un bloqueo entre ambos');
      const friendship = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM game_relationship
          WHERE world_id = $1 AND kind = 'friend'
            AND ((owner_id = $2 AND target_id = $3) OR (owner_id = $3 AND target_id = $2))`,
        [worldId, actorId, targetId],
      );
      if (Number(friendship.rows[0]?.n ?? 0) !== 2) {
        throw new ChatError('friendship_required', 'se requiere una amistad aceptada');
      }

      const existing = await client.query<ConversationRow>(
        `SELECT c.conversation_id, c.world_id, c.kind, c.scope_id, c.title, c.status,
                c.created_at, c.updated_at,
                COALESCE((SELECT max(seq)::text FROM chat_message m
                           WHERE m.conversation_id = c.conversation_id AND m.deleted_at IS NULL), '0') AS last_seq,
                member.last_read_seq::text,
                COALESCE((SELECT count(*)::text FROM chat_message um
                           WHERE um.conversation_id = c.conversation_id
                             AND um.deleted_at IS NULL
                             AND um.seq > COALESCE(member.last_read_seq, 0)
                             AND um.sender_id IS DISTINCT FROM $3::uuid), '0') AS unread_count,
                member.muted_until, member.role
           FROM chat_conversation c
           LEFT JOIN chat_conversation_member member
             ON member.conversation_id = c.conversation_id AND member.character_id = $3::uuid
          WHERE c.world_id = $1 AND c.kind = 'private' AND c.scope_id = $2`,
        [worldId, pair, actorId],
      );
      let row = existing.rows[0];
      if (row === undefined) {
        const inserted = await client.query<ConversationRow>(
          `INSERT INTO chat_conversation
             (conversation_id, world_id, kind, scope_id, title, status, created_by)
           VALUES (gen_random_uuid(), $1, 'private', $2, NULL, 'active', $3::uuid)
           RETURNING conversation_id, world_id, kind, scope_id, title, status,
                     created_at, updated_at, '0'::text AS last_seq,
                     0::text AS last_read_seq, '0'::text AS unread_count,
                     NULL::timestamptz AS muted_until, 'member'::text AS role`,
          [worldId, pair, actorId],
        );
        row = inserted.rows[0];
        if (row === undefined) throw new ChatError('conversation_not_saved', 'no se creó');
        await this.#audit(client, worldId, audit);
      }
      for (const characterId of [actorId, targetId]) {
        await client.query(
          `INSERT INTO chat_conversation_member
             (conversation_id, world_id, character_id, role)
           VALUES ($1, $2, $3::uuid, 'member')
           ON CONFLICT (conversation_id, character_id) DO NOTHING`,
          [row.conversation_id, worldId, characterId],
        );
      }
      if (row.role === null) row.role = 'member';
      await client.query('COMMIT');
      return toConversationView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listMessagePage(
    worldId: string,
    characterId: string,
    conversationId: string,
    options: {
      afterSeq?: number;
      beforeSeq?: number;
      limit?: number;
      includeTestOnly?: boolean;
    } = {},
  ): Promise<ChatMessagePage> {
    const conversation = await this.getConversation(worldId, characterId, conversationId, options);
    if (conversation.status === 'disabled') {
      throw new ChatError('conversation_disabled', 'conversación cerrada');
    }
    if (options.afterSeq !== undefined && options.beforeSeq !== undefined) {
      throw new ChatError('invalid_cursor', 'usa afterSeq o beforeSeq, no ambos');
    }
    const afterSeq = Math.max(0, options.afterSeq ?? 0);
    const beforeSeq = options.beforeSeq === undefined ? null : Math.max(0, options.beforeSeq);
    const limit = Math.min(100, Math.max(1, options.limit ?? 50));
    const select = `SELECT m.message_id, m.conversation_id, m.world_id, m.sender_id,
              m.sender_kind, COALESCE(c.name, 'Administración') AS sender_name, m.admin_id,
              m.seq::text, m.body, m.created_at, m.edited_at, m.deleted_at
         FROM chat_message m
         LEFT JOIN character c ON c.character_id = m.sender_id
        WHERE m.world_id = $1 AND m.conversation_id = $2::uuid
          AND m.deleted_at IS NULL`;
    const result =
      beforeSeq === null
        ? await this.#pool.query<MessageRow>(
            `${select} AND m.seq > $3 ORDER BY m.seq ASC LIMIT $4`,
            [worldId, conversationId, afterSeq, limit + 1],
          )
        : await this.#pool.query<MessageRow>(
            `${select} AND m.seq < $3 ORDER BY m.seq DESC LIMIT $4`,
            [worldId, conversationId, beforeSeq, limit + 1],
          );
    const hasMore = result.rows.length > limit;
    const rows =
      beforeSeq === null ? result.rows.slice(0, limit) : result.rows.slice(0, limit).reverse();
    return { items: rows.map(toMessageView), hasMore };
  }

  async listMessages(
    worldId: string,
    characterId: string,
    conversationId: string,
    options: {
      afterSeq?: number;
      beforeSeq?: number;
      limit?: number;
      includeTestOnly?: boolean;
    } = {},
  ): Promise<ChatMessageView[]> {
    return (await this.listMessagePage(worldId, characterId, conversationId, options)).items;
  }

  async sendMessage(
    worldId: string,
    senderId: string,
    conversationId: string,
    body: string,
    idempotencyKey: string,
    nowMs: number,
    policy: ChatSendPolicy,
    audit?: ChatAuditInput,
  ): Promise<ChatMessageView> {
    if (!UUID_PATTERN.test(conversationId) || !UUID_PATTERN.test(senderId)) {
      throw new ChatError('conversation_not_found', 'la conversación no existe');
    }
    if (!IDEMPOTENCY_PATTERN.test(idempotencyKey)) {
      throw new ChatError('invalid_idempotency_key', 'clave de idempotencia inválida');
    }
    const normalized = normalizeBody(body, policy);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
        worldId,
        `chat-player:${senderId}`,
      ]);
      const conversation = await client.query<{
        kind: ChatConversationKind;
        status: ChatConversationStatus;
        world_id: string;
      }>(
        `SELECT kind, status, world_id FROM chat_conversation
          WHERE world_id = $1 AND conversation_id = $2::uuid
          FOR UPDATE`,
        [worldId, conversationId],
      );
      const conv = conversation.rows[0];
      if (conv === undefined)
        throw new ChatError('conversation_not_found', 'la conversación no existe');
      if (conv.status === 'disabled')
        throw new ChatError('conversation_disabled', 'conversación cerrada');
      if (conv.status === 'read_only')
        throw new ChatError('conversation_read_only', 'canal de solo lectura');
      if (conv.status === 'test_only') {
        throw new ChatError('conversation_read_only', 'canal de prueba deshabilitado');
      }
      if (conv.kind === 'private') {
        await this.#assertPrivateAccess(client, worldId, senderId, conversationId);
      }
      const member = await client.query<{
        role: ChatMemberRole;
        muted_until: Date | null;
      }>(
        `SELECT role, muted_until FROM chat_conversation_member
          WHERE conversation_id = $1::uuid AND character_id = $2::uuid`,
        [conversationId, senderId],
      );
      const membership = member.rows[0];
      if (membership === undefined && !(conv.kind === 'country' && policy.allowPublicWrite)) {
        throw new ChatError('conversation_forbidden', 'no perteneces a esta conversación');
      }
      if (
        membership?.muted_until !== null &&
        membership?.muted_until !== undefined &&
        membership.muted_until.getTime() > nowMs
      ) {
        throw new ChatError('chat_muted', 'estás silenciado en esta conversación');
      }
      const existing = await client.query<MessageRow>(
        `SELECT m.message_id, m.conversation_id, m.world_id, m.sender_id,
                m.sender_kind, COALESCE(c.name, 'Administración') AS sender_name, m.admin_id,
                m.seq::text, m.body, m.created_at, m.edited_at, m.deleted_at
           FROM chat_message m LEFT JOIN character c ON c.character_id = m.sender_id
          WHERE m.conversation_id = $1::uuid AND m.sender_id = $2::uuid
            AND m.idempotency_key = $3`,
        [conversationId, senderId, idempotencyKey],
      );
      const duplicate = existing.rows[0];
      if (duplicate !== undefined) {
        if (duplicate.body !== normalized) {
          throw new ChatError(
            'idempotency_conflict',
            'conflicto de idempotencia: la clave ya identifica otro mensaje',
          );
        }
        await client.query('COMMIT');
        return toMessageView(duplicate);
      }
      const account = await client.query<{ created_at: Date }>(
        `SELECT a.created_at FROM account a
           JOIN character c ON c.account_id = a.account_id
          WHERE c.character_id = $1::uuid AND c.world_id = $2`,
        [senderId, worldId],
      );
      const accountRow = account.rows[0];
      if (accountRow === undefined)
        throw new ChatError('character_not_found', 'personaje inválido');
      if (
        policy.newAccountMinAgeMs > 0 &&
        nowMs - accountRow.created_at.getTime() < policy.newAccountMinAgeMs
      ) {
        throw new ChatError('account_too_new', 'la cuenta es demasiado reciente para escribir');
      }
      const playerRecent = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM chat_message
          WHERE world_id = $1 AND sender_id = $2::uuid
            AND created_at >= to_timestamp($3 / 1000.0) - interval '1 minute'`,
        [worldId, senderId, nowMs],
      );
      if (Number(playerRecent.rows[0]?.n ?? 0) >= policy.playerRateLimitPerMinute) {
        throw new ChatError('rate_limited', 'demasiados mensajes; espera un minuto');
      }
      const recent = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM chat_message
          WHERE conversation_id = $1::uuid AND sender_id = $2::uuid
            AND created_at >= to_timestamp($3 / 1000.0) - interval '1 minute'`,
        [conversationId, senderId, nowMs],
      );
      if (Number(recent.rows[0]?.n ?? 0) >= policy.rateLimitPerMinute) {
        throw new ChatError('rate_limited', 'demasiados mensajes; espera un minuto');
      }
      const seqResult = await client.query<{ next: string }>(
        `SELECT (COALESCE(max(seq), 0) + 1)::text AS next
           FROM chat_message WHERE conversation_id = $1::uuid`,
        [conversationId],
      );
      const seq = Number(seqResult.rows[0]?.next ?? '1');
      const inserted = await client.query<MessageRow>(
        `INSERT INTO chat_message
           (message_id, conversation_id, world_id, sender_id, sender_kind, seq, body, idempotency_key)
         VALUES (gen_random_uuid(), $1::uuid, $2, $3::uuid, 'player', $4, $5, $6)
         RETURNING message_id, conversation_id, world_id, sender_id, sender_kind,
                   (SELECT name FROM character WHERE character_id = $3::uuid) AS sender_name,
                   admin_id, seq::text, body, created_at, edited_at, deleted_at`,
        [conversationId, worldId, senderId, seq, normalized, idempotencyKey],
      );
      const row = inserted.rows[0];
      if (row === undefined) throw new ChatError('message_not_saved', 'no se guardó el mensaje');
      await client.query(
        `UPDATE chat_conversation SET updated_at = now() WHERE conversation_id = $1::uuid`,
        [conversationId],
      );
      await this.#publishNotification(client, worldId, {
        eventType: 'chat.message.created',
        actorId: senderId,
        aggregateId: row.message_id,
        dedupeKey: `chat-message:${row.message_id}`,
        payload: { messageId: row.message_id },
      });
      await this.#audit(client, worldId, audit);
      await client.query('COMMIT');
      return toMessageView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async sendAdminAnnouncement(
    worldId: string,
    adminId: string,
    conversationId: string,
    body: string,
    idempotencyKey: string,
    nowMs: number,
    policy: ChatSendPolicy,
    audit?: ChatAuditInput,
  ): Promise<ChatMessageView> {
    if (!UUID_PATTERN.test(conversationId) || adminId.trim().length < 1 || adminId.length > 128) {
      throw new ChatError('conversation_not_found', 'la conversación no existe');
    }
    if (!IDEMPOTENCY_PATTERN.test(idempotencyKey)) {
      throw new ChatError('invalid_idempotency_key', 'clave de idempotencia inválida');
    }
    const normalized = normalizeBody(body, policy);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
        worldId,
        `chat-admin:${adminId}`,
      ]);
      const conversation = await client.query<{
        kind: ChatConversationKind;
        status: ChatConversationStatus;
      }>(
        `SELECT kind, status FROM chat_conversation
          WHERE world_id = $1 AND conversation_id = $2::uuid FOR UPDATE`,
        [worldId, conversationId],
      );
      const conv = conversation.rows[0];
      if (conv === undefined || conv.kind !== 'country') {
        throw new ChatError('conversation_not_found', 'solo el canal nacional admite avisos');
      }
      if (conv.status === 'disabled' || conv.status === 'test_only') {
        throw new ChatError('conversation_disabled', 'el canal no admite avisos');
      }
      const existing = await client.query<MessageRow>(
        `SELECT m.message_id, m.conversation_id, m.world_id, m.sender_id,
                m.sender_kind, COALESCE(c.name, 'Administración') AS sender_name, m.admin_id,
                m.seq::text, m.body, m.created_at, m.edited_at, m.deleted_at
           FROM chat_message m LEFT JOIN character c ON c.character_id = m.sender_id
          WHERE m.conversation_id = $1::uuid AND m.sender_kind = 'admin'
            AND m.admin_id = $2 AND m.idempotency_key = $3`,
        [conversationId, adminId, idempotencyKey],
      );
      const duplicate = existing.rows[0];
      if (duplicate !== undefined) {
        if (duplicate.body !== normalized) {
          throw new ChatError(
            'idempotency_conflict',
            'conflicto de idempotencia: la clave identifica otro aviso',
          );
        }
        await client.query('COMMIT');
        return toMessageView(duplicate);
      }
      const seqResult = await client.query<{ next: string }>(
        `SELECT (COALESCE(max(seq), 0) + 1)::text AS next
           FROM chat_message WHERE conversation_id = $1::uuid`,
        [conversationId],
      );
      const seq = Number(seqResult.rows[0]?.next ?? '1');
      const inserted = await client.query<MessageRow>(
        `INSERT INTO chat_message
           (message_id, conversation_id, world_id, sender_id, sender_kind, admin_id,
            seq, body, idempotency_key)
         VALUES (gen_random_uuid(), $1::uuid, $2, NULL, 'admin', $3, $4, $5, $6)
         RETURNING message_id, conversation_id, world_id, sender_id, sender_kind,
                   'Administración'::text AS sender_name, admin_id, seq::text, body,
                   created_at, edited_at, deleted_at`,
        [conversationId, worldId, adminId, seq, normalized, idempotencyKey],
      );
      const row = inserted.rows[0];
      if (row === undefined) throw new ChatError('message_not_saved', 'no se guardó el aviso');
      await client.query(
        `UPDATE chat_conversation SET updated_at = now() WHERE conversation_id = $1::uuid`,
        [conversationId],
      );
      await this.#publishNotification(client, worldId, {
        eventType: 'chat.message.created',
        actorId: `admin:${adminId}`,
        aggregateId: row.message_id,
        dedupeKey: `chat-message:${row.message_id}`,
        payload: { messageId: row.message_id },
      });
      await this.#audit(client, worldId, audit);
      await client.query('COMMIT');
      return toMessageView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async markRead(
    worldId: string,
    characterId: string,
    conversationId: string,
    seq: number,
    options: { includeTestOnly?: boolean } = {},
  ): Promise<ChatConversationView> {
    if (!Number.isSafeInteger(seq) || seq < 0)
      throw new ChatError('invalid_seq', 'secuencia inválida');
    const conversation = await this.getConversation(worldId, characterId, conversationId, options);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO chat_conversation_member
           (conversation_id, world_id, character_id, role, last_read_seq)
         VALUES ($1::uuid, $2, $3::uuid, 'member', LEAST($4::bigint, $5::bigint))
         ON CONFLICT (conversation_id, character_id) DO UPDATE
           SET last_read_seq = GREATEST(chat_conversation_member.last_read_seq, EXCLUDED.last_read_seq)`,
        [conversationId, worldId, characterId, seq, conversation.lastSeq],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return this.getConversation(worldId, characterId, conversationId, options);
  }

  async muteSelf(
    worldId: string,
    characterId: string,
    conversationId: string,
    untilMs: number | null,
    options: { includeTestOnly?: boolean } = {},
  ): Promise<ChatConversationView> {
    await this.getConversation(worldId, characterId, conversationId, options);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO chat_conversation_member
           (conversation_id, world_id, character_id, role, muted_until)
         VALUES ($1::uuid, $2, $3::uuid, 'member', $4)
         ON CONFLICT (conversation_id, character_id) DO UPDATE
           SET muted_until = EXCLUDED.muted_until`,
        [conversationId, worldId, characterId, untilMs === null ? null : new Date(untilMs)],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return this.getConversation(worldId, characterId, conversationId, options);
  }

  /**
   * Silencia solo las notificaciones de una conversación. No impide leer ni
   * escribir y no cambia la pertenencia; es independiente de `muted_until`.
   */
  async setNotificationMute(
    worldId: string,
    characterId: string,
    conversationId: string,
    untilMs: number | null,
    options: { includeTestOnly?: boolean } = {},
  ): Promise<ChatConversationView> {
    await this.getConversation(worldId, characterId, conversationId, options);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query(
        `UPDATE chat_conversation_member
            SET notify_muted_until = $4
          WHERE conversation_id = $1::uuid AND world_id = $2 AND character_id = $3::uuid`,
        [conversationId, worldId, characterId, untilMs === null ? null : new Date(untilMs)],
      );
      if (updated.rowCount !== 1) {
        throw new ChatError('conversation_forbidden', 'no perteneces a esta conversación');
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return this.getConversation(worldId, characterId, conversationId, options);
  }

  async reportMessage(
    worldId: string,
    reporterId: string,
    conversationId: string,
    messageId: string,
    reason: string,
    audit?: ChatAuditInput,
  ): Promise<ChatReportView> {
    if (!UUID_PATTERN.test(messageId)) throw new ChatError('message_not_found', 'mensaje inválido');
    await this.getConversation(worldId, reporterId, conversationId);
    const normalizedReason = normalizeReason(reason);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const message = await client.query(
        `SELECT 1 FROM chat_message
          WHERE world_id = $1 AND conversation_id = $2::uuid AND message_id = $3::uuid`,
        [worldId, conversationId, messageId],
      );
      if (message.rowCount === 0) throw new ChatError('message_not_found', 'el mensaje no existe');
      const inserted = await client.query<ReportRow>(
        `INSERT INTO chat_report
           (report_id, world_id, conversation_id, message_id, reporter_id, reason)
         VALUES (gen_random_uuid(), $1, $2::uuid, $3::uuid, $4::uuid, $5)
         ON CONFLICT (world_id, message_id, reporter_id) DO UPDATE
           SET reason = EXCLUDED.reason
         RETURNING report_id, world_id, conversation_id, message_id, reporter_id, reason,
                   status, created_at, reviewed_at, reviewed_by, resolution`,
        [worldId, conversationId, messageId, reporterId, normalizedReason],
      );
      const row = inserted.rows[0];
      if (row === undefined) throw new ChatError('report_not_saved', 'no se guardó el reporte');
      await this.#audit(client, worldId, audit);
      await client.query('COMMIT');
      return toReportView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listReports(
    worldId: string,
    options: { status?: ChatReportStatus; limit?: number } = {},
  ): Promise<ChatReportView[]> {
    const limit = Math.min(200, Math.max(1, options.limit ?? 50));
    const result = await this.#pool.query<ReportRow>(
      `SELECT report_id, world_id, conversation_id, message_id, reporter_id, reason,
              status, created_at, reviewed_at, reviewed_by, resolution
         FROM chat_report
        WHERE world_id = $1 AND ($2::text IS NULL OR status = $2)
        ORDER BY created_at DESC LIMIT $3`,
      [worldId, options.status ?? null, limit],
    );
    return result.rows.map(toReportView);
  }

  async resolveReport(
    worldId: string,
    adminId: string,
    reportId: string,
    status: Exclude<ChatReportStatus, 'open'>,
    resolution: string,
    audit?: ChatAuditInput,
  ): Promise<ChatReportView> {
    if (!UUID_PATTERN.test(reportId)) throw new ChatError('report_not_found', 'reporte inválido');
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query<ReportRow>(
        `UPDATE chat_report
            SET status = $3, reviewed_at = now(), reviewed_by = $4, resolution = $5
          WHERE world_id = $1 AND report_id = $2::uuid AND status = 'open'
          RETURNING report_id, world_id, conversation_id, message_id, reporter_id, reason,
                    status, created_at, reviewed_at, reviewed_by, resolution`,
        [worldId, reportId, status, adminId, normalizeReason(resolution)],
      );
      const row = updated.rows[0];
      if (row === undefined)
        throw new ChatError('report_not_found', 'reporte abierto no encontrado');
      await this.#audit(client, worldId, audit);
      await client.query('COMMIT');
      return toReportView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async moderate(
    worldId: string,
    adminId: string,
    input: {
      conversationId?: string | null;
      targetCharacterId?: string | null;
      action: ChatModerationAction;
      reason: string;
      untilMs?: number | null;
      messageId?: string | null;
    },
    audit?: ChatAuditInput,
  ): Promise<ChatModerationView> {
    const reason = normalizeReason(input.reason);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      if (input.action === 'mute' || input.action === 'unmute') {
        if (
          input.conversationId === undefined ||
          input.conversationId === null ||
          input.targetCharacterId === undefined ||
          input.targetCharacterId === null
        ) {
          throw new ChatError('invalid_moderation', 'mute exige conversación y personaje');
        }
        if (input.action === 'mute' && (input.untilMs === undefined || input.untilMs === null)) {
          throw new ChatError('invalid_moderation', 'mute exige una fecha de fin');
        }
        const mutedUntil =
          input.action === 'mute' && input.untilMs !== undefined && input.untilMs !== null
            ? new Date(input.untilMs)
            : null;
        if (mutedUntil !== null && mutedUntil.getTime() <= Date.now()) {
          throw new ChatError('invalid_moderation', 'la fecha de silencio debe ser futura');
        }
        const updated = await client.query(
          `UPDATE chat_conversation_member
              SET muted_until = $4
            WHERE conversation_id = $1::uuid AND world_id = $2 AND character_id = $3::uuid`,
          [input.conversationId, worldId, input.targetCharacterId, mutedUntil],
        );
        if (updated.rowCount === 0) {
          throw new ChatError('member_not_found', 'el personaje no pertenece a la conversación');
        }
      } else if (input.action === 'remove_message') {
        if (input.messageId === undefined || input.messageId === null) {
          throw new ChatError('invalid_moderation', 'remove_message exige messageId');
        }
        const removed = await client.query(
          `UPDATE chat_message SET deleted_at = now()
            WHERE world_id = $1 AND message_id = $2::uuid AND deleted_at IS NULL`,
          [worldId, input.messageId],
        );
        if (removed.rowCount === 0)
          throw new ChatError('message_not_found', 'mensaje no encontrado');
      } else if (input.action === 'disable_conversation') {
        if (input.conversationId === undefined || input.conversationId === null) {
          throw new ChatError('invalid_moderation', 'disable_conversation exige conversación');
        }
        const updated = await client.query(
          `UPDATE chat_conversation SET status = 'disabled', updated_at = now()
            WHERE world_id = $1 AND conversation_id = $2::uuid`,
          [worldId, input.conversationId],
        );
        if (updated.rowCount === 0) {
          throw new ChatError('conversation_not_found', 'la conversación no existe');
        }
      }
      const inserted = await client.query<ModerationRow>(
        `INSERT INTO chat_moderation_action
           (action_id, world_id, conversation_id, target_character_id, admin_id, action, reason)
         VALUES (gen_random_uuid(), $1, $2::uuid, $3::uuid, $4, $5, $6)
         RETURNING action_id, world_id, conversation_id, target_character_id, admin_id,
                   action, reason, created_at`,
        [
          worldId,
          input.conversationId ?? null,
          input.targetCharacterId ?? null,
          adminId,
          input.action,
          reason,
        ],
      );
      const row = inserted.rows[0];
      if (row === undefined) throw new ChatError('moderation_not_saved', 'no se guardó la acción');
      if (row.target_character_id !== null && (row.action === 'mute' || row.action === 'warn')) {
        await this.#publishNotification(client, worldId, {
          eventType: 'chat.moderation.applied',
          actorId: `admin:${adminId}`,
          aggregateId: row.action_id,
          dedupeKey: `chat-moderation:${row.action_id}`,
          payload: {
            actionId: row.action_id,
            targetCharacterId: row.target_character_id,
            action: row.action,
            reason: row.reason,
          },
        });
      }
      await this.#audit(client, worldId, audit);
      await client.query('COMMIT');
      return toModerationView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async createChannel(
    worldId: string,
    adminId: string,
    input: {
      kind: Exclude<ChatConversationKind, 'private'>;
      scopeId: string;
      title: string;
      status: Exclude<ChatConversationStatus, 'disabled'>;
    },
    audit?: ChatAuditInput,
  ): Promise<ChatConversationView> {
    const scope = input.scopeId.trim();
    const title = input.title.trim();
    if (scope.length < 1 || scope.length > 128 || title.length < 1 || title.length > 120) {
      throw new ChatError('invalid_channel', 'canal inválido');
    }
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const inserted = await client.query<ConversationRow>(
        `INSERT INTO chat_conversation
           (conversation_id, world_id, kind, scope_id, title, status)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5)
         ON CONFLICT (world_id, kind, scope_id) DO UPDATE
           SET title = EXCLUDED.title, status = EXCLUDED.status, updated_at = now()
         RETURNING conversation_id, world_id, kind, scope_id, title, status,
                   created_at, updated_at, '0'::text AS last_seq,
                   NULL::bigint AS last_read_seq, '0'::text AS unread_count,
                   NULL::timestamptz AS muted_until, NULL::text AS role`,
        [worldId, input.kind, scope, title, input.status],
      );
      const row = inserted.rows[0];
      if (row === undefined) throw new ChatError('conversation_not_saved', 'no se guardó el canal');
      await this.#audit(client, worldId, audit);
      await client.query('COMMIT');
      return toConversationView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listMembers(worldId: string, conversationId: string): Promise<ChatMemberView[]> {
    const result = await this.#pool.query<{
      character_id: string;
      name: string;
      role: ChatMemberRole;
      joined_at: Date;
      muted_until: Date | null;
      last_read_seq: string;
    }>(
      `SELECT m.character_id, c.name, m.role, m.joined_at, m.muted_until, m.last_read_seq::text
         FROM chat_conversation_member m
         JOIN character c ON c.character_id = m.character_id
        WHERE m.world_id = $1 AND m.conversation_id = $2::uuid
        ORDER BY m.joined_at`,
      [worldId, conversationId],
    );
    return result.rows.map((row) => ({
      characterId: row.character_id,
      name: row.name,
      role: row.role,
      joinedAt: row.joined_at.toISOString(),
      mutedUntil: row.muted_until === null ? null : row.muted_until.toISOString(),
      lastReadSeq: Number(row.last_read_seq),
    }));
  }

  async adminOverview(worldId: string, nowMs: number): Promise<ChatAdminOverview> {
    const result = await this.#pool.query<{
      conversations: string;
      private_conversations: string;
      messages24h: string;
      open_reports: string;
      muted_members: string;
    }>(
      `SELECT
         (SELECT count(*)::text FROM chat_conversation WHERE world_id = $1) AS conversations,
         (SELECT count(*)::text FROM chat_conversation WHERE world_id = $1 AND kind = 'private') AS private_conversations,
         (SELECT count(*)::text FROM chat_message
           WHERE world_id = $1 AND created_at >= to_timestamp($2 / 1000.0) - interval '24 hours') AS messages24h,
         (SELECT count(*)::text FROM chat_report WHERE world_id = $1 AND status = 'open') AS open_reports,
         (SELECT count(*)::text FROM chat_conversation_member
           WHERE world_id = $1 AND muted_until IS NOT NULL AND muted_until > to_timestamp($2 / 1000.0)) AS muted_members`,
      [worldId, nowMs],
    );
    const row = result.rows[0];
    return {
      worldId,
      conversations: Number(row?.conversations ?? 0),
      privateConversations: Number(row?.private_conversations ?? 0),
      messages24h: Number(row?.messages24h ?? 0),
      openReports: Number(row?.open_reports ?? 0),
      mutedMembers: Number(row?.muted_members ?? 0),
    };
  }
}
