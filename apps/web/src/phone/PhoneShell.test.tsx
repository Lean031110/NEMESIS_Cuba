// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationProvider } from '../notifications/NotificationCenter';
import App from '../App';
import { PhoneShell } from './PhoneShell';

vi.mock('../session/presenceClient', () => ({ startPresence: () => ({ stop() {} }) }));

const notification = {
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
  popup: false,
  createdAt: '2026-12-08T12:00:00.000Z',
  readAt: null,
  archivedAt: null,
  expiresAt: '2026-12-09T12:00:00.000Z',
};

const session = {
  account: {
    accountId: 'account-1',
    username: 'jugador',
    email: 'jugador@example.invalid',
    emailVerified: true,
  },
  character: { characterId: 'character-1', name: 'Jugador', worldId: 'world' },
  expiresAt: '2026-12-09T12:00:00.000Z',
};

const preferences = [
  { topic: 'social', enabled: true, popup: true, mode: 'all', mutedUntil: null, mandatory: false },
  { topic: 'official', enabled: true, popup: true, mode: 'all', mutedUntil: null, mandatory: true },
];

function installFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      let body: unknown = {};
      if (url.includes('/economy/me')) {
        body = {
          worldId: 'world',
          characterId: 'character-1',
          balances: { CUP: 0, NEM: 0, 'CUP-R': 0 },
        };
      } else if (url.includes('/players/me/social-summary')) {
        body = {
          characterId: 'character-1',
          friendCount: 0,
          pendingIncoming: 0,
          pendingOutgoing: 0,
          visitsReceived30d: 0,
          distinctVisitors30d: 0,
          blockedCount: 0,
        };
      } else if (url.includes('/chat/conversations')) {
        body = { items: [] };
      } else if (url.endsWith('/clock')) {
        body = { worldId: 'world', worldTimeMs: Date.now() };
      } else if (url.endsWith('/life')) {
        body = {
          worldId: 'world',
          characterId: 'character-1',
          energy: 100,
          hunger: 100,
          mood: 'neutral',
          siesta: null,
          timeOffsetMs: 0,
          siestaWorldStartMs: null,
          version: 1,
          updatedAtMs: Date.now(),
          worldTimeMs: Date.now(),
        };
      } else if (url.includes('/notifications/unread-count'))
        body = { count: 1, byCategory: { social: 1 } };
      else if (url.includes('/notifications/preferences')) body = { items: preferences };
      else if (url.includes('/notifications/read-all')) body = { updated: 1, unreadCount: 0 };
      else if (url.includes('/notifications/sync')) {
        body = {
          items: [],
          nextSince: '1',
          hasMore: false,
          unreadCount: 1,
          serverTime: '2026-12-08T12:00:00.000Z',
        };
      } else if (url.includes('/notifications')) {
        body = { items: [notification], nextCursor: null, hasMore: false };
      }
      const method = init?.method ?? 'GET';
      return {
        ok: true,
        status: 200,
        json: async () => (method === 'POST' && url.includes('/read/') ? notification : body),
      } as Response;
    }),
  );
}

