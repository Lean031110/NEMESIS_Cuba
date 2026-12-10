/**
 * Identidad administrativa separada de la cuenta de jugador.
 *
 * Contraseña Argon2id + TOTP obligatorio (o código de recuperación de un solo
 * uso). Cookie `__Host-` HttpOnly, token con hash en BD, CSRF por sesión y
 * comprobación de `Origin` en cada mutación.
 */
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { readCookie, verifyPassword } from './auth.js';
import { decryptSecret, verifyTotp } from './adminCrypto.js';

export const ADMIN_SESSION_COOKIE = '__Host-nemesis_admin';
export const ADMIN_CSRF_COOKIE = '__Host-nemesis_admin_csrf';
export const ADMIN_CSRF_HEADER = 'x-admin-csrf-token';
const SESSION_TTL_MS = 8 * 60 * 60 * 1_000;
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$digTdgLnAGHJjwdvJHsJ/A$+qtnrqAQVQd1fxzkEhQPT/Qb0kazPdVxswpqY7i215o';

export type AdminRole = 'superadmin' | 'moderator' | 'editor' | 'auditor';

export type AdminPermission =
  | 'admin.manage'
  | 'content.read'
  | 'content.write'
  | 'content.publish'
  | 'moderation.read'
  | 'moderation.write'
  | 'reports.read'
  | 'reports.write'
  | 'suggestions.read'
  | 'suggestions.write'
  | 'audit.read';

const ROLE_PERMISSIONS: Readonly<Record<AdminRole, readonly AdminPermission[]>> = {
  superadmin: [
    'admin.manage',
    'content.read',
    'content.write',
    'content.publish',
    'moderation.read',
    'moderation.write',
    'reports.read',
    'reports.write',
    'suggestions.read',
    'suggestions.write',
    'audit.read',
  ],
  moderator: [
    'moderation.read',
    'moderation.write',
    'reports.read',
    'reports.write',
    'suggestions.read',
    'suggestions.write',
  ],
  editor: ['content.read', 'content.write', 'content.publish', 'audit.read'],
  auditor: ['moderation.read', 'reports.read', 'suggestions.read', 'content.read', 'audit.read'],
};

export interface AdminActor {
  readonly id: string;
  readonly username: string;
  readonly role: AdminRole;
  readonly permissions: readonly AdminPermission[];
}

export interface AdminSession {
  readonly sessionId: string;
  readonly actor: AdminActor;
  readonly csrfTokenHash: string;
  readonly expiresAt: Date;
}

export interface AdminLoginResult {
  readonly session: AdminSession;
  readonly token: string;
  readonly csrfToken: string;
}

export type AdminLoginFailure =
  'invalid_credentials' | 'invalid_mfa' | 'rate_limited' | 'admin_disabled' | 'mfa_unavailable';

interface AdminRow {
  admin_id: string;
  username: string;
  password_hash: string;
  role: AdminRole;
  totp_secret_encrypted: string;
  recovery_code_hashes: string[];
  disabled_at: Date | null;
}

