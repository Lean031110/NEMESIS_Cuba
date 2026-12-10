/**
 * Cliente del portal público.
 *
 * Valida la forma de cada respuesta antes de entregarla a la interfaz. Un
 * proxy, una versión vieja o un error HTML no se presentan como contenido.
 */
import { ApiClient, type ApiFailure, type ApiResult } from './client';
import { apiClient } from './defaultClient';
import {
  asRecord,
  readArray,
  readBoolean,
  readInteger,
  readNullableString,
  readString,
  ResponseShapeError,
} from './validation';

export type ServiceState = 'operational' | 'degraded' | 'maintenance' | 'incident' | 'unavailable';

export interface StatusComponent {
  readonly id: string;
  readonly name: string;
  readonly status: ServiceState;
  readonly detail: string | null;
}

export interface PublicStatus {
  readonly status: ServiceState;
  readonly checkedAt: string;
  readonly components: readonly StatusComponent[];
  readonly note: string;
}

export interface PublicStats {
  readonly updatedAt: string;
  readonly accounts: number;
  readonly characters: number;
  readonly active24h: number;
  readonly active7d: number;
  readonly onlineNow: number;
  readonly sessionsActive: number;
  readonly territoriesRegistered: number;
  readonly territoriesFirstLevel: number;
  readonly playableScenes: number;
  readonly inDevelopmentScenes: number;
  readonly catalogVersion: string;
  readonly threads: number;
  readonly replies: number;
  readonly presenceRule: string;
}

export type DebateCategory = 'general' | 'mundo' | 'economia' | 'vivienda' | 'ayuda' | 'tecnico';

export interface DebateAppearance {
  readonly skin: string;
  readonly hairStyle: string;
  readonly hairColor: string;
  readonly outfit: string;
  readonly accessory: string;
}

export interface DebateSummary {
  readonly slug: string;
  readonly title: string;
  readonly excerpt: string;
  readonly category: DebateCategory;
  readonly author: string;
  readonly authorAppearance: DebateAppearance | null;
  readonly replyCount: number;
  readonly reactionCount: number;
  readonly pinned: boolean;
  readonly createdAt: string;
  readonly lastActivityAt: string;
}

export interface DebateReply {
  readonly id: string;
  readonly author: string;
  readonly authorAppearance: DebateAppearance | null;
  readonly body: string;
  readonly createdAt: string;
}

function parseAppearance(value: unknown, path: string): DebateAppearance | null {
  if (value === null || value === undefined) return null;
  const source = asRecord(value, path);
  return {
    skin: readString(source, 'skin', path),
    hairStyle: readString(source, 'hairStyle', path),
    hairColor: readString(source, 'hairColor', path),
    outfit: readString(source, 'outfit', path),
    accessory: readString(source, 'accessory', path),
  };
}

export interface DebateDetail extends DebateSummary {
  readonly body: string;
  readonly locked: boolean;
  readonly replies: readonly DebateReply[];
  readonly viewer: { readonly authenticated: boolean; readonly reacted: boolean };
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly hasMore: boolean;
}

export type SuggestionStatus = 'review' | 'accepted' | 'rejected' | 'implemented';

export interface Suggestion {
  readonly suggestionId: string;
  readonly category: string;
  readonly title: string;
  readonly body: string;
  readonly status: SuggestionStatus;
  readonly voteCount: number;
  readonly createdAt: string;
  readonly author: string | null;
  readonly viewerHasVoted: boolean;
  readonly own: boolean;
}

