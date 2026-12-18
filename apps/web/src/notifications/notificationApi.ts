/**
 * Cliente HTTP del centro de notificaciones.
 *
 * La sesión es una cookie HttpOnly; las mutaciones llevan `x-csrf-token` desde
 * la cookie legible. El personaje destinatario lo resuelve el servidor: aquí
 * nunca se envía un `characterId`.
 */
import { readCsrfToken } from '../auth/authApi';

export const INBOX_CATEGORIES = [
  'social',
  'chat',
  'economy',
  'mission',
  'world',
  'institution',
  'admin',
  'system',
] as const;

export type InboxCategory = (typeof INBOX_CATEGORIES)[number];

export const INBOX_TOPICS = [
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

export type InboxTopic = (typeof INBOX_TOPICS)[number];
export type InboxMode = 'all' | 'mentions' | 'none';
export type InboxPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface InboxNotification {
  readonly notificationId: string;
  readonly sequence: number;
  readonly worldId: string;
  readonly category: InboxCategory;
  readonly topic: InboxTopic;
  readonly kind: string;
  readonly priority: InboxPriority;
  readonly title: string;
  readonly body: string;
  readonly payload: unknown;
  readonly origin: { readonly type: string; readonly id: string };
  readonly actionUrl: string | null;
  readonly popup: boolean;
  readonly createdAt: string;
  readonly readAt: string | null;
  readonly archivedAt: string | null;
  readonly expiresAt: string;
}

export interface InboxPage {
  readonly items: readonly InboxNotification[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface InboxSyncPage {
  readonly items: readonly InboxNotification[];
  readonly nextSince: string;
  readonly hasMore: boolean;
  readonly unreadCount: number;
  readonly serverTime: string;
}

export interface UnreadCount {
  readonly count: number;
  readonly byCategory: Partial<Record<InboxCategory, number>>;
}

export interface InboxPreference {
  readonly topic: InboxTopic;
  readonly enabled: boolean;
  readonly popup: boolean;
  readonly mode: InboxMode;
  readonly mutedUntil: string | null;
  readonly mandatory: boolean;
}

export type InboxError =
  | 'unauthenticated'
  | 'forbidden'
  | 'invalid_request'
  | 'invalid_cursor'
  | 'notification_not_found'
  | 'mandatory_topic'
  | 'rate_limited'
  | 'notifications_disabled'
  | 'transport'
  | 'server';

export type InboxResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly status: number; readonly error: InboxError };

export interface InboxApi {
  list(
    worldId: string,
    options?: {
      limit?: number;
      cursor?: string;
      category?: InboxCategory;
      unreadOnly?: boolean;
      includeArchived?: boolean;
    },
  ): Promise<InboxResult<InboxPage>>;
  sync(
    worldId: string,
    options?: { since?: string; limit?: number; category?: InboxCategory },
  ): Promise<InboxResult<InboxSyncPage>>;
  unreadCount(worldId: string): Promise<InboxResult<UnreadCount>>;
  markRead(worldId: string, notificationId: string): Promise<InboxResult<InboxNotification>>;
  markManyRead(
    worldId: string,
    ids: readonly string[],
  ): Promise<InboxResult<{ updated: number; unreadCount: number }>>;
  markAllRead(worldId: string): Promise<InboxResult<{ updated: number; unreadCount: number }>>;
  archive(worldId: string, notificationId: string): Promise<InboxResult<InboxNotification>>;
  getPreferences(worldId: string): Promise<InboxResult<readonly InboxPreference[]>>;
  updatePreferences(
    worldId: string,
    items: readonly {
      topic: InboxTopic;
      enabled?: boolean;
      popup?: boolean;
      mode?: InboxMode;
      mutedUntil?: string | null;
    }[],
  ): Promise<InboxResult<readonly InboxPreference[]>>;
}

function baseUrl(): string {
  return (import.meta.env['VITE_API_URL'] ?? '').replace(/\/$/, '');
}

async function inboxRequest<T>(path: string, init: RequestInit = {}): Promise<InboxResult<T>> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  const csrf = readCsrfToken();
  if (csrf !== null && init.method !== undefined && init.method !== 'GET') {
    headers['x-csrf-token'] = csrf;
  }
  let response: Response;
  try {
    init.signal?.throwIfAborted();
    response = await fetch(`${baseUrl()}${path}`, {
      ...init,
      headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
      credentials: 'same-origin',
    });
  } catch {
    return { ok: false, status: 0, error: 'transport' };
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (init.signal?.aborted) return { ok: false, status: 0, error: 'transport' };
  if (response.ok) {
    if (body === null) return { ok: false, status: response.status, error: 'server' };
    return { ok: true, data: body as T };
  }
  const error = (body as { error?: string } | null)?.error;
  return {
    ok: false,
    status: response.status,
    error: (error ?? (response.status >= 500 ? 'server' : 'transport')) as InboxError,
  };
}

export function createHttpInboxApi(
  signal?: AbortSignal | (() => AbortSignal | undefined),
): InboxApi {
  const call = <T>(path: string, init?: RequestInit) =>
    inboxRequest<T>(path, { ...init, signal: typeof signal === 'function' ? signal() : signal });
  return {
    list(worldId, options = {}) {
      const params = new URLSearchParams();
      if (options.limit !== undefined) params.set('limit', String(options.limit));
      if (options.cursor !== undefined) params.set('cursor', options.cursor);
      if (options.category !== undefined) params.set('category', options.category);
      if (options.unreadOnly !== undefined) params.set('unread', String(options.unreadOnly));
      if (options.includeArchived !== undefined) {
        params.set('archived', String(options.includeArchived));
      }
      const query = params.toString();
      return call<InboxPage>(
        `/worlds/${encodeURIComponent(worldId)}/notifications${query === '' ? '' : `?${query}`}`,
      );
    },
    sync(worldId, options = {}) {
      const params = new URLSearchParams();
      if (options.since !== undefined) params.set('since', options.since);
      if (options.limit !== undefined) params.set('limit', String(options.limit));
      if (options.category !== undefined) params.set('category', options.category);
      const query = params.toString();
      return call<InboxSyncPage>(
        `/worlds/${encodeURIComponent(worldId)}/notifications/sync${query === '' ? '' : `?${query}`}`,
      );
    },
    unreadCount(worldId) {
      return call<UnreadCount>(`/worlds/${encodeURIComponent(worldId)}/notifications/unread-count`);
    },
    markRead(worldId, notificationId) {
      return call<InboxNotification>(
        `/worlds/${encodeURIComponent(worldId)}/notifications/${encodeURIComponent(notificationId)}/read`,
        { method: 'POST' },
      );
    },
    markManyRead(worldId, ids) {
      return call<{ updated: number; unreadCount: number }>(
        `/worlds/${encodeURIComponent(worldId)}/notifications/read`,
        { method: 'POST', body: JSON.stringify({ ids }) },
      );
    },
    markAllRead(worldId) {
      return call<{ updated: number; unreadCount: number }>(
        `/worlds/${encodeURIComponent(worldId)}/notifications/read-all`,
        { method: 'POST' },
      );
    },
    archive(worldId, notificationId) {
      return call<InboxNotification>(
        `/worlds/${encodeURIComponent(worldId)}/notifications/${encodeURIComponent(notificationId)}/archive`,
        { method: 'POST' },
      );
    },
    getPreferences(worldId) {
      return call<{ items: readonly InboxPreference[] }>(
        `/worlds/${encodeURIComponent(worldId)}/notifications/preferences`,
      ).then((result) => (result.ok ? { ok: true as const, data: result.data.items } : result));
    },
    updatePreferences(worldId, items) {
      return call<{ items: readonly InboxPreference[] }>(
        `/worlds/${encodeURIComponent(worldId)}/notifications/preferences`,
        { method: 'PUT', body: JSON.stringify({ items }) },
      ).then((result) => (result.ok ? { ok: true as const, data: result.data.items } : result));
    },
  };
}

export const httpInboxApi = createHttpInboxApi();

export function inboxErrorMessage(error: InboxError): string {
  switch (error) {
    case 'unauthenticated':
      return 'Tu sesión caducó. Vuelve a entrar.';
    case 'forbidden':
      return 'No tienes acceso a este mundo.';
    case 'rate_limited':
      return 'Demasiadas peticiones. Espera un momento.';
    case 'notifications_disabled':
      return 'El centro de notificaciones no está disponible en este entorno.';
    case 'transport':
      return 'Sin conexión con el servidor.';
    case 'server':
      return 'El servidor no pudo completar la operación.';
    case 'mandatory_topic':
      return 'Los avisos oficiales y del sistema no se pueden silenciar.';
    case 'notification_not_found':
      return 'La notificación ya no existe.';
    case 'invalid_cursor':
      return 'La bandeja cambió. Vuelve a cargarla.';
    case 'invalid_request':
      return 'La petición no es válida.';
  }
}