function hashToken(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function sameHex(left: string, right: string): boolean {
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function actorFrom(row: { admin_id: string; username: string; role: AdminRole }): AdminActor {
  return {
    id: row.admin_id,
    username: row.username,
    role: row.role,
    permissions: ROLE_PERMISSIONS[row.role],
  };
}

export function hasPermission(actor: AdminActor, permission: AdminPermission): boolean {
  return actor.permissions.includes(permission);
}

export interface AdminAuthOptions {
  readonly pool: Pool;
  readonly secretKey: string;
  readonly now?: () => Date;
}

export class AdminAuthStore {
  readonly #pool: Pool;
  readonly #secretKey: string;
  readonly #now: () => Date;

  constructor(options: AdminAuthOptions) {
    this.#pool = options.pool;
    this.#secretKey = options.secretKey;
    this.#now = options.now ?? (() => new Date());
  }

  now(): Date {
    return this.#now();
  }

  async login(
    username: string,
    password: string,
    code: string,
    recoveryCode: string | null,
    ip: string,
  ): Promise<AdminLoginResult | AdminLoginFailure> {
    const now = this.#now();
    if (!(await this.consumeRateLimit(`admin:login:ip:${ip}`, 8, 15 * 60 * 1_000, now))) {
      return 'rate_limited';
    }
    const found = await this.#pool.query<AdminRow>(
      `SELECT admin_id, username, password_hash, role, totp_secret_encrypted,
              recovery_code_hashes, disabled_at
         FROM admin_account WHERE username_normalized = $1`,
      [username.trim().toLowerCase()],
    );
    const row = found.rows[0];
    const passwordOk = await verifyPassword(row?.password_hash ?? DUMMY_HASH, password);
    if (row === undefined || !passwordOk) return 'invalid_credentials';
    if (row.disabled_at !== null) return 'admin_disabled';

    if (recoveryCode !== null) {
      const digest = hashToken(recoveryCode.trim().toUpperCase());
      const consumed = await this.#pool.query(
        `UPDATE admin_account
            SET recovery_code_hashes = array_remove(recovery_code_hashes, $2),
                updated_at = $3
          WHERE admin_id = $1 AND $2 = ANY(recovery_code_hashes)
          RETURNING admin_id`,
        [row.admin_id, digest, now],
      );
      if (consumed.rowCount === 0) return 'invalid_mfa';
    } else {
      let secret: string;
      try {
        secret = decryptSecret(this.#secretKey, row.totp_secret_encrypted);
      } catch {
        return 'mfa_unavailable';
      }
      if (!verifyTotp(secret, code, now)) return 'invalid_mfa';
    }

    const token = randomBytes(32).toString('base64url');
    const csrfToken = randomBytes(32).toString('base64url');
    const sessionId = randomUUID();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    await this.#pool.query(
      `INSERT INTO admin_session
         (session_id, admin_id, token_hash, csrf_token_hash, created_at, last_seen_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $5, $6)`,
      [sessionId, row.admin_id, hashToken(token), hashToken(csrfToken), now, expiresAt],
    );
    await this.audit(actorFrom(row), 'admin.login', 'admin', row.admin_id, null, null, null);
    return {
      token,
      csrfToken,
      session: {
        sessionId,
        actor: actorFrom(row),
        csrfTokenHash: hashToken(csrfToken),
        expiresAt,
      },
    };
  }

  async getSession(token: string | null): Promise<AdminSession | null> {
    if (token === null || token === '') return null;
    const now = this.#now();
    const result = await this.#pool.query<{
      session_id: string;
      admin_id: string;
      username: string;
      role: AdminRole;
      csrf_token_hash: string;
      expires_at: Date;
      disabled_at: Date | null;
    }>(
      `SELECT s.session_id, a.admin_id, a.username, a.role, s.csrf_token_hash, s.expires_at, a.disabled_at
         FROM admin_session s
         JOIN admin_account a ON a.admin_id = s.admin_id
        WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > $2`,
      [hashToken(token), now],
    );
    const row = result.rows[0];
    if (row === undefined || row.disabled_at !== null) return null;
    await this.#pool.query(`UPDATE admin_session SET last_seen_at = $2 WHERE session_id = $1`, [
      row.session_id,
      now,
    ]);
    return {
      sessionId: row.session_id,
      actor: actorFrom(row),
      csrfTokenHash: row.csrf_token_hash,
      expiresAt: row.expires_at,
    };
  }

  async revoke(token: string | null): Promise<void> {
    if (token === null || token === '') return;
    await this.#pool.query(
      `UPDATE admin_session SET revoked_at = $2 WHERE token_hash = $1 AND revoked_at IS NULL`,
      [hashToken(token), this.#now()],
    );
  }

  csrfMatches(session: AdminSession, header: unknown): boolean {
    return (
      typeof header === 'string' &&
      header.length > 0 &&
      sameHex(session.csrfTokenHash, hashToken(header))
    );
  }

  async consumeRateLimit(
    scope: string,
    limit: number,
    windowMs: number,
    now: Date,
  ): Promise<boolean> {
    const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
    const result = await this.#pool.query<{ attempts: number }>(
      `INSERT INTO auth_rate_limit (scope, window_start, attempts)
       VALUES ($1, $2, 1)
       ON CONFLICT (scope, window_start)
       DO UPDATE SET attempts = auth_rate_limit.attempts + 1
       RETURNING attempts`,
      [scope, windowStart],
    );
    return (result.rows[0]?.attempts ?? limit + 1) <= limit;
  }

  async audit(
    actor: Pick<AdminActor, 'id' | 'role'>,
    action: string,
    targetType: string,
    targetId: string,
    reason: string | null,
    before: unknown,
    after: unknown,
  ): Promise<void> {
    await this.#pool.query(
      `INSERT INTO admin_audit
         (actor_id, actor_role, action, target_type, target_id, reason, before_state, after_state)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        actor.id,
        actor.role,
        action,
        targetType,
        targetId,
        reason,
        before === null ? null : JSON.stringify(before),
        after === null ? null : JSON.stringify(after),
      ],
    );
  }

  async listAudit(
    page: number,
    pageSize: number,
  ): Promise<{ items: readonly Record<string, unknown>[]; page: number; hasMore: boolean }> {
    const result = await this.#pool.query<{
      audit_id: string;
      actor_id: string;
      actor_role: string;
      action: string;
      target_type: string;
      target_id: string;
      reason: string | null;
      created_at: Date;
    }>(
      `SELECT audit_id, actor_id, actor_role, action, target_type, target_id, reason, created_at
         FROM admin_audit ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
      [pageSize + 1, (page - 1) * pageSize],
    );
    return {
      items: result.rows.slice(0, pageSize).map((row) => ({
        id: String(row.audit_id),
        actorId: row.actor_id,
        actorRole: row.actor_role,
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
        reason: row.reason,
        createdAt: row.created_at.toISOString(),
      })),
      page,
      hasMore: result.rows.length > pageSize,
    };
  }

  async overview(): Promise<Record<string, unknown>> {
    const [counts, content, recent] = await Promise.all([
      this.#pool.query<{
        accounts: string;
        characters: string;
        reports_open: string;
        suggestions_review: string;
        threads_hidden: string;
        presences: string;
      }>(
        `SELECT
           (SELECT count(*) FROM account)::text AS accounts,
           (SELECT count(*) FROM character)::text AS characters,
           (SELECT count(*) FROM public_report WHERE status IN ('open','triaged'))::text AS reports_open,
           (SELECT count(*) FROM public_suggestion WHERE status = 'review')::text AS suggestions_review,
           (SELECT count(*) FROM community_thread WHERE status = 'hidden')::text AS threads_hidden,
           (SELECT count(DISTINCT character_id) FROM player_presence
             WHERE disconnected_at IS NULL AND expires_at > now())::text AS presences`,
      ),
      this.#pool.query<{ kind: string; status: string; count: string }>(
        `SELECT kind, status, count(*)::text AS count FROM editorial_entry GROUP BY kind, status`,
      ),
      this.#pool.query<{
        audit_id: string;
        actor_id: string;
        action: string;
        target_type: string;
        target_id: string;
        created_at: Date;
      }>(
        `SELECT audit_id, actor_id, action, target_type, target_id, created_at
           FROM admin_audit ORDER BY created_at DESC LIMIT 8`,
      ),
    ]);
    const row = counts.rows[0];
    return {
      updatedAt: this.#now().toISOString(),
      accounts: Number(row?.accounts ?? '0'),
      characters: Number(row?.characters ?? '0'),
      reportsOpen: Number(row?.reports_open ?? '0'),
      suggestionsInReview: Number(row?.suggestions_review ?? '0'),
      hiddenThreads: Number(row?.threads_hidden ?? '0'),
      playersOnline: Number(row?.presences ?? '0'),
      content: content.rows.map((entry) => ({
        kind: entry.kind,
        status: entry.status,
        count: Number(entry.count),
      })),
      recentAudit: recent.rows.map((entry) => ({
        id: String(entry.audit_id),
        actorId: entry.actor_id,
        action: entry.action,
        targetType: entry.target_type,
        targetId: entry.target_id,
        createdAt: entry.created_at.toISOString(),
      })),
    };
  }
}

