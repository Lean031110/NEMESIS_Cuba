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
  readonly preferencesError: string | null;
  /** Solo pasa a true tras una primera carga correcta de la bandeja. */
  readonly hydrated: boolean;
  /** Secuencia máxima al hidratar: los avisos históricos no son «nuevos». */
  readonly popupFloorSequence: number;
  readonly sessionInvalidated: boolean;
}

export interface NotificationInboxOptions {
  readonly worldId: string;
  readonly api?: InboxApi;
  /** Se invoca una sola vez cuando la sesión deja de ser válida (HTTP 401). */
  readonly onSessionInvalidated?: () => boolean | void;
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
    preferencesError: null,
    hydrated: false,
    popupFloorSequence: 0,
    sessionInvalidated: false,
  };
}

export class NotificationInboxStore {
  readonly #worldId: string;
  readonly #api: InboxApi;
  readonly #onSessionInvalidated: (() => boolean | void) | undefined;
  readonly #listeners = new Set<() => void>();
  #state: InboxState = initialState();
  #generation = 0;
  #pendingWrites = 0;
  #settledWrites = 0;
  #needsRefresh = false;
  renewSession(): void {
    if (this.#state.sessionInvalidated) this.#set({ sessionInvalidated: false });
  }
  async #optimistic<T>(write: () => Promise<T>): Promise<T> {
    this.#pendingWrites++;
    try {
      return await write();
    } finally {
      this.#pendingWrites--;
      this.#settledWrites++;
    }
  }
  #preferencesGeneration = 0;
  #lastSequence = 0;

  constructor(options: NotificationInboxOptions) {
    this.#worldId = options.worldId;
    this.#api = options.api ?? httpInboxApi;
    this.#onSessionInvalidated = options.onSessionInvalidated;
  }

  getSnapshot = (): InboxState => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  #set(patch: Partial<InboxState>): void {
    this.#state = { ...this.#state, ...patch };
    for (const listener of this.#listeners) listener();
  }

