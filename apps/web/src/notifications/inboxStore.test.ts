import { describe, expect, it, vi } from 'vitest';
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

  async list(): Promise<InboxResult<InboxPage>> {
    this.calls.push('list');
    return { ok: true, data: { items: this.items, nextCursor: null, hasMore: false } };
  }
  async sync(): Promise<InboxResult<InboxSyncPage>> {
    this.calls.push('sync');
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

  it('notifica la sesión revocada y no deja la bandeja cargando', async () => {
    const api = new FakeApi();
    api.list = async () => ({ ok: false, status: 401, error: 'unauthenticated' });
    const onUnauthorized = vi.fn();
    const store = new NotificationInboxStore({ worldId: 'world', api, onUnauthorized });
    await store.load();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().loading).toBe(false);
    expect(store.getSnapshot().error).toContain('sesión caducó');
  });

  it('ignora la respuesta vieja de una recarga lanzada después', async () => {
    const api = new FakeApi();
    let releaseFirst: (value: InboxResult<InboxPage>) => void = () => {};
    const firstPage = new Promise<InboxResult<InboxPage>>((resolve) => {
      releaseFirst = resolve;
    });
    let calls = 0;
    api.list = async () => {
      calls += 1;
      if (calls === 1) return firstPage;
      return {
        ok: true,
        data: {
          items: [notification({ notificationId: 'nueva', sequence: 2, title: 'Nueva' })],
          nextCursor: null,
          hasMore: false,
        },
      };
    };
    const store = new NotificationInboxStore({ worldId: 'world', api });
    const stale = store.load();
    const fresh = store.load();
    await fresh;
    releaseFirst({
      ok: true,
      data: { items: [notification({ title: 'Vieja' })], nextCursor: null, hasMore: false },
    });
    await stale;
    expect(store.getSnapshot().items[0]?.title).toBe('Nueva');
  });

  it('ignora una respuesta vieja de preferencias y conserva la última guardada', async () => {
    const api = new FakeApi();
    let releaseFirst: (value: InboxResult<readonly InboxPreference[]>) => void = () => {};
    const firstPreferences = new Promise<InboxResult<readonly InboxPreference[]>>((resolve) => {
      releaseFirst = resolve;
    });
    let calls = 0;
    api.getPreferences = async () => {
      calls += 1;
      if (calls === 1) return firstPreferences;
      return { ok: true, data: [{ ...api.preferences[0]!, popup: false }] };
    };
    const store = new NotificationInboxStore({ worldId: 'world', api });
    const stale = store.loadPreferences();
    const fresh = store.loadPreferences();
    await fresh;
    releaseFirst({ ok: true, data: api.preferences });
    await stale;
    expect(store.getSnapshot().preferences[0]?.popup).toBe(false);
  });

  it('expone el error de transporte como modo sin conexión', async () => {
    const api = new FakeApi();
    api.list = async () => ({ ok: false, status: 0, error: 'transport' });
    const store = new NotificationInboxStore({ worldId: 'world', api });
    await store.load();
    expect(store.getSnapshot().offline).toBe(true);
    expect(store.getSnapshot().error).toContain('Sin conexión');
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
