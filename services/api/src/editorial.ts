/**
 * CMS editorial para noticias, anuncios, eventos y notas de versión.
 *
 * - Los borradores no son públicos. `scheduled` aparece cuando su fecha ya pasó.
 * - Cada escritura crea una revisión y exige la versión esperada.
 * - El cuerpo se guarda en Markdown y se sirve saneado por `@nemesis/domain`.
 */
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { renderMarkdown } from '@nemesis/domain';
import type { AdminActor, AdminAuthStore } from './adminAuth.js';

export type EditorialKind = 'news' | 'announcement' | 'event' | 'release';
export type EditorialStatus = 'draft' | 'scheduled' | 'published' | 'archived';
export const EDITORIAL_KINDS: readonly EditorialKind[] = [
  'news',
  'announcement',
  'event',
  'release',
];
const CATEGORIES: Readonly<Record<EditorialKind, readonly string[]>> = {
  news: ['anuncio', 'desarrollo', 'comunidad', 'mundo', 'evento', 'mantenimiento'],
  announcement: ['general', 'servicio', 'mantenimiento', 'seguridad', 'cuenta', 'comunidad'],
  event: ['comunidad', 'mundo', 'economia', 'cultura', 'tutorial'],
  release: ['version', 'parche', 'mantenimiento'],
};

export interface EditorialEntry {
  readonly id: string;
  readonly kind: EditorialKind;
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly bodyHtml: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly coverImageUrl: string | null;
  readonly author: string;
  readonly status: EditorialStatus;
  readonly publishedAt: string | null;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly version: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface EditorialInput {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly bodyMarkdown: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly coverImageUrl: string | null;
  readonly author: string;
  readonly status: EditorialStatus;
  readonly publishedAt: Date | null;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export type EditorialValidation =
  | { readonly ok: true; readonly input: EditorialInput }
  | { readonly ok: false; readonly error: string; readonly field?: string };

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function text(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length >= min && trimmed.length <= max ? trimmed : null;
}

function date(value: unknown): Date | null {
  if (typeof value !== 'string' || value === '') return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function list(value: unknown, maxItems: number, maxLength: number): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const result: string[] = [];
  for (const item of value) {
    const entry = text(item, 1, maxLength);
    if (entry === null) return null;
    result.push(entry);
  }
  return result;
}

function metadataFor(kind: EditorialKind, value: unknown): Record<string, unknown> | null {
  const source =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  if (kind === 'news') {
    const featured = source['featured'];
    const minutes = source['readingMinutes'];
    if (featured !== undefined && typeof featured !== 'boolean') return null;
    if (
      minutes !== undefined &&
      (!Number.isInteger(minutes) || Number(minutes) < 1 || Number(minutes) > 60)
    ) {
      return null;
    }
    return { featured: featured ?? false, readingMinutes: minutes ?? 3 };
  }
  if (kind === 'announcement') {
    const priority = String(source['priority'] ?? 'normal');
    const audience = String(source['audience'] ?? 'all');
    if (!['normal', 'important', 'critical'].includes(priority)) return null;
    if (!['all', 'new', 'veterans'].includes(audience)) return null;
    const expiresAt = source['expiresAt'] == null ? null : date(source['expiresAt']);
    if (source['expiresAt'] != null && expiresAt === null) return null;
    return { priority, audience, expiresAt: expiresAt?.toISOString() ?? null };
  }
  if (kind === 'event') {
    const startsAt = date(source['startsAt']);
    const endsAt = date(source['endsAt']);
    if (startsAt === null || endsAt === null || endsAt <= startsAt) return null;
    const requirements = list(source['requirements'], 10, 200);
    if (requirements === null) return null;
    return {
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      territory: source['territory'] == null ? null : text(source['territory'], 1, 120),
      requirements,
      participation: source['participation'] == null ? null : text(source['participation'], 1, 500),
    };
  }
  const version = text(source['version'], 1, 40);
  const features = list(source['features'], 50, 300);
  const fixes = list(source['fixes'], 50, 300);
  const known = list(source['known'], 50, 300);
  if (version === null || features === null || fixes === null || known === null) return null;
  return { version, features, fixes, known };
}

export function parseEditorialInput(
  kind: EditorialKind,
  body: unknown,
  now: Date,
): EditorialValidation {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'invalid_request' };
  }
  const source = body as Record<string, unknown>;
  const allowed = [
    'slug',
    'title',
    'summary',
    'bodyMarkdown',
    'category',
    'tags',
    'coverImageUrl',
    'author',
    'status',
    'publishedAt',
    'metadata',
    'version',
  ];
  if (Object.keys(source).some((key) => !allowed.includes(key))) {
    return { ok: false, error: 'invalid_request' };
  }
  const title = text(source['title'], 3, 200);
  const summary = text(source['summary'], 3, 500);
  const bodyMarkdown = text(source['bodyMarkdown'], 1, 60_000);
  const category = text(source['category'], 1, 40);
  const author = text(source['author'], 1, 120);
  const tags = list(source['tags'], 10, 32);
  if (title === null) return { ok: false, error: 'invalid_title', field: 'title' };
  if (summary === null) return { ok: false, error: 'invalid_summary', field: 'summary' };
  if (bodyMarkdown === null) return { ok: false, error: 'invalid_body', field: 'bodyMarkdown' };
  if (category === null || !CATEGORIES[kind].includes(category)) {
    return { ok: false, error: 'invalid_category', field: 'category' };
  }
  if (author === null) return { ok: false, error: 'invalid_author', field: 'author' };
  if (tags === null) return { ok: false, error: 'invalid_tags', field: 'tags' };
  const rawCover = source['coverImageUrl'];
  const coverImageUrl = rawCover == null || rawCover === '' ? null : text(rawCover, 1, 500);
  if (rawCover != null && rawCover !== '' && coverImageUrl === null) {
    return { ok: false, error: 'invalid_cover', field: 'coverImageUrl' };
  }
  if (coverImageUrl !== null && !/^https:\/\/[^\s]+$/i.test(coverImageUrl)) {
    return { ok: false, error: 'invalid_cover', field: 'coverImageUrl' };
  }
  const status = String(source['status'] ?? 'draft') as EditorialStatus;
  if (!['draft', 'scheduled', 'published', 'archived'].includes(status)) {
    return { ok: false, error: 'invalid_status', field: 'status' };
  }
  const publishedAt =
    source['publishedAt'] == null || source['publishedAt'] === ''
      ? null
      : date(source['publishedAt']);
  if (source['publishedAt'] != null && source['publishedAt'] !== '' && publishedAt === null) {
    return { ok: false, error: 'invalid_published_at', field: 'publishedAt' };
  }
  if (status === 'published' && (publishedAt === null || publishedAt > now)) {
    return { ok: false, error: 'invalid_published_at', field: 'publishedAt' };
  }
  if (status === 'scheduled' && (publishedAt === null || publishedAt <= now)) {
    return { ok: false, error: 'invalid_published_at', field: 'publishedAt' };
  }
  const metadata = metadataFor(kind, source['metadata']);
  if (metadata === null) return { ok: false, error: 'invalid_metadata', field: 'metadata' };
  const rawSlug = text(source['slug'], 3, 120);
  if (rawSlug === null) return { ok: false, error: 'invalid_slug', field: 'slug' };
  const slug = slugify(rawSlug);
  if (slug.length < 3) return { ok: false, error: 'invalid_slug', field: 'slug' };
  return {
    ok: true,
    input: {
      slug,
      title,
      summary,
      bodyMarkdown,
      category,
      tags,
      coverImageUrl,
      author,
      status,
      publishedAt,
      metadata,
    },
  };
}

