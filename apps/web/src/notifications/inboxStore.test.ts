import { describe, expect, it } from 'vitest';
import { NotificationInboxStore, relativeAge, remainingTime } from './inboxStore';
import type {
  InboxApi,
  InboxNotification,
  InboxPage,
  InboxPreference,
  InboxResult,
  InboxSyncPage,
  UnreadCount,
} from './notificationApi';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function notification(overrides: Partial<InboxNotification> = {}): InboxNotification {
  return {
    notificationId: '11111111-1111-4111-8111-111111111111',
    sequence: 1,
    worldId: 'world',
    category: 'social',
    topic: 'social',
    kind: 'friend_request_received',
    priority: 'normal',
    title: 'Nueva solicitud',
    body: 'Alguien quiere ser tu amigo',
    payload: {},
    origin: { type: 'friend_request', id: 'origin-1' },
    actionUrl: '/phone/social?tab=requests',
    popup: true,
    createdAt: '2026-12-08T12:00:00.000Z',
    readAt: null,
    archivedAt: null,
    expiresAt: '2026-12-09T12:00:00.000Z',
    ...overrides,
  };
}

class FakeApi implements InboxApi {
  items: InboxNotification[] = [notification()];
  listImpl:
    | ((
        worldId: string,
        options?: Parameters<InboxApi['list']>[1],
      ) => Promise<InboxResult<InboxPage>>)
    | undefined;
  syncImpl:
    | ((
        worldId: string,
        options?: Parameters<InboxApi['sync']>[1],
      ) => Promise<InboxResult<InboxSyncPage>>)
    | undefined;
  preferencesImpl: (() => Promise<InboxResult<readonly InboxPreference[]>>) | undefined;
  listOptions: (Parameters<InboxApi['list']>[1] | undefined)[] = [];
  unread: UnreadCount = { count: 1, byCategory: { social: 1 } };
  preferences: InboxPreference[] = [
    {
      topic: 'social',
      enabled: true,
      popup: true,
      mode: 'all',
      mutedUntil: null,
      mandatory: false,
    },
    {
      topic: 'official',
      enabled: true,
      popup: true,
      mode: 'all',
      mutedUntil: null,
      mandatory: true,
    },
  ];
  calls: string[] = [];

  async list(
    _worldId: string,
    options?: Parameters<InboxApi['list']>[1],
  ): Promise<InboxResult<InboxPage>> {
    this.calls.push('list');
    this.listOptions.push(options);
    if (this.listImpl !== undefined) return this.listImpl(_worldId, options);
    return { ok: true, data: { items: this.items, nextCursor: null, hasMore: false } };
  }
  async sync(
    _worldId: string,
    options?: Parameters<InboxApi['sync']>[1],
  ): Promise<InboxResult<InboxSyncPage>> {
    this.calls.push('sync');
    if (this.syncImpl !== undefined) return this.syncImpl(_worldId, options);
    return {
      ok: true,
      data: {
        items: [],
        nextSince: '1',
        hasMore: false,
        unreadCount: this.unread.count,
        serverTime: '2026-12-08T12:00:00.000Z',
      },
    };
  }
  async unreadCount(): Promise<InboxResult<UnreadCount>> {
    this.calls.push('unread');
    return { ok: true, data: this.unread };
  }
  async markRead(): Promise<InboxResult<InboxNotification>> {
    this.calls.push('markRead');
    return { ok: true, data: notification({ readAt: '2026-12-08T12:01:00.000Z' }) };
  }
  async markManyRead(): Promise<InboxResult<{ updated: number; unreadCount: number }>> {
    return { ok: true, data: { updated: 0, unreadCount: 0 } };
  }
  async markAllRead(): Promise<InboxResult<{ updated: number; unreadCount: number }>> {
    this.calls.push('markAll');
    return { ok: true, data: { updated: 1, unreadCount: 0 } };
  }
  async archive(): Promise<InboxResult<InboxNotification>> {
    this.calls.push('archive');
    return { ok: true, data: notification({ archivedAt: '2026-12-08T12:01:00.000Z' }) };
  }
  async getPreferences(): Promise<InboxResult<readonly InboxPreference[]>> {
    if (this.preferencesImpl !== undefined) return this.preferencesImpl();
    return { ok: true, data: this.preferences };
  }
  async updatePreferences(): Promise<InboxResult<readonly InboxPreference[]>> {
    return { ok: true, data: this.preferences };
  }
}

