import { describe, expect, it, vi } from 'vitest';
import type { ApiClient, ApiRequestOptions, ApiResult } from './client';
import { HttpPublicApi, portalErrorMessage } from './publicApi';
import { ResponseShapeError } from './validation';

/** Cliente falso que ejecuta el parser como lo hace el cliente real. */
function fakeClient(body: unknown): ApiClient {
  return {
    async request<T>(path: string, options: ApiRequestOptions = {}): Promise<ApiResult<T>> {
      try {
        const data = options.parse === undefined ? body : options.parse(body);
        return { ok: true, data: data as T };
      } catch (error) {
        if (error instanceof ResponseShapeError) {
          return { ok: false, status: 200, error: 'invalid_response' };
        }
        throw error;
      }
    },
  } as unknown as ApiClient;
}

const STATUS = {
  status: 'operational',
  checkedAt: '2026-12-10T00:00:00.000Z',
  note: 'todo bien',
  components: [{ id: 'api', name: 'API', status: 'operational', detail: null }],
};

const STATS = {
  updatedAt: '2026-12-10T00:00:00.000Z',
  accounts: { registered: 3 },
  characters: { total: 3 },
  players: { active24h: 1, active7d: 2, onlineNow: 1 },
  sessions: { active: 1 },
  territories: {
    registered: 184,
    firstLevel: 16,
    playableScenes: 1,
    inDevelopmentScenes: 0,
    catalogVersion: '1.0.0',
  },
  community: { threads: 2, replies: 5 },
  presenceRule: 'regla',
};

describe('publicApi — lectura del portal', () => {
  it('valida el estado del servicio', async () => {
    const api = new HttpPublicApi(fakeClient(STATUS));
    const result = await api.status();
    expect(result.ok && result.data.status).toBe('operational');
    expect(result.ok && result.data.components[0]?.name).toBe('API');
  });

  it('rechaza estados desconocidos en lugar de inventarlos', async () => {
    const api = new HttpPublicApi(fakeClient({ ...STATUS, status: 'perfecto' }));
    const result = await api.status();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('invalid_response');
  });

  it('aplana las estadísticas agregadas', async () => {
    const api = new HttpPublicApi(fakeClient(STATS));
    const result = await api.stats();
    expect(result.ok && result.data).toMatchObject({
      accounts: 3,
      active24h: 1,
      territoriesRegistered: 184,
      threads: 2,
    });
  });

  it('valida una entrada editorial y su HTML', async () => {
    const api = new HttpPublicApi(
      fakeClient({
        entry: {
          id: 'e1',
          kind: 'news',
          slug: 'una-noticia',
          title: 'Una noticia',
          summary: 'Resumen',
          bodyMarkdown: '**Hola**',
          bodyHtml: '<strong>Hola</strong>',
          category: 'anuncio',
          tags: ['portal'],
          coverImageUrl: null,
          author: 'Equipo',
          status: 'published',
          publishedAt: '2026-12-10T00:00:00.000Z',
          metadata: { readingMinutes: 3 },
          version: 1,
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z',
        },
      }),
    );
    const result = await api.editorialEntry('news', 'una-noticia');
    expect(result.ok && result.data.bodyHtml).toBe('<strong>Hola</strong>');
    expect(result.ok && result.data.tags).toEqual(['portal']);
  });

  it('valida la página de debates', async () => {
    const api = new HttpPublicApi(
      fakeClient({
        items: [
          {
            slug: 'uno',
            title: 'Un debate',
            excerpt: 'resumen',
            category: 'general',
            author: 'Lean',
            replyCount: 1,
            reactionCount: 2,
            pinned: false,
            createdAt: '2026-12-10T00:00:00.000Z',
            lastActivityAt: '2026-12-10T00:00:00.000Z',
          },
        ],
        page: 1,
        pageSize: 10,
        total: 1,
        hasMore: false,
      }),
    );
    const result = await api.debates({ page: 1 });
    expect(result.ok && result.data.items[0]?.slug).toBe('uno');
  });

  it('envía el cuerpo y el método correctos al crear un debate', async () => {
    const request = vi.fn(async () => ({ ok: true as const, data: { slug: 'nuevo' } }));
    const api = new HttpPublicApi({ request } as unknown as ApiClient);
    const result = await api.createDebate({ category: 'general', title: 'Título', body: 'Cuerpo' });
    expect(result.ok && result.data.slug).toBe('nuevo');
    expect(request).toHaveBeenCalledWith(
      '/public/debates',
      expect.objectContaining({
        method: 'POST',
        body: { category: 'general', title: 'Título', body: 'Cuerpo' },
      }),
    );
  });

  it('acepta la respuesta real de creación de sugerencia', async () => {
    const api = new HttpPublicApi(
      fakeClient({
        suggestion: {
          suggestionId: '22222222-2222-4222-8222-222222222222',
          category: 'mundo',
          title: 'Una sugerencia',
          body: 'Cuerpo de la sugerencia con suficiente longitud.',
          status: 'review',
          voteCount: 0,
          createdAt: '2026-12-10T00:00:00.000Z',
          author: null,
          viewerHasVoted: false,
          own: true,
        },
      }),
    );
    const result = await api.createSuggestion({
      category: 'mundo',
      title: 'Una sugerencia',
      body: 'Cuerpo de la sugerencia con suficiente longitud.',
      consentPublic: false,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.suggestionId).toBe('22222222-2222-4222-8222-222222222222');
      expect(result.data.own).toBe(true);
    }
  });

  it('traduce errores del portal a mensajes accionables', () => {
    expect(portalErrorMessage({ ok: false, status: 429, error: 'rate_limited' })).toContain(
      'demasiado',
    );
    expect(portalErrorMessage({ ok: false, status: 0, error: 'timeout' })).toContain('tardó');
    expect(portalErrorMessage({ ok: false, status: 0, error: 'transport' })).toContain('conexión');
    expect(portalErrorMessage({ ok: false, status: 404, error: 'debate_not_found' })).toContain(
      'no existe',
    );
    expect(portalErrorMessage({ ok: false, status: 500, error: 'boom' })).toContain('boom');
  });
});
