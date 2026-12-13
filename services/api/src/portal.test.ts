import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { createStaticTokenPrincipalResolver } from './identity.js';
import {
  parseDebateQuery,
  parseNewDebate,
  parseNewReport,
  parseNewSuggestion,
  parseSuggestionQuery,
  slugify,
  type DebateDetail,
  type DebatePage,
  type PublicPortalService,
  type PublicStatsView,
  type PublicStatusView,
  type SuggestionPage,
  type SuggestionView,
} from './portal.js';
import {
  parseOnboardingInput,
  validateDisplayName,
  type OnboardingService,
  type OnboardingView,
} from './onboarding.js';

const WORLD = 'test-zone-01';
const CHARACTER = '11111111-1111-4111-8111-111111111111';

function fakePool(): Pool {
  return {
    async query(text: string) {
      if (text.includes('auth_rate_limit')) {
        return { rows: [{ attempts: 1 }] };
      }
      return { rows: [] };
    },
  } as unknown as Pool;
}

const PRINCIPALS = createStaticTokenPrincipalResolver({
  'player-token': { playerId: CHARACTER, worldIds: [WORLD] },
});

const STATUS: PublicStatusView = {
  status: 'operational',
  checkedAt: '2026-12-10T00:00:00.000Z',
  components: [{ id: 'api', name: 'API HTTP', status: 'operational', detail: null }],
  incidents: [],
  maintenance: [],
  note: 'nota',
};

const STATS: PublicStatsView = {
  updatedAt: '2026-12-10T00:00:00.000Z',
  accounts: { registered: 3 },
  characters: { total: 3 },
  players: { active24h: 1, active7d: 2, onlineNow: 1 },
  sessions: { active: 1 },
  territories: {
    registered: 184,
    firstLevel: 16,
    playableScenes: 0,
    inDevelopmentScenes: 1,
    catalogVersion: '1.0.0',
  },
  community: { threads: 2, replies: 5 },
  presenceRule: 'regla',
};

const DEBATE: DebateDetail = {
  slug: 'mi-debate-1234abcd',
  title: 'Un debate de prueba',
  excerpt: 'Cuerpo del debate',
  body: 'Cuerpo del debate con suficiente longitud.',
  category: 'general',
  author: 'Lean',
  authorAppearance: null,
  replyCount: 0,
  reactionCount: 0,
  pinned: false,
  createdAt: '2026-12-10T00:00:00.000Z',
  lastActivityAt: '2026-12-10T00:00:00.000Z',
  locked: false,
  replies: [],
  viewer: { authenticated: false, reacted: false },
};

const SUGGESTION: SuggestionView = {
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
};

function fakePortal(overrides: Partial<PublicPortalService> = {}): PublicPortalService {
  return {
    status: async () => STATUS,
    stats: async () => STATS,
    listDebates: async (): Promise<DebatePage> => ({
      items: [],
      page: 1,
      pageSize: 10,
      total: 0,
      hasMore: false,
    }),
    getDebate: async () => DEBATE,
    createDebate: async () => ({ slug: DEBATE.slug }),
    addReply: async () => 'ok',
    toggleReaction: async () => ({ reacted: true, reactionCount: 1 }),
    createReport: async () => ({
      trackingCode: 'NC-ABCD1234',
      status: 'open',
      createdAt: '2026-12-10T00:00:00.000Z',
    }),
    listOwnReports: async () => [],
    createSuggestion: async () => SUGGESTION,
    listSuggestions: async (): Promise<SuggestionPage> => ({
      items: [],
      page: 1,
      pageSize: 10,
      total: 0,
      hasMore: false,
    }),
    listOwnSuggestions: async () => [],
    toggleVote: async () => ({ voted: true, voteCount: 1 }),
    setPublicConsent: async () => 'ok',
    moderateDebate: async () => true,
    setReportStatus: async () => true,
    setSuggestionStatus: async () => true,
    ...overrides,
  };
}