describe('PhoneShell', () => {
  beforeEach(() => {
    installFetch();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('conserva el cursor de avisos tras renovar la señal de la misma sesión', async () => {
    const logout = vi.fn();
    const phone = (signal: AbortSignal) => (
      <NotificationProvider>
        <PhoneShell session={session} onSignOut={logout} sessionSignal={signal} />
      </NotificationProvider>
    );
    const previous = new AbortController();
    const view = render(phone(previous.signal));
    await screen.findByTestId('notification-badge');
    previous.abort();
    const next = new AbortController();
    view.rerender(phone(next.signal));
    await waitFor(() =>
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some(
            ([input, init]) =>
              String(input).includes('/notifications/sync?since=' + notification.sequence) &&
              init?.signal === next.signal,
          ),
      ).toBe(true),
    );
  });

  it('una respuesta 401 de una sesión sustituida no cierra la siguiente del mismo personaje', async () => {
    const original = fetch;
    const pending: Array<(r: Response) => void> = [];
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes('/players/me/social-summary')
        ? new Promise<Response>((resolve) => pending.push(resolve))
        : original(input, init),
    );
    const logout = vi.fn();
    const phone = (current: typeof session) => (
      <NotificationProvider>
        <PhoneShell session={current} onSignOut={logout} />
      </NotificationProvider>
    );
    const view = render(phone(session));
    await waitFor(() => expect(pending).toHaveLength(1));
    view.rerender(phone({ ...session, expiresAt: '2026-12-10T00:00:00Z' }));
    await waitFor(() => expect(pending).toHaveLength(2));
    const unauthorized = () =>
      new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
    await act(async () => pending[0]!(unauthorized()));
    expect(logout).not.toHaveBeenCalled();
    await act(async () => pending[1]!(unauthorized()));
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it('detiene vida y contador de avisos antes de revocar la cookie y los reanuda tras un 403', async () => {
    const original = fetch;
    const held = new Map<string, AbortSignal | null | undefined>();
    const cancelledAtLogout: string[] = [];
    const recovered = new Set<string>();
    let closing = false;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/session'))
        return Promise.resolve(
          Response.json({
            ...session,
            character: { ...session.character, originTerritoryId: 'habana' },
          }),
        );
      const path = ['/players/me/life', '/notifications/unread-count'].find((suffix) =>
        url.endsWith(suffix),
      );
      if (path && !closing) {
        held.set(path, init?.signal);
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('abort')), { once: true });
        });
      }
      if (url.endsWith('/auth/logout')) {
        closing = true;
        for (const [key, signal] of held) if (signal?.aborted) cancelledAtLogout.push(key);
        return Promise.resolve(Response.json({ error: 'invalid_csrf' }, { status: 403 }));
      }
      if (path && closing && init?.signal && !init.signal.aborted) recovered.add(path);
      return original(input, init);
    });
    window.history.replaceState({}, '', '/juego');
    try {
      render(<App />);
      await waitFor(() => expect(held.size).toBe(2));
      fireEvent.click(screen.getByTestId('logout-button'));
      await screen.findByRole('alert');
      expect(cancelledAtLogout.sort()).toEqual(['/notifications/unread-count', '/players/me/life']);
      await waitFor(() => expect(recovered.size).toBe(2));
      await waitFor(() => expect(screen.getByTestId('notification-badge').textContent).toBe('1'));
    } finally {
      window.history.replaceState({}, '', '/');
    }
  });

  it.each(['manual', 'automático'])(
    'si falla el cierre conserva el teléfono y admite el reintento %s',
    async (mode) => {
      const original = fetch;
      let expired = false;
      const monotonic = vi.spyOn(performance, 'now').mockReturnValue(1000);
      const logout = vi
        .fn()
        .mockImplementationOnce(() => {
          monotonic.mockReturnValue(3100);
          return new Response('{}', { status: 403 });
        })
        .mockImplementationOnce(() => new Response(null, { status: 204 }));
      const summary = vi.fn(() => new Response('{}', { status: 401 }));
      vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/auth/session'))
          return Promise.resolve(
            Response.json({
              ...session,
              character: { ...session.character, originTerritoryId: 'habana' },
            }),
          );
        if (expired && url.endsWith('/players/me/inventory'))
          return Promise.resolve(new Response('{}', { status: 401 }));
        if (url.endsWith('/auth/logout')) return Promise.resolve(logout());
        if (url.includes('/players/me/social-summary')) return Promise.resolve(summary());
        return original(input, init);
      });
      window.history.replaceState({}, '', '/juego');
      try {
        render(<App />);
        await screen.findByRole('alert');
        expect(summary).toHaveBeenCalledTimes(1);
        expect(logout).toHaveBeenCalledTimes(1);
        if (mode === 'manual') fireEvent.click(screen.getByTestId('logout-button'));
        else {
          expired = true;
          monotonic.mockReturnValue(performance.now() + 15000);
          fireEvent.click(screen.getByTestId('quick-inventory'));
        }
        await waitFor(() => expect(window.location.pathname).toBe('/entrar'));
        expect(screen.queryByTestId('logout-button')).toBeNull();
        expect(logout).toHaveBeenCalledTimes(2);
      } finally {
        monotonic.mockRestore();
        window.history.replaceState({}, '', '/');
      }
    },
  );

  it('muestra el badge de no leídas y abre la bandeja persistente', async () => {
    render(
      <NotificationProvider>
        <PhoneShell session={session} onSignOut={() => undefined} />
      </NotificationProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('notification-badge').textContent).toBe('1'));
    fireEvent.click(screen.getByTestId('phone-bell'));
    expect(await screen.findByText('Nueva solicitud')).toBeTruthy();
    expect(screen.getByText('Alguien quiere ser tu amigo')).toBeTruthy();
  });

  it('marca todas como leídas y elimina el badge', async () => {
    render(
      <NotificationProvider>
        <PhoneShell session={session} onSignOut={() => undefined} />
      </NotificationProvider>,
    );
    await waitFor(() => screen.getByTestId('notification-badge'));
    fireEvent.click(screen.getByTestId('phone-bell'));
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar todas como leídas' }));
    await waitFor(() => expect(screen.queryByTestId('notification-badge')).toBeNull());
  });

  it('abre el detalle y enlaza con el origen', async () => {
    render(
      <NotificationProvider>
        <PhoneShell session={session} onSignOut={() => undefined} />
      </NotificationProvider>,
    );
    await waitFor(() => screen.getByTestId('notification-badge'));
    fireEvent.click(screen.getByTestId('phone-bell'));
    fireEvent.click(await screen.findByRole('button', { name: /No leída: Nueva solicitud/ }));
    const open = await screen.findByRole('button', { name: 'Abrir elemento de origen' });
    fireEvent.click(open);
    expect(await screen.findByTestId('social-tab-solicitudes')).toBeTruthy();
  });

  it('las preferencias obligatorias no se pueden desactivar', async () => {
    render(
      <NotificationProvider>
        <PhoneShell session={session} onSignOut={() => undefined} />
      </NotificationProvider>,
    );
    await waitFor(() => screen.getByTestId('notification-badge'));
    fireEvent.click(screen.getByTestId('phone-bell'));
    fireEvent.click(await screen.findByRole('button', { name: 'Preferencias' }));
    const mandatory = await screen.findByText('Obligatorio');
    expect(mandatory).toBeTruthy();
    const officialSection = mandatory.closest('section');
    expect(officialSection).not.toBeNull();
    const checkbox = officialSection?.querySelector('input[type="checkbox"]');
    expect(checkbox).toHaveProperty('disabled', true);
  });
});
