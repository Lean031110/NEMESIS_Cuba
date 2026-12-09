/**
 * Repositorio de la bandeja persistente.
 *
 * Toda consulta filtra por `world_id` y `character_id`. El llamador nunca pasa
 * un `character_id` del cliente: la ruta lo obtiene del principal autenticado.
 */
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

  async purgeExpired(): Promise<number> {
    const result = await this.#pool.query(`DELETE FROM notification WHERE expires_at <= now()`);
    return result.rowCount ?? 0;
  }

  /**
   * Retención de la cola durable. Los eventos `done` se conservan para
   * auditoría y los `dead` para revisión; nunca se borran antes de que un
   * administrador pueda recuperarlos o justificar su descarte.
   */
  async purgeEventLog(
    options: {
      doneRetentionMs?: number;
      deadRetentionMs?: number;
      nowMs?: number;
    } = {},
  ): Promise<number> {
    const doneRetentionMs = options.doneRetentionMs ?? 7 * 24 * 60 * 60 * 1_000;
    const deadRetentionMs = options.deadRetentionMs ?? 30 * 24 * 60 * 60 * 1_000;
    const nowMs = options.nowMs ?? Date.now();
    const result = await this.#pool.query(
      `DELETE FROM notification_event
        WHERE (status = 'done' AND processed_at IS NOT NULL
               AND processed_at < to_timestamp($1 / 1000.0))
           OR (status = 'dead' AND created_at < to_timestamp($2 / 1000.0))`,
      [nowMs - doneRetentionMs, nowMs - deadRetentionMs],
    );
    return result.rowCount ?? 0;
  }

  async listDeadLetters(
    worldId: string,
    limit = 50,
  ): Promise<
    readonly {
      eventId: string;
      eventType: string;
      attempts: number;
      maxAttempts: number;
      lastError: string | null;
      occurredAt: string;
      createdAt: string;
    }[]
  > {
    const safeLimit = Math.max(1, Math.min(Math.trunc(limit), 100));
    const result = await this.#pool.query<{
      event_id: string;
      event_type: string;
      attempts: number;
      max_attempts: number;
      last_error: string | null;
      occurred_at: Date;
      created_at: Date;
    }>(
      `SELECT event_id, event_type, attempts, max_attempts, last_error, occurred_at, created_at
         FROM notification_event
        WHERE world_id = $1 AND status = 'dead'
        ORDER BY created_at, event_id
        LIMIT $2`,
      [worldId, safeLimit],
    );
    return result.rows.map((row) => ({
      eventId: row.event_id,
      eventType: row.event_type,
      attempts: row.attempts,
      maxAttempts: row.max_attempts,
      lastError: row.last_error,
      occurredAt: row.occurred_at.toISOString(),
      createdAt: row.created_at.toISOString(),
    }));
  }

  /** Reencola eventos muertos; el worker los reclama en el siguiente ciclo. */
  async retryDeadLetters(worldId: string, eventId?: string): Promise<number> {
    const result = await this.#pool.query(
      `UPDATE notification_event
          SET status = 'pending', attempts = 0, next_attempt_ms = 0,
              lease_owner = NULL, lease_token = NULL, lease_until_ms = NULL,
              last_error = NULL
        WHERE world_id = $1 AND status = 'dead'
          AND ($2::uuid IS NULL OR event_id = $2::uuid)`,
      [worldId, eventId ?? null],
    );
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