function build(portal: PublicPortalService = fakePortal(), onboarding?: OnboardingService) {
  return buildApp({
    pool: fakePool(),
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: [],
    portal: { service: portal, principals: PRINCIPALS },
    ...(onboarding === undefined
      ? {}
      : { onboarding: { service: onboarding, principals: PRINCIPALS } }),
  });
}

describe('validación del portal', () => {
  it('parsea consultas válidas y rechaza valores fuera de rango', () => {
    expect(parseDebateQuery({})).toMatchObject({ sort: 'active', page: 1, pageSize: 10 });
    expect(
      parseDebateQuery({ page: '2', pageSize: '20', sort: 'popular', q: 'casa' }),
    ).toMatchObject({
      page: 2,
      pageSize: 20,
      sort: 'popular',
      q: 'casa',
    });
    expect(parseDebateQuery({ page: '0' })).toBeNull();
    expect(parseDebateQuery({ pageSize: '50' })).toBeNull();
    expect(parseDebateQuery({ sort: 'caos' })).toBeNull();
    expect(parseDebateQuery({ category: 'no-existe' })).toBeNull();
    expect(parseDebateQuery({ q: 'a' })).toBeNull();
    expect(parseSuggestionQuery({})).toMatchObject({ sort: 'votes' });
    expect(parseSuggestionQuery({ status: 'accepted' })).toMatchObject({ status: 'accepted' });
    expect(parseSuggestionQuery({ status: 'inventado' })).toBeNull();
  });

  it('valida debates, sugerencias y reportes', () => {
    expect(
      parseNewDebate({
        category: 'general',
        title: 'Título válido',
        body: 'Cuerpo suficiente para publicar.',
      }),
    ).toMatchObject({ ok: true });
    expect(
      parseNewDebate({
        category: 'general',
        title: 'corto',
        body: 'Cuerpo suficiente para publicar.',
      }),
    ).toMatchObject({ ok: false, error: 'invalid_title' });
    expect(
      parseNewDebate({
        category: 'general',
        title: 'Título válido',
        body: 'Cuerpo con https://a.test https://b.test https://c.test https://d.test',
      }),
    ).toMatchObject({ ok: false, error: 'too_many_links' });
    expect(
      parseNewDebate({ category: 'otra', title: 'Título válido', body: 'Cuerpo suficiente.' }),
    ).toMatchObject({ ok: false, error: 'invalid_category' });

    expect(
      parseNewSuggestion({
        category: 'mundo',
        title: 'Título válido',
        body: 'Cuerpo suficiente para publicar.',
        consentPublic: false,
      }),
    ).toMatchObject({ ok: true });
    expect(
      parseNewSuggestion({
        category: 'mundo',
        title: 'Título válido',
        body: 'Cuerpo suficiente para publicar.',
      }),
    ).toMatchObject({ ok: false, error: 'invalid_consent' });

    expect(
      parseNewReport({
        category: 'visual',
        title: 'Título válido',
        description: 'Descripción suficiente del problema.',
      }),
    ).toMatchObject({ ok: true, input: { steps: null, device: null } });
    expect(
      parseNewReport({ category: 'visual', title: 'Título válido', description: 'corto' }),
    ).toMatchObject({
      ok: false,
      error: 'invalid_description',
    });
  });

  it('genera slugs estables con sufijo aleatorio', () => {
    const slug = slugify('¿Qué pasa con la guagua en La Habana?');
    expect(slug).toMatch(/^que-pasa-con-la-guagua-en-la-habana-[0-9a-f]{8}$/);
    expect(slug.length).toBeLessThanOrEqual(120);
    expect(slugify('¡¡¡')).toMatch(/^debate-[0-9a-f]{8}$/);
  });
});

