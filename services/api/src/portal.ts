/**
 * Superficie pública del portal.
 *
 * - Estado del servicio y estadísticas agregadas: solo lectura, sin datos
 *   personales y calculadas desde PostgreSQL o desde el catálogo compartido.
 * - Debates: contenido público con reglas de publicación y moderación.
 * - Sugerencias: privadas por defecto; solo se publican con consentimiento
 *   explícito del autor.
 * - Reportes: privados, con código de seguimiento opaco. Nunca se publican.
 *
 * La interfaz no decide la verdad del sistema: los estados, contadores y
 * permisos salen de aquí.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { MigrationIdentity } from '@nemesis/runtime';
import { inspectReadiness } from './readiness.js';
import type { PresenceService } from './presence.js';
import type { KernelSnapshot } from '@nemesis/kernel';
import {
  TERRITORY_CATALOG,
  TERRITORY_SCENE_LINKS,
  firstLevelTerritories,
} from '@nemesis/territory';
import type { AdminResolver } from './admin.js';
import type { PlayerPrincipalResolver } from './identity.js';

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------

export type ServiceState = 'operational' | 'degraded' | 'maintenance' | 'incident' | 'unavailable';

export interface StatusComponentView {
  readonly id: string;
  readonly name: string;
  readonly status: ServiceState;
  readonly detail: string | null;
}

export interface PublicStatusView {
  readonly status: ServiceState;
  readonly checkedAt: string;
  readonly components: readonly StatusComponentView[];
  readonly incidents: readonly never[];
  readonly maintenance: readonly never[];
  readonly note: string;
}

export interface PublicStatsView {
  readonly updatedAt: string;
  readonly accounts: { readonly registered: number };
  readonly characters: { readonly total: number };
  readonly players: {
    readonly active24h: number;
    readonly active7d: number;
    readonly onlineNow: number;
  };
  readonly sessions: { readonly active: number };
  readonly territories: {
    readonly registered: number;
    readonly firstLevel: number;
    readonly playableScenes: number;
    readonly inDevelopmentScenes: number;
    readonly catalogVersion: string;
  };
  readonly community: { readonly threads: number; readonly replies: number };
  readonly presenceRule: string;
}

export type DebateCategory = 'general' | 'mundo' | 'economia' | 'vivienda' | 'ayuda' | 'tecnico';

export const DEBATE_CATEGORIES: readonly DebateCategory[] = [
  'general',
  'mundo',
  'economia',
  'vivienda',
  'ayuda',
  'tecnico',
];

export interface PublicAppearance {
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
  readonly authorAppearance: PublicAppearance | null;
  readonly replyCount: number;
  readonly reactionCount: number;
  readonly pinned: boolean;
  readonly createdAt: string;
  readonly lastActivityAt: string;
}

export interface DebateReply {
  readonly id: string;
  readonly author: string;
  readonly authorAppearance: PublicAppearance | null;
  readonly body: string;
  readonly createdAt: string;
}

export interface DebateDetail extends DebateSummary {
  readonly body: string;
  readonly locked: boolean;
  readonly replies: readonly DebateReply[];
  readonly viewer: { readonly authenticated: boolean; readonly reacted: boolean };
}

export interface DebatePage {
  readonly items: readonly DebateSummary[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly hasMore: boolean;
}

export type SuggestionStatus = 'review' | 'accepted' | 'rejected' | 'implemented';
export const SUGGESTION_STATUSES: readonly SuggestionStatus[] = [
  'review',
  'accepted',
  'rejected',
  'implemented',
];

export type SuggestionCategory =
  'jugabilidad' | 'mundo' | 'economia' | 'social' | 'accesibilidad' | 'rendimiento' | 'contenido';

export const SUGGESTION_CATEGORIES: readonly SuggestionCategory[] = [
  'jugabilidad',
  'mundo',
  'economia',
  'social',
  'accesibilidad',
  'rendimiento',
  'contenido',
];

export interface SuggestionView {
  readonly suggestionId: string;
  readonly category: SuggestionCategory;
  readonly title: string;
  readonly body: string;
  readonly status: SuggestionStatus;
  readonly voteCount: number;
  readonly createdAt: string;
  readonly author: string | null;
  readonly viewerHasVoted: boolean;
  readonly own: boolean;
}

export interface SuggestionPage {
  readonly items: readonly SuggestionView[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly hasMore: boolean;
}

export type ReportCategory =
  'visual' | 'funcionamiento' | 'acceso' | 'jugabilidad' | 'rendimiento' | 'seguridad' | 'conducta';

export const REPORT_CATEGORIES: readonly ReportCategory[] = [
  'visual',
  'funcionamiento',
  'acceso',
  'jugabilidad',
  'rendimiento',
  'seguridad',
  'conducta',
];

export type ReportStatus = 'open' | 'triaged' | 'resolved' | 'closed';

export interface ReportReceipt {
  readonly trackingCode: string;
  readonly status: ReportStatus;
  readonly createdAt: string;
}

export interface OwnReportView {
  readonly trackingCode: string;
  readonly category: ReportCategory;
  readonly title: string;
  readonly status: ReportStatus;
  readonly createdAt: string;
}

export interface NewReportInput {
  readonly category: ReportCategory;
  readonly title: string;
  readonly description: string;
  readonly steps: string | null;
  readonly expected: string | null;
  readonly actual: string | null;
  readonly device: string | null;
  readonly browser: string | null;
}

export interface NewDebateInput {
  readonly category: DebateCategory;
  readonly title: string;
  readonly body: string;
}

export interface NewSuggestionInput {
  readonly category: SuggestionCategory;
  readonly title: string;
  readonly body: string;
  readonly consentPublic: boolean;
}

export interface PublicPortalService {
  status(): Promise<PublicStatusView>;
  stats(): Promise<PublicStatsView>;
  listDebates(query: DebateQuery): Promise<DebatePage>;
  getDebate(slug: string, viewerId: string | null): Promise<DebateDetail | null>;
  createDebate(characterId: string, input: NewDebateInput, ip: string): Promise<{ slug: string }>;
  addReply(slug: string, characterId: string, body: string): Promise<'ok' | 'not_found' | 'locked'>;
  toggleReaction(
    slug: string,
    characterId: string,
  ): Promise<{ reacted: boolean; reactionCount: number } | null>;
  createReport(characterId: string, input: NewReportInput): Promise<ReportReceipt>;
  listOwnReports(characterId: string): Promise<readonly OwnReportView[]>;
  createSuggestion(characterId: string, input: NewSuggestionInput): Promise<SuggestionView>;
  listSuggestions(query: SuggestionQuery, viewerId: string | null): Promise<SuggestionPage>;
  listOwnSuggestions(characterId: string): Promise<readonly SuggestionView[]>;
  toggleVote(
    suggestionId: string,
    characterId: string,
  ): Promise<{ voted: boolean; voteCount: number } | 'not_found' | 'not_public' | 'own'>;
  setPublicConsent(
    suggestionId: string,
    characterId: string,
    consent: boolean,
  ): Promise<'ok' | 'not_found'>;
  moderateDebate(
    slug: string,
    action: 'hide' | 'publish' | 'restore' | 'lock' | 'unlock' | 'pin' | 'unpin',
  ): Promise<boolean>;
  setReportStatus(trackingCode: string, status: ReportStatus): Promise<boolean>;
  setSuggestionStatus(suggestionId: string, status: SuggestionStatus): Promise<boolean>;
}

export interface DebateQuery {
  readonly category: DebateCategory | null;
  readonly sort: 'recent' | 'active' | 'popular';
  readonly page: number;
  readonly pageSize: number;
  readonly q: string | null;
}

export interface SuggestionQuery {
  readonly category: SuggestionCategory | null;
  readonly status: SuggestionStatus | null;
  readonly sort: 'recent' | 'votes';
  readonly page: number;
  readonly pageSize: number;
  readonly q: string | null;
}

export interface PortalRouteOptions {
  readonly service: PublicPortalService;
  readonly principals: PlayerPrincipalResolver;
  readonly admins?: AdminResolver;
  readonly kernel?: { snapshot(): KernelSnapshot };
  readonly expectedMigrations?: readonly MigrationIdentity[];
  readonly now?: () => Date;
}

// ---------------------------------------------------------------------------
// Validación
// ---------------------------------------------------------------------------

const MAX_LINK_COUNT = 3;

function text(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) return null;
  // eslint-disable-next-line no-control-regex -- se rechazan controles, no se aceptan.
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(trimmed)) return null;
  return trimmed;
}

function optionalText(value: unknown, min: number, max: number): string | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  return text(value, min, max) ?? undefined;
}

function linkCount(value: string): number {
  return (value.match(/https?:\/\//gi) ?? []).length;
}

function exactKeys(body: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(body).every((key) => allowed.includes(key));
}

export function parseDebateQuery(query: Record<string, unknown>): DebateQuery | null {
  const category =
    query['category'] === undefined || query['category'] === ''
      ? null
      : DEBATE_CATEGORIES.includes(query['category'] as DebateCategory)
        ? (query['category'] as DebateCategory)
        : null;
  if (query['category'] !== undefined && query['category'] !== '' && category === null) return null;
  const sort = query['sort'] === undefined ? 'active' : query['sort'];
  if (sort !== 'recent' && sort !== 'active' && sort !== 'popular') return null;
  const page = query['page'] === undefined ? 1 : Number(query['page']);
  const pageSize = query['pageSize'] === undefined ? 10 : Number(query['pageSize']);
  if (!Number.isSafeInteger(page) || page < 1 || page > 500) return null;
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 20) return null;
  let q: string | null = null;
  if (query['q'] !== undefined && query['q'] !== '') {
    const parsed = text(query['q'], 2, 80);
    if (parsed === null) return null;
    q = parsed;
  }
  return { category, sort, page, pageSize, q };
}

export function parseSuggestionQuery(query: Record<string, unknown>): SuggestionQuery | null {
  const category =
    query['category'] === undefined || query['category'] === ''
      ? null
      : SUGGESTION_CATEGORIES.includes(query['category'] as SuggestionCategory)
        ? (query['category'] as SuggestionCategory)
        : null;
  if (query['category'] !== undefined && query['category'] !== '' && category === null) return null;
  const status =
    query['status'] === undefined || query['status'] === ''
      ? null
      : SUGGESTION_STATUSES.includes(query['status'] as SuggestionStatus)
        ? (query['status'] as SuggestionStatus)
        : null;
  if (query['status'] !== undefined && query['status'] !== '' && status === null) return null;
  const sort = query['sort'] === undefined ? 'votes' : query['sort'];
  if (sort !== 'recent' && sort !== 'votes') return null;
  const page = query['page'] === undefined ? 1 : Number(query['page']);
  const pageSize = query['pageSize'] === undefined ? 10 : Number(query['pageSize']);
  if (!Number.isSafeInteger(page) || page < 1 || page > 500) return null;
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 20) return null;
  let q: string | null = null;
  if (query['q'] !== undefined && query['q'] !== '') {
    const parsed = text(query['q'], 2, 80);
    if (parsed === null) return null;
    q = parsed;
  }
  return { category, status, sort, page, pageSize, q };
}

export type ParsedDebate =
  | { readonly ok: true; readonly input: NewDebateInput }
  | { readonly ok: false; readonly error: string };

export function parseNewDebate(body: unknown): ParsedDebate {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'invalid_request' };
  }
  const record = body as Record<string, unknown>;
  if (!exactKeys(record, ['category', 'title', 'body'])) {
    return { ok: false, error: 'invalid_request' };
  }
  if (!DEBATE_CATEGORIES.includes(record['category'] as DebateCategory)) {
    return { ok: false, error: 'invalid_category' };
  }
  const title = text(record['title'], 6, 120);
  const debateBody = text(record['body'], 20, 8000);
  if (title === null) return { ok: false, error: 'invalid_title' };
  if (debateBody === null) return { ok: false, error: 'invalid_body' };
  if (linkCount(debateBody) > MAX_LINK_COUNT) return { ok: false, error: 'too_many_links' };
  return {
    ok: true,
    input: { category: record['category'] as DebateCategory, title, body: debateBody },
  };
}

export function parseNewSuggestion(body: unknown): ParsedSuggestion {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'invalid_request' };
  }
  const record = body as Record<string, unknown>;
  if (!exactKeys(record, ['category', 'title', 'body', 'consentPublic'])) {
    return { ok: false, error: 'invalid_request' };
  }
  if (!SUGGESTION_CATEGORIES.includes(record['category'] as SuggestionCategory)) {
    return { ok: false, error: 'invalid_category' };
  }
  const title = text(record['title'], 6, 140);
  const suggestionBody = text(record['body'], 20, 6000);
  if (title === null) return { ok: false, error: 'invalid_title' };
  if (suggestionBody === null) return { ok: false, error: 'invalid_body' };
  if (typeof record['consentPublic'] !== 'boolean') {
    return { ok: false, error: 'invalid_consent' };
  }
  return {
    ok: true,
    input: {
      category: record['category'] as SuggestionCategory,
      title,
      body: suggestionBody,
      consentPublic: record['consentPublic'],
    },
  };
}

export type ParsedSuggestion =
  | { readonly ok: true; readonly input: NewSuggestionInput }
  | { readonly ok: false; readonly error: string };

export type ParsedReport =
  | { readonly ok: true; readonly input: NewReportInput }
  | { readonly ok: false; readonly error: string };

export function parseNewReport(body: unknown): ParsedReport {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'invalid_request' };
  }
  const record = body as Record<string, unknown>;
  if (
    !exactKeys(record, [
      'category',
      'title',
      'description',
      'steps',
      'expected',
      'actual',
      'device',
      'browser',
    ])
  ) {
    return { ok: false, error: 'invalid_request' };
  }
  if (!REPORT_CATEGORIES.includes(record['category'] as ReportCategory)) {
    return { ok: false, error: 'invalid_category' };
  }
  const title = text(record['title'], 6, 140);
  const description = text(record['description'], 20, 6000);
  if (title === null) return { ok: false, error: 'invalid_title' };
  if (description === null) return { ok: false, error: 'invalid_description' };
  const steps = optionalText(record['steps'], 1, 4000);
  const expected = optionalText(record['expected'], 1, 2000);
  const actual = optionalText(record['actual'], 1, 2000);
  const device = optionalText(record['device'], 1, 120);
  const browser = optionalText(record['browser'], 1, 120);
  if ([steps, expected, actual, device, browser].some((value) => value === undefined)) {
    return { ok: false, error: 'invalid_request' };
  }
  return {
    ok: true,
    input: {
      category: record['category'] as ReportCategory,
      title,
      description,
      steps: steps ?? null,
      expected: expected ?? null,
      actual: actual ?? null,
      device: device ?? null,
      browser: browser ?? null,
    },
  };
}

export function slugify(title: string): string {
  const base = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  const suffix = randomBytes(4).toString('hex');
  return `${base === '' ? 'debate' : base}-${suffix}`.slice(0, 120);
}

function trackingCode(): string {
  return `NC-${randomBytes(8).toString('hex').toUpperCase().slice(0, 8)}`;
}

// ---------------------------------------------------------------------------
// Almacén
// ---------------------------------------------------------------------------

interface ThreadRow {
  thread_id: string;
  slug: string;
  title: string;
  body: string;
  category: DebateCategory;
  status: 'published' | 'hidden' | 'locked';
  pinned: boolean;
  reply_count: number;
  reaction_count: number;
  author: string;
  skin: string | null;
  hair_style: string | null;
  hair_color: string | null;
  outfit: string | null;
  accessory: string | null;
  created_at: Date;
  last_activity_at: Date;
}

function appearanceFrom(row: ThreadRow): PublicAppearance | null {
  if (
    row.skin === null ||
    row.hair_style === null ||
    row.hair_color === null ||
    row.outfit === null ||
    row.accessory === null
  ) {
    return null;
  }
  return {
    skin: row.skin,
    hairStyle: row.hair_style,
    hairColor: row.hair_color,
    outfit: row.outfit,
    accessory: row.accessory,
  };
}

function summaryFrom(row: ThreadRow): DebateSummary {
  return {
    slug: row.slug,
    title: row.title,
    excerpt: row.body.length > 200 ? `${row.body.slice(0, 197).trimEnd()}…` : row.body,
    category: row.category,
    author: row.author,
    authorAppearance: appearanceFrom(row),
    replyCount: row.reply_count,
    reactionCount: row.reaction_count,
    pinned: row.pinned,
    createdAt: row.created_at.toISOString(),
    lastActivityAt: row.last_activity_at.toISOString(),
  };
}

const THREAD_SELECT = `
  SELECT t.thread_id, t.slug, t.title, t.body, t.category, t.status, t.pinned,
         t.reply_count, t.reaction_count, c.name AS author,
         ca.skin, ca.hair_style, ca.hair_color, ca.outfit, ca.accessory,
         t.created_at, t.last_activity_at
    FROM community_thread t
    JOIN character c ON c.character_id = t.author_character_id
    LEFT JOIN character_appearance ca ON ca.character_id = t.author_character_id`;

export class PublicPortalStore implements PublicPortalService {
  readonly #pool: Pool;
  readonly #kernel: { snapshot(): KernelSnapshot } | undefined;
  readonly #expectedMigrations: readonly MigrationIdentity[];
  readonly #presence: PresenceService | undefined;

  constructor(options: {
    pool: Pool;
    kernel?: { snapshot(): KernelSnapshot };
    expectedMigrations?: readonly MigrationIdentity[];
    presence?: PresenceService;
  }) {
    this.#pool = options.pool;
    this.#kernel = options.kernel;
    this.#expectedMigrations = options.expectedMigrations ?? [];
    this.#presence = options.presence;
  }

  async status(): Promise<PublicStatusView> {
    const checkedAt = new Date().toISOString();
    const inspection = await inspectReadiness(this.#pool, this.#expectedMigrations, this.#kernel);
    const components: StatusComponentView[] = [
      { id: 'api', name: 'API HTTP', status: 'operational', detail: 'Respondiendo peticiones' },
    ];

    components.push({
      id: 'database',
      name: 'Base de datos',
      status: inspection.database === 'ok' ? 'operational' : 'unavailable',
      detail:
        inspection.database === 'ok'
          ? 'Consulta de comprobación correcta'
          : 'Sin conexión a PostgreSQL',
    });

    const migrationDetail: Record<typeof inspection.migrations, string> = {
      ready: `${inspection.applied} migraciones aplicadas y verificadas`,
      missing: 'Falta el historial de migraciones',
      pending: `${inspection.applied} de ${inspection.expected} migraciones aplicadas`,
      unknown: 'Hay migraciones aplicadas que este despliegue no reconoce',
      incoherent: 'El nombre o la suma de comprobación no coincide con el archivo esperado',
      unreadable: 'No se pudo leer el historial de migraciones',
    };
    components.push({
      id: 'migrations',
      name: 'Esquema de datos',
      status: inspection.migrations === 'ready' ? 'operational' : 'degraded',
      detail: migrationDetail[inspection.migrations],
    });

    if (inspection.kernel !== null) {
      const ready = inspection.kernel.state === 'READY' || inspection.kernel.state === 'DEGRADED';
      components.push({
        id: 'kernel',
        name: 'Servicios del mundo',
        status: ready ? 'operational' : 'degraded',
        detail:
          inspection.kernel.notReady.length === 0
            ? `${inspection.kernel.modules} módulos listos`
            : `${inspection.kernel.notReady.length} módulos no listos`,
      });
    }

    const failed = components.filter((component) => component.status === 'unavailable');
    const degraded = components.filter((component) => component.status === 'degraded');
    const status: ServiceState =
      failed.length > 0 ? 'unavailable' : degraded.length > 0 ? 'degraded' : 'operational';

    return {
      status,
      checkedAt,
      components,
      incidents: [],
      maintenance: [],
      note: 'Comprobación en vivo basada en /ready: conexión, historial exacto de migraciones (versión, nombre y checksum) y estado del kernel. Una respuesta HTTP positiva no implica que todas las funciones del juego estén disponibles: el alcance jugable es la zona de prueba.',
    };
  }

  async stats(): Promise<PublicStatsView> {
    const now = new Date();
    const [accounts, characters, sessions, threads, replies, presence] = await Promise.all([
      this.#pool.query<{ count: string }>(`SELECT count(*)::text AS count FROM account`),
      this.#pool.query<{ count: string }>(`SELECT count(*)::text AS count FROM character`),
      this.#pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM player_session
          WHERE revoked_at IS NULL AND expires_at > now()`,
      ),
      this.#pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM community_thread WHERE status <> 'hidden'`,
      ),
      this.#pool.query<{ count: string }>(
        `SELECT count(*)::text AS count
           FROM community_post p
           JOIN community_thread t ON t.thread_id = p.thread_id
          WHERE p.status = 'published' AND t.status <> 'hidden'`,
      ),
      this.#presence === undefined
        ? Promise.resolve({ onlineNow: 0, active24h: 0, active7d: 0 })
        : this.#presence.stats(now),
    ]);

    return {
      updatedAt: now.toISOString(),
      accounts: { registered: Number(accounts.rows[0]?.count ?? '0') },
      characters: { total: Number(characters.rows[0]?.count ?? '0') },
      players: {
        active24h: presence.active24h,
        active7d: presence.active7d,
        onlineNow: presence.onlineNow,
      },
      sessions: { active: Number(sessions.rows[0]?.count ?? '0') },
      territories: {
        registered: TERRITORY_CATALOG.counts.records,
        firstLevel: firstLevelTerritories().length,
        playableScenes: TERRITORY_SCENE_LINKS.filter((scene) => scene.verified).length,
        inDevelopmentScenes: TERRITORY_SCENE_LINKS.filter((scene) => scene.inDevelopment).length,
        catalogVersion: TERRITORY_CATALOG.contentVersion,
      },
      community: {
        threads: Number(threads.rows[0]?.count ?? '0'),
        replies: Number(replies.rows[0]?.count ?? '0'),
      },
      presenceRule:
        'En línea: personajes distintos con una conexión de presencia válida (heartbeat de 25 s, caducidad de 90 s). Activo 24 h y 7 días: personajes distintos con presencia, sesión, movimiento o participación comunitaria en ese periodo. Las pestañas y sesiones no se suman.',
    };
  }

  async listDebates(query: DebateQuery): Promise<DebatePage> {
    const conditions = [`t.status IN ('published', 'locked')`];
    const values: unknown[] = [];
    if (query.category !== null) {
      values.push(query.category);
      conditions.push(`t.category = $${values.length}`);
    }
    if (query.q !== null) {
      values.push(`%${query.q}%`);
      conditions.push(`(t.title ILIKE $${values.length} OR t.body ILIKE $${values.length})`);
    }
    const where = conditions.join(' AND ');
    const order =
      query.sort === 'recent'
        ? 't.created_at DESC'
        : query.sort === 'popular'
          ? 't.reaction_count DESC, t.reply_count DESC, t.last_activity_at DESC'
          : 't.pinned DESC, t.last_activity_at DESC';
    values.push(query.pageSize, (query.page - 1) * query.pageSize);
    const rows = await this.#pool.query<ThreadRow>(
      `${THREAD_SELECT} WHERE ${where} ORDER BY ${order} LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    const countValues = values.slice(0, -2);
    const total = await this.#pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM community_thread t WHERE ${where}`,
      countValues,
    );
    const totalCount = Number(total.rows[0]?.count ?? '0');
    return {
      items: rows.rows.map(summaryFrom),
      page: query.page,
      pageSize: query.pageSize,
      total: totalCount,
      hasMore: query.page * query.pageSize < totalCount,
    };
  }

  async getDebate(slug: string, viewerId: string | null): Promise<DebateDetail | null> {
    const thread = await this.#pool.query<ThreadRow>(
      `${THREAD_SELECT} WHERE t.slug = $1 AND t.status <> 'hidden'`,
      [slug],
    );
    const row = thread.rows[0];
    if (row === undefined) return null;
    const posts = await this.#pool.query<{
      post_id: string;
      body: string;
      author: string;
      skin: string | null;
      hair_style: string | null;
      hair_color: string | null;
      outfit: string | null;
      accessory: string | null;
      created_at: Date;
    }>(
      `SELECT p.post_id, p.body, c.name AS author,
              ca.skin, ca.hair_style, ca.hair_color, ca.outfit, ca.accessory,
              p.created_at
         FROM community_post p
         JOIN character c ON c.character_id = p.author_character_id
         LEFT JOIN character_appearance ca ON ca.character_id = p.author_character_id
        WHERE p.thread_id = $1 AND p.status = 'published'
        ORDER BY p.created_at ASC
        LIMIT 200`,
      [row.thread_id],
    );
    let reacted = false;
    if (viewerId !== null) {
      const reaction = await this.#pool.query(
        `SELECT 1 FROM community_reaction WHERE thread_id = $1 AND character_id = $2 AND kind = 'support'`,
        [row.thread_id, viewerId],
      );
      reacted = reaction.rowCount !== null && reaction.rowCount > 0;
    }
    return {
      ...summaryFrom(row),
      body: row.body,
      locked: row.status === 'locked',
      replies: posts.rows.map((post) => ({
        id: post.post_id,
        author: post.author,
        authorAppearance:
          post.skin === null ||
          post.hair_style === null ||
          post.hair_color === null ||
          post.outfit === null ||
          post.accessory === null
            ? null
            : {
                skin: post.skin,
                hairStyle: post.hair_style,
                hairColor: post.hair_color,
                outfit: post.outfit,
                accessory: post.accessory,
              },
        body: post.body,
        createdAt: post.created_at.toISOString(),
      })),
      viewer: { authenticated: viewerId !== null, reacted },
    };
  }

  async createDebate(
    characterId: string,
    input: NewDebateInput,
    _ip: string,
  ): Promise<{ slug: string }> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const slug = slugify(input.title);
      try {
        const result = await this.#pool.query<{ slug: string }>(
          `INSERT INTO community_thread
             (thread_id, slug, category, title, body, author_character_id)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING slug`,
          [randomUUID(), slug, input.category, input.title, input.body, characterId],
        );
        return { slug: result.rows[0]?.slug ?? slug };
      } catch (error) {
        if ((error as { constraint?: string }).constraint !== 'community_thread_slug_key') {
          throw error;
        }
      }
    }
    throw new Error('no se pudo generar un identificador único para el debate');
  }

  async addReply(
    slug: string,
    characterId: string,
    body: string,
  ): Promise<'ok' | 'not_found' | 'locked'> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const thread = await client.query<{ thread_id: string; status: string }>(
        `SELECT thread_id, status FROM community_thread WHERE slug = $1 AND status <> 'hidden' FOR UPDATE`,
        [slug],
      );
      const row = thread.rows[0];
      if (row === undefined) {
        await client.query('ROLLBACK');
        return 'not_found';
      }
      if (row.status === 'locked') {
        await client.query('ROLLBACK');
        return 'locked';
      }
      await client.query(
        `INSERT INTO community_post (post_id, thread_id, author_character_id, body)
         VALUES ($1, $2, $3, $4)`,
        [randomUUID(), row.thread_id, characterId, body],
      );
      await client.query(
        `UPDATE community_thread
            SET reply_count = reply_count + 1, last_activity_at = now(), updated_at = now()
          WHERE thread_id = $1`,
        [row.thread_id],
      );
      await client.query('COMMIT');
      return 'ok';
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async toggleReaction(
    slug: string,
    characterId: string,
  ): Promise<{ reacted: boolean; reactionCount: number } | null> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const thread = await client.query<{ thread_id: string; status: string }>(
        `SELECT thread_id, status FROM community_thread WHERE slug = $1 AND status <> 'hidden' FOR UPDATE`,
        [slug],
      );
      const row = thread.rows[0];
      if (row === undefined) {
        await client.query('ROLLBACK');
        return null;
      }
      const existing = await client.query(
        `DELETE FROM community_reaction
          WHERE thread_id = $1 AND character_id = $2 AND kind = 'support'
          RETURNING thread_id`,
        [row.thread_id, characterId],
      );
      const reacted = !(existing.rowCount !== null && existing.rowCount > 0);
      if (reacted) {
        await client.query(
          `INSERT INTO community_reaction (thread_id, character_id, kind)
           VALUES ($1, $2, 'support') ON CONFLICT DO NOTHING`,
          [row.thread_id, characterId],
        );
      }
      const count = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM community_reaction
          WHERE thread_id = $1 AND kind = 'support'`,
        [row.thread_id],
      );
      const reactionCount = Number(count.rows[0]?.count ?? '0');
      await client.query(
        `UPDATE community_thread SET reaction_count = $2, updated_at = now() WHERE thread_id = $1`,
        [row.thread_id, reactionCount],
      );
      await client.query('COMMIT');
      return { reacted, reactionCount };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async createReport(characterId: string, input: NewReportInput): Promise<ReportReceipt> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const code = trackingCode();
      try {
        const result = await this.#pool.query<{ status: ReportStatus; created_at: Date }>(
          `INSERT INTO public_report
             (report_id, tracking_code, reporter_character_id, category, title, description,
              steps, expected, actual, device, browser)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           RETURNING status, created_at`,
          [
            randomUUID(),
            code,
            characterId,
            input.category,
            input.title,
            input.description,
            input.steps,
            input.expected,
            input.actual,
            input.device,
            input.browser,
          ],
        );
        return {
          trackingCode: code,
          status: result.rows[0]?.status ?? 'open',
          createdAt: (result.rows[0]?.created_at ?? new Date()).toISOString(),
        };
      } catch (error) {
        if ((error as { constraint?: string }).constraint !== 'public_report_tracking_code_key') {
          throw error;
        }
      }
    }
    throw new Error('no se pudo generar un código de seguimiento');
  }

  async listOwnReports(characterId: string): Promise<readonly OwnReportView[]> {
    const result = await this.#pool.query<{
      tracking_code: string;
      category: ReportCategory;
      title: string;
      status: ReportStatus;
      created_at: Date;
    }>(
      `SELECT tracking_code, category, title, status, created_at
         FROM public_report
        WHERE reporter_character_id = $1
        ORDER BY created_at DESC
        LIMIT 50`,
      [characterId],
    );
    return result.rows.map((row) => ({
      trackingCode: row.tracking_code,
      category: row.category,
      title: row.title,
      status: row.status,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async createSuggestion(characterId: string, input: NewSuggestionInput): Promise<SuggestionView> {
    const result = await this.#pool.query<{
      suggestion_id: string;
      created_at: Date;
    }>(
      `INSERT INTO public_suggestion
         (suggestion_id, author_character_id, category, title, body, consent_public)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING suggestion_id, created_at`,
      [randomUUID(), characterId, input.category, input.title, input.body, input.consentPublic],
    );
    const row = result.rows[0];
    return {
      suggestionId: row?.suggestion_id ?? '',
      category: input.category,
      title: input.title,
      body: input.body,
      status: 'review',
      voteCount: 0,
      createdAt: (row?.created_at ?? new Date()).toISOString(),
      author: null,
      viewerHasVoted: false,
      own: true,
    };
  }

  async listSuggestions(query: SuggestionQuery, viewerId: string | null): Promise<SuggestionPage> {
    const conditions = ['s.consent_public = true'];
    const values: unknown[] = [];
    if (query.category !== null) {
      values.push(query.category);
      conditions.push(`s.category = $${values.length}`);
    }
    if (query.status !== null) {
      values.push(query.status);
      conditions.push(`s.status = $${values.length}`);
    }
    if (query.q !== null) {
      values.push(`%${query.q}%`);
      conditions.push(`(s.title ILIKE $${values.length} OR s.body ILIKE $${values.length})`);
    }
    const where = conditions.join(' AND ');
    const order =
      query.sort === 'recent' ? 's.created_at DESC' : 's.vote_count DESC, s.created_at DESC';
    values.push(query.pageSize, (query.page - 1) * query.pageSize);
    const rows = await this.#pool.query<{
      suggestion_id: string;
      category: SuggestionCategory;
      title: string;
      body: string;
      status: SuggestionStatus;
      vote_count: number;
      created_at: Date;
      author: string;
      author_character_id: string;
      voted: boolean;
    }>(
      `SELECT s.suggestion_id, s.category, s.title, s.body, s.status, s.vote_count, s.created_at,
              c.name AS author, s.author_character_id,
              EXISTS (
                SELECT 1 FROM suggestion_vote v
                 WHERE v.suggestion_id = s.suggestion_id AND v.character_id = $${values.length + 1}
              ) AS voted
         FROM public_suggestion s
         JOIN character c ON c.character_id = s.author_character_id
        WHERE ${where}
        ORDER BY ${order}
        LIMIT $${values.length - 1} OFFSET $${values.length}`,
      [...values, viewerId ?? '00000000-0000-0000-0000-000000000000'],
    );
    const countValues = values.slice(0, -2);
    const total = await this.#pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public_suggestion s WHERE ${where}`,
      countValues,
    );
    const totalCount = Number(total.rows[0]?.count ?? '0');
    return {
      items: rows.rows.map((row) => ({
        suggestionId: row.suggestion_id,
        category: row.category,
        title: row.title,
        body: row.body,
        status: row.status,
        voteCount: row.vote_count,
        createdAt: row.created_at.toISOString(),
        author: row.author,
        viewerHasVoted: row.voted,
        own: viewerId !== null && row.author_character_id === viewerId,
      })),
      page: query.page,
      pageSize: query.pageSize,
      total: totalCount,
      hasMore: query.page * query.pageSize < totalCount,
    };
  }

  async listOwnSuggestions(characterId: string): Promise<readonly SuggestionView[]> {
    const result = await this.#pool.query<{
      suggestion_id: string;
      category: SuggestionCategory;
      title: string;
      body: string;
      status: SuggestionStatus;
      vote_count: number;
      created_at: Date;
      consent_public: boolean;
    }>(
      `SELECT suggestion_id, category, title, body, status, vote_count, created_at, consent_public
         FROM public_suggestion
        WHERE author_character_id = $1
        ORDER BY created_at DESC
        LIMIT 50`,
      [characterId],
    );
    return result.rows.map((row) => ({
      suggestionId: row.suggestion_id,
      category: row.category,
      title: row.title,
      body: row.body,
      status: row.status,
      voteCount: row.vote_count,
      createdAt: row.created_at.toISOString(),
      author: null,
      viewerHasVoted: false,
      own: true,
    }));
  }

  async toggleVote(
    suggestionId: string,
    characterId: string,
  ): Promise<{ voted: boolean; voteCount: number } | 'not_found' | 'not_public' | 'own'> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const suggestion = await client.query<{
        author_character_id: string;
        consent_public: boolean;
      }>(
        `SELECT author_character_id, consent_public FROM public_suggestion
          WHERE suggestion_id = $1 FOR UPDATE`,
        [suggestionId],
      );
      const row = suggestion.rows[0];
      if (row === undefined) {
        await client.query('ROLLBACK');
        return 'not_found';
      }
      if (!row.consent_public) {
        await client.query('ROLLBACK');
        return 'not_public';
      }
      if (row.author_character_id === characterId) {
        await client.query('ROLLBACK');
        return 'own';
      }
      const removed = await client.query(
        `DELETE FROM suggestion_vote WHERE suggestion_id = $1 AND character_id = $2 RETURNING suggestion_id`,
        [suggestionId, characterId],
      );
      const voted = !(removed.rowCount !== null && removed.rowCount > 0);
      if (voted) {
        await client.query(
          `INSERT INTO suggestion_vote (suggestion_id, character_id) VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [suggestionId, characterId],
        );
      }
      const count = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM suggestion_vote WHERE suggestion_id = $1`,
        [suggestionId],
      );
      const voteCount = Number(count.rows[0]?.count ?? '0');
      await client.query(
        `UPDATE public_suggestion SET vote_count = $2, updated_at = now() WHERE suggestion_id = $1`,
        [suggestionId, voteCount],
      );
      await client.query('COMMIT');
      return { voted, voteCount };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async setPublicConsent(
    suggestionId: string,
    characterId: string,
    consent: boolean,
  ): Promise<'ok' | 'not_found'> {
    const result = await this.#pool.query(
      `UPDATE public_suggestion SET consent_public = $3, updated_at = now()
        WHERE suggestion_id = $1 AND author_character_id = $2`,
      [suggestionId, characterId, consent],
    );
    return (result.rowCount ?? 0) > 0 ? 'ok' : 'not_found';
  }

  async moderateDebate(
    slug: string,
    action: 'hide' | 'publish' | 'restore' | 'lock' | 'unlock' | 'pin' | 'unpin',
  ): Promise<boolean> {
    const assignments: Record<typeof action, string> = {
      hide: `status = 'hidden'`,
      publish: `status = 'published'`,
      restore: `status = 'published'`,
      lock: `status = 'locked'`,
      unlock: `status = 'published'`,
      pin: `pinned = true`,
      unpin: `pinned = false`,
    };
    const result = await this.#pool.query(
      `UPDATE community_thread SET ${assignments[action]}, updated_at = now() WHERE slug = $1`,
      [slug],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async setReportStatus(trackingCode: string, status: ReportStatus): Promise<boolean> {
    const result = await this.#pool.query(
      `UPDATE public_report SET status = $2, updated_at = now() WHERE tracking_code = $1`,
      [trackingCode, status],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async setSuggestionStatus(suggestionId: string, status: SuggestionStatus): Promise<boolean> {
    const result = await this.#pool.query(
      `UPDATE public_suggestion SET status = $2, updated_at = now() WHERE suggestion_id = $1`,
      [suggestionId, status],
    );
    return (result.rowCount ?? 0) > 0;
  }
}

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------

type AuthOk = { ok: true; playerId: string };
type AuthFail = { ok: false; status: 401 | 403 };

async function authorize(
  request: FastifyRequest,
  principals: PlayerPrincipalResolver,
): Promise<AuthOk | AuthFail> {
  const principal = await principals.resolve(request);
  if (principal === null) return { ok: false, status: 401 };
  return { ok: true, playerId: principal.playerId };
}

async function optionalPrincipal(
  request: FastifyRequest,
  principals: PlayerPrincipalResolver,
): Promise<string | null> {
  const principal = await principals.resolve(request);
  return principal?.playerId ?? null;
}

async function consumeRateLimit(
  pool: Pool,
  scope: string,
  limit: number,
  windowMs: number,
  now: Date,
): Promise<boolean> {
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const result = await pool.query<{ attempts: number }>(
    `INSERT INTO auth_rate_limit (scope, window_start, attempts)
     VALUES ($1, $2, 1)
     ON CONFLICT (scope, window_start)
     DO UPDATE SET attempts = auth_rate_limit.attempts + 1
     RETURNING attempts`,
    [scope, windowStart],
  );
  return (result.rows[0]?.attempts ?? limit + 1) <= limit;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function registerPortalRoutes(
  app: FastifyInstance,
  options: PortalRouteOptions & { readonly pool: Pool },
): void {
  const { service, principals, admins, pool } = options;
  const now = options.now ?? (() => new Date());

  app.get('/public/status', async (_request, reply) => {
    reply.header('cache-control', 'public, max-age=15');
    return service.status();
  });

  app.get('/public/stats', async (_request, reply) => {
    reply.header('cache-control', 'public, max-age=30');
    return service.stats();
  });

  app.get<{ Querystring: Record<string, unknown> }>('/public/debates', async (request, reply) => {
    const query = parseDebateQuery(request.query);
    if (query === null) return reply.code(400).send({ error: 'invalid_query' });
    reply.header('cache-control', 'public, max-age=15');
    return service.listDebates(query);
  });

  app.get<{ Params: { slug: string } }>('/public/debates/:slug', async (request, reply) => {
    if (!SLUG_PATTERN.test(request.params.slug)) {
      return reply.code(404).send({ error: 'debate_not_found' });
    }
    const viewerId = await optionalPrincipal(request, principals);
    const debate = await service.getDebate(request.params.slug, viewerId);
    if (debate === null) return reply.code(404).send({ error: 'debate_not_found' });
    return debate;
  });

  app.post<{ Body: unknown }>('/public/debates', async (request, reply) => {
    const auth = await authorize(request, principals);
    if (!auth.ok) {
      return reply
        .code(auth.status)
        .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
    }
    const parsed = parseNewDebate(request.body);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    const ip = request.ip.replace(/^::ffff:/, '');
    const allowed =
      (await consumeRateLimit(
        pool,
        `debate:character:${auth.playerId}`,
        3,
        60 * 60 * 1_000,
        now(),
      )) && (await consumeRateLimit(pool, `debate:ip:${ip}`, 5, 60 * 60 * 1_000, now()));
    if (!allowed) return reply.code(429).send({ error: 'rate_limited' });
    const created = await service.createDebate(auth.playerId, parsed.input, ip);
    return reply.code(201).send({ slug: created.slug, status: 'published' });
  });

  app.post<{ Params: { slug: string }; Body: unknown }>(
    '/public/debates/:slug/replies',
    async (request, reply) => {
      if (!SLUG_PATTERN.test(request.params.slug)) {
        return reply.code(404).send({ error: 'debate_not_found' });
      }
      const auth = await authorize(request, principals);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      const body =
        typeof request.body === 'object' && request.body !== null
          ? (request.body as Record<string, unknown>)
          : {};
      if (!exactKeys(body, ['body'])) return reply.code(400).send({ error: 'invalid_request' });
      const replyBody = text(body['body'], 2, 4000);
      if (replyBody === null) return reply.code(400).send({ error: 'invalid_body' });
      if (
        !(await consumeRateLimit(
          pool,
          `reply:character:${auth.playerId}`,
          10,
          60 * 60 * 1_000,
          now(),
        ))
      ) {
        return reply.code(429).send({ error: 'rate_limited' });
      }
      const result = await service.addReply(request.params.slug, auth.playerId, replyBody);
      if (result === 'not_found') return reply.code(404).send({ error: 'debate_not_found' });
      if (result === 'locked') return reply.code(409).send({ error: 'debate_locked' });
      return reply.code(201).send({ status: 'published' });
    },
  );

  app.post<{ Params: { slug: string } }>(
    '/public/debates/:slug/reactions',
    async (request, reply) => {
      if (!SLUG_PATTERN.test(request.params.slug)) {
        return reply.code(404).send({ error: 'debate_not_found' });
      }
      const auth = await authorize(request, principals);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      if (
        !(await consumeRateLimit(
          pool,
          `reaction:character:${auth.playerId}`,
          60,
          60 * 60 * 1_000,
          now(),
        ))
      ) {
        return reply.code(429).send({ error: 'rate_limited' });
      }
      const result = await service.toggleReaction(request.params.slug, auth.playerId);
      if (result === null) return reply.code(404).send({ error: 'debate_not_found' });
      return result;
    },
  );

  app.post<{ Body: unknown }>('/public/reports', async (request, reply) => {
    const auth = await authorize(request, principals);
    if (!auth.ok) {
      return reply
        .code(auth.status)
        .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
    }
    const parsed = parseNewReport(request.body);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    if (
      !(await consumeRateLimit(
        pool,
        `report:character:${auth.playerId}`,
        5,
        60 * 60 * 1_000,
        now(),
      ))
    ) {
      return reply.code(429).send({ error: 'rate_limited' });
    }
    const receipt = await service.createReport(auth.playerId, parsed.input);
    return reply.code(201).send(receipt);
  });

  app.get('/public/reports/mine', async (request, reply) => {
    const auth = await authorize(request, principals);
    if (!auth.ok) {
      return reply
        .code(auth.status)
        .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
    }
    return { items: await service.listOwnReports(auth.playerId) };
  });

  app.post<{ Body: unknown }>('/public/suggestions', async (request, reply) => {
    const auth = await authorize(request, principals);
    if (!auth.ok) {
      return reply
        .code(auth.status)
        .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
    }
    const parsed = parseNewSuggestion(request.body);
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error });
    if (
      !(await consumeRateLimit(
        pool,
        `suggestion:character:${auth.playerId}`,
        5,
        24 * 60 * 60 * 1_000,
        now(),
      ))
    ) {
      return reply.code(429).send({ error: 'rate_limited' });
    }
    const suggestion = await service.createSuggestion(auth.playerId, parsed.input);
    return reply.code(201).send({ suggestion });
  });

  app.get<{ Querystring: Record<string, unknown> }>(
    '/public/suggestions',
    async (request, reply) => {
      const query = parseSuggestionQuery(request.query);
      if (query === null) return reply.code(400).send({ error: 'invalid_query' });
      const viewerId = await optionalPrincipal(request, principals);
      reply.header('cache-control', 'public, max-age=15');
      return service.listSuggestions(query, viewerId);
    },
  );

  app.get('/public/suggestions/mine', async (request, reply) => {
    const auth = await authorize(request, principals);
    if (!auth.ok) {
      return reply
        .code(auth.status)
        .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
    }
    return { items: await service.listOwnSuggestions(auth.playerId) };
  });

  app.post<{ Params: { suggestionId: string } }>(
    '/public/suggestions/:suggestionId/votes',
    async (request, reply) => {
      if (!UUID_PATTERN.test(request.params.suggestionId)) {
        return reply.code(404).send({ error: 'suggestion_not_found' });
      }
      const auth = await authorize(request, principals);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      if (
        !(await consumeRateLimit(
          pool,
          `vote:character:${auth.playerId}`,
          60,
          60 * 60 * 1_000,
          now(),
        ))
      ) {
        return reply.code(429).send({ error: 'rate_limited' });
      }
      const result = await service.toggleVote(request.params.suggestionId, auth.playerId);
      if (result === 'not_found') return reply.code(404).send({ error: 'suggestion_not_found' });
      if (result === 'not_public') return reply.code(409).send({ error: 'suggestion_not_public' });
      if (result === 'own') return reply.code(409).send({ error: 'suggestion_own_vote' });
      return result;
    },
  );

  app.post<{ Params: { suggestionId: string }; Body: unknown }>(
    '/public/suggestions/:suggestionId/consent',
    async (request, reply) => {
      if (!UUID_PATTERN.test(request.params.suggestionId)) {
        return reply.code(404).send({ error: 'suggestion_not_found' });
      }
      const auth = await authorize(request, principals);
      if (!auth.ok) {
        return reply
          .code(auth.status)
          .send({ error: auth.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      const body =
        typeof request.body === 'object' && request.body !== null
          ? (request.body as Record<string, unknown>)
          : {};
      if (!exactKeys(body, ['consentPublic']) || typeof body['consentPublic'] !== 'boolean') {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const result = await service.setPublicConsent(
        request.params.suggestionId,
        auth.playerId,
        body['consentPublic'],
      );
      if (result === 'not_found') return reply.code(404).send({ error: 'suggestion_not_found' });
      return { consentPublic: body['consentPublic'] };
    },
  );

  const adminRequired = async (request: FastifyRequest): Promise<boolean> => {
    if (admins === undefined) return false;
    return (await admins.resolve(request)) !== null;
  };

  app.post<{ Params: { slug: string }; Body: unknown }>(
    '/public/admin/debates/:slug/moderate',
    async (request, reply) => {
      if (!(await adminRequired(request))) return reply.code(403).send({ error: 'forbidden' });
      const body =
        typeof request.body === 'object' && request.body !== null
          ? (request.body as Record<string, unknown>)
          : {};
      const action = body['action'];
      if (
        !exactKeys(body, ['action']) ||
        !['hide', 'publish', 'restore', 'lock', 'unlock', 'pin', 'unpin'].includes(String(action))
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const ok = await service.moderateDebate(
        request.params.slug,
        action as 'hide' | 'publish' | 'restore' | 'lock' | 'unlock' | 'pin' | 'unpin',
      );
      return ok ? { ok: true } : reply.code(404).send({ error: 'debate_not_found' });
    },
  );

  app.post<{ Params: { trackingCode: string }; Body: unknown }>(
    '/public/admin/reports/:trackingCode/status',
    async (request, reply) => {
      if (!(await adminRequired(request))) return reply.code(403).send({ error: 'forbidden' });
      const body =
        typeof request.body === 'object' && request.body !== null
          ? (request.body as Record<string, unknown>)
          : {};
      const status = body['status'];
      if (
        !exactKeys(body, ['status']) ||
        !['open', 'triaged', 'resolved', 'closed'].includes(String(status))
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const ok = await service.setReportStatus(request.params.trackingCode, status as ReportStatus);
      return ok ? { ok: true } : reply.code(404).send({ error: 'report_not_found' });
    },
  );

  app.post<{ Params: { suggestionId: string }; Body: unknown }>(
    '/public/admin/suggestions/:suggestionId/status',
    async (request, reply) => {
      if (!(await adminRequired(request))) return reply.code(403).send({ error: 'forbidden' });
      if (!UUID_PATTERN.test(request.params.suggestionId)) {
        return reply.code(404).send({ error: 'suggestion_not_found' });
      }
      const body =
        typeof request.body === 'object' && request.body !== null
          ? (request.body as Record<string, unknown>)
          : {};
      const status = body['status'];
      if (
        !exactKeys(body, ['status']) ||
        !SUGGESTION_STATUSES.includes(status as SuggestionStatus)
      ) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const ok = await service.setSuggestionStatus(
        request.params.suggestionId,
        status as SuggestionStatus,
      );
      return ok ? { ok: true } : reply.code(404).send({ error: 'suggestion_not_found' });
    },
  );
}
