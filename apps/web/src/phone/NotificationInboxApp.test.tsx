// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationProvider } from '../notifications/NotificationCenter';
import { NotificationInboxApp } from './NotificationInboxApp';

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
  origin: { type: 'social_request', id: 'origin-1' },
  actionUrl: '/phone/social?tab=requests',
  popup: false,
  createdAt: '2026-12-08T12:00:00.000Z',
  readAt: null,
  archivedAt: null,
  expiresAt: '2026-12-09T12:00:00.000Z',
};

const preferences = [
  { topic: 'social', enabled: true, popup: true, mode: 'all', mutedUntil: null, mandatory: false },
  { topic: 'official', enabled: true, popup: true, mode: 'all', mutedUntil: null, mandatory: true },
];

function installFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      let body: unknown = {};
      if (url.includes('/notifications/unread-count'))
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
      return {
        ok: true,
        status: 200,
        json: async () => body,
      } as Response;
    }),
  );
}

function renderApp(onUnread = vi.fn(), onOpenAction = vi.fn()) {
  render(
    <NotificationProvider>
      <NotificationInboxApp worldId="world" onUnread={onUnread} onOpenAction={onOpenAction} />
    </NotificationProvider>,
  );
  return { onUnread, onOpenAction };
}

describe('NotificationInboxApp', () => {
  beforeEach(() => {
    installFetch();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('muestra la bandeja persistente y publica el contador al teléfono', async () => {
    const { onUnread } = renderApp();
    expect(await screen.findByText('Nueva solicitud')).toBeTruthy();
    expect(screen.getByText('Alguien quiere ser tu amigo')).toBeTruthy();
    await waitFor(() => expect(onUnread).toHaveBeenCalledWith(1));
  });

  it('marca todas como leídas y actualiza el contador', async () => {
    const { onUnread } = renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Marcar todas como leídas' }));
    await waitFor(() => expect(onUnread).toHaveBeenLastCalledWith(0));
  });

  it('abre el detalle y entrega el origen a la navegación del teléfono', async () => {
    const { onOpenAction } = renderApp();
    fireEvent.click(await screen.findByRole('button', { name: /No leída: Nueva solicitud/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir elemento de origen' }));
    expect(onOpenAction).toHaveBeenCalledWith('/phone/social?tab=requests');
  });

  it('las preferencias obligatorias no se pueden desactivar', async () => {
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Preferencias' }));
    const mandatory = await screen.findByText('Obligatorio');
    expect(mandatory).toBeTruthy();
    const officialSection = mandatory.closest('section');
    expect(officialSection).not.toBeNull();
    const checkbox = officialSection?.querySelector('input[type="checkbox"]');
    expect(checkbox).toHaveProperty('disabled', true);
  });
});
