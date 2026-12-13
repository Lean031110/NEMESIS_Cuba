// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { RouterProvider } from '../../app/router';

vi.mock('../../session/SessionProvider', () => ({
  useSession: () => ({
    session: null,
    setSession: vi.fn(),
    refresh: vi.fn(),
    signOut: vi.fn(),
    signingOut: false,
  }),
}));

vi.mock('../../api/publicApi', () => ({
  publicApi: {
    status: vi.fn(async () => ({
      ok: true,
      data: {
        status: 'operational',
        checkedAt: '2026-12-10T00:00:00.000Z',
        note: 'API y base de datos responden.',
        components: [
          { id: 'api', name: 'API HTTP', status: 'operational', detail: null },
          { id: 'db', name: 'Base de datos', status: 'operational', detail: null },
        ],
      },
    })),
    stats: vi.fn(async () => ({
      ok: true,
      data: {
        updatedAt: '2026-12-10T00:00:00.000Z',
        accounts: 12,
        characters: 12,
        active24h: 4,
        active7d: 7,
        onlineNow: 2,
        sessionsActive: 2,
        territoriesRegistered: 184,
        territoriesFirstLevel: 16,
        playableScenes: 1,
        inDevelopmentScenes: 0,
        catalogVersion: '1.0.0',
        threads: 3,
        replies: 9,
        presenceRule: 'Presencia: actividad en los últimos 5 minutos.',
      },
    })),
    debates: vi.fn(async () => ({
      ok: true,
      data: {
        items: [
          {
            slug: 'debate-uno',
            title: 'Debate de prueba',
            excerpt: 'Resumen del debate',
            category: 'general',
            author: 'Lean',
            replyCount: 2,
            reactionCount: 1,
            pinned: false,
            createdAt: '2026-12-10T00:00:00.000Z',
            lastActivityAt: '2026-12-10T00:00:00.000Z',
          },
        ],
        page: 1,
        pageSize: 3,
        total: 1,
        hasMore: false,
      },
    })),
    editorial: vi.fn(async () => ({
      ok: true,
      data: { items: [], page: 1, pageSize: 2, hasMore: false },
    })),
  },
  portalErrorMessage: () => 'error de portal',
}));

import { HomePage } from './HomePage';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('portada', () => {
  it('presenta la identidad y el estado del prototipo', () => {
    window.history.replaceState({}, '', '/');
    render(
      <RouterProvider>
        <HomePage />
      </RouterProvider>,
    );
    expect(screen.getByText('Tu vida. Tu barrio. Tu historia.')).toBeTruthy();
    expect(screen.getByText('Prototipo jugable')).toBeTruthy();
    expect(screen.getByText(/Ilustración conceptual/)).toBeTruthy();
    expect(screen.getByText('Crear personaje')).toBeTruthy();
  });

  it('muestra estadísticas y estado reales del servidor', async () => {
    window.history.replaceState({}, '', '/');
    render(
      <RouterProvider>
        <HomePage />
      </RouterProvider>,
    );
    expect((await screen.findAllByText('12')).length).toBeGreaterThan(0);
    expect(await screen.findByText('184')).toBeTruthy();
    expect(await screen.findByText('API HTTP')).toBeTruthy();
    expect(await screen.findByText('Debate de prueba')).toBeTruthy();
  });

  it('incluye los enlaces a las secciones principales', () => {
    window.history.replaceState({}, '', '/');
    render(
      <RouterProvider>
        <HomePage />
      </RouterProvider>,
    );
    const hrefs = Array.from(document.querySelectorAll('a')).map((anchor) =>
      anchor.getAttribute('href'),
    );
    for (const path of [
      '/el-juego',
      '/mundo',
      '/novedades',
      '/noticias',
      '/anuncios',
      '/eventos',
      '/comunidad',
      '/ayuda',
      '/estado',
      '/registro',
      '/entrar',
    ]) {
      expect(hrefs).toContain(path);
    }
  });
});