interface EntryRow {
  entry_id: string;
  kind: EditorialKind;
  slug: string;
  title: string;
  summary: string;
  body_markdown: string;
  category: string;
  tags: string[];
  cover_image_url: string | null;
  author: string;
  status: EditorialStatus;
  published_at: Date | null;
  metadata: Record<string, unknown>;
  version: number;
  created_at: Date;
  updated_at: Date;
}

function entryFrom(row: EntryRow): EditorialEntry {
  return {
    id: row.entry_id,
    kind: row.kind,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    bodyMarkdown: row.body_markdown,
    bodyHtml: renderMarkdown(row.body_markdown),
    category: row.category,
    tags: row.tags,
    coverImageUrl: row.cover_image_url,
    author: row.author,
    status: row.status,
    publishedAt: row.published_at?.toISOString() ?? null,
    metadata: row.metadata,
    version: row.version,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const SELECT = `SELECT entry_id, kind, slug, title, summary, body_markdown, category, tags,
                       cover_image_url, author, status, published_at, metadata, version,
                       created_at, updated_at
                  FROM editorial_entry`;

export interface EditorialPage {
  readonly items: readonly EditorialEntry[];
  readonly page: number;
  readonly hasMore: boolean;
}

export interface EditorialQuery {
  readonly page: number;
  readonly pageSize: number;
  readonly category: string;
  readonly q: string;
}

export class EditorialStore {
  readonly #pool: Pool;
  readonly #admin: AdminAuthStore | undefined;

  constructor(pool: Pool, admin?: AdminAuthStore) {
    this.#pool = pool;
    this.#admin = admin;
  }

  async listPublic(kind: EditorialKind, query: EditorialQuery): Promise<EditorialPage> {
    const params: unknown[] = [kind];
    const conditions = [
      `kind = $1`,
      `(status = 'published' OR (status = 'scheduled' AND published_at <= now()))`,
    ];
    if (query.category !== '') {
      params.push(query.category);
      conditions.push(`category = $${params.length}`);
    }
    if (query.q !== '') {
      params.push(`%${query.q}%`);
      conditions.push(`(title ILIKE $${params.length} OR summary ILIKE $${params.length})`);
    }
    params.push(query.pageSize + 1, (query.page - 1) * query.pageSize);
    const result = await this.#pool.query<EntryRow>(
      `${SELECT} WHERE ${conditions.join(' AND ')}
       ORDER BY published_at DESC NULLS LAST, created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return {
      items: result.rows.slice(0, query.pageSize).map(entryFrom),
      page: query.page,
      hasMore: result.rows.length > query.pageSize,
    };
  }

  async getPublic(kind: EditorialKind, slug: string): Promise<EditorialEntry | null> {
    const result = await this.#pool.query<EntryRow>(
      `${SELECT} WHERE kind = $1 AND slug = $2
        AND (status = 'published' OR (status = 'scheduled' AND published_at <= now()))`,
      [kind, slug],
    );
    return result.rows[0] === undefined ? null : entryFrom(result.rows[0]);
  }

  async listAdmin(
    kind: EditorialKind | null,
    status: EditorialStatus | null,
    page: number,
  ): Promise<EditorialPage> {
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (kind !== null) {
      params.push(kind);
      conditions.push(`kind = $${params.length}`);
    }
    if (status !== null) {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }
    params.push(26, (page - 1) * 25);
    const result = await this.#pool.query<EntryRow>(
      `${SELECT} ${conditions.length === 0 ? '' : `WHERE ${conditions.join(' AND ')}`}
       ORDER BY updated_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return {
      items: result.rows.slice(0, 25).map(entryFrom),
      page,
      hasMore: result.rows.length > 25,
    };
  }

  async getAdmin(id: string): Promise<EditorialEntry | null> {
    const result = await this.#pool.query<EntryRow>(`${SELECT} WHERE entry_id = $1`, [id]);
    return result.rows[0] === undefined ? null : entryFrom(result.rows[0]);
  }

  async create(
    actor: AdminActor,
    kind: EditorialKind,
    input: EditorialInput,
  ): Promise<EditorialEntry> {
    const now = new Date();
    const result = await this.#pool.query<EntryRow>(
      `INSERT INTO editorial_entry
         (entry_id, kind, slug, title, summary, body_markdown, category, tags, cover_image_url,
          author, status, published_at, metadata, version, created_at, updated_at, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,1,$14,$14,$15,$15)
       RETURNING entry_id, kind, slug, title, summary, body_markdown, category, tags,
                 cover_image_url, author, status, published_at, metadata, version, created_at, updated_at`,
      [
        randomUUID(),
        kind,
        input.slug,
        input.title,
        input.summary,
        input.bodyMarkdown,
        input.category,
        input.tags,
        input.coverImageUrl,
        input.author,
        input.status,
        input.publishedAt,
        JSON.stringify(input.metadata),
        now,
        actor.id,
      ],
    );
    const entry = entryFrom(result.rows[0]!);
    await this.snapshot(entry, actor.id);
    await this.#admin?.audit(actor, 'content.create', 'editorial', entry.id, null, null, entry);
    return entry;
  }

  async update(
    actor: AdminActor,
    id: string,
    input: EditorialInput,
    expectedVersion: number,
  ): Promise<EditorialEntry | 'conflict' | 'not_found'> {
    const result = await this.#pool.query<EntryRow>(
      `UPDATE editorial_entry
          SET slug = $3, title = $4, summary = $5, body_markdown = $6, category = $7,
              tags = $8, cover_image_url = $9, author = $10, status = $11, published_at = $12,
              metadata = $13, version = version + 1, updated_at = $14, updated_by = $15
        WHERE entry_id = $1 AND version = $2
        RETURNING entry_id, kind, slug, title, summary, body_markdown, category, tags,
                  cover_image_url, author, status, published_at, metadata, version, created_at, updated_at`,
      [
        id,
        expectedVersion,
        input.slug,
        input.title,
        input.summary,
        input.bodyMarkdown,
        input.category,
        input.tags,
        input.coverImageUrl,
        input.author,
        input.status,
        input.publishedAt,
        JSON.stringify(input.metadata),
        new Date(),
        actor.id,
      ],
    );
    if (result.rows[0] === undefined) {
      const exists = await this.#pool.query(`SELECT 1 FROM editorial_entry WHERE entry_id = $1`, [
        id,
      ]);
      return exists.rowCount === 0 ? 'not_found' : 'conflict';
    }
    const entry = entryFrom(result.rows[0]);
    await this.snapshot(entry, actor.id);
    await this.#admin?.audit(actor, 'content.update', 'editorial', entry.id, null, null, entry);
    return entry;
  }

  async setStatus(
    actor: AdminActor,
    id: string,
    status: EditorialStatus,
    publishedAt: Date | null,
    expectedVersion: number,
  ): Promise<EditorialEntry | 'conflict' | 'not_found'> {
    const result = await this.#pool.query<EntryRow>(
      `UPDATE editorial_entry
          SET status = $3, published_at = $4, version = version + 1, updated_at = $5, updated_by = $6
        WHERE entry_id = $1 AND version = $2
        RETURNING entry_id, kind, slug, title, summary, body_markdown, category, tags,
                  cover_image_url, author, status, published_at, metadata, version, created_at, updated_at`,
      [id, expectedVersion, status, publishedAt, new Date(), actor.id],
    );
    if (result.rows[0] === undefined) {
      const exists = await this.#pool.query(`SELECT 1 FROM editorial_entry WHERE entry_id = $1`, [
        id,
      ]);
      return exists.rowCount === 0 ? 'not_found' : 'conflict';
    }
    const entry = entryFrom(result.rows[0]);
    await this.snapshot(entry, actor.id);
    await this.#admin?.audit(actor, `content.${status}`, 'editorial', entry.id, null, null, entry);
    return entry;
  }

  async revisions(
    id: string,
  ): Promise<readonly { version: number; createdAt: string; authorId: string }[]> {
    const result = await this.#pool.query<{ version: number; created_at: Date; author_id: string }>(
      `SELECT version, created_at, author_id FROM editorial_revision
        WHERE entry_id = $1 ORDER BY version DESC LIMIT 50`,
      [id],
    );
    return result.rows.map((row) => ({
      version: row.version,
      createdAt: row.created_at.toISOString(),
      authorId: row.author_id,
    }));
  }

  async snapshot(entry: EditorialEntry, authorId: string): Promise<void> {
    await this.#pool.query(
      `INSERT INTO editorial_revision (entry_id, version, snapshot, author_id)
       VALUES ($1, $2, $3, $4) ON CONFLICT (entry_id, version) DO NOTHING`,
      [entry.id, entry.version, JSON.stringify(entry), authorId],
    );
  }

  async seed(
    entries: readonly {
      kind: EditorialKind;
      slug: string;
      title: string;
      summary: string;
      bodyMarkdown: string;
      category: string;
      tags?: readonly string[];
      author: string;
      publishedAt: string;
      metadata?: Record<string, unknown>;
    }[],
  ): Promise<number> {
    let inserted = 0;
    for (const entry of entries) {
      const result = await this.#pool.query(
        `INSERT INTO editorial_entry
           (entry_id, kind, slug, title, summary, body_markdown, category, tags, author,
            status, published_at, metadata, version, created_by, updated_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'published',$10,$11,1,'seed','seed')
         ON CONFLICT (kind, slug) DO NOTHING`,
        [
          randomUUID(),
          entry.kind,
          entry.slug,
          entry.title,
          entry.summary,
          entry.bodyMarkdown,
          entry.category,
          entry.tags ?? [],
          entry.author,
          new Date(entry.publishedAt),
          JSON.stringify(entry.metadata ?? {}),
        ],
      );
      inserted += result.rowCount ?? 0;
    }
    return inserted;
  }
}