function cookie(name: string, value: string, maxAgeSeconds: number, httpOnly: boolean): string {
  const parts = [
    `${name}=${value}`,
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    'Secure',
    'SameSite=Strict',
  ];
  if (httpOnly) parts.splice(3, 0, 'HttpOnly');
  return parts.join('; ');
}

function appendCookie(reply: FastifyReply, value: string): void {
  const previous = reply.getHeader('set-cookie');
  if (previous === undefined) {
    reply.header('set-cookie', value);
    return;
  }
  const list = Array.isArray(previous) ? previous.map(String) : [String(previous)];
  reply.header('set-cookie', [...list, value]);
}

export interface AdminAuthRouteOptions {
  readonly store: AdminAuthStore;
  readonly appOrigin: string;
  readonly nodeEnv: string;
  readonly adminEnabled: boolean;
}

function originAllowed(request: FastifyRequest, options: AdminAuthRouteOptions): boolean {
  const origin = request.headers.origin;
  if (typeof origin === 'string' && origin !== '') {
    if (origin === options.appOrigin) return true;
    return (
      options.nodeEnv !== 'production' &&
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin)
    );
  }
  return request.headers['sec-fetch-site'] !== 'cross-site';
}

export function registerAdminAuthRoutes(
  app: FastifyInstance,
  options: AdminAuthRouteOptions,
): void {
  app.post<{ Body: unknown }>('/admin/auth/login', async (request, reply) => {
    if (!options.adminEnabled) return reply.code(503).send({ error: 'admin_unavailable' });
    if (!originAllowed(request, options)) {
      return reply.code(403).send({ error: 'forbidden_origin' });
    }
    const body =
      typeof request.body === 'object' && request.body !== null
        ? (request.body as Record<string, unknown>)
        : {};
    const allowed = ['username', 'password', 'totp', 'recoveryCode'];
    if (Object.keys(body).some((key) => !allowed.includes(key))) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    const username = typeof body['username'] === 'string' ? body['username'] : '';
    const password = typeof body['password'] === 'string' ? body['password'] : '';
    const totp = typeof body['totp'] === 'string' ? body['totp'] : '';
    const recoveryCode = typeof body['recoveryCode'] === 'string' ? body['recoveryCode'] : null;
    if (username.length < 3 || password.length < 12 || password.length > 128) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    if (recoveryCode === null && !/^\d{6}$/.test(totp)) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    const result = await options.store.login(
      username,
      password,
      totp,
      recoveryCode,
      request.ip || 'unknown',
    );
    if (typeof result === 'string') {
      const status = result === 'rate_limited' ? 429 : result === 'mfa_unavailable' ? 503 : 401;
      return reply.code(status).send({ error: result });
    }
    const maxAge = Math.floor((result.session.expiresAt.getTime() - Date.now()) / 1_000);
    appendCookie(reply, cookie(ADMIN_SESSION_COOKIE, result.token, maxAge, true));
    appendCookie(reply, cookie(ADMIN_CSRF_COOKIE, result.csrfToken, maxAge, false));
    return reply.send({
      admin: result.session.actor,
      csrfToken: result.csrfToken,
      expiresAt: result.session.expiresAt.toISOString(),
    });
  });

  app.post('/admin/auth/logout', async (request, reply) => {
    const token = readCookie(request.headers.cookie, ADMIN_SESSION_COOKIE);
    const session = await options.store.getSession(token);
    if (session === null) return reply.code(204).send();
    if (
      !originAllowed(request, options) ||
      !options.store.csrfMatches(session, request.headers[ADMIN_CSRF_HEADER])
    ) {
      return reply.code(403).send({ error: 'csrf_failed' });
    }
    await options.store.revoke(token);
    await options.store.audit(
      session.actor,
      'admin.logout',
      'admin',
      session.actor.id,
      null,
      null,
      null,
    );
    appendCookie(reply, cookie(ADMIN_SESSION_COOKIE, '', 0, true));
    appendCookie(reply, cookie(ADMIN_CSRF_COOKIE, '', 0, false));
    return reply.code(204).send();
  });

  app.get('/admin/auth/session', async (request, reply) => {
    const session = await options.store.getSession(
      readCookie(request.headers.cookie, ADMIN_SESSION_COOKIE),
    );
    if (session === null) return reply.code(401).send({ error: 'unauthenticated' });
    return reply.send({ admin: session.actor, expiresAt: session.expiresAt.toISOString() });
  });
}

export async function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
  options: AdminAuthRouteOptions,
  permission: AdminPermission,
  mutate: boolean,
): Promise<AdminSession | null> {
  if (!options.adminEnabled) {
    await reply.code(503).send({ error: 'admin_unavailable' });
    return null;
  }
  const session = await options.store.getSession(
    readCookie(request.headers.cookie, ADMIN_SESSION_COOKIE),
  );
  if (session === null) {
    await reply.code(401).send({ error: 'unauthenticated' });
    return null;
  }
  if (!hasPermission(session.actor, permission)) {
    await reply.code(403).send({ error: 'forbidden' });
    return null;
  }
  if (mutate) {
    if (!originAllowed(request, options)) {
      await reply.code(403).send({ error: 'forbidden_origin' });
      return null;
    }
    if (!options.store.csrfMatches(session, request.headers[ADMIN_CSRF_HEADER])) {
      await reply.code(403).send({ error: 'csrf_failed' });
      return null;
    }
  }
  return session;
}