describe('NotificationInboxStore', () => {
  it('carga la primera página y el contador', async () => {
    const api = new FakeApi();
    const store = new NotificationInboxStore({ worldId: 'world', api });
    await store.load();
    expect(store.getSnapshot().items).toHaveLength(1);
    expect(store.getSnapshot().unreadCount).toBe(1);
    expect(store.getSnapshot().loading).toBe(false);
  });

  it('reconcilia el archivo interrumpido al recuperar una sesión sin perder el cursor', async () => {
    const api = new FakeApi();
    const store = new NotificationInboxStore({ worldId: 'world', api });
    await store.load();
    let finish!: () => void;
    api.archive = () =>
      new Promise((resolve) => {
        finish = () => resolve({ ok: false, status: 0, error: 'transport' });
      });
    const pending = store.archive(notification().notificationId);
    expect(store.getSnapshot().items).toHaveLength(0);
    store.cancelPendingReads();
    finish();
    await pending;
    store.renewSession();
    await store.syncNew();
    expect(store.getSnapshot().items).toHaveLength(1);
    expect(store.getSnapshot().unreadCount).toBe(1);
    expect(store.getSnapshot().popupFloorSequence).toBe(notification().sequence);
  });
  it('reconcilia otra vez si el archivo se confirma después de recargar', async () => {
    const api = new FakeApi();
    const store = new NotificationInboxStore({ worldId: 'world', api });
    await store.load();
    let done!: () => void;
    api.archive = () =>
      new Promise((resolve) => {
        done = () => {
          api.items = [];
          api.unread = { count: 0, byCategory: {} };
          resolve({ ok: true, data: notification({ archivedAt: '2026-12-08T12:01:00.000Z' }) });
        };
      });
    const pending = store.archive(notification().notificationId);
    store.cancelPendingReads();
    store.renewSession();
    await store.syncNew();
    expect(store.getSnapshot().items).toHaveLength(1);
    done();
    await pending;
    await store.syncNew();
    expect(store.getSnapshot().items).toHaveLength(0);
    expect(store.getSnapshot().unreadCount).toBe(0);
  });
  it('marca como leída de forma optimista y actualiza el contador', async () => {
    const api = new FakeApi();
    const store = new NotificationInboxStore({ worldId: 'world', api });
    await store.load();
    await store.markRead(notification().notificationId);
    expect(store.getSnapshot().items[0]?.readAt).not.toBeNull();
    expect(store.getSnapshot().unreadCount).toBe(0);
    expect(api.calls).toContain('markRead');
  });

  it('en filtro no leídas elimina la fila al leerla', async () => {
    const api = new FakeApi();
    const store = new NotificationInboxStore({ worldId: 'world', api });
    await store.load();
    await store.setFilter('unread');
    api.items = [notification()];
    await store.load();
    await store.markRead(notification().notificationId);
    expect(store.getSnapshot().items).toHaveLength(0);
  });

  it('marcar todas y archivar actualizan la caché', async () => {
    const api = new FakeApi();
    const store = new NotificationInboxStore({ worldId: 'world', api });
    await store.load();
    await store.markAllRead();
    expect(store.getSnapshot().unreadCount).toBe(0);
    await store.archive(notification().notificationId);
    expect(store.getSnapshot().items).toHaveLength(0);
  });

  it('expone el error de transporte como modo sin conexión', async () => {
    const api = new FakeApi();
    api.list = async () => ({ ok: false, status: 0, error: 'transport' });
    const store = new NotificationInboxStore({ worldId: 'world', api });
    await store.load();
    expect(store.getSnapshot().offline).toBe(true);
    expect(store.getSnapshot().error).toContain('Sin conexión');
  });

  it('una respuesta social antigua no contamina el filtro economía', async () => {
    const api = new FakeApi();
    const socialPage = deferred<InboxResult<InboxPage>>();
    const socialMore = deferred<InboxResult<InboxPage>>();
    const economyPage = deferred<InboxResult<InboxPage>>();
    api.listImpl = (_worldId, options) => {
      if (options?.category === 'social' && options.cursor === undefined) return socialPage.promise;
      if (options?.category === 'social' && options.cursor !== undefined) return socialMore.promise;
      if (options?.category === 'economy') return economyPage.promise;
      return Promise.resolve({ ok: true, data: { items: [], nextCursor: null, hasMore: false } });
    };
    const store = new NotificationInboxStore({ worldId: 'world', api });
    const socialLoad = store.load();
    socialPage.resolve({
      ok: true,
      data: {
        items: [notification({ category: 'social' })],
        nextCursor: 'cursor-social',
        hasMore: true,
      },
    });
    await socialLoad;
    const more = store.loadMore();
    const switchCategory = store.setCategory('economy');
    economyPage.resolve({
      ok: true,
      data: {
        items: [notification({ category: 'economy', notificationId: 'economy-1' })],
        nextCursor: null,
        hasMore: false,
      },
    });
    socialMore.resolve({
      ok: true,
      data: {
        items: [notification({ category: 'social', notificationId: 'social-old' })],
        nextCursor: null,
        hasMore: false,
      },
    });
    await Promise.all([more, switchCategory]);
    expect(store.getSnapshot().category).toBe('economy');
    expect(store.getSnapshot().items.map((item) => item.category)).toEqual(['economy']);
  });

  it('una sincronización antigua no altera la categoría nueva', async () => {
    const api = new FakeApi();
    const sync = deferred<InboxResult<InboxSyncPage>>();
    api.syncImpl = () => sync.promise;
    const store = new NotificationInboxStore({ worldId: 'world', api });
    await store.load();
    const syncing = store.syncNew();
    const switching = store.setCategory('economy');
    sync.resolve({
      ok: true,
      data: {
        items: [notification({ category: 'social', notificationId: 'late-social' })],
        nextSince: '99',
        hasMore: false,
        unreadCount: 1,
        serverTime: '2026-12-08T12:00:00.000Z',
      },
    });
    await switching;
    await syncing;
    expect(store.getSnapshot().items.some((item) => item.notificationId === 'late-social')).toBe(
      false,
    );
  });

  it('no aplica respuestas después del desmontaje', async () => {
    const api = new FakeApi();
    const page = deferred<InboxResult<InboxPage>>();
    api.listImpl = () => page.promise;
    const store = new NotificationInboxStore({ worldId: 'world', api });
    const loading = store.load();
    store.dispose();
    page.resolve({
      ok: true,
      data: { items: [notification()], nextCursor: null, hasMore: false },
    });
    await loading;
    expect(store.getSnapshot().items).toHaveLength(0);
    expect(store.getSnapshot().hydrated).toBe(false);
  });

  it('el fallo de preferencias no bloquea la hidratación de la bandeja', async () => {
    const api = new FakeApi();
    api.preferencesImpl = async () => ({ ok: false, status: 500, error: 'server' });
    const store = new NotificationInboxStore({ worldId: 'world', api });
    await Promise.all([store.load(), store.loadPreferences()]);
    expect(store.getSnapshot().hydrated).toBe(true);
    expect(store.getSnapshot().items).toHaveLength(1);
    expect(store.getSnapshot().preferencesLoading).toBe(false);
    expect(store.getSnapshot().preferencesError).toContain('servidor');
    expect(store.getSnapshot().error).toBeNull();
  });

  it('una primera carga fallida no convierte el historial en avisos nuevos', async () => {
    const api = new FakeApi();
    let attempt = 0;
    api.listImpl = async () => {
      attempt += 1;
      if (attempt === 1) return { ok: false, status: 500, error: 'server' };
      return {
        ok: true,
        data: {
          items: [notification({ sequence: 7 }), notification({ sequence: 9 })],
          nextCursor: null,
          hasMore: false,
        },
      };
    };
    const store = new NotificationInboxStore({ worldId: 'world', api });
    await store.load();
    expect(store.getSnapshot().hydrated).toBe(false);
    await store.load();
    expect(store.getSnapshot().hydrated).toBe(true);
    expect(store.getSnapshot().popupFloorSequence).toBe(9);
  });

  it.each(['archive', 'markRead', 'markAllRead'] as const)(
    'reconcilia %s interrumpido al renovar sesión',
    async (op) => {
      const api = new FakeApi();
      const store = new NotificationInboxStore({ api, worldId: 'world' });
      await store.load();
      const pending =
        op === 'markAllRead' ? store.markAllRead() : store[op](notification().notificationId);
      store.cancelPendingReads();
      await pending;
      store.renewSession();
      await store.syncNew();
      expect(api.calls.filter((c) => c === 'list')).toHaveLength(2);
      expect(store.getSnapshot().items[0]?.readAt).toBeNull();
    },
  );
  it('un 401 aplazado limpia los datos y permite revocar al siguiente sondeo', async () => {
    const api = new FakeApi();
    let calls = 0;
    const store = new NotificationInboxStore({
      api,
      worldId: 'world',
      onSessionInvalidated: () => ++calls > 1,
    });
    await store.load();
    expect(store.getSnapshot().items.length).toBeGreaterThan(0);
    api.listImpl = async () => ({ ok: false, status: 401, error: 'unauthenticated' });
    await store.load();
    expect(store.getSnapshot().items).toHaveLength(0);
    expect(store.getSnapshot().sessionInvalidated).toBe(false);
    await store.syncNew();
    await store.load();
    expect(calls).toBe(2);
    expect(store.getSnapshot().sessionInvalidated).toBe(true);
  });
  it('401 revoca una sola vez; 403 y 429 no cierran la sesión', async () => {
    const api = new FakeApi();
    let revoked = 0;
    api.listImpl = async () => ({ ok: false, status: 401, error: 'unauthenticated' });
    const store = new NotificationInboxStore({
      worldId: 'world',
      api,
      onSessionInvalidated: () => {
        revoked += 1;
      },
    });
    await store.load();
    await store.load();
    expect(revoked).toBe(1);
    expect(store.getSnapshot().sessionInvalidated).toBe(true);
    store.renewSession();
    await store.load();
    expect(revoked).toBe(2);

    api.listImpl = undefined;
    store.renewSession();
    await store.syncNew();
    expect(store.getSnapshot().sessionInvalidated).toBe(false);
    api.listImpl = async () => ({ ok: false, status: 401, error: 'unauthenticated' });
    await store.load();
    expect(revoked).toBe(3);
    const otherApi = new FakeApi();
    otherApi.listImpl = async () => ({ ok: false, status: 403, error: 'forbidden' });
    let otherRevoked = 0;
    const other = new NotificationInboxStore({
      worldId: 'world',
      api: otherApi,
      onSessionInvalidated: () => {
        otherRevoked += 1;
      },
    });
    await other.load();
    expect(otherRevoked).toBe(0);
    expect(other.getSnapshot().sessionInvalidated).toBe(false);
  });
});

describe('tiempo relativo y vigencia', () => {
  it('calcula antigüedad legible', () => {
    const now = Date.parse('2026-12-08T12:30:00.000Z');
    expect(relativeAge('2026-12-08T12:29:40.000Z', now)).toBe('ahora');
    expect(relativeAge('2026-12-08T12:00:00.000Z', now)).toBe('hace 30 min');
    expect(relativeAge('2026-12-08T09:00:00.000Z', now)).toBe('hace 3 h');
  });

  it('calcula la expiración de 24 h', () => {
    const now = Date.parse('2026-12-08T12:00:00.000Z');
    expect(remainingTime('2026-12-09T12:00:00.000Z', now)).toBe('expira en 24 h');
  });
});