describe('rutas públicas', () => {
  it('expone estado y estadísticas sin sesión', async () => {
    const app = build();
    const status = await app.inject({ method: 'GET', url: '/public/status' });
    const stats = await app.inject({ method: 'GET', url: '/public/stats' });
    expect(status.statusCode).toBe(200);
    expect(status.headers['cache-control']).toContain('public');
    expect(status.json()).toMatchObject({ status: 'operational' });
    expect(stats.statusCode).toBe(200);
    expect(stats.headers['cache-control']).toContain('public');
    expect(stats.json().territories.registered).toBe(184);
    const suggestions = await app.inject({ method: 'GET', url: '/public/suggestions' });
    expect(suggestions.statusCode).toBe(200);
    expect(suggestions.headers['cache-control']).toBe('no-store');
  });

  it('lista debates y devuelve 400 con consulta inválida', async () => {
    const app = build();
    const ok = await app.inject({ method: 'GET', url: '/public/debates' });
    const bad = await app.inject({ method: 'GET', url: '/public/debates?page=0' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ page: 1, total: 0 });
    expect(bad.statusCode).toBe(400);
  });

  it('exige sesión para publicar y aplica el límite de frecuencia', async () => {
    const app = build();
    const anonymous = await app.inject({
      method: 'POST',
      url: '/public/debates',
      payload: {
        category: 'general',
        title: 'Título válido',
        body: 'Cuerpo suficiente para publicar.',
      },
    });
    expect(anonymous.statusCode).toBe(401);

    const invalid = await app.inject({
      method: 'POST',
      url: '/public/debates',
      headers: { authorization: 'Bearer player-token' },
      payload: { category: 'general', title: 'corto', body: 'Cuerpo suficiente para publicar.' },
    });
    expect(invalid.statusCode).toBe(400);

    const created = await app.inject({
      method: 'POST',
      url: '/public/debates',
      headers: { authorization: 'Bearer player-token' },
      payload: {
        category: 'general',
        title: 'Título válido',
        body: 'Cuerpo suficiente para publicar.',
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ slug: DEBATE.slug, status: 'published' });
  });

  it('devuelve 429 cuando se supera el límite', async () => {
    const limitedPool = {
      async query() {
        return { rows: [{ attempts: 99 }] };
      },
    } as unknown as Pool;
    const app = buildApp({
      pool: limitedPool,
      nodeEnv: 'test',
      logger: false,
      expectedMigrations: [],
      portal: { service: fakePortal(), principals: PRINCIPALS },
    });
    const response = await app.inject({
      method: 'POST',
      url: '/public/debates',
      headers: { authorization: 'Bearer player-token' },
      payload: {
        category: 'general',
        title: 'Título válido',
        body: 'Cuerpo suficiente para publicar.',
      },
    });
    expect(response.statusCode).toBe(429);
  });

  it('crea reportes privados y devuelve un código de seguimiento', async () => {
    const app = build();
    const response = await app.inject({
      method: 'POST',
      url: '/public/reports',
      headers: { authorization: 'Bearer player-token' },
      payload: {
        category: 'visual',
        title: 'Botón torcido',
        description: 'El botón aparece fuera de la tarjeta.',
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().trackingCode).toBe('NC-ABCD1234');
  });

  it('gestiona sugerencias y rechaza el voto propio', async () => {
    const app = build(fakePortal({ toggleVote: async () => 'own' }));
    const created = await app.inject({
      method: 'POST',
      url: '/public/suggestions',
      headers: { authorization: 'Bearer player-token' },
      payload: {
        category: 'mundo',
        title: 'Título válido',
        body: 'Cuerpo suficiente para publicar.',
        consentPublic: true,
      },
    });
    expect(created.statusCode).toBe(201);

    const vote = await app.inject({
      method: 'POST',
      url: `/public/suggestions/${SUGGESTION.suggestionId}/votes`,
      headers: { authorization: 'Bearer player-token' },
    });
    expect(vote.statusCode).toBe(409);
    expect(vote.json().error).toBe('suggestion_own_vote');
  });

  it('no expone endpoints administrativos en la superficie pública', async () => {
    const app = buildApp({
      pool: fakePool(),
      nodeEnv: 'test',
      logger: false,
      expectedMigrations: [],
      portal: { service: fakePortal(), principals: PRINCIPALS },
    });
    for (const headers of [
      { authorization: 'Bearer player-token' },
      { authorization: 'Bearer admin-token' },
    ]) {
      const response = await app.inject({
        method: 'POST',
        url: '/public/admin/debates/mi-debate-1234abcd/moderate',
        headers,
        payload: { action: 'hide' },
      });
      expect(response.statusCode).toBe(404);
    }
  });
});

describe('onboarding del personaje', () => {
  const VIEW: OnboardingView = {
    worldId: WORLD,
    characterId: CHARACTER,
    displayName: 'Lean',
    origin: null,
    appearance: null,
    completed: false,
    completedAt: null,
    version: 1,
  };

  function fakeOnboarding(overrides: Partial<OnboardingService> = {}): OnboardingService {
    return {
      get: async () => VIEW,
      save: async () => ({ kind: 'saved', view: { ...VIEW, completed: true } }),
      ...overrides,
    };
  }

  it('valida el nombre visible', () => {
    expect(validateDisplayName('  Lean  ')).toBe('Lean');
    expect(validateDisplayName('María José')).toBe('María José');
    expect(validateDisplayName('ab')).toBeNull();
    expect(validateDisplayName('a'.repeat(33))).toBeNull();
    expect(validateDisplayName('Lean   Pérez')).toBe('Lean Pérez');
    expect(validateDisplayName('<script>')).toBeNull();
  });

  it('valida el cuerpo completo contra catálogos reales', () => {
    const valid = parseOnboardingInput({
      displayName: 'Lean',
      origin: {
        originTerritoryId: 'cu-la-habana',
        municipalityId: 'cu-la-habana-plaza-de-la-revolucion',
      },
      appearance: {
        skin: 'skin-canela',
        hairStyle: 'hair-corto',
        hairColor: 'haircolor-negro',
        outfit: 'outfit-camiseta',
        accessory: 'accessory-ninguno',
      },
    });
    expect(valid.ok).toBe(true);
    expect(
      parseOnboardingInput({
        origin: { originTerritoryId: 'cu-la-habana', municipalityId: 'cu-artemisa' },
        appearance: {},
      }),
    ).toMatchObject({ ok: false, error: 'invalid_origin' });
  });

  it('exige sesión y devuelve el estado real', async () => {
    const app = build(fakePortal(), fakeOnboarding());
    const anonymous = await app.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/players/me/onboarding`,
    });
    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.headers['cache-control']).toBe('no-store');
    const response = await app.inject({
      method: 'GET',
      url: `/worlds/${WORLD}/players/me/onboarding`,
      headers: { authorization: 'Bearer player-token' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json().onboarding).toMatchObject({ characterId: CHARACTER, completed: false });
  });

  it('devuelve 409 cuando la configuración ya está bloqueada', async () => {
    const app = build(
      fakePortal(),
      fakeOnboarding({ save: async () => ({ kind: 'locked', view: VIEW }) }),
    );
    const response = await app.inject({
      method: 'PUT',
      url: `/worlds/${WORLD}/players/me/onboarding`,
      headers: { authorization: 'Bearer player-token' },
      payload: {
        origin: {
          originTerritoryId: 'cu-la-habana',
          municipalityId: 'cu-la-habana-plaza-de-la-revolucion',
        },
        appearance: {
          skin: 'skin-canela',
          hairStyle: 'hair-corto',
          hairColor: 'haircolor-negro',
          outfit: 'outfit-camiseta',
          accessory: 'accessory-ninguno',
        },
      },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error).toBe('onboarding_locked');
  });

  it('guarda y responde 201 con la vista persistida', async () => {
    const save = vi.fn(async () => ({
      kind: 'saved' as const,
      view: { ...VIEW, completed: true },
    }));
    const app = build(fakePortal(), fakeOnboarding({ save }));
    const response = await app.inject({
      method: 'PUT',
      url: `/worlds/${WORLD}/players/me/onboarding`,
      headers: { authorization: 'Bearer player-token' },
      payload: {
        origin: {
          originTerritoryId: 'cu-la-habana',
          municipalityId: 'cu-la-habana-plaza-de-la-revolucion',
        },
        appearance: {
          skin: 'skin-canela',
          hairStyle: 'hair-corto',
          hairColor: 'haircolor-negro',
          outfit: 'outfit-camiseta',
          accessory: 'accessory-ninguno',
        },
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().onboarding.completed).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
