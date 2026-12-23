// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectivityTestProvider } from '../connectivity/testing';
import { NotificationProvider } from '../notifications/NotificationCenter';
import { PhoneShell } from './PhoneShell';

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

  it('muestra el badge de no leídas y abre la bandeja persistente', async () => {
    render(
      <ConnectivityTestProvider>
        <NotificationProvider>
          <PhoneShell session={session} onSignOut={() => undefined} />
        </NotificationProvider>
      </ConnectivityTestProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('notification-badge').textContent).toBe('1'));
    fireEvent.click(screen.getByTestId('phone-bell'));
    expect(await screen.findByText('Nueva solicitud')).toBeTruthy();
    expect(screen.getByText('Alguien quiere ser tu amigo')).toBeTruthy();
  });

  it('marca todas como leídas y elimina el badge', async () => {
    render(
      <ConnectivityTestProvider>
        <NotificationProvider>
          <PhoneShell session={session} onSignOut={() => undefined} />
        </NotificationProvider>
      </ConnectivityTestProvider>,
    );
    await waitFor(() => screen.getByTestId('notification-badge'));
    fireEvent.click(screen.getByTestId('phone-bell'));
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar todas como leídas' }));
    await waitFor(() => expect(screen.queryByTestId('notification-badge')).toBeNull());
  });

  it('abre el detalle y enlaza con el origen', async () => {
    render(
      <ConnectivityTestProvider>
        <NotificationProvider>
          <PhoneShell session={session} onSignOut={() => undefined} />
        </NotificationProvider>
      </ConnectivityTestProvider>,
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
      <ConnectivityTestProvider>
        <NotificationProvider>
          <PhoneShell session={session} onSignOut={() => undefined} />
        </NotificationProvider>
      </ConnectivityTestProvider>,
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