  #current(generation: number): boolean {
    return generation === this.#generation;
  }

  #invalidateSession(): void {
    const alreadyInvalidated = this.#state.sessionInvalidated;
    this.#generation += 1;
    this.#preferencesGeneration += 1;
    this.#lastSequence = 0;
    this.#state = {
      ...initialState(),
      loading: false,
      sessionInvalidated: true,
      error: null,
      offline: false,
    };
    for (const listener of this.#listeners) listener();
    if (!alreadyInvalidated && this.#onSessionInvalidated?.() === false) this.renewSession();
  }

  #applyInboxError(error: Parameters<typeof inboxErrorMessage>[0]): void {
    this.#set({
      error: inboxErrorMessage(error),
      offline: error === 'transport',
      loading: false,
      loadingMore: false,
      refreshing: false,
    });
  }

  #fail(
    result: { readonly status: number; readonly error: Parameters<typeof inboxErrorMessage>[0] },
    generation: number,
  ): void {
    if (!this.#current(generation)) return;
    if (result.status === 401) {
      this.#invalidateSession();
      return;
    }
    this.#applyInboxError(result.error);
  }

  async load(options: { silent?: boolean } = {}): Promise<void> {
    const generation = ++this.#generation;
    const settled = this.#settledWrites;
    const filter = this.#state.filter;
    const category = this.#state.category;
    this.#set(
      options.silent === true ? { refreshing: true, error: null } : { loading: true, error: null },
    );
    const list = await this.#api.list(this.#worldId, {
      limit: PAGE_SIZE,
      ...(category === null ? {} : { category }),
      unreadOnly: filter === 'unread',
    });
    if (!this.#current(generation)) return;
    if (!list.ok) {
      this.#fail(list, generation);
      return;
    }
    const unread = await this.#api.unreadCount(this.#worldId);
    if (!this.#current(generation)) return;
    this.#needsRefresh = !unread.ok || this.#pendingWrites > 0 || settled !== this.#settledWrites;
    const items = list.data.items;
    const maxSequence = Math.max(0, ...items.map((item) => item.sequence));
    const firstHydration = !this.#state.hydrated;
    this.#lastSequence = Math.max(this.#lastSequence, maxSequence);
    if (!unread.ok) {
      if (unread.status === 401) {
        this.#invalidateSession();
        return;
      }
      this.#set({
        items,
        nextCursor: list.data.nextCursor,
        hasMore: list.data.hasMore,
        loading: false,
        refreshing: false,
        error: inboxErrorMessage(unread.error),
        offline: unread.error === 'transport',
        hydrated: true,
        ...(firstHydration ? { popupFloorSequence: maxSequence } : {}),
      });
      return;
    }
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
      hydrated: true,
      ...(firstHydration ? { popupFloorSequence: maxSequence } : {}),
    });
  }

  async loadMore(): Promise<void> {
    if (this.#state.nextCursor === null || this.#state.loadingMore) return;
    const generation = this.#generation;
    const cursor = this.#state.nextCursor;
    const filter = this.#state.filter;
    const category = this.#state.category;
    this.#set({ loadingMore: true });
    const page = await this.#api.list(this.#worldId, {
      limit: PAGE_SIZE,
      cursor,
      ...(category === null ? {} : { category }),
      unreadOnly: filter === 'unread',
    });
    if (!this.#current(generation)) return;
    if (!page.ok) {
      this.#fail(page, generation);
      return;
    }
    const seen = new Set(this.#state.items.map((item) => item.notificationId));
    const appended = page.data.items.filter((item) => !seen.has(item.notificationId));
    this.#set({
      items: [...this.#state.items, ...appended],
      nextCursor: page.data.nextCursor,
      hasMore: page.data.hasMore,
      loadingMore: false,
    });
  }

  /** Sincroniza solo lo nuevo. Si aún no hay hidratación, recarga la primera página. */
  async syncNew(): Promise<void> {
    if (this.#needsRefresh || !this.#state.hydrated || this.#lastSequence === 0) {
      await this.load({ silent: true });
      return;
    }
    const generation = this.#generation;
    const filter = this.#state.filter;
    const category = this.#state.category;
    this.#set({ refreshing: true });
    const sync = await this.#api.sync(this.#worldId, {
      since: String(this.#lastSequence),
      limit: PAGE_SIZE,
      ...(category === null ? {} : { category }),
    });
    if (!this.#current(generation)) return;
    if (!sync.ok) {
      this.#fail(sync, generation);
      return;
    }
    const seen = new Set(this.#state.items.map((item) => item.notificationId));
    const fresh = sync.data.items.filter((item) => !seen.has(item.notificationId));
    this.#lastSequence = Math.max(
      this.#lastSequence,
      Number(sync.data.nextSince),
      ...fresh.map((item) => item.sequence),
    );
    this.#set({
      items:
        filter === 'unread' ? [...fresh, ...this.#state.items] : [...fresh, ...this.#state.items],
      unreadCount: sync.data.unreadCount,
      refreshing: false,
      error: null,
      offline: false,
    });
  }

  async setFilter(filter: InboxFilter): Promise<void> {
    if (this.#state.filter === filter) return;
    this.#generation += 1;
    this.#set({
      filter,
      items: [],
      nextCursor: null,
      hasMore: false,
      loading: true,
      error: null,
    });
    await this.load();
  }

  async setCategory(category: InboxCategory | null): Promise<void> {
    if (this.#state.category === category) return;
    this.#generation += 1;
    this.#set({
      category,
      items: [],
      nextCursor: null,
      hasMore: false,
      loading: true,
      error: null,
    });
    await this.load();
  }

  async markRead(notificationId: string): Promise<void> {
    const target = this.#state.items.find((item) => item.notificationId === notificationId);
    if (target === undefined || target.readAt !== null) return;
    const generation = this.#generation;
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
    const result = await this.#optimistic(() => this.#api.markRead(this.#worldId, notificationId));
    if (!this.#current(generation)) return;
    if (!result.ok) {
      this.#fail(result, generation);
      if (result.status !== 401) await this.load({ silent: true });
    }
  }

  async markAllRead(): Promise<void> {
    if (this.#state.unreadCount === 0) return;
    const generation = this.#generation;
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
    const result = await this.#optimistic(() => this.#api.markAllRead(this.#worldId));
    if (!this.#current(generation)) return;
    if (!result.ok) {
      this.#fail(result, generation);
      if (result.status !== 401) await this.load({ silent: true });
    }
  }

  async archive(notificationId: string): Promise<void> {
    const target = this.#state.items.find((item) => item.notificationId === notificationId);
    if (target === undefined) return;
    const generation = this.#generation;
    this.#set({
      items: this.#state.items.filter((item) => item.notificationId !== notificationId),
      unreadCount:
        target.readAt === null ? Math.max(0, this.#state.unreadCount - 1) : this.#state.unreadCount,
    });
    const result = await this.#optimistic(() => this.#api.archive(this.#worldId, notificationId));
    if (!this.#current(generation)) return;
    if (!result.ok) {
      this.#fail(result, generation);
      if (result.status !== 401) await this.load({ silent: true });
    }
  }

  async loadPreferences(): Promise<void> {
    const generation = ++this.#preferencesGeneration;
    this.#set({ preferencesLoading: true, preferencesError: null });
    const result = await this.#api.getPreferences(this.#worldId);
    if (generation !== this.#preferencesGeneration) return;
    if (!result.ok) {
      if (result.status === 401) {
        this.#invalidateSession();
        return;
      }
      this.#set({
        preferencesLoading: false,
        preferencesError: inboxErrorMessage(result.error),
      });
      return;
    }
    this.#set({
      preferences: result.data,
      preferencesLoading: false,
      preferencesError: null,
    });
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
    const generation = this.#preferencesGeneration;
    const result = await this.#api.updatePreferences(this.#worldId, items);
    if (generation !== this.#preferencesGeneration) {
      return { ok: false, error: 'La vista de preferencias cambió' };
    }
    if (!result.ok) {
      if (result.status === 401) {
        this.#invalidateSession();
      } else {
        this.#set({ preferencesError: inboxErrorMessage(result.error) });
      }
      return { ok: false, error: inboxErrorMessage(result.error) };
    }
    this.#set({ preferences: result.data, preferencesError: null });
    return { ok: true };
  }

  cancelPendingReads(): void {
    if (this.#pendingWrites) this.#needsRefresh = true;
    this.#generation++;
    this.#preferencesGeneration++;
    this.#set({ loading: false, loadingMore: false, refreshing: false, preferencesLoading: false });
  }

  dispose(): void {
    this.#generation += 1;
    this.#preferencesGeneration += 1;
    this.#lastSequence = 0;
    this.#listeners.clear();
    this.#state = { ...initialState(), loading: false };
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
