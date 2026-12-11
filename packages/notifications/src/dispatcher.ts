/**
 * Despachador durable: convierte eventos de dominio en notificaciones.
 *
 * Flujo:
 *   1. El dominio confirma su operación y escribe `notification_event` en la
 *      misma transacción.
 *   2. El worker reclama eventos con lease y `FOR UPDATE SKIP LOCKED`.
 *   3. Resuelve destinatarios desde las tablas de dominio (nunca desde el
 *      cliente), aplica preferencias y límites de ráfaga.
 *   4. Inserta notificaciones de forma idempotente y marca el evento `done`.
 *
 * Un reintento no duplica: `(world_id, character_id, dedupe_key)` es único. Un
 * fallo deja el evento `pending` con backoff; al agotar intentos pasa a `dead`.
 */
import type { Pool, PoolClient } from 'pg';
import { NotificationStore, toNotificationView } from './store.js';
import {
  formatCupMinor,
  safeActionUrl,
  sanitizePreview,
  sanitizeText,
  truncateError,
} from './text.js';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  DEFAULT_NOTIFICATION_TTL_MS,
  isMandatoryTopic,
  type DispatchReport,
  type NotificationCategory,
  type NotificationInsert,
  type NotificationMode,
  type NotificationOriginType,
  type NotificationPriority,
  type NotificationTopic,
} from './types.js';

interface ClaimedEventRow {
  event_id: string;
  lease_token: string;
  world_id: string;
  event_type: string;
  actor_id: string | null;
  aggregate_id: string | null;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
  occurred_at: Date;
}

interface RecipientPlan {
  readonly characterId: string;
  readonly category: NotificationCategory;
  readonly topic: NotificationTopic;
  readonly kind: string;
  readonly priority: NotificationPriority;
  readonly title: string;
  readonly body: string;
  readonly payload: Record<string, unknown>;
  readonly originType: NotificationOriginType;
  readonly originId: string;
  readonly actionUrl: string | null;
  readonly dedupeKey: string;
  /** Solo los mensajes de canal exigen comprobar menciones. */
  readonly mentionRequired?: {
    readonly name: string;
    readonly username: string | null;
    readonly text: string;
  };
}

export interface NotificationDispatcherOptions {
  readonly pool: Pool;
  readonly owner: string;
  readonly leaseMs?: number;
  readonly batchSize?: number;
  readonly ttlMs?: number;
  readonly maxNotificationsPerMinute?: number;
  readonly allowTestOnlyChannels?: boolean;
  readonly now?: () => number;
  readonly logger?: {
    info(fields: Record<string, unknown>): void;
    warn(fields: Record<string, unknown>): void;
    error(fields: Record<string, unknown>): void;
  };
}

export class NotificationDispatchError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'NotificationDispatchError';
    this.code = code;
  }
}

function asString(value: unknown, field: string, maxLength = 200): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength) {
    throw new NotificationDispatchError('invalid_payload', `campo inválido: ${field}`);
  }
  return value;
}

function optionalString(value: unknown, maxLength = 200): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength ? value : null;
}

function asInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new NotificationDispatchError('invalid_payload', `campo inválido: ${field}`);
  }
  return value;
}

function asUuid(value: unknown, field: string): string {
  const text = asString(value, field, 64);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)) {
    throw new NotificationDispatchError('invalid_payload', `uuid inválido: ${field}`);
  }
  return text;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Mención exacta: `@Ana` no debe activar `@Anabel`. */
function mentions(body: string, name: string, username: string | null): boolean {
  const candidates = [name, ...(username === null ? [] : [username])];
  return candidates.some((candidate) => {
    const trimmed = candidate.trim();
    if (trimmed === '') return false;
    const pattern = new RegExp(`@${escapeRegExp(trimmed)}(?![\\p{L}\\p{N}_])`, 'iu');
    return pattern.test(body);
  });
}

interface ConversationContext {
  conversationId: string;
  worldId: string;
  kind: 'private' | 'municipality' | 'province' | 'country' | 'group' | 'event';
  status: 'active' | 'read_only' | 'disabled' | 'test_only';
  title: string | null;
  senderId: string | null;
  senderKind: 'player' | 'admin';
  senderName: string;
  adminId: string | null;
  messageId: string;
  seq: number;
  body: string;
}

