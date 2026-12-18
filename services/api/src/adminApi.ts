/**
 * API administrativa. Toda ruta exige sesión con MFA, permiso explícito,
 * origen válido y CSRF en mutaciones. Nunca se autoriza con sesión de jugador.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import {
  requireAdmin,
  type AdminAuthRouteOptions,
  type AdminAuthStore,
  type AdminPermission,
  type AdminSession,
} from './adminAuth.js';
import {
  parseEditorialInput,
  type EditorialKind,
  type EditorialStatus,
  type EditorialStore,
} from './editorial.js';
import type { PublicPortalService, ReportStatus, SuggestionStatus } from './portal.js';

const REPORT_STATUSES: readonly ReportStatus[] = ['open', 'triaged', 'resolved', 'closed'];
const SUGGESTION_STATUSES: readonly SuggestionStatus[] = [
  'review',
  'accepted',
  'rejected',
  'implemented',
];
const MODERATION_ACTIONS = [
  'hide',
  'publish',
  'restore',
  'lock',
  'unlock',
  'pin',
  'unpin',
] as const;
const CONTENT_STATUSES: readonly EditorialStatus[] = [
  'draft',
  'scheduled',
  'published',
  'archived',
];

function pageFrom(request: FastifyRequest): number {
  const raw = (request.query as Record<string, unknown>)['page'];
  const value = Number(raw ?? '1');
  return Number.isSafeInteger(value) && value >= 1 && value <= 1000 ? value : 1;
}

function bodyOf(body: unknown): Record<string, unknown> | null {
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;
}

export interface AdminRouteOptions {
  readonly auth: AdminAuthStore;
  readonly authOptions: AdminAuthRouteOptions;
  readonly portal: PublicPortalService;
  readonly editorial: EditorialStore;
  readonly pool: Pool;
}

export function registerAdminApiRoutes(app: FastifyInstance, options: AdminRouteOptions): void {
  const guard = (
    request: FastifyRequest,
    reply: FastifyReply,
    permission: AdminPermission,
    mutate: boolean,
  ): Promise<AdminSession | null> =>
    requireAdmin(request, reply, options.authOptions, permission, mutate);

  app.get('/admin/overview', async (request, reply) => {
    if ((await guard(request, reply, 'audit.read', false)) === null) return reply;
    return reply.send(await options.auth.overview());
  });

  app.get('/admin/audit', async (request, reply) => {
    if ((await guard(request, reply, 'audit.read', false)) === null) return reply;
    return reply.send(await options.auth.listAudit(pageFrom(request), 50));
  });

  app.get('/admin/reports', async (request, reply) => {
    if ((await guard(request, reply, 'reports.read', false)) === null) return reply;
    const query = request.query as Record<string, unknown>;
    const status =
      typeof query['status'] === 'string' &&
      REPORT_STATUSES.includes(query['status'] as ReportStatus)
        ? (query['status'] as ReportStatus)
        : null;
    const page = pageFrom(request);
    const search =
      typeof query['q'] === 'string' && query['q'].trim() !== '' ? query['q'].trim() : null;
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (status !== null) {
      params.push(status);
      conditions.push(`r.status = $${params.length}`);
    }
    if (search !== null) {
      params.push(`%${search}%`);
      conditions.push(
        `(r.tracking_code ILIKE $${params.length} OR r.title ILIKE $${params.length} OR r.description ILIKE $${params.length})`,
      );
    }
    params.push(51, (page - 1) * 50);
    const result = await options.pool.query<{
      tracking_code: string;
      category: string;
      title: string;
      description: string;
      steps: string | null;
      expected: string | null;
      actual: string | null;
      device: string | null;
      browser: string | null;
      status: ReportStatus;
      resolution: string | null;
      created_at: Date;
      updated_at: Date;
      reporter: string;
      notes: string;
    }>(
      `SELECT r.tracking_code, r.category, r.title, r.description, r.steps, r.expected, r.actual,
              r.device, r.browser, r.status, r.resolution, r.created_at, r.updated_at,
              c.name AS reporter,
              (SELECT count(*)::text FROM public_report_note n WHERE n.report_id = r.report_id) AS notes
         FROM public_report r
         JOIN character c ON c.character_id = r.reporter_character_id
         ${conditions.length === 0 ? '' : `WHERE ${conditions.join(' AND ')}`}
        ORDER BY r.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return reply.send({
      items: result.rows.slice(0, 50).map((row) => ({
        trackingCode: row.tracking_code,
        category: row.category,
        title: row.title,
        description: row.description,
        steps: row.steps,
        expected: row.expected,
        actual: row.actual,
        device: row.device,
        browser: row.browser,
        status: row.status,
        resolution: row.resolution,
        reporter: row.reporter,
        notes: Number(row.notes),
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      })),
      page,
      hasMore: result.rows.length > 50,
    });
  });

  app.get('/admin/reports/:code', async (request, reply) => {
    if ((await guard(request, reply, 'reports.read', false)) === null) return reply;
    const { code } = request.params as { code: string };
    const report = await options.pool.query<{
      report_id: string;
      tracking_code: string;
      category: string;
      title: string;
      description: string;
      steps: string | null;
      expected: string | null;
      actual: string | null;
      device: string | null;
      browser: string | null;
      status: ReportStatus;
      resolution: string | null;
      created_at: Date;
      updated_at: Date;
      reporter: string;
    }>(
      `SELECT r.*, c.name AS reporter FROM public_report r
         JOIN character c ON c.character_id = r.reporter_character_id
        WHERE r.tracking_code = $1`,
      [code],
    );
    const row = report.rows[0];
    if (row === undefined) return reply.code(404).send({ error: 'not_found' });
    const notes = await options.pool.query<{
      note_id: string;
      author_id: string;
      body: string;
      created_at: Date;
    }>(
      `SELECT note_id, author_id, body, created_at FROM public_report_note
        WHERE report_id = $1 ORDER BY created_at ASC`,
      [row.report_id],
    );
    return reply.send({
      trackingCode: row.tracking_code,
      category: row.category,
      title: row.title,
      description: row.description,
      steps: row.steps,
      expected: row.expected,
      actual: row.actual,
      device: row.device,
      browser: row.browser,
      status: row.status,
      resolution: row.resolution,
      reporter: row.reporter,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      notes: notes.rows.map((note) => ({
        id: note.note_id,
        authorId: note.author_id,
        body: note.body,
        createdAt: note.created_at.toISOString(),
      })),
    });
  });

  app.patch<{ Body: unknown }>('/admin/reports/:code', async (request, reply) => {
    const session = await guard(request, reply, 'reports.write', true);
    if (session === null) return reply;
    const body = bodyOf(request.body);
    if (body === null || Object.keys(body).some((key) => !['status', 'resolution'].includes(key))) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    const status = body['status'] === undefined ? undefined : String(body['status']);
    const resolution = body['resolution'];
    if (status !== undefined && !REPORT_STATUSES.includes(status as ReportStatus)) {
      return reply.code(400).send({ error: 'invalid_status' });
    }
    if (
      resolution !== undefined &&
      resolution !== null &&
      (typeof resolution !== 'string' || resolution.length > 4000)
    ) {
      return reply.code(400).send({ error: 'invalid_resolution' });
    }
    if (status === undefined && resolution === undefined) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    const { code } = request.params as { code: string };
    const before = await options.pool.query<{ status: ReportStatus; resolution: string | null }>(
      `SELECT status, resolution FROM public_report WHERE tracking_code = $1`,
      [code],
    );
    if (before.rows[0] === undefined) return reply.code(404).send({ error: 'not_found' });
    const updated = await options.pool.query<{ status: ReportStatus; resolution: string | null }>(
      `UPDATE public_report
          SET status = COALESCE($2, status), resolution = COALESCE($3, resolution), updated_at = now()
        WHERE tracking_code = $1 RETURNING status, resolution`,
      [code, status ?? null, resolution ?? null],
    );
    await options.auth.audit(
      session.actor,
      'report.update',
      'report',
      code,
      null,
      before.rows[0],
      updated.rows[0],
    );
    return reply.send({ trackingCode: code, ...updated.rows[0] });
  });

  app.post<{ Body: unknown }>('/admin/reports/:code/notes', async (request, reply) => {
    const session = await guard(request, reply, 'reports.write', true);
    if (session === null) return reply;
    const body = bodyOf(request.body);
    const text = body?.['body'];
    if (typeof text !== 'string' || text.trim().length < 1 || text.trim().length > 4000) {
      return reply.code(400).send({ error: 'invalid_body' });
    }
    const { code } = request.params as { code: string };
    const report = await options.pool.query<{ report_id: string }>(
      `SELECT report_id FROM public_report WHERE tracking_code = $1`,
      [code],
    );
    if (report.rows[0] === undefined) return reply.code(404).send({ error: 'not_found' });
    const note = await options.pool.query<{ note_id: string; created_at: Date }>(
      `INSERT INTO public_report_note (note_id, report_id, author_id, body)
       VALUES (gen_random_uuid(), $1, $2, $3) RETURNING note_id, created_at`,
      [report.rows[0].report_id, session.actor.id, text.trim()],
    );
    await options.auth.audit(session.actor, 'report.note', 'report', code, null, null, {
      noteId: note.rows[0]?.note_id,
    });
    return reply.code(201).send({
      id: note.rows[0]?.note_id,
      createdAt: note.rows[0]?.created_at.toISOString(),
    });
  });

  app.get('/admin/suggestions', async (request, reply) => {
    if ((await guard(request, reply, 'suggestions.read', false)) === null) return reply;
    const page = pageFrom(request);
    const result = await options.pool.query<{
      suggestion_id: string;
      category: string;
      title: string;
      body: string;
      status: SuggestionStatus;
      consent_public: boolean;
      vote_count: number;
      created_at: Date;
      updated_at: Date;
      author: string;
    }>(
      `SELECT s.suggestion_id, s.category, s.title, s.body, s.status, s.consent_public,
              s.vote_count, s.created_at, s.updated_at, c.name AS author
         FROM public_suggestion s
         JOIN character c ON c.character_id = s.author_character_id
        ORDER BY s.created_at DESC LIMIT 51 OFFSET $1`,
      [(page - 1) * 50],
    );
    return reply.send({
      items: result.rows.slice(0, 50).map((row) => ({
        id: row.suggestion_id,
        category: row.category,
        title: row.title,
        body: row.body,
        status: row.status,
        consentPublic: row.consent_public,
        voteCount: row.vote_count,
        author: row.author,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      })),
      page,
      hasMore: result.rows.length > 50,
    });
  });

  app.patch<{ Body: unknown }>('/admin/suggestions/:id', async (request, reply) => {
    const session = await guard(request, reply, 'suggestions.write', true);
    if (session === null) return reply;
    const status = bodyOf(request.body)?.['status'];
    if (typeof status !== 'string' || !SUGGESTION_STATUSES.includes(status as SuggestionStatus)) {
      return reply.code(400).send({ error: 'invalid_status' });
    }
    const { id } = request.params as { id: string };
    if (!(await options.portal.setSuggestionStatus(id, status as SuggestionStatus))) {
      return reply.code(404).send({ error: 'not_found' });
    }
    await options.auth.audit(session.actor, 'suggestion.status', 'suggestion', id, null, null, {
      status,
    });
    return reply.send({ id, status });
  });

  app.get('/admin/debates', async (request, reply) => {
    if ((await guard(request, reply, 'moderation.read', false)) === null) return reply;
    const page = pageFrom(request);
    const result = await options.pool.query<{
      slug: string;
      title: string;
      category: string;
      status: string;
      pinned: boolean;
      reply_count: number;
      reaction_count: number;
      created_at: Date;
      last_activity_at: Date;
      author: string;
    }>(
      `SELECT t.slug, t.title, t.category, t.status, t.pinned, t.reply_count, t.reaction_count,
              t.created_at, t.last_activity_at, c.name AS author
         FROM community_thread t
         JOIN character c ON c.character_id = t.author_character_id
        ORDER BY t.last_activity_at DESC LIMIT 51 OFFSET $1`,
      [(page - 1) * 50],
    );
    return reply.send({
      items: result.rows.slice(0, 50).map((row) => ({
        slug: row.slug,
        title: row.title,
        category: row.category,
        status: row.status,
        pinned: row.pinned,
        replyCount: row.reply_count,
        reactionCount: row.reaction_count,
        author: row.author,
        createdAt: row.created_at.toISOString(),
        lastActivityAt: row.last_activity_at.toISOString(),
      })),
      page,
      hasMore: result.rows.length > 50,
    });
  });

  app.post<{ Body: unknown }>('/admin/debates/:slug/moderate', async (request, reply) => {
    const session = await guard(request, reply, 'moderation.write', true);
    if (session === null) return reply;
    const body = bodyOf(request.body);
    const action = body?.['action'];
    const reason = body?.['reason'];
    if (
      typeof action !== 'string' ||
      !MODERATION_ACTIONS.includes(action as (typeof MODERATION_ACTIONS)[number])
    ) {
      return reply.code(400).send({ error: 'invalid_action' });
    }
    if (
      reason !== undefined &&
      reason !== null &&
      (typeof reason !== 'string' || reason.length > 500)
    ) {
      return reply.code(400).send({ error: 'invalid_reason' });
    }
    const { slug } = request.params as { slug: string };
    if (
      !(await options.portal.moderateDebate(slug, action as (typeof MODERATION_ACTIONS)[number]))
    ) {
      return reply.code(404).send({ error: 'not_found' });
    }
    await options.auth.audit(
      session.actor,
      `debate.${action}`,
      'debate',
      slug,
      typeof reason === 'string' ? reason : null,
      null,
      { action },
    );
    return reply.send({ slug, action });
  });

  app.get('/admin/content', async (request, reply) => {
    if ((await guard(request, reply, 'content.read', false)) === null) return reply;
    const query = request.query as Record<string, unknown>;
    const kind = typeof query['kind'] === 'string' ? (query['kind'] as EditorialKind) : null;
    const status =
      typeof query['status'] === 'string' ? (query['status'] as EditorialStatus) : null;
    if (kind !== null && !['news', 'announcement', 'event', 'release'].includes(kind)) {
      return reply.code(400).send({ error: 'invalid_kind' });
    }
    if (status !== null && !CONTENT_STATUSES.includes(status)) {
      return reply.code(400).send({ error: 'invalid_status' });
    }
    return reply.send(await options.editorial.listAdmin(kind, status, pageFrom(request)));
  });

  app.get('/admin/content/:id', async (request, reply) => {
    if ((await guard(request, reply, 'content.read', false)) === null) return reply;
    const { id } = request.params as { id: string };
    const entry = await options.editorial.getAdmin(id);
    if (entry === null) return reply.code(404).send({ error: 'not_found' });
    return reply.send({ entry, revisions: await options.editorial.revisions(id) });
  });

  app.post<{ Body: unknown }>('/admin/content/:kind', async (request, reply) => {
    const session = await guard(request, reply, 'content.write', true);
    if (session === null) return reply;
    const { kind } = request.params as { kind: string };
    if (!['news', 'announcement', 'event', 'release'].includes(kind)) {
      return reply.code(400).send({ error: 'invalid_kind' });
    }
    const parsed = parseEditorialInput(kind as EditorialKind, request.body, new Date());
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error, field: parsed.field });
    if (parsed.input.status !== 'draft' && !session.actor.permissions.includes('content.publish')) {
      return reply.code(403).send({ error: 'forbidden' });
    }
    try {
      return reply.code(201).send({
        entry: await options.editorial.create(session.actor, kind as EditorialKind, parsed.input),
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        return reply.code(409).send({ error: 'slug_taken' });
      }
      throw error;
    }
  });

  app.patch<{ Body: unknown }>('/admin/content/:id', async (request, reply) => {
    const session = await guard(request, reply, 'content.write', true);
    if (session === null) return reply;
    const { id } = request.params as { id: string };
    const existing = await options.editorial.getAdmin(id);
    if (existing === null) return reply.code(404).send({ error: 'not_found' });
    const version = bodyOf(request.body)?.['version'];
    if (!Number.isInteger(version) || Number(version) < 1) {
      return reply.code(400).send({ error: 'invalid_version' });
    }
    const parsed = parseEditorialInput(existing.kind, request.body, new Date());
    if (!parsed.ok) return reply.code(400).send({ error: parsed.error, field: parsed.field });
    if (
      parsed.input.status !== 'draft' &&
      parsed.input.status !== existing.status &&
      !session.actor.permissions.includes('content.publish')
    ) {
      return reply.code(403).send({ error: 'forbidden' });
    }
    const result = await options.editorial.update(session.actor, id, parsed.input, Number(version));
    if (result === 'not_found') return reply.code(404).send({ error: 'not_found' });
    if (result === 'conflict') return reply.code(409).send({ error: 'version_conflict' });
    return reply.send({ entry: result });
  });

  app.post<{ Body: unknown }>('/admin/content/:id/status', async (request, reply) => {
    const session = await guard(request, reply, 'content.publish', true);
    if (session === null) return reply;
    const body = bodyOf(request.body);
    const status = body?.['status'];
    const version = body?.['version'];
    if (typeof status !== 'string' || !CONTENT_STATUSES.includes(status as EditorialStatus)) {
      return reply.code(400).send({ error: 'invalid_status' });
    }
    if (!Number.isInteger(version) || Number(version) < 1) {
      return reply.code(400).send({ error: 'invalid_version' });
    }
    const { id } = request.params as { id: string };
    const existing = await options.editorial.getAdmin(id);
    if (existing === null) return reply.code(404).send({ error: 'not_found' });
    let publishedAt = existing.publishedAt === null ? null : new Date(existing.publishedAt);
    if (status === 'published' && publishedAt === null) publishedAt = new Date();
    if (status === 'published' && publishedAt !== null && publishedAt > new Date()) {
      return reply.code(400).send({ error: 'invalid_published_at' });
    }
    const result = await options.editorial.setStatus(
      session.actor,
      id,
      status as EditorialStatus,
      publishedAt,
      Number(version),
    );
    if (result === 'not_found') return reply.code(404).send({ error: 'not_found' });
    if (result === 'conflict') return reply.code(409).send({ error: 'version_conflict' });
    return reply.send({ entry: result });
  });
}
