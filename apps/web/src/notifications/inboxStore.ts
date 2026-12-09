/**
 * Adaptador entre la bandeja persistente del servidor y la UI.
 *
 * Este store **no** es el repositorio: es una caché de lectura con acciones que
 * llaman a la API. El `NotificationStore` de UI-001/UI-002 sigue siendo la capa
 * de avisos emergentes efímeros.
 */
import {
  httpInboxApi,
  inboxErrorMessage,
  type InboxApi,
  type InboxCategory,
  type InboxNotification,
  type InboxPreference,
  type InboxTopic,
  type InboxMode,
} from './notificationApi';

export type InboxFilter = 'all' | 'unread';

export interface InboxState {
  readonly items: readonly InboxNotification[];
  readonly unreadCount: number;
  readonly unreadByCategory: Readonly<Partial<Record<InboxCategory, number>>>;
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly refreshing: boolean;
  readonly error: string | null;
  readonly offline: boolean;
  readonly filter: InboxFilter;
  readonly category: InboxCategory | null;
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
  readonly preferences: readonly InboxPreference[];
  readonly preferencesLoading: boolean;
}

export interface NotificationInboxOptions {
  readonly worldId: string;
  readonly api?: InboxApi;
  readonly onUnauthorized?: () => void;
}

const PAGE_SIZE = 20;

function initialState(): InboxState {
  return {
    items: [],
    unreadCount: 0,
    unreadByCategory: {},
    loading: true,
    loadingMore: false,
    refreshing: false,
    error: null,
    offline: false,
    filter: 'all',
    category: null,
    nextCursor: null,
    hasMore: false,
    preferences: [],
    preferencesLoading: false,
  };
}

export class NotificationInboxStore {
  readonly #worldId: string;
  readonly #api: InboxApi;
  readonly #listeners = new Set<() => void>();
  readonly #onUnauthorized?: () => void;
  #state: InboxState = initialState();
  #generation = 0;
  #preferencesGeneration = 0;
  #lastSequence = 0;
  #disposed = false;

  constructor(options: NotificationInboxOptions) {
    this.#worldId = options.worldId;
    this.#api = options.api ?? httpInboxApi;
    this.#onUnauthorized = options.onUnauthorized;
  }