export interface EditorialEntry {
  readonly id: string;
  readonly kind: 'news' | 'announcement' | 'event' | 'release';
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly bodyHtml: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly coverImageUrl: string | null;
  readonly author: string;
  readonly status: 'draft' | 'scheduled' | 'published' | 'archived';
  readonly publishedAt: string | null;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface EditorialPage {
  readonly items: readonly EditorialEntry[];
  readonly page: number;
  readonly hasMore: boolean;
}

export interface ReportReceipt {
  readonly trackingCode: string;
  readonly status: string;
  readonly createdAt: string;
}

export interface OwnReport {
  readonly trackingCode: string;
  readonly category: string;
  readonly title: string;
  readonly status: string;
  readonly createdAt: string;
}

const SERVICE_STATES: ReadonlySet<string> = new Set([
  'operational',
  'degraded',
  'maintenance',
  'incident',
  'unavailable',
]);

function readState(source: Record<string, unknown>, key: string, path: string): ServiceState {
  const value = readString(source, key, path);
  if (!SERVICE_STATES.has(value)) {
    throw new ResponseShapeError(`${path}.${key}`);
  }
  return value as ServiceState;
}

function parseStatus(body: unknown): PublicStatus {
  const source = asRecord(body, 'status');
  return {
    status: readState(source, 'status', 'status'),
    checkedAt: readString(source, 'checkedAt', 'status'),
    note: readString(source, 'note', 'status'),
    components: readArray(source, 'components', 'status').map((entry, index) => {
      const path = `status.components[${index}]`;
      const component = asRecord(entry, path);
      return {
        id: readString(component, 'id', path),
        name: readString(component, 'name', path),
        status: readState(component, 'status', path),
        detail: readNullableString(component, 'detail', path),
      };
    }),
  };
}

function parseStats(body: unknown): PublicStats {
  const source = asRecord(body, 'stats');
  const accounts = asRecord(source['accounts'], 'stats.accounts');
  const characters = asRecord(source['characters'], 'stats.characters');
  const players = asRecord(source['players'], 'stats.players');
  const sessions = asRecord(source['sessions'], 'stats.sessions');
  const territories = asRecord(source['territories'], 'stats.territories');
  const community = asRecord(source['community'], 'stats.community');
  return {
    updatedAt: readString(source, 'updatedAt', 'stats'),
    accounts: readInteger(accounts, 'registered', 'stats.accounts'),
    characters: readInteger(characters, 'total', 'stats.characters'),
    active24h: readInteger(players, 'active24h', 'stats.players'),
    active7d: readInteger(players, 'active7d', 'stats.players'),
    onlineNow: readInteger(players, 'onlineNow', 'stats.players'),
    sessionsActive: readInteger(sessions, 'active', 'stats.sessions'),
    territoriesRegistered: readInteger(territories, 'registered', 'stats.territories'),
    territoriesFirstLevel: readInteger(territories, 'firstLevel', 'stats.territories'),
    playableScenes: readInteger(territories, 'playableScenes', 'stats.territories'),
    inDevelopmentScenes: readInteger(territories, 'inDevelopmentScenes', 'stats.territories'),
    catalogVersion: readString(territories, 'catalogVersion', 'stats.territories'),
    threads: readInteger(community, 'threads', 'stats.community'),
    replies: readInteger(community, 'replies', 'stats.community'),
    presenceRule: readString(source, 'presenceRule', 'stats'),
  };
}

function parseDebateSummary(entry: unknown, path: string): DebateSummary {
  const source = asRecord(entry, path);
  return {
    slug: readString(source, 'slug', path),
    title: readString(source, 'title', path),
    excerpt: readString(source, 'excerpt', path),
    category: readString(source, 'category', path) as DebateCategory,
    author: readString(source, 'author', path),
    authorAppearance: parseAppearance(source['authorAppearance'], `${path}.authorAppearance`),
    replyCount: readInteger(source, 'replyCount', path),
    reactionCount: readInteger(source, 'reactionCount', path),
    pinned: readBoolean(source, 'pinned', path),
    createdAt: readString(source, 'createdAt', path),
    lastActivityAt: readString(source, 'lastActivityAt', path),
  };
}

function parseDebatePage(body: unknown): Page<DebateSummary> {
  const source = asRecord(body, 'debates');
  return {
    items: readArray(source, 'items', 'debates').map((entry, index) =>
      parseDebateSummary(entry, `debates.items[${index}]`),
    ),
    page: readInteger(source, 'page', 'debates'),
    pageSize: readInteger(source, 'pageSize', 'debates'),
    total: readInteger(source, 'total', 'debates'),
    hasMore: readBoolean(source, 'hasMore', 'debates'),
  };
}

function parseDebateDetail(body: unknown): DebateDetail {
  const source = asRecord(body, 'debate');
  const viewer = asRecord(source['viewer'], 'debate.viewer');
  return {
    ...parseDebateSummary(body, 'debate'),
    body: readString(source, 'body', 'debate'),
    locked: readBoolean(source, 'locked', 'debate'),
    viewer: {
      authenticated: readBoolean(viewer, 'authenticated', 'debate.viewer'),
      reacted: readBoolean(viewer, 'reacted', 'debate.viewer'),
    },
    replies: readArray(source, 'replies', 'debate').map((entry, index) => {
      const path = `debate.replies[${index}]`;
      const reply = asRecord(entry, path);
      return {
        id: readString(reply, 'id', path),
        author: readString(reply, 'author', path),
        authorAppearance: parseAppearance(reply['authorAppearance'], `${path}.authorAppearance`),
        body: readString(reply, 'body', path),
        createdAt: readString(reply, 'createdAt', path),
      };
    }),
  };
}

function parseSuggestion(entry: unknown, path: string): Suggestion {
  const source = asRecord(entry, path);
  return {
    suggestionId: readString(source, 'suggestionId', path),
    category: readString(source, 'category', path),
    title: readString(source, 'title', path),
    body: readString(source, 'body', path),
    status: readString(source, 'status', path) as SuggestionStatus,
    voteCount: readInteger(source, 'voteCount', path),
    createdAt: readString(source, 'createdAt', path),
    author: readNullableString(source, 'author', path),
    viewerHasVoted: readBoolean(source, 'viewerHasVoted', path),
    own: readBoolean(source, 'own', path),
  };
}

function parseSuggestionPage(body: unknown): Page<Suggestion> {
  const source = asRecord(body, 'suggestions');
  return {
    items: readArray(source, 'items', 'suggestions').map((entry, index) =>
      parseSuggestion(entry, `suggestions.items[${index}]`),
    ),
    page: readInteger(source, 'page', 'suggestions'),
    pageSize: readInteger(source, 'pageSize', 'suggestions'),
    total: readInteger(source, 'total', 'suggestions'),
    hasMore: readBoolean(source, 'hasMore', 'suggestions'),
  };
}

function parseEditorialEntry(value: unknown, path: string): EditorialEntry {
  const source = asRecord(value, path);
  return {
    id: readString(source, 'id', path),
    kind: readString(source, 'kind', path) as EditorialEntry['kind'],
    slug: readString(source, 'slug', path),
    title: readString(source, 'title', path),
    summary: readString(source, 'summary', path),
    bodyMarkdown: readString(source, 'bodyMarkdown', path),
    bodyHtml: readString(source, 'bodyHtml', path),
    category: readString(source, 'category', path),
    tags: readArray(source, 'tags', path).map((tag, index) =>
      readString({ tag }, 'tag', `${path}.tags[${index}]`),
    ),
    coverImageUrl: readNullableString(source, 'coverImageUrl', path),
    author: readString(source, 'author', path),
    status: readString(source, 'status', path) as EditorialEntry['status'],
    publishedAt: readNullableString(source, 'publishedAt', path),
    metadata: asRecord(source['metadata'], `${path}.metadata`),
    version: readInteger(source, 'version', path),
    createdAt: readString(source, 'createdAt', path),
    updatedAt: readString(source, 'updatedAt', path),
  };
}

function parseEditorialPage(body: unknown): EditorialPage {
  const source = asRecord(body, 'content');
  return {
    items: readArray(source, 'items', 'content').map((entry, index) =>
      parseEditorialEntry(entry, `content.items[${index}]`),
    ),
    page: readInteger(source, 'page', 'content'),
    hasMore: readBoolean(source, 'hasMore', 'content'),
  };
}

function parseReceipt(body: unknown): ReportReceipt {
  const source = asRecord(body, 'report');
  return {
    trackingCode: readString(source, 'trackingCode', 'report'),
    status: readString(source, 'status', 'report'),
    createdAt: readString(source, 'createdAt', 'report'),
  };
}

function parseOwnReports(body: unknown): readonly OwnReport[] {
  const source = asRecord(body, 'reports');
  return readArray(source, 'items', 'reports').map((entry, index) => {
    const path = `reports.items[${index}]`;
    const report = asRecord(entry, path);
    return {
      trackingCode: readString(report, 'trackingCode', path),
      category: readString(report, 'category', path),
      title: readString(report, 'title', path),
      status: readString(report, 'status', path),
      createdAt: readString(report, 'createdAt', path),
    };
  });
}

function parseVote(body: unknown): { voted: boolean; voteCount: number } {
  const source = asRecord(body, 'vote');
  return {
    voted: readBoolean(source, 'voted', 'vote'),
    voteCount: readInteger(source, 'voteCount', 'vote'),
  };
}

function parseReaction(body: unknown): { reacted: boolean; reactionCount: number } {
  const source = asRecord(body, 'reaction');
  return {
    reacted: readBoolean(source, 'reacted', 'reaction'),
    reactionCount: readInteger(source, 'reactionCount', 'reaction'),
  };
}

function parseCreatedDebate(body: unknown): { slug: string } {
  const source = asRecord(body, 'debate');
  return { slug: readString(source, 'slug', 'debate') };
}

function parseCreatedSuggestion(body: unknown): Suggestion {
  const source = asRecord(body, 'suggestion');
  return parseSuggestion(source['suggestion'], 'suggestion.suggestion');
}

export interface DebateQuery {
  readonly category?: string | null;
  readonly sort?: 'recent' | 'active' | 'popular';
  readonly page?: number;
  readonly pageSize?: number;
  readonly q?: string | null;
}

export interface SuggestionQuery {
  readonly category?: string | null;
  readonly status?: string | null;
  readonly sort?: 'recent' | 'votes';
  readonly page?: number;
  readonly pageSize?: number;
  readonly q?: string | null;
}

function queryString(values: Readonly<Record<string, string | number | null | undefined>>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === undefined || value === '') continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

export class HttpPublicApi {
  readonly #client: ApiClient;