export interface EditorialRouteOptions {
  readonly service: EditorialStore;
}

export function registerEditorialPublicRoutes(
  app: FastifyInstance,
  options: EditorialRouteOptions,
): void {
  app.get('/public/content/:kind', async (request, reply) => {
    const { kind: rawKind } = request.params as { kind: string };
    if (!EDITORIAL_KINDS.includes(rawKind as EditorialKind)) {
      return reply.code(404).send({ error: 'not_found' });
    }
    const query = request.query as Record<string, unknown>;
    const page = Math.max(1, Math.min(1000, Number(query['page'] ?? '1') || 1));
    const pageSize = Math.max(1, Math.min(50, Number(query['pageSize'] ?? '10') || 10));
    const category = typeof query['category'] === 'string' ? query['category'].slice(0, 40) : '';
    const q = typeof query['q'] === 'string' ? query['q'].slice(0, 80) : '';
    return reply.send(
      await options.service.listPublic(rawKind as EditorialKind, {
        page,
        pageSize,
        category,
        q,
      }),
    );
  });

  app.get('/public/content/:kind/:slug', async (request, reply) => {
    const { kind: rawKind, slug } = request.params as { kind: string; slug: string };
    if (!EDITORIAL_KINDS.includes(rawKind as EditorialKind)) {
      return reply.code(404).send({ error: 'not_found' });
    }
    const entry = await options.service.getPublic(rawKind as EditorialKind, slug);
    if (entry === null) return reply.code(404).send({ error: 'not_found' });
    return reply.send({ entry });
  });
}