  getSnapshot = (): InboxState => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  #set(patch: Partial<InboxState>): void {
    if (this.#disposed) return;
    this.#state = { ...this.#state, ...patch };
    for (const listener of this.#listeners) listener();
  }

  #applyError(error: Parameters<typeof inboxErrorMessage>[0]): void {
    if (error === 'unauthenticated') this.#onUnauthorized?.();
    this.#set({
      error: inboxErrorMessage(error),
      offline: error === 'transport',
      loading: false,
      loadingMore: false,
      refreshing: false,
    });
  }

  async load(options: { silent?: boolean } = {}): Promise<void> {
    const generation = ++this.#generation;
    this.#set(
      options.silent === true ? { refreshing: true, error: null } : { loading: true, error: null },
    );
    const list = await this.#api.list(this.#worldId, {
      limit: PAGE_SIZE,
      ...(this.#state.category === null ? {} : { category: this.#state.category }),
      unreadOnly: this.#state.filter === 'unread',
    });
    if (generation !== this.#generation) return;
    if (!list.ok) {
      this.#applyError(list.error);
      return;
    }
    const unread = await this.#api.unreadCount(this.#worldId);
    if (generation !== this.#generation) return;
    if (!unread.ok) {
      this.#applyError(unread.error);
      return;
    }
    const items = list.data.items;
    this.#lastSequence = Math.max(this.#lastSequence, ...items.map((item) => item.sequence), 0);
    this.#set({
      items,
      unreadCount: unread.data.count,
      unreadByCategory: unread.data.byCategory,
      nextCursor: list.data.nextCursor,
      hasMore: list.data.hasMore,
      loading: false,
      refreshing: false,
      error: null,
      offline: false,
    });
  }

  async loadMore(): Promise<void> {
    if (this.#state.nextCursor === null || this.#state.loadingMore) return;
    this.#set({ loadingMore: true });
    const page = await this.#api.list(this.#worldId, {
      limit: PAGE_SIZE,
      cursor: this.#state.nextCursor,
      ...(this.#state.category === null ? {} : { category: this.#state.category }),
      unreadOnly: this.#state.filter === 'unread',
    });
    if (!page.ok) {
      this.#applyError(page.error);
      return;
    }
    const seen = new Set(this.#state.items.map((item) => item.notificationId));
    const appended = page.data.items.filter((item) => !seen.has(item.notificationId));
    if (this.#disposed) return;
    this.#set({
      items: [...this.#state.items, ...appended],
      nextCursor: page.data.nextCursor,
      hasMore: page.data.hasMore,
      loadingMore: false,
    });
  }

  /** Sincroniza solo lo nuevo. Si no hay cursor, recarga la primera página. */
  async syncNew(): Promise<void> {
    if (this.#lastSequence === 0) {
      await this.load({ silent: true });
      return;
    }
    this.#set({ refreshing: true });
    const sync = await this.#api.sync(this.#worldId, {
      since: String(this.#lastSequence),
      limit: PAGE_SIZE,
      ...(this.#state.category === null ? {} : { category: this.#state.category }),
    });
    if (!sync.ok) {
      this.#applyError(sync.error);
      return;
    }
    const seen = new Set(this.#state.items.map((item) => item.notificationId));
    const fresh = sync.data.items.filter((item) => !seen.has(item.notificationId));
    this.#lastSequence = Math.max(
      this.#lastSequence,
      Number(sync.data.nextSince),
      ...fresh.map((item) => item.sequence),
    );
    if (this.#disposed) return;
    this.#set({
      items: [...fresh, ...this.#state.items],
      unreadCount: sync.data.unreadCount,
      refreshing: false,
      error: null,
      offline: false,
    });
  }

  async setFilter(filter: InboxFilter): Promise<void> {
    if (this.#state.filter === filter) return;
    this.#set({ filter, items: [], nextCursor: null, hasMore: false });
    await this.load();
  }

  async setCategory(category: InboxCategory | null): Promise<void> {
    if (this.#state.category === category) return;
    this.#set({ category, items: [], nextCursor: null, hasMore: false });
    await this.load();
  }

  async markRead(notificationId: string): Promise<void> {
    const target = this.#state.items.find((item) => item.notificationId === notificationId);
    if (target === undefined || target.readAt !== null) return;
    const now = new Date().toISOString();
    this.#set({
      items:
        this.#state.filter === 'unread'
          ? this.#state.items.filter((item) => item.notificationId !== notificationId)
          : this.#state.items.map((item) =>
              item.notificationId === notificationId ? { ...item, readAt: now } : item,
            ),
      unreadCount: Math.max(0, this.#state.unreadCount - 1),
    });
    const result = await this.#api.markRead(this.#worldId, notificationId);
    if (!result.ok) {
      this.#applyError(result.error);
      await this.load({ silent: true });
    }
  }

  async markAllRead(): Promise<void> {
    if (this.#state.unreadCount === 0) return;
    const now = new Date().toISOString();
    this.#set({
      items:
        this.#state.filter === 'unread'
          ? []
          : this.#state.items.map((item) =>
              item.readAt === null ? { ...item, readAt: now } : item,
            ),
      unreadCount: 0,
      unreadByCategory: {},
    });
    const result = await this.#api.markAllRead(this.#worldId);
    if (!result.ok) {
      this.#applyError(result.error);
      await this.load({ silent: true });
    }
  }

  async archive(notificationId: string): Promise<void> {
    const target = this.#state.items.find((item) => item.notificationId === notificationId);
    if (target === undefined) return;
    this.#set({
      items: this.#state.items.filter((item) => item.notificationId !== notificationId),
      unreadCount:
        target.readAt === null ? Math.max(0, this.#state.unreadCount - 1) : this.#state.unreadCount,
    });
    const result = await this.#api.archive(this.#worldId, notificationId);
    if (!result.ok) {
      this.#applyError(result.error);
      await this.load({ silent: true });
    }
  }

  async loadPreferences(): Promise<void> {
    const generation = ++this.#preferencesGeneration;
    this.#set({ preferencesLoading: true });
    const result = await this.#api.getPreferences(this.#worldId);
    if (!result.ok) {
      this.#applyError(result.error);
      return;
    }
    if (generation !== this.#preferencesGeneration) return;
    this.#set({ preferences: result.data, preferencesLoading: false });
  }

  async updatePreferences(
    items: readonly {
      topic: InboxTopic;
      enabled?: boolean;
      popup?: boolean;
      mode?: InboxMode;
      mutedUntil?: string | null;
    }[],
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    const generation = ++this.#preferencesGeneration;
    const result = await this.#api.updatePreferences(this.#worldId, items);
    if (!result.ok) {
      if (result.error === 'unauthenticated') this.#onUnauthorized?.();
      return { ok: false, error: inboxErrorMessage(result.error) };
    }
    if (generation !== this.#preferencesGeneration || this.#disposed) return { ok: true };
    this.#set({ preferences: result.data });
    return { ok: true };
  }

  dispose(): void {
    this.#disposed = true;
    this.#generation += 1;
    this.#preferencesGeneration += 1;
    this.#listeners.clear();
  }
}

export function relativeAge(iso: string, nowMs = Date.now()): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const diff = Math.max(0, nowMs - then);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `hace ${days} d`;
}

export function remainingTime(iso: string, nowMs = Date.now()): string {
  const expires = new Date(iso).getTime();
  if (!Number.isFinite(expires)) return '';
  const diff = Math.max(0, expires - nowMs);
  const minutes = Math.ceil(diff / 60_000);
  if (minutes <= 1) return 'expira en menos de 1 min';
  if (minutes < 60) return `expira en ${minutes} min`;
  const hours = Math.ceil(minutes / 60);
  return `expira en ${hours} h`;
}