  constructor(client: ApiClient = apiClient) {
    this.#client = client;
  }

  status(signal?: AbortSignal): Promise<ApiResult<PublicStatus>> {
    return this.#client.request<PublicStatus>('/public/status', {
      signal,
      parse: parseStatus,
    });
  }

  stats(signal?: AbortSignal): Promise<ApiResult<PublicStats>> {
    return this.#client.request<PublicStats>('/public/stats', {
      signal,
      parse: parseStats,
    });
  }

  debates(query: DebateQuery = {}, signal?: AbortSignal): Promise<ApiResult<Page<DebateSummary>>> {
    return this.#client.request<Page<DebateSummary>>(
      `/public/debates${queryString({ ...query })}`,
      { signal, parse: parseDebatePage },
    );
  }

  debate(slug: string, signal?: AbortSignal): Promise<ApiResult<DebateDetail>> {
    return this.#client.request<DebateDetail>(`/public/debates/${encodeURIComponent(slug)}`, {
      signal,
      parse: parseDebateDetail,
    });
  }

  createDebate(
    input: { category: string; title: string; body: string },
    signal?: AbortSignal,
  ): Promise<ApiResult<{ slug: string }>> {
    return this.#client.request<{ slug: string }>('/public/debates', {
      method: 'POST',
      body: input,
      signal,
      parse: parseCreatedDebate,
    });
  }

  reply(slug: string, body: string, signal?: AbortSignal): Promise<ApiResult<void>> {
    return this.#client.request<void>(`/public/debates/${encodeURIComponent(slug)}/replies`, {
      method: 'POST',
      body: { body },
      signal,
    });
  }

  react(
    slug: string,
    signal?: AbortSignal,
  ): Promise<ApiResult<{ reacted: boolean; reactionCount: number }>> {
    return this.#client.request<{ reacted: boolean; reactionCount: number }>(
      `/public/debates/${encodeURIComponent(slug)}/reactions`,
      { method: 'POST', signal, parse: parseReaction },
    );
  }

  editorial(
    kind: EditorialEntry['kind'],
    query: { page?: number; pageSize?: number; category?: string | null; q?: string | null } = {},
    signal?: AbortSignal,
  ): Promise<ApiResult<EditorialPage>> {
    return this.#client.request<EditorialPage>(
      `/public/content/${encodeURIComponent(kind)}${queryString({ ...query })}`,
      { signal, parse: parseEditorialPage },
    );
  }

  editorialEntry(
    kind: EditorialEntry['kind'],
    slug: string,
    signal?: AbortSignal,
  ): Promise<ApiResult<EditorialEntry>> {
    return this.#client.request<EditorialEntry>(
      `/public/content/${encodeURIComponent(kind)}/${encodeURIComponent(slug)}`,
      {
        signal,
        parse: (body) => parseEditorialEntry(asRecord(body, 'content')['entry'], 'content.entry'),
      },
    );
  }

  createReport(
    input: {
      category: string;
      title: string;
      description: string;
      steps?: string | null;
      expected?: string | null;
      actual?: string | null;
      device?: string | null;
      browser?: string | null;
    },
    signal?: AbortSignal,
  ): Promise<ApiResult<ReportReceipt>> {
    return this.#client.request<ReportReceipt>('/public/reports', {
      method: 'POST',
      body: input,
      signal,
      parse: parseReceipt,
    });
  }

  ownReports(signal?: AbortSignal): Promise<ApiResult<readonly OwnReport[]>> {
    return this.#client.request<readonly OwnReport[]>('/public/reports/mine', {
      signal,
      parse: parseOwnReports,
    });
  }

  createSuggestion(
    input: { category: string; title: string; body: string; consentPublic: boolean },
    signal?: AbortSignal,
  ): Promise<ApiResult<Suggestion>> {
    return this.#client.request<Suggestion>('/public/suggestions', {
      method: 'POST',
      body: input,
      signal,
      parse: parseCreatedSuggestion,
    });
  }

  suggestions(
    query: SuggestionQuery = {},
    signal?: AbortSignal,
  ): Promise<ApiResult<Page<Suggestion>>> {
    return this.#client.request<Page<Suggestion>>(
      `/public/suggestions${queryString({ ...query })}`,
      { signal, parse: parseSuggestionPage },
    );
  }

  ownSuggestions(signal?: AbortSignal): Promise<ApiResult<readonly Suggestion[]>> {
    return this.#client.request<readonly Suggestion[]>('/public/suggestions/mine', {
      signal,
      parse: (body) => {
        const source = asRecord(body, 'suggestions');
        return readArray(source, 'items', 'suggestions').map((entry, index) =>
          parseSuggestion(entry, `suggestions.items[${index}]`),
        );
      },
    });
  }

  vote(
    suggestionId: string,
    signal?: AbortSignal,
  ): Promise<ApiResult<{ voted: boolean; voteCount: number }>> {
    return this.#client.request<{ voted: boolean; voteCount: number }>(
      `/public/suggestions/${encodeURIComponent(suggestionId)}/votes`,
      { method: 'POST', signal, parse: parseVote },
    );
  }

  setConsent(
    suggestionId: string,
    consentPublic: boolean,
    signal?: AbortSignal,
  ): Promise<ApiResult<{ consentPublic: boolean }>> {
    return this.#client.request<{ consentPublic: boolean }>(
      `/public/suggestions/${encodeURIComponent(suggestionId)}/consent`,
      {
        method: 'POST',
        body: { consentPublic },
        signal,
        parse: (body) => ({
          consentPublic: readBoolean(asRecord(body, 'consent'), 'consentPublic', 'consent'),
        }),
      },
    );
  }
}

