/**
 * Contratos del centro de notificaciones (NC-022).
 *
 * La notificación es un hecho persistente dirigido a un personaje concreto de
 * un mundo concreto. El origen (mensaje, transacción, misión…) no se copia:
 * solo se referencia con `originType` + `originId` y una ruta de navegación.
 */
export const NOTIFICATION_CATEGORIES = [
  'social',
  'chat',
  'economy',
  'mission',
  'world',
  'institution',
  'admin',
  'system',
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_TOPICS = [
  'chat_private',
  'chat_channels',
  'institutions',
  'economy',
  'social',
  'missions',
  'events',
  'official',
  'system',
] as const;

export type NotificationTopic = (typeof NOTIFICATION_TOPICS)[number];

export const NOTIFICATION_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

export const NOTIFICATION_ORIGIN_TYPES = [
  'chat_message',
  'conversation',
  'institution',
  'economy_transaction',
  'mission',
  'world_event',
  'social_request',
  'social_relationship',
  'admin',
  'system',
] as const;

export type NotificationOriginType = (typeof NOTIFICATION_ORIGIN_TYPES)[number];

export const NOTIFICATION_MODES = ['all', 'mentions', 'none'] as const;
export type NotificationMode = (typeof NOTIFICATION_MODES)[number];

/**
 * Temas obligatorios: un jugador no puede silenciarlos ni desactivarlos.
 * Siguen la política diferenciada de avisos de seguridad y administración.
 */
export const MANDATORY_NOTIFICATION_TOPICS: readonly NotificationTopic[] = ['official', 'system'];

export const DEFAULT_NOTIFICATION_TTL_MS = 24 * 60 * 60 * 1_000;

export const NOTIFICATION_PAGE_DEFAULT_LIMIT = 20;
export const NOTIFICATION_PAGE_MAX_LIMIT = 100;

export interface NotificationPreferenceView {
  readonly topic: NotificationTopic;
  readonly enabled: boolean;
  readonly popup: boolean;
  readonly mode: NotificationMode;
  readonly mutedUntil: string | null;
  readonly mandatory: boolean;
}

export interface NotificationView {
  readonly notificationId: string;
  readonly sequence: number;
  readonly worldId: string;
  readonly category: NotificationCategory;
  readonly topic: NotificationTopic;
  readonly kind: string;
  readonly priority: NotificationPriority;
  readonly title: string;
  readonly body: string;
  readonly payload: unknown;
  readonly origin: { readonly type: NotificationOriginType; readonly id: string };
  readonly actionUrl: string | null;
  readonly popup: boolean;
  readonly createdAt: string;
  readonly readAt: string | null;
  readonly archivedAt: string | null;
  readonly expiresAt: string;
}

export interface NotificationPage {
  readonly items: readonly NotificationView[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface NotificationSyncPage {
  readonly items: readonly NotificationView[];
  readonly nextSince: string;
  readonly hasMore: boolean;
  readonly unreadCount: number;
  readonly serverTime: string;
}

export interface NotificationListOptions {
  readonly limit?: number;
  readonly cursor?: string;
  readonly category?: NotificationCategory;
  readonly unreadOnly?: boolean;
  readonly includeArchived?: boolean;
}

export interface NotificationSyncOptions {
  readonly since?: string;
  readonly limit?: number;
  readonly category?: NotificationCategory;
}

export interface UnreadCountView {
  readonly count: number;
  readonly byCategory: Readonly<Partial<Record<NotificationCategory, number>>>;
}

export interface NotificationPreferenceInput {
  readonly topic: NotificationTopic;
  readonly enabled?: boolean;
  readonly popup?: boolean;
  readonly mode?: NotificationMode;
  readonly mutedUntil?: string | null;
}

export interface NotificationEventDraft {
  readonly worldId: string;
  readonly eventType: string;
  readonly actorId?: string | null;
  readonly aggregateId?: string | null;
  readonly dedupeKey: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly occurredAt?: Date;
}

/** Consulta mínima compatible con `pg.Pool` y `pg.PoolClient`. */
export interface NotificationQueryable {
  query(
    text: string,
    params?: readonly unknown[],
  ): Promise<{ rows: readonly unknown[]; rowCount?: number | null }>;
}

/**
 * Puerto que implementan los dominios. Se invoca **dentro** de la transacción
 * que confirma la operación; si la operación se revierte, el evento también.
 */
export interface NotificationEventPort {
  publish(queryable: NotificationQueryable, draft: NotificationEventDraft): Promise<boolean>;
}

export interface NotificationInsert {
  readonly worldId: string;
  readonly characterId: string;
  readonly category: NotificationCategory;
  readonly topic: NotificationTopic;
  readonly kind: string;
  readonly priority: NotificationPriority;
  readonly title: string;
  readonly body: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly originType: NotificationOriginType;
  readonly originId: string;
  readonly actionUrl: string | null;
  readonly dedupeKey: string;
  readonly popup: boolean;
  readonly createdAtMs: number;
  readonly expiresAtMs: number;
}

export const NOTIFICATION_EVENT_STATUSES = ['pending', 'processing', 'done', 'dead'] as const;
export type NotificationEventStatus = (typeof NOTIFICATION_EVENT_STATUSES)[number];

export interface NotificationEventAdminView {
  readonly eventId: string;
  readonly worldId: string;
  readonly eventType: string;
  readonly actorId: string | null;
  readonly aggregateId: string | null;
  readonly dedupeKey: string;
  readonly payload: unknown;
  readonly status: NotificationEventStatus;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly nextAttemptMs: number;
  readonly lastError: string | null;
  readonly occurredAt: string;
  readonly createdAt: string;
  readonly processedAt: string | null;
  readonly reviewedAt: string | null;
  readonly reviewedBy: string | null;
}

export interface NotificationEventPage {
  readonly items: readonly NotificationEventAdminView[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
}

export interface NotificationArchiveReport {
  readonly archivedDone: number;
  readonly archivedDead: number;
  readonly retainedPending: number;
  readonly retainedProcessing: number;
  readonly retainedDeadUnreviewed: number;
}

export interface DispatchReport {
  readonly claimed: number;
  readonly processed: number;
  readonly notifications: number;
  readonly skipped: number;
  readonly failed: number;
  readonly dead: number;
  readonly recovered: number;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: Readonly<
  Record<NotificationTopic, { enabled: boolean; popup: boolean; mode: NotificationMode }>
> = Object.freeze({
  chat_private: { enabled: true, popup: true, mode: 'all' },
  // Un canal activo no genera una notificación por cada mensaje: por defecto
  // solo menciones. El contador de no leídos del chat sigue siendo independiente.
  chat_channels: { enabled: true, popup: false, mode: 'mentions' },
  institutions: { enabled: true, popup: false, mode: 'mentions' },
  economy: { enabled: true, popup: true, mode: 'all' },
  social: { enabled: true, popup: true, mode: 'all' },
  missions: { enabled: true, popup: true, mode: 'all' },
  events: { enabled: true, popup: true, mode: 'all' },
  official: { enabled: true, popup: true, mode: 'all' },
  system: { enabled: true, popup: true, mode: 'all' },
});

export function isMandatoryTopic(topic: NotificationTopic): boolean {
  return MANDATORY_NOTIFICATION_TOPICS.includes(topic);
}

export function isNotificationCategory(value: unknown): value is NotificationCategory {
  return (
    typeof value === 'string' && (NOTIFICATION_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isNotificationTopic(value: unknown): value is NotificationTopic {
  return typeof value === 'string' && (NOTIFICATION_TOPICS as readonly string[]).includes(value);
}

export function isNotificationEventStatus(value: unknown): value is NotificationEventStatus {
  return (
    typeof value === 'string' &&
    (NOTIFICATION_EVENT_STATUSES as readonly string[]).includes(value)
  );
}

export function isNotificationMode(value: unknown): value is NotificationMode {
  return typeof value === 'string' && (NOTIFICATION_MODES as readonly string[]).includes(value);
}

export function isNotificationPriority(value: unknown): value is NotificationPriority {
  return (
    typeof value === 'string' && (NOTIFICATION_PRIORITIES as readonly string[]).includes(value)
  );
}
