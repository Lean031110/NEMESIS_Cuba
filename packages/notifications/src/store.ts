/**
 * Repositorio de la bandeja persistente.
 *
 * Toda consulta filtra por `world_id` y `character_id`. El llamador nunca pasa
 * un `character_id` del cliente: la ruta lo obtiene del principal autenticado.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  DEFAULT_NOTIFICATION_TTL_MS,
  MANDATORY_NOTIFICATION_TOPICS,
  NOTIFICATION_PAGE_DEFAULT_LIMIT,
  NOTIFICATION_PAGE_MAX_LIMIT,
  isMandatoryTopic,
  type NotificationCategory,
  type NotificationInsert,
  type NotificationListOptions,
  type NotificationMode,
  type NotificationPage,
  type NotificationPreferenceInput,
  type NotificationPreferenceView,
  type NotificationArchiveReport,
  type NotificationEventAdminView,
  type NotificationEventPage,
  type NotificationEventStatus,
  type NotificationSyncOptions,
  type NotificationSyncPage,
  type NotificationTopic,
  type NotificationView,
  type UnreadCountView,
} from './types.js';

interface NotificationRow {
  notification_id: string;
  sequence: string | number;
  world_id: string;
  category: NotificationCategory;
  topic: NotificationTopic;
  kind: string;
  priority: NotificationView['priority'];
  title: string;
  body: string;
  payload: unknown;
  origin_type: NotificationView['origin']['type'];
  origin_id: string;
  action_url: string | null;
  popup: boolean;
  created_at: Date;
  read_at: Date | null;
  archived_at: Date | null;
  expires_at: Date;
}

interface EventAdminRow {
  event_id: string;
  world_id: string;
  event_type: string;
  actor_id: string | null;
  aggregate_id: string | null;
  dedupe_key: string;
  payload: unknown;
  status: NotificationEventStatus;
  attempts: number;
  max_attempts: number;
  next_attempt_ms: string | number;
  last_error: string | null;
  occurred_at: Date;
  created_at: Date;
  processed_at: Date | null;
  reviewed_at: Date | null;
  reviewed_by: string | null;
}

interface PreferenceRow {
  topic: NotificationTopic;
  enabled: boolean;
  popup: boolean;
  mode: NotificationMode;
  muted_until: Date | null;
}

export class NotificationStoreError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'NotificationStoreError';
    this.code = code;
  }
}

const SELECT_COLUMNS = `notification_id, sequence, world_id, category, topic, kind, priority,
       title, body, payload, origin_type, origin_id, action_url, popup,
       created_at, read_at, archived_at, expires_at`;

export function toNotificationView(row: NotificationRow): NotificationView {
  return {
    notificationId: row.notification_id,
    sequence: Number(row.sequence),
    worldId: row.world_id,
    category: row.category,
    topic: row.topic,
    kind: row.kind,
    priority: row.priority,
    title: row.title,
    body: row.body,
    payload: row.payload,
    origin: { type: row.origin_type, id: row.origin_id },
    actionUrl: row.action_url,
    popup: row.popup,
    createdAt: row.created_at.toISOString(),
    readAt: row.read_at === null ? null : row.read_at.toISOString(),
    archivedAt: row.archived_at === null ? null : row.archived_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
  };
}

function clampLimit(value: number | undefined): number {
  if (value === undefined || !Number.isSafeInteger(value) || value <= 0) {
    return NOTIFICATION_PAGE_DEFAULT_LIMIT;
  }
  return Math.min(value, NOTIFICATION_PAGE_MAX_LIMIT);
}

function parseSequence(value: string | undefined): number | null {
  if (value === undefined || value === '') return null;
  if (!/^\d{1,19}$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export interface NotificationStoreOptions {
  readonly pool: Pool;
  readonly now?: () => number;
  readonly ttlMs?: number;
}

export class NotificationStore {
  readonly #pool: Pool;
  readonly #now: () => number;
  readonly #ttlMs: number;

  constructor(options: NotificationStoreOptions) {
    this.#pool = options.pool;
    this.#now = options.now ?? (() => Date.now());
    this.#ttlMs = options.ttlMs ?? DEFAULT_NOTIFICATION_TTL_MS;
  }

  get ttlMs(): number {
    return this.#ttlMs;
  }

  expiresAtFrom(createdAtMs: number): number {
    return createdAtMs + this.#ttlMs;
  }

  async list(
    worldId: string,
    characterId: string,
    options: NotificationListOptions = {},
  ): Promise<NotificationPage> {
    const limit = clampLimit(options.limit);
    const cursor = parseSequence(options.cursor);
    if (options.cursor !== undefined && cursor === null) {
      throw new NotificationStoreError('invalid_cursor', 'cursor inválido');
    }
    const params: unknown[] = [worldId, characterId];
    const clauses = ['world_id = $1', 'character_id = $2::uuid', 'expires_at > now()'];
    if (options.includeArchived !== true) {
      clauses.push('archived_at IS NULL');
    }
    if (options.unreadOnly === true) {
      clauses.push('read_at IS NULL');
    }
    if (options.category !== undefined) {
      params.push(options.category);
      clauses.push(`category = $${params.length}`);
    }
    if (cursor !== null) {
      params.push(cursor);
      clauses.push(`sequence < $${params.length}`);
    }
    params.push(limit + 1);
    const result = await this.#pool.query<NotificationRow>(
      `SELECT ${SELECT_COLUMNS}
         FROM notification
        WHERE ${clauses.join(' AND ')}
        ORDER BY sequence DESC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = result.rows.length > limit;
    const page = result.rows.slice(0, limit).map(toNotificationView);
    const last = page.at(-1);
    return {
      items: page,
      hasMore,
      nextCursor: hasMore && last !== undefined ? String(last.sequence) : null,
    };
  }

  async sync(
    worldId: string,
    characterId: string,
    options: NotificationSyncOptions = {},
  ): Promise<NotificationSyncPage> {
    const limit = clampLimit(options.limit);
    const since = parseSequence(options.since) ?? 0;
    if (options.since !== undefined && parseSequence(options.since) === null) {
      throw new NotificationStoreError('invalid_cursor', 'cursor inválido');
    }
    const params: unknown[] = [worldId, characterId, since];
    const clauses = [
      'world_id = $1',
      'character_id = $2::uuid',
      'expires_at > now()',
      'archived_at IS NULL',
      'sequence > $3',
    ];
    if (options.category !== undefined) {
      params.push(options.category);
      clauses.push(`category = $${params.length}`);
    }
    params.push(limit + 1);
    const result = await this.#pool.query<NotificationRow>(
      `SELECT ${SELECT_COLUMNS}
         FROM notification
        WHERE ${clauses.join(' AND ')}
        ORDER BY sequence ASC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = result.rows.length > limit;
    const items = result.rows.slice(0, limit).map(toNotificationView);
    const unread = await this.unreadCount(worldId, characterId);
    return {
      items,
      nextSince: String(items.at(-1)?.sequence ?? since),
      hasMore,
      unreadCount: unread.count,
      serverTime: new Date(this.#now()).toISOString(),
    };
  }

  async unreadCount(worldId: string, characterId: string): Promise<UnreadCountView> {
    const result = await this.#pool.query<{ category: NotificationCategory; n: string }>(
      `SELECT category, count(*)::text AS n
         FROM notification
        WHERE world_id = $1 AND character_id = $2::uuid
          AND read_at IS NULL AND archived_at IS NULL AND expires_at > now()
        GROUP BY category`,
      [worldId, characterId],
    );
    const byCategory: Partial<Record<NotificationCategory, number>> = {};
    let count = 0;
    for (const row of result.rows) {
      const value = Number(row.n);
      byCategory[row.category] = value;
      count += value;
    }
    return { count, byCategory };
  }

  async markRead(
    worldId: string,
    characterId: string,
    notificationId: string,
  ): Promise<NotificationView | null> {
    const result = await this.#pool.query<NotificationRow>(
      `UPDATE notification
          SET read_at = COALESCE(read_at, now())
        WHERE world_id = $1 AND character_id = $2::uuid
          AND notification_id = $3::uuid AND expires_at > now()
        RETURNING ${SELECT_COLUMNS}`,
      [worldId, characterId, notificationId],
    );
    const row = result.rows[0];
    return row === undefined ? null : toNotificationView(row);
  }

  async markManyRead(
    worldId: string,
    characterId: string,
    notificationIds: readonly string[],
  ): Promise<{ updated: number; unreadCount: number }> {
    const unique = [...new Set(notificationIds)].slice(0, NOTIFICATION_PAGE_MAX_LIMIT);
    if (unique.length === 0) {
      return { updated: 0, unreadCount: (await this.unreadCount(worldId, characterId)).count };
    }
    const result = await this.#pool.query(
      `UPDATE notification
          SET read_at = COALESCE(read_at, now())
        WHERE world_id = $1 AND character_id = $2::uuid
          AND notification_id = ANY($3::uuid[])
          AND read_at IS NULL AND expires_at > now()`,
      [worldId, characterId, unique],
    );
    const unread = await this.unreadCount(worldId, characterId);
    return { updated: result.rowCount ?? 0, unreadCount: unread.count };
  }

  async markAllRead(
    worldId: string,
    characterId: string,
  ): Promise<{ updated: number; unreadCount: number }> {
    const result = await this.#pool.query(
      `UPDATE notification
          SET read_at = now()
        WHERE world_id = $1 AND character_id = $2::uuid
          AND read_at IS NULL AND archived_at IS NULL AND expires_at > now()`,
      [worldId, characterId],
    );
    return { updated: result.rowCount ?? 0, unreadCount: 0 };
  }

  async archive(
    worldId: string,
    characterId: string,
    notificationId: string,
  ): Promise<NotificationView | null> {
    const result = await this.#pool.query<NotificationRow>(
      `UPDATE notification
          SET archived_at = COALESCE(archived_at, now())
        WHERE world_id = $1 AND character_id = $2::uuid
          AND notification_id = $3::uuid
        RETURNING ${SELECT_COLUMNS}`,
      [worldId, characterId, notificationId],
    );
    const row = result.rows[0];
    return row === undefined ? null : toNotificationView(row);
  }

  async getPreferences(
    worldId: string,
    characterId: string,
  ): Promise<NotificationPreferenceView[]> {
    const result = await this.#pool.query<PreferenceRow>(
      `SELECT topic, enabled, popup, mode, muted_until
         FROM notification_preference
        WHERE world_id = $1 AND character_id = $2::uuid`,
      [worldId, characterId],
    );
    const stored = new Map(result.rows.map((row) => [row.topic, row]));
    return (Object.keys(DEFAULT_NOTIFICATION_PREFERENCES) as NotificationTopic[]).map((topic) => {
      const defaults = DEFAULT_NOTIFICATION_PREFERENCES[topic];
      const row = stored.get(topic);
      const mandatory = isMandatoryTopic(topic);
      return {
        topic,
        enabled: mandatory ? true : (row?.enabled ?? defaults.enabled),
        popup: mandatory ? true : (row?.popup ?? defaults.popup),
        mode: mandatory ? 'all' : (row?.mode ?? defaults.mode),
        mutedUntil: mandatory
          ? null
          : row?.muted_until === null || row?.muted_until === undefined
            ? null
            : row.muted_until.toISOString(),
        mandatory,
      };
    });
  }

  async updatePreferences(
    worldId: string,
    characterId: string,
    inputs: readonly NotificationPreferenceInput[],
  ): Promise<NotificationPreferenceView[]> {
    if (inputs.length === 0 || inputs.length > 32) {
      throw new NotificationStoreError('invalid_request', 'lista de preferencias inválida');
    }
    const seen = new Set<NotificationTopic>();
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      for (const input of inputs) {
        if (seen.has(input.topic)) {
          throw new NotificationStoreError('duplicate_topic', 'tema repetido');
        }
        seen.add(input.topic);
        const mandatory = MANDATORY_NOTIFICATION_TOPICS.includes(input.topic);
        if (mandatory && (input.enabled === false || input.popup === false)) {
          throw new NotificationStoreError(
            'mandatory_topic',
            'los avisos oficiales y del sistema no se pueden silenciar',
          );
        }
        if (mandatory && input.mode !== undefined && input.mode !== 'all') {
          throw new NotificationStoreError(
            'mandatory_topic',
            'los avisos obligatorios no admiten modo mentions/none',
          );
        }
        let mutedUntil: Date | null = null;
        if (input.mutedUntil !== undefined && input.mutedUntil !== null) {
          const parsed = new Date(input.mutedUntil);
          if (Number.isNaN(parsed.getTime())) {
            throw new NotificationStoreError('invalid_request', 'fecha de silencio inválida');
          }
          if (parsed.getTime() <= this.#now()) {
            throw new NotificationStoreError('invalid_request', 'el silencio debe ser futuro');
          }
          mutedUntil = parsed;
        }
        const defaults = DEFAULT_NOTIFICATION_PREFERENCES[input.topic];
        await client.query(
          `INSERT INTO notification_preference
             (world_id, character_id, topic, enabled, popup, mode, muted_until, updated_at)
           VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, now())
           ON CONFLICT (world_id, character_id, topic) DO UPDATE
             SET enabled = EXCLUDED.enabled,
                 popup = EXCLUDED.popup,
                 mode = EXCLUDED.mode,
                 muted_until = EXCLUDED.muted_until,
                 updated_at = now()`,
          [
            worldId,
            characterId,
            input.topic,
            mandatory ? true : (input.enabled ?? defaults.enabled),
            mandatory ? true : (input.popup ?? defaults.popup),
            mandatory ? 'all' : (input.mode ?? defaults.mode),
            mandatory ? null : mutedUntil,
          ],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return this.getPreferences(worldId, characterId);
  }

  /** Inserta un lote idempotente. Devuelve cuántas filas nuevas se crearon. */
  async insertMany(client: PoolClient, inserts: readonly NotificationInsert[]): Promise<number> {
    if (inserts.length === 0) return 0;
    const records = inserts.map((insert) => ({
      world_id: insert.worldId,
      character_id: insert.characterId,
      category: insert.category,
      topic: insert.topic,
      kind: insert.kind,
      priority: insert.priority,
      title: insert.title,
      body: insert.body,
      payload: insert.payload,
      origin_type: insert.originType,
      origin_id: insert.originId,
      action_url: insert.actionUrl,
      dedupe_key: insert.dedupeKey,
      popup: insert.popup,
      created_at_ms: insert.createdAtMs,
      expires_at_ms: insert.expiresAtMs,
    }));
    const result = await client.query(
      `INSERT INTO notification
         (world_id, character_id, category, topic, kind, priority, title, body,
          payload, origin_type, origin_id, action_url, dedupe_key, popup,
          created_at, expires_at)
       SELECT world_id, character_id::uuid, category, topic, kind, priority, title, body,
              payload, origin_type, origin_id, action_url, dedupe_key, popup,
              to_timestamp(created_at_ms / 1000.0), to_timestamp(expires_at_ms / 1000.0)
         FROM jsonb_to_recordset($1::jsonb) AS x(
           world_id text, character_id text, category text, topic text, kind text,
           priority text, title text, body text, payload jsonb, origin_type text,
           origin_id text, action_url text, dedupe_key text, popup boolean,
           created_at_ms bigint, expires_at_ms bigint)
       ON CONFLICT (world_id, character_id, dedupe_key) DO NOTHING`,
      [JSON.stringify(records)],
    );
    return result.rowCount ?? 0;
  }

  async listEvents(
    worldId: string,
    options: { status?: NotificationEventStatus; limit?: number; offset?: number } = {},
  ): Promise<NotificationEventPage> {
    const limit = Math.min(
      Math.max(Number.isSafeInteger(options.limit) ? (options.limit as number) : 50, 1),
      100,
    );
    const offset = Math.min(
      Math.max(Number.isSafeInteger(options.offset) ? (options.offset as number) : 0, 0),
      100_000,
    );
    const params: unknown[] = [worldId];
    const clauses = ['world_id = $1'];
    if (options.status !== undefined) {
      params.push(options.status);
      clauses.push(`status = $${params.length}`);
    }
    params.push(limit, offset);
    const [rows, count] = await Promise.all([
      this.#pool.query<EventAdminRow>(
        `SELECT event_id, world_id, event_type, actor_id, aggregate_id, dedupe_key,
                payload, status, attempts, max_attempts, next_attempt_ms, last_error,
                occurred_at, created_at, processed_at, reviewed_at, reviewed_by
           FROM notification_event
          WHERE ${clauses.join(' AND ')}
          ORDER BY created_at DESC, event_id DESC
          LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      this.#pool.query<{ total: string }>(
        `SELECT count(*)::text AS total FROM notification_event WHERE ${clauses.join(' AND ')}`,
        params.slice(0, -2),
      ),
    ]);
    return {
      items: rows.rows.map((row) => ({
        eventId: row.event_id,
        worldId: row.world_id,
        eventType: row.event_type,
        actorId: row.actor_id,
        aggregateId: row.aggregate_id,
        dedupeKey: row.dedupe_key,
        payload: row.payload,
        status: row.status,
        attempts: row.attempts,
        maxAttempts: row.max_attempts,
        nextAttemptMs: Number(row.next_attempt_ms),
        lastError: row.last_error,
        occurredAt: row.occurred_at.toISOString(),
        createdAt: row.created_at.toISOString(),
        processedAt: row.processed_at === null ? null : row.processed_at.toISOString(),
        reviewedAt: row.reviewed_at === null ? null : row.reviewed_at.toISOString(),
        reviewedBy: row.reviewed_by,
      })),
      total: Number(count.rows[0]?.total ?? 0),
      limit,
      offset,
    };
  }

  async retryEvent(
    worldId: string,
    eventId: string,
    adminId: string,
    reason: string,
  ): Promise<NotificationEventAdminView> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query<EventAdminRow>(
        `SELECT event_id, world_id, event_type, actor_id, aggregate_id, dedupe_key,
                payload, status, attempts, max_attempts, next_attempt_ms, last_error,
                occurred_at, created_at, processed_at, reviewed_at, reviewed_by
           FROM notification_event
          WHERE world_id = $1 AND event_id = $2::uuid
          FOR UPDATE`,
        [worldId, eventId],
      );
      const row = locked.rows[0];
      if (row === undefined)
        throw new NotificationStoreError('event_not_found', 'evento inexistente');
      if (row.status !== 'dead') {
        throw new NotificationStoreError('event_not_dead', 'solo se reintentan eventos dead');
      }
      const updated = await client.query<EventAdminRow>(
        `UPDATE notification_event
            SET status = 'pending', attempts = 0, next_attempt_ms = 0,
                lease_owner = NULL, lease_token = NULL, lease_until_ms = NULL,
                last_error = NULL, reviewed_at = now(), reviewed_by = $3
          WHERE world_id = $1 AND event_id = $2::uuid
          RETURNING event_id, world_id, event_type, actor_id, aggregate_id, dedupe_key,
                    payload, status, attempts, max_attempts, next_attempt_ms, last_error,
                    occurred_at, created_at, processed_at, reviewed_at, reviewed_by`,
        [worldId, eventId, adminId],
      );
      await client.query(
        `INSERT INTO game_audit_log
           (id, world_id, actor_id, actor_kind, action, subject, details)
         VALUES ($1, $2, $3, 'admin', 'notification.event.retry', $4, $5::jsonb)`,
        [
          randomUUID(),
          worldId,
          adminId,
          eventId,
          JSON.stringify({
            eventType: row.event_type,
            dedupeKey: row.dedupe_key,
            attempts: row.attempts,
            reason,
          }),
        ],
      );
      await client.query('COMMIT');
      const next = updated.rows[0];
      if (next === undefined)
        throw new NotificationStoreError('event_not_found', 'evento inexistente');
      return {
        eventId: next.event_id,
        worldId: next.world_id,
        eventType: next.event_type,
        actorId: next.actor_id,
        aggregateId: next.aggregate_id,
        dedupeKey: next.dedupe_key,
        payload: next.payload,
        status: next.status,
        attempts: next.attempts,
        maxAttempts: next.max_attempts,
        nextAttemptMs: Number(next.next_attempt_ms),
        lastError: next.last_error,
        occurredAt: next.occurred_at.toISOString(),
        createdAt: next.created_at.toISOString(),
        processedAt: next.processed_at === null ? null : next.processed_at.toISOString(),
        reviewedAt: next.reviewed_at === null ? null : next.reviewed_at.toISOString(),
        reviewedBy: next.reviewed_by,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async archiveProcessed(
    worldId: string,
    options: { doneRetentionDays?: number; deadRetentionDays?: number; limit?: number } = {},
  ): Promise<NotificationArchiveReport> {
    const doneDays = Math.min(Math.max(options.doneRetentionDays ?? 7, 1), 365);
    const deadDays = Math.min(Math.max(options.deadRetentionDays ?? 90, 7), 3_650);
    const limit = Math.min(Math.max(options.limit ?? 500, 1), 5_000);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const done = await client.query<{ n: string }>(
        `WITH candidates AS (
           SELECT event_id, world_id, event_type, actor_id, aggregate_id, dedupe_key,
                  occurred_at, status, attempts, last_error, reviewed_at, reviewed_by
             FROM notification_event
            WHERE world_id = $1 AND status = 'done'
              AND processed_at < now() - make_interval(days => $2)
            ORDER BY processed_at
            FOR UPDATE SKIP LOCKED
            LIMIT $3
         ), archived AS (
           INSERT INTO notification_event_archive
             (event_id, world_id, event_type, actor_id, aggregate_id, dedupe_key,
              occurred_at, status, attempts, last_error, reviewed_at, reviewed_by,
              archive_reason)
           SELECT event_id, world_id, event_type, actor_id, aggregate_id, dedupe_key,
                  occurred_at, status, attempts, last_error, reviewed_at, reviewed_by,
                  'done_retention'
             FROM candidates
           ON CONFLICT (event_id) DO NOTHING
           RETURNING event_id
         )
         DELETE FROM notification_event e
          USING archived a
          WHERE e.event_id = a.event_id
          RETURNING e.event_id`,
        [worldId, doneDays, limit],
      );
      const dead = await client.query<{ n: string }>(
        `WITH candidates AS (
           SELECT event_id, world_id, event_type, actor_id, aggregate_id, dedupe_key,
                  occurred_at, status, attempts, last_error, reviewed_at, reviewed_by
             FROM notification_event
            WHERE world_id = $1 AND status = 'dead' AND reviewed_at IS NOT NULL
              AND reviewed_at < now() - make_interval(days => $2)
            ORDER BY reviewed_at
            FOR UPDATE SKIP LOCKED
            LIMIT $3
         ), archived AS (
           INSERT INTO notification_event_archive
             (event_id, world_id, event_type, actor_id, aggregate_id, dedupe_key,
              occurred_at, status, attempts, last_error, reviewed_at, reviewed_by,
              archive_reason)
           SELECT event_id, world_id, event_type, actor_id, aggregate_id, dedupe_key,
                  occurred_at, status, attempts, last_error, reviewed_at, reviewed_by,
                  'dead_reviewed_retention'
             FROM candidates
           ON CONFLICT (event_id) DO NOTHING
           RETURNING event_id
         )
         DELETE FROM notification_event e
          USING archived a
          WHERE e.event_id = a.event_id
          RETURNING e.event_id`,
        [worldId, deadDays, limit],
      );
      const retained = await client.query<{
        pending: string;
        processing: string;
        dead_unreviewed: string;
      }>(
        `SELECT
           count(*) FILTER (WHERE status = 'pending')::text AS pending,
           count(*) FILTER (WHERE status = 'processing')::text AS processing,
           count(*) FILTER (WHERE status = 'dead' AND reviewed_at IS NULL)::text AS dead_unreviewed
         FROM notification_event WHERE world_id = $1`,
        [worldId],
      );
      await client.query('COMMIT');
      return {
        archivedDone: done.rowCount ?? 0,
        archivedDead: dead.rowCount ?? 0,
        retainedPending: Number(retained.rows[0]?.pending ?? 0),
        retainedProcessing: Number(retained.rows[0]?.processing ?? 0),
        retainedDeadUnreviewed: Number(retained.rows[0]?.dead_unreviewed ?? 0),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async purgeExpired(): Promise<number> {
    const result = await this.#pool.query(`DELETE FROM notification WHERE expires_at <= now()`);
    return result.rowCount ?? 0;
  }

  async adminStats(worldId: string): Promise<{
    notifications: number;
    unread: number;
    pendingEvents: number;
    processingEvents: number;
    deadEvents: number;
  }> {
    const result = await this.#pool.query<{
      notifications: string;
      unread: string;
      pending_events: string;
      processing_events: string;
      dead_events: string;
    }>(
      `SELECT
         (SELECT count(*)::text FROM notification
           WHERE world_id = $1 AND expires_at > now()) AS notifications,
         (SELECT count(*)::text FROM notification
           WHERE world_id = $1 AND read_at IS NULL AND archived_at IS NULL
             AND expires_at > now()) AS unread,
         (SELECT count(*)::text FROM notification_event
           WHERE world_id = $1 AND status = 'pending') AS pending_events,
         (SELECT count(*)::text FROM notification_event
           WHERE world_id = $1 AND status = 'processing') AS processing_events,
         (SELECT count(*)::text FROM notification_event
           WHERE world_id = $1 AND status = 'dead') AS dead_events`,
      [worldId],
    );
    const row = result.rows[0];
    return {
      notifications: Number(row?.notifications ?? 0),
      unread: Number(row?.unread ?? 0),
      pendingEvents: Number(row?.pending_events ?? 0),
      processingEvents: Number(row?.processing_events ?? 0),
      deadEvents: Number(row?.dead_events ?? 0),
    };
  }
}