export class NotificationDispatcher {
  readonly #pool: Pool;
  readonly #store: NotificationStore;
  readonly #owner: string;
  readonly #leaseMs: number;
  readonly #batchSize: number;
  readonly #ttlMs: number;
  readonly #maxPerMinute: number;
  readonly #allowTestOnly: boolean;
  readonly #now: () => number;
  readonly #logger: NotificationDispatcherOptions['logger'];

  constructor(options: NotificationDispatcherOptions) {
    this.#pool = options.pool;
    this.#store = new NotificationStore({
      pool: options.pool,
      ...(options.now === undefined ? {} : { now: options.now }),
      ...(options.ttlMs === undefined ? {} : { ttlMs: options.ttlMs }),
    });
    this.#owner = options.owner;
    this.#leaseMs = options.leaseMs ?? 30_000;
    this.#batchSize = options.batchSize ?? 20;
    this.#ttlMs = options.ttlMs ?? DEFAULT_NOTIFICATION_TTL_MS;
    this.#maxPerMinute = options.maxNotificationsPerMinute ?? 30;
    this.#allowTestOnly = options.allowTestOnlyChannels === true;
    this.#now = options.now ?? (() => Date.now());
    this.#logger = options.logger;
  }

  /** Devuelve a `pending` los eventos cuyo worker murió con el lease vivo. */
  async recoverStaleLeases(nowMs = this.#now()): Promise<number> {
    const result = await this.#pool.query(
      `UPDATE notification_event
          SET status = 'pending', lease_owner = NULL, lease_token = NULL,
              lease_until_ms = NULL, next_attempt_ms = $1
        WHERE status = 'processing' AND lease_until_ms < $1`,
      [nowMs],
    );
    return result.rowCount ?? 0;
  }

  async dispatchOnce(nowMs = this.#now(), limit = this.#batchSize): Promise<DispatchReport> {
    const recovered = await this.recoverStaleLeases(nowMs);
    const claimed = await this.#claim(nowMs, Math.max(1, Math.min(limit, 100)));
    const report = {
      claimed: claimed.length,
      processed: 0,
      notifications: 0,
      skipped: 0,
      failed: 0,
      dead: 0,
      recovered,
    };
    for (const event of claimed) {
      try {
        const result = await this.#process(event, nowMs);
        report.processed += 1;
        report.notifications += result.inserted;
        report.skipped += result.skipped;
      } catch (error) {
        const dead = await this.#fail(event, error, nowMs);
        report.failed += 1;
        if (dead) report.dead += 1;
        this.#logger?.warn({
          event: 'notification.event_failed',
          eventId: event.event_id,
          eventType: event.event_type,
          attempts: event.attempts,
          dead,
          error: truncateError(error),
        });
      }
    }
    return report;
  }

  async #claim(nowMs: number, limit: number): Promise<ClaimedEventRow[]> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<ClaimedEventRow>(
        `WITH claimable AS (
           SELECT event_id
             FROM notification_event
            WHERE status = 'pending' AND next_attempt_ms <= $1
              AND attempts < max_attempts
            ORDER BY created_at, event_id
            FOR UPDATE SKIP LOCKED
            LIMIT $2
         )
         UPDATE notification_event e
            SET status = 'processing',
                lease_owner = $3,
                lease_token = gen_random_uuid()::text,
                lease_until_ms = $1 + $4,
                attempts = e.attempts + 1,
                last_error = NULL
           FROM claimable
          WHERE e.event_id = claimable.event_id
         RETURNING e.event_id, e.lease_token, e.world_id, e.event_type, e.actor_id,
                   e.aggregate_id, e.payload, e.attempts, e.max_attempts, e.occurred_at`,
        [nowMs, limit, this.#owner, this.#leaseMs],
      );
      await client.query('COMMIT');
      return result.rows;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async #process(
    event: ClaimedEventRow,
    nowMs: number,
  ): Promise<{ inserted: number; skipped: number }> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query<ClaimedEventRow>(
        `SELECT event_id, lease_token, world_id, event_type, actor_id, aggregate_id,
                payload, attempts, max_attempts, occurred_at
           FROM notification_event
          WHERE event_id = $1 AND lease_token = $2 AND status = 'processing'
          FOR UPDATE`,
        [event.event_id, event.lease_token],
      );
      const current = locked.rows[0];
      if (current === undefined) {
        await client.query('ROLLBACK');
        return { inserted: 0, skipped: 0 };
      }
      const plans = await this.#buildPlans(client, current, nowMs);
      const { inserted, skipped } = await this.#applyPlans(client, current, plans, nowMs);
      await client.query(
        `UPDATE notification_event
            SET status = 'done', processed_at = now(), lease_owner = NULL,
                lease_token = NULL, lease_until_ms = NULL, last_error = NULL
          WHERE event_id = $1 AND lease_token = $2`,
        [current.event_id, current.lease_token],
      );
      await client.query('COMMIT');
      return { inserted, skipped };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async #fail(event: ClaimedEventRow, error: unknown, nowMs: number): Promise<boolean> {
    const dead = event.attempts >= event.max_attempts;
    const backoffMs = Math.min(1_000 * 2 ** Math.max(0, event.attempts - 1), 300_000);
    await this.#pool
      .query(
        `UPDATE notification_event
            SET status = $3, next_attempt_ms = $4, last_error = $5,
                lease_owner = NULL, lease_token = NULL, lease_until_ms = NULL
          WHERE event_id = $1 AND lease_token = $2`,
        [
          event.event_id,
          event.lease_token,
          dead ? 'dead' : 'pending',
          nowMs + backoffMs,
          truncateError(error),
        ],
      )
      .catch((failure) => {
        this.#logger?.error({
          event: 'notification.fail_mark_failed',
          eventId: event.event_id,
          error: truncateError(failure),
        });
      });
    return dead;
  }

  async #applyPlans(
    client: PoolClient,
    event: ClaimedEventRow,
    plans: readonly RecipientPlan[],
    nowMs: number,
  ): Promise<{ inserted: number; skipped: number }> {
    if (plans.length === 0) return { inserted: 0, skipped: 0 };
    const byTopic = new Map<NotificationTopic, RecipientPlan[]>();
    for (const plan of plans) {
      const list = byTopic.get(plan.topic) ?? [];
      list.push(plan);
      byTopic.set(plan.topic, list);
    }
    const inserts: NotificationInsert[] = [];
    let skipped = 0;
    for (const [topic, topicPlans] of byTopic) {
      const characterIds = [...new Set(topicPlans.map((plan) => plan.characterId))];
      const preferences = await this.#preferences(client, event.world_id, topic, characterIds);
      const throttled = isMandatoryTopic(topic)
        ? new Set<string>()
        : await this.#throttled(client, event.world_id, topic, characterIds, nowMs);
      for (const plan of topicPlans) {
        const preference = preferences.get(plan.characterId) ?? {
          enabled: true,
          popup: true,
          mode: 'all' as NotificationMode,
          muted: false,
        };
        if (!preference.enabled || preference.muted) {
          skipped += 1;
          continue;
        }
        if (plan.mentionRequired !== undefined && preference.mode !== 'all') {
          if (preference.mode === 'none') {
            skipped += 1;
            continue;
          }
          if (
            !mentions(
              plan.mentionRequired.text,
              plan.mentionRequired.name,
              plan.mentionRequired.username,
            )
          ) {
            skipped += 1;
            continue;
          }
        }
        if (throttled.has(plan.characterId)) {
          skipped += 1;
          continue;
        }
        inserts.push({
          worldId: event.world_id,
          characterId: plan.characterId,
          category: plan.category,
          topic,
          kind: plan.kind,
          priority: plan.priority,
          title: sanitizeText(plan.title, 160) || 'Notificación',
          body: sanitizeText(plan.body, 2000),
          payload: plan.payload,
          originType: plan.originType,
          originId: plan.originId,
          actionUrl: safeActionUrl(plan.actionUrl),
          dedupeKey: plan.dedupeKey,
          popup: isMandatoryTopic(topic) ? true : preference.popup,
          createdAtMs: nowMs,
          expiresAtMs: nowMs + this.#ttlMs,
        });
      }
    }
    const inserted = await this.#store.insertMany(client, inserts);
    return { inserted, skipped };
  }

  async #preferences(
    client: PoolClient,
    worldId: string,
    topic: NotificationTopic,
    characterIds: readonly string[],
  ): Promise<
    Map<string, { enabled: boolean; popup: boolean; mode: NotificationMode; muted: boolean }>
  > {
    const defaults = DEFAULT_NOTIFICATION_PREFERENCES[topic];
    const result = await client.query<{
      character_id: string;
      enabled: boolean;
      popup: boolean;
      mode: NotificationMode;
      muted_until: Date | null;
    }>(
      `SELECT character_id, enabled, popup, mode, muted_until
         FROM notification_preference
        WHERE world_id = $1 AND topic = $2 AND character_id = ANY($3::uuid[])`,
      [worldId, topic, characterIds],
    );
    const map = new Map<
      string,
      { enabled: boolean; popup: boolean; mode: NotificationMode; muted: boolean }
    >();
    for (const characterId of characterIds) {
      map.set(characterId, {
        enabled: defaults.enabled,
        popup: defaults.popup,
        mode: defaults.mode,
        muted: false,
      });
    }
    const nowMs = this.#now();
    for (const row of result.rows) {
      map.set(row.character_id, {
        enabled: row.enabled,
        popup: row.popup,
        mode: row.mode,
        muted: row.muted_until !== null && row.muted_until.getTime() > nowMs,
      });
    }
    return map;
  }

  async #throttled(
    client: PoolClient,
    worldId: string,
    topic: NotificationTopic,
    characterIds: readonly string[],
    nowMs: number,
  ): Promise<Set<string>> {
    if (this.#maxPerMinute <= 0 || characterIds.length === 0) return new Set();
    const result = await client.query<{ character_id: string; n: string }>(
      `SELECT character_id, count(*)::text AS n
         FROM notification
        WHERE world_id = $1 AND topic = $2 AND character_id = ANY($3::uuid[])
          AND created_at >= to_timestamp($4 / 1000.0) - interval '1 minute'
        GROUP BY character_id`,
      [worldId, topic, characterIds, nowMs],
    );
    const throttled = new Set<string>();
    for (const row of result.rows) {
      if (Number(row.n) >= this.#maxPerMinute) throttled.add(row.character_id);
    }
    return throttled;
  }

  async #buildPlans(
    client: PoolClient,
    event: ClaimedEventRow,
    nowMs: number,
  ): Promise<RecipientPlan[]> {
    switch (event.event_type) {
      case 'chat.message.created':
        return this.#chatMessagePlans(client, event, nowMs);
      case 'social.friend_request.created':
        return this.#friendRequestCreatedPlans(client, event);
      case 'social.friend_request.accepted':
        return this.#friendRequestAcceptedPlans(client, event);
      case 'economy.transfer.posted':
        return this.#transferPlans(client, event);
      case 'economy.purchase.confirmed':
        return this.#purchaseConfirmedPlans(client, event);
      case 'economy.sale.confirmed':
        return this.#saleConfirmedPlans(client, event);
      case 'economy.conversion.confirmed':
        return this.#conversionConfirmedPlans(client, event);
      case 'mission.claimed':
        return this.#missionClaimedPlans(client, event);
      case 'chat.moderation.applied':
        return this.#moderationPlans(client, event);
      default:
        this.#logger?.warn({
          event: 'notification.unsupported_event',
          eventType: event.event_type,
          eventId: event.event_id,
        });
        return [];
    }
  }

  async #chatMessagePlans(
    client: PoolClient,
    event: ClaimedEventRow,
    _nowMs: number,
  ): Promise<RecipientPlan[]> {
    const messageId = asUuid(event.payload['messageId'], 'messageId');
    const conversation = await client.query<{
      conversation_id: string;
      world_id: string;
      kind: ConversationContext['kind'];
      status: ConversationContext['status'];
      title: string | null;
      sender_id: string | null;
      sender_kind: 'player' | 'admin';
      sender_name: string;
      admin_id: string | null;
      message_id: string;
      seq: string;
      body: string;
    }>(
      `SELECT m.message_id, m.conversation_id, m.world_id, m.seq, m.body,
              m.sender_id, m.sender_kind, m.admin_id,
              c.kind, c.status, c.title,
              COALESCE(ch.name, 'Administración') AS sender_name
         FROM chat_message m
         JOIN chat_conversation c
           ON c.conversation_id = m.conversation_id AND c.world_id = m.world_id
         LEFT JOIN character ch ON ch.character_id = m.sender_id
        WHERE m.message_id = $1::uuid AND m.world_id = $2 AND m.deleted_at IS NULL`,
      [messageId, event.world_id],
    );
    const row = conversation.rows[0];
    if (row === undefined) return [];
    if (row.status === 'disabled') return [];
    if (row.status === 'test_only' && !this.#allowTestOnly) return [];
    const isAdmin = row.sender_kind === 'admin';
    const preview = sanitizePreview(row.body, 140);
    const conversationTitle = row.title ?? 'conversación';

    let recipients: string[] = [];
    let topic: NotificationTopic;
    let category: NotificationCategory;
    let priority: NotificationPriority = 'normal';
    let kind: string;
    let title: string;
    let mentionRequired: RecipientPlan['mentionRequired'];

    if (row.kind === 'private') {
      // Revalidación en el momento de entregar: pertenencia, amistad vigente
      // en ambos sentidos, ausencia de bloqueo y silencio de la conversación.
      // El cliente no decide nada de esto y un bloqueo posterior al envío debe
      // impedir que el aviso revele el contenido.
      const members = await client.query<{ character_id: string }>(
        `SELECT m.character_id
           FROM chat_conversation_member m
           JOIN character c
             ON c.character_id = m.character_id AND c.world_id = m.world_id
          WHERE m.conversation_id = $1::uuid AND m.world_id = $2
            AND ($3::uuid IS NULL OR m.character_id <> $3::uuid)
            AND (m.notify_muted_until IS NULL OR m.notify_muted_until <= now())
            AND EXISTS (
              SELECT 1 FROM game_relationship f1
               WHERE f1.world_id = m.world_id AND f1.kind = 'friend'
                 AND f1.owner_id = m.character_id::text AND f1.target_id = $3::text
            )
            AND EXISTS (
              SELECT 1 FROM game_relationship f2
               WHERE f2.world_id = m.world_id AND f2.kind = 'friend'
                 AND f2.owner_id = $3::text AND f2.target_id = m.character_id::text
            )
            AND NOT EXISTS (
              SELECT 1 FROM game_relationship b
               WHERE b.world_id = m.world_id AND b.kind = 'blocked'
                 AND ((b.owner_id = m.character_id::text AND b.target_id = $3::text)
                   OR (b.owner_id = $3::text AND b.target_id = m.character_id::text))
            )`,
        [row.conversation_id, row.world_id, row.sender_id],
      );
      recipients = members.rows.map((member) => member.character_id);
      topic = 'chat_private';
      category = 'chat';
      kind = 'chat_message';
      title = `Mensaje de ${row.sender_name}`;
      priority = 'normal';
    } else if (isAdmin) {
      recipients =
        row.kind === 'country'
          ? (
              await client.query<{ character_id: string }>(
                `SELECT character_id FROM character WHERE world_id = $1`,
                [row.world_id],
              )
            ).rows.map((member) => member.character_id)
          : (
              await client.query<{ character_id: string }>(
                `SELECT character_id FROM chat_conversation_member
                  WHERE conversation_id = $1::uuid AND world_id = $2`,
                [row.conversation_id, row.world_id],
              )
            ).rows.map((member) => member.character_id);
      topic = 'official';
      category = 'admin';
      priority = 'high';
      kind = 'admin_announcement';
      title = `Aviso oficial · ${conversationTitle}`;
    } else {
      // Un canal activo no genera una notificación por cada mensaje. El
      // contador del chat es independiente; aquí solo entran menciones o el
      // modo «todos» elegido explícitamente por el jugador.
      if (row.kind === 'country') return [];
      const members = await client.query<{ character_id: string; name: string; username: string }>(
        `SELECT m.character_id, c.name, a.username
           FROM chat_conversation_member m
           JOIN character c ON c.character_id = m.character_id AND c.world_id = m.world_id
           JOIN account a ON a.account_id = c.account_id
          WHERE m.conversation_id = $1::uuid AND m.world_id = $2
            AND ($3::uuid IS NULL OR m.character_id <> $3::uuid)
            AND (m.notify_muted_until IS NULL OR m.notify_muted_until <= now())`,
        [row.conversation_id, row.world_id, row.sender_id],
      );
      recipients = members.rows.map((member) => member.character_id);
      topic = 'chat_channels';
      category = 'chat';
      kind = 'chat_mention';
      title = `${row.sender_name} en ${conversationTitle}`;
      priority = 'normal';
      // La comprobación de mención se hace por destinatario en #applyPlans.
      const names = new Map(members.rows.map((member) => [member.character_id, member]));
      return recipients.map((characterId) => {
        const member = names.get(characterId);
        return {
          characterId,
          category,
          topic,
          kind,
          priority,
          title,
          body: preview,
          payload: {
            conversationId: row.conversation_id,
            messageId: row.message_id,
            seq: Number(row.seq),
            senderKind: row.sender_kind,
          },
          originType: 'chat_message',
          originId: row.message_id,
          actionUrl: `/phone/chat?conversation=${encodeURIComponent(row.conversation_id)}&message=${encodeURIComponent(row.message_id)}`,
          dedupeKey: `chat:${row.message_id}:${characterId}`,
          ...(member === undefined
            ? {}
            : {
                mentionRequired: {
                  name: member.name,
                  username: member.username,
                  text: row.body,
                },
              }),
        } satisfies RecipientPlan;
      });
    }

    if (recipients.length === 0) return [];
    const actionUrl = `/phone/chat?conversation=${encodeURIComponent(row.conversation_id)}&message=${encodeURIComponent(row.message_id)}`;
    const dedupeSuffix = row.message_id;
    return recipients.map((characterId) => ({
      characterId,
      category,
      topic,
      kind,
      priority,
      title,
      body: preview,
      payload: {
        conversationId: row.conversation_id,
        messageId: row.message_id,
        seq: Number(row.seq),
        senderKind: row.sender_kind,
      },
      originType: 'chat_message' as const,
      originId: row.message_id,
      actionUrl,
      dedupeKey: `chat:${dedupeSuffix}:${characterId}`,
      ...(mentionRequired === undefined ? {} : { mentionRequired }),
    }));
  }

  async #friendRequestCreatedPlans(
    client: PoolClient,
    event: ClaimedEventRow,
  ): Promise<RecipientPlan[]> {
    const requestId = asUuid(event.payload['requestId'], 'requestId');
    const toId = asUuid(event.payload['toId'], 'toId');
    const fromId = asUuid(event.payload['fromId'], 'fromId');
    const valid = await client.query<{ character_id: string; name: string }>(
      `SELECT character_id, name FROM character
        WHERE world_id = $1 AND character_id = ANY($2::uuid[])`,
      [event.world_id, [toId, fromId]],
    );
    if (valid.rows.length !== 2) return [];
    const fromName = sanitizeText(
      valid.rows.find((row) => row.character_id === fromId)?.name ?? 'Otro jugador',
      80,
    );
    return [
      {
        characterId: toId,
        category: 'social',
        topic: 'social',
        kind: 'friend_request_received',
        priority: 'normal',
        title: 'Nueva solicitud de amistad',
        body: `${fromName} quiere conectar contigo.`,
        payload: { requestId, fromId },
        originType: 'social_request',
        originId: requestId,
        actionUrl: `/phone/social?tab=requests&request=${encodeURIComponent(requestId)}`,
        dedupeKey: `friend-request:${requestId}`,
      },
    ];
  }

  async #friendRequestAcceptedPlans(
    client: PoolClient,
    event: ClaimedEventRow,
  ): Promise<RecipientPlan[]> {
    const requestId = asUuid(event.payload['requestId'], 'requestId');
    const fromId = asUuid(event.payload['fromId'], 'fromId');
    const toId = asUuid(event.payload['toId'], 'toId');
    const valid = await client.query<{ character_id: string; name: string }>(
      `SELECT character_id, name FROM character
        WHERE world_id = $1 AND character_id = ANY($2::uuid[])`,
      [event.world_id, [fromId, toId]],
    );
    if (valid.rows.length !== 2) return [];
    const byName = sanitizeText(
      valid.rows.find((row) => row.character_id === toId)?.name ?? 'Tu contacto',
      80,
    );
    return [
      {
        characterId: fromId,
        category: 'social',
        topic: 'social',
        kind: 'friend_request_accepted',
        priority: 'normal',
        title: 'Solicitud aceptada',
        body: `${byName} aceptó tu solicitud de amistad.`,
        payload: { requestId, toId },
        originType: 'social_relationship',
        originId: requestId,
        actionUrl: `/phone/social?tab=friends&request=${encodeURIComponent(requestId)}`,
        dedupeKey: `friend-accepted:${requestId}`,
      },
    ];
  }

  async #transferPlans(client: PoolClient, event: ClaimedEventRow): Promise<RecipientPlan[]> {
    const journalId = asString(event.payload['journalId'], 'journalId', 120);
    const toId = asUuid(event.payload['toCharacterId'], 'toCharacterId');
    const amountMinor = asInteger(event.payload['amountMinor'], 'amountMinor');
    if (amountMinor <= 0) return [];
    const fromId = asUuid(event.payload['fromCharacterId'], 'fromCharacterId');
    const valid = await client.query<{ character_id: string; name: string }>(
      `SELECT character_id, name FROM character
        WHERE world_id = $1 AND character_id = ANY($2::uuid[])`,
      [event.world_id, [toId, fromId]],
    );
    if (valid.rows.length !== 2) return [];
    const fromName = sanitizeText(
      valid.rows.find((row) => row.character_id === fromId)?.name ?? 'Otro jugador',
      80,
    );
    return [
      {
        characterId: toId,
        category: 'economy',
        topic: 'economy',
        kind: 'transfer_received',
        priority: 'normal',
        title: 'Transferencia recibida',
        body: `${fromName} te envió ${formatCupMinor(amountMinor)} CUP.`,
        payload: { journalId, amountMinor, currency: 'CUP' },
        originType: 'economy_transaction',
        originId: journalId,
        actionUrl: `/phone/economy?journal=${encodeURIComponent(journalId)}`,
        dedupeKey: `transfer:${journalId}`,
      },
    ];
  }

  async #purchaseConfirmedPlans(
    client: PoolClient,
    event: ClaimedEventRow,
  ): Promise<RecipientPlan[]> {
    const characterId = asUuid(event.payload['characterId'], 'characterId');
    const journalId = asString(event.payload['journalId'], 'journalId', 120);
    const productId = asString(event.payload['productId'], 'productId', 120);
    const units = asInteger(event.payload['units'], 'units');
    const totalMinor = asInteger(event.payload['totalMinor'], 'totalMinor');
    const valid = await client.query(
      `SELECT 1 FROM character WHERE world_id = $1 AND character_id = $2::uuid`,
      [event.world_id, characterId],
    );
    if (valid.rowCount !== 1) return [];
    return [
      {
        characterId,
        category: 'economy',
        topic: 'economy',
        kind: 'purchase_confirmed',
        priority: 'low',
        title: 'Compra confirmada',
        body: `Compraste ${units} × ${productId} por ${formatCupMinor(totalMinor)} CUP.`,
        payload: { journalId, productId, units, totalMinor },
        originType: 'economy_transaction',
        originId: journalId,
        actionUrl: `/phone/economy?journal=${encodeURIComponent(journalId)}`,
        dedupeKey: `purchase:${journalId}`,
      },
    ];
  }

  async #saleConfirmedPlans(client: PoolClient, event: ClaimedEventRow): Promise<RecipientPlan[]> {
    const sellerId = asUuid(event.payload['sellerId'], 'sellerId');
    const journalId = asString(event.payload['journalId'], 'journalId', 120);
    const productId = asString(event.payload['productId'], 'productId', 120);
    const units = asInteger(event.payload['units'], 'units');
    const netMinor = asInteger(event.payload['netMinor'], 'netMinor');
    const valid = await client.query(
      `SELECT 1 FROM character WHERE world_id = $1 AND character_id = $2::uuid`,
      [event.world_id, sellerId],
    );
    if (valid.rowCount !== 1) return [];
    return [
      {
        characterId: sellerId,
        category: 'economy',
        topic: 'economy',
        kind: 'sale_confirmed',
        priority: 'low',
        title: 'Venta confirmada',
        body: `Vendiste ${units} × ${productId}. Recibes ${formatCupMinor(netMinor)} CUP.`,
        payload: { journalId, productId, units, netMinor },
        originType: 'economy_transaction',
        originId: journalId,
        actionUrl: `/phone/economy?journal=${encodeURIComponent(journalId)}`,
        dedupeKey: `sale:${journalId}:${sellerId}`,
      },
    ];
  }

  async #conversionConfirmedPlans(
    client: PoolClient,
    event: ClaimedEventRow,
  ): Promise<RecipientPlan[]> {
    const characterId = asUuid(event.payload['characterId'], 'characterId');
    const conversionId = asString(event.payload['conversionId'], 'conversionId', 120);
    const nemMinor = asInteger(event.payload['nemMinor'], 'nemMinor');
    const netCuprMinor = asInteger(event.payload['netCuprMinor'], 'netCuprMinor');
    const valid = await client.query(
      `SELECT 1 FROM character WHERE world_id = $1 AND character_id = $2::uuid`,
      [event.world_id, characterId],
    );
    if (valid.rowCount !== 1) return [];
    return [
      {
        characterId,
        category: 'economy',
        topic: 'economy',
        kind: 'conversion_confirmed',
        priority: 'low',
        title: 'Conversión confirmada',
        body: `Convertiste ${formatCupMinor(nemMinor)} NEM en ${formatCupMinor(netCuprMinor)} CUP-R.`,
        payload: { conversionId, nemMinor, netCuprMinor },
        originType: 'economy_transaction',
        originId: conversionId,
        actionUrl: `/phone/economy?journal=${encodeURIComponent(conversionId)}`,
        dedupeKey: `conversion:${conversionId}`,
      },
    ];
  }

  async #missionClaimedPlans(client: PoolClient, event: ClaimedEventRow): Promise<RecipientPlan[]> {
    const missionId = asString(event.payload['missionId'], 'missionId', 120);
    const characterId = asUuid(event.payload['characterId'], 'characterId');
    const missionTitle = sanitizeText(
      optionalString(event.payload['missionTitle']) ?? 'Misión',
      120,
    );
    const rewardCupMinor = Number(event.payload['rewardCupMinor'] ?? 0);
    const valid = await client.query(
      `SELECT 1 FROM character WHERE world_id = $1 AND character_id = $2::uuid`,
      [event.world_id, characterId],
    );
    if (valid.rowCount !== 1) return [];
    const reward =
      Number.isSafeInteger(rewardCupMinor) && rewardCupMinor > 0
        ? ` Recompensa: ${formatCupMinor(rewardCupMinor)} CUP.`
        : '';
    return [
      {
        characterId,
        category: 'mission',
        topic: 'missions',
        kind: 'mission_completed',
        priority: 'normal',
        title: 'Misión completada',
        body: `Has completado «${missionTitle}».${reward}`,
        payload: { missionId, rewardCupMinor },
        originType: 'mission',
        originId: missionId,
        actionUrl: `/phone/missions?mission=${encodeURIComponent(missionId)}`,
        dedupeKey: `mission-claim:${missionId}`,
      },
    ];
  }

  async #moderationPlans(client: PoolClient, event: ClaimedEventRow): Promise<RecipientPlan[]> {
    const actionId = asString(event.payload['actionId'], 'actionId', 120);
    const targetId = asUuid(event.payload['targetCharacterId'], 'targetCharacterId');
    const action = sanitizeText(optionalString(event.payload['action']) ?? 'acción', 40);
    const reason = sanitizeText(optionalString(event.payload['reason']) ?? '', 280);
    const valid = await client.query(
      `SELECT 1 FROM character WHERE world_id = $1 AND character_id = $2::uuid`,
      [event.world_id, targetId],
    );
    if (valid.rowCount !== 1) return [];
    return [
      {
        characterId: targetId,
        category: 'system',
        topic: 'system',
        kind: `chat_moderation_${action}`,
        priority: 'high',
        title: 'Acción de moderación',
        body: `Se aplicó una acción de moderación sobre tu cuenta: ${action}.${reason === '' ? '' : ` Motivo: ${reason}`}`,
        payload: { actionId, action },
        originType: 'admin',
        originId: actionId,
        actionUrl: '/phone/chat',
        dedupeKey: `moderation:${actionId}`,
      },
    ];
  }
}

export { toNotificationView };