export const publicApi = new HttpPublicApi();

const PORTAL_ERRORS: Readonly<Record<string, string>> = {
  invalid_query: 'La búsqueda no es válida. Revisa los filtros.',
  invalid_request: 'Revisa los datos enviados.',
  invalid_category: 'La categoría no es válida.',
  invalid_title: 'El título no tiene la longitud permitida.',
  invalid_body: 'El texto no tiene la longitud permitida.',
  invalid_description: 'La descripción no tiene la longitud permitida.',
  invalid_consent: 'Indica si aceptas publicar la sugerencia.',
  too_many_links: 'El texto contiene demasiados enlaces.',
  rate_limited: 'Has publicado demasiado en poco tiempo. Espera un momento.',
  unauthenticated: 'Necesitas iniciar sesión para esta acción.',
  forbidden: 'No tienes permiso para esta acción.',
  debate_not_found: 'El debate no existe o fue retirado.',
  debate_locked: 'Este debate está cerrado.',
  suggestion_not_found: 'La sugerencia no existe.',
  suggestion_not_public: 'La sugerencia no es pública.',
  suggestion_own_vote: 'No puedes votar tu propia sugerencia.',
  report_not_found: 'No se encontró el reporte.',
  invalid_response: 'El servidor devolvió una respuesta inesperada.',
  timeout: 'El servidor tardó demasiado en responder.',
  transport: 'No se pudo contactar con el servidor.',
};

export function portalErrorMessage(failure: ApiFailure): string {
  if (failure.status === 0) {
    return failure.error === 'timeout'
      ? 'El servidor tardó demasiado en responder. Inténtalo de nuevo.'
      : 'No se pudo contactar con el servidor. Revisa tu conexión.';
  }
  return PORTAL_ERRORS[failure.error] ?? `No se pudo completar la operación (${failure.error}).`;
}
