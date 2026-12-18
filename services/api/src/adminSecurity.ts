/**
 * Herramientas de seguridad administrativa.
 *
 * Solo un rol con `admin.manage` puede listar cuentas, deshabilitarlas o
 * revocar sesiones ajenas. Todas las mutaciones exigen CSRF, origen válido y
 * quedan auditadas. El propio actor no puede deshabilitarse ni revocar su
 * sesión actual: para eso existe el cierre de sesión normal.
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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXPORT_LIMIT = 5000;

export interface AdminSecurityRouteOptions {
  readonly auth: AdminAuthStore;
  readonly authOptions: AdminAuthRouteOptions;
  readonly pool: Pool;
}

function stringQuery(request: FastifyRequest, key: string): string | null {
  const raw = (request.query as Record<string, unknown>)[key];
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  return value === '' ? null : value;
}

function isoQuery(request: FastifyRequest, key: string): string | null | 'invalid' {
  const value = stringQuery(request, key);
  if (value === null) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : 'invalid';
}

/** Evita que una celda se evalúe como fórmula al abrir el CSV. */
function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function registerAdminSecurityRoutes(
  app: FastifyInstance,
  options: AdminSecurityRouteOptions,
): void {
  const guard = (
    request: FastifyRequest,
    reply: FastifyReply,
    permission: AdminPermission,
    mutate: boolean,
  ): Promise<AdminSession | null> =>
    requireAdmin(request, reply, options.authOptions, permission, mutate);

  app.get('/admin/security/accounts', async (request, reply) => {
    if ((await guard(request, reply, 'admin.manage', false)) === null) return reply;
    const result = await options.pool.query<{
      admin_id: string;
      username: string;
      role: string;
      disabled_at: Date | null;
      created_at: Date;
      totp_confirmed_at: Date | null;
      active_sessions: string;
      last_seen_at: Date | null;
    }>(
      `SELECT a.admin_id, a.username, a.role, a.disabled_at, a.created_at,
              a.totp_confirmed_at,
              count(s.session_id) FILTER (
                WHERE s.revoked_at IS NULL AND s.expires_at > now()
              )::text AS active_sessions,
              max(s.last_seen_at) AS last_seen_at
         FROM admin_account a
         LEFT JOIN admin_session s ON s.admin_id = a.admin_id
        GROUP BY a.admin_id
        ORDER BY a.username`,
    );
    return reply.send({
      items: result.rows.map((row) => ({
        id: row.admin_id,
        username: row.username,
        role: row.role,
        disabled: row.disabled_at !== null,
        createdAt: row.created_at.toISOString(),
        totpConfirmed: row.totp_confirmed_at !== null,
        activeSessions: Number(row.active_sessions),
        lastSeenAt: row.last_seen_at === null ? null : row.last_seen_at.toISOString(),
      })),
    });
  });

  app.post<{ Params: { adminId: string }; Body: unknown }>(
    '/admin/security/accounts/:adminId/disable',
    async (request, reply) => {
      const session = await guard(request, reply, 'admin.manage', true);
      if (session === null) return reply;
      const { adminId } = request.params;
      if (!UUID_PATTERN.test(adminId)) return reply.code(400).send({ error: 'invalid_request' });
      if (adminId === session.actor.id) {
        return reply.code(400).send({ error: 'cannot_disable_self' });
      }
      const client = await options.pool.connect();
      let outcome: 'disabled' | 'missing' | 'conflict' = 'conflict';
      try {
        await client.query('BEGIN');
        const current = await client.query<{ disabled_at: Date | null }>(
          `SELECT disabled_at FROM admin_account WHERE admin_id = $1::uuid FOR UPDATE`,
          [adminId],
        );
        const row = current.rows[0];
        if (row === undefined) {
          outcome = 'missing';
        } else if (row.disabled_at !== null) {
          outcome = 'conflict';
        } else {
          await client.query(
            `UPDATE admin_account SET disabled_at = now(), updated_at = now()
              WHERE admin_id = $1::uuid`,
            [adminId],
          );
          await client.query(
            `UPDATE admin_session SET revoked_at = now()
              WHERE admin_id = $1::uuid AND revoked_at IS NULL`,
            [adminId],
          );
          outcome = 'disabled';
        }
        await client.query(outcome === 'disabled' ? 'COMMIT' : 'ROLLBACK');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
      if (outcome === 'missing') return reply.code(404).send({ error: 'account_not_found' });
      if (outcome === 'conflict') return reply.code(409).send({ error: 'already_disabled' });
      await options.auth.audit(
        session.actor,
        'admin.account.disable',
        'admin_account',
        adminId,
        null,
        { disabled: false },
        { disabled: true },
      );
      return reply.send({ accountId: adminId, disabled: true });
    },
  );

  app.post<{ Params: { adminId: string } }>(
    '/admin/security/accounts/:adminId/enable',
    async (request, reply) => {
      const session = await guard(request, reply, 'admin.manage', true);
      if (session === null) return reply;
      const { adminId } = request.params;
      if (!UUID_PATTERN.test(adminId)) return reply.code(400).send({ error: 'invalid_request' });
      const updated = await options.pool.query(
        `UPDATE admin_account SET disabled_at = NULL, updated_at = now()
          WHERE admin_id = $1::uuid AND disabled_at IS NOT NULL`,
        [adminId],
      );
      if (updated.rowCount !== 1) {
        const exists = await options.pool.query(
          `SELECT 1 FROM admin_account WHERE admin_id = $1::uuid`,
          [adminId],
        );
        return exists.rowCount === 1
          ? reply.code(409).send({ error: 'already_enabled' })
          : reply.code(404).send({ error: 'account_not_found' });
      }
      await options.auth.audit(
        session.actor,
        'admin.account.enable',
        'admin_account',
        adminId,
        null,
        { disabled: true },
        { disabled: false },
      );
      return reply.send({ accountId: adminId, disabled: false });
    },
  );

  app.get('/admin/security/sessions', async (request, reply) => {
    const session = await guard(request, reply, 'admin.manage', false);
    if (session === null) return reply;
    const result = await options.pool.query<{
      session_id: string;
      admin_id: string;
      username: string;
      role: string;
      created_at: Date;
      last_seen_at: Date;
      expires_at: Date;
    }>(
      `SELECT s.session_id, s.admin_id, a.username, a.role,
              s.created_at, s.last_seen_at, s.expires_at
         FROM admin_session s
         JOIN admin_account a ON a.admin_id = s.admin_id
        WHERE s.revoked_at IS NULL AND s.expires_at > now()
        ORDER BY s.last_seen_at DESC
        LIMIT 100`,
    );
    return reply.send({
      items: result.rows.map((row) => ({
        id: row.session_id,
        adminId: row.admin_id,
        username: row.username,
        role: row.role,
        createdAt: row.created_at.toISOString(),
        lastSeenAt: row.last_seen_at.toISOString(),
        expiresAt: row.expires_at.toISOString(),
        current: row.session_id === session.sessionId,
      })),
    });
  });

  app.post<{ Params: { sessionId: string } }>(
    '/admin/security/sessions/:sessionId/revoke',
    async (request, reply) => {
      const session = await guard(request, reply, 'admin.manage', true);
      if (session === null) return reply;
      const { sessionId } = request.params;
      if (!UUID_PATTERN.test(sessionId)) return reply.code(400).send({ error: 'invalid_request' });
      if (sessionId === session.sessionId) {
        return reply.code(400).send({ error: 'cannot_revoke_current_session' });
      }
      const current = await options.pool.query<{ admin_id: string }>(
        `SELECT admin_id FROM admin_session
          WHERE session_id = $1::uuid AND revoked_at IS NULL AND expires_at > now()`,
        [sessionId],
      );
      const row = current.rows[0];
      if (row === undefined) return reply.code(404).send({ error: 'session_not_found' });
      const updated = await options.pool.query(
        `UPDATE admin_session SET revoked_at = now()
          WHERE session_id = $1::uuid AND revoked_at IS NULL`,
        [sessionId],
      );
      if (updated.rowCount !== 1) return reply.code(404).send({ error: 'session_not_found' });
      await options.auth.audit(
        session.actor,
        'admin.session.revoke',
        'admin_session',
        sessionId,
        null,
        { revoked: false, adminId: row.admin_id },
        { revoked: true },
      );
      return reply.send({ sessionId, revoked: true });
    },
  );

  app.get('/admin/audit/export', async (request, reply) => {
    const session = await guard(request, reply, 'audit.read', false);
    if (session === null) return reply;
    const fetchSite = request.headers['sec-fetch-site'];
    if (typeof fetchSite === 'string' && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      return reply.code(403).send({ error: 'forbidden_origin' });
    }
    const from = isoQuery(request, 'from');
    const to = isoQuery(request, 'to');
    if (from === 'invalid' || to === 'invalid') {
      return reply.code(400).send({ error: 'invalid_date' });
    }
    const rawTo = stringQuery(request, 'to');
    // Una fecha sin hora significa "todo ese día": el filtro es exclusivo.
    const toExclusive =
      to !== null && rawTo !== null && /^\d{4}-\d{2}-\d{2}$/.test(rawTo)
        ? new Date(Date.parse(to) + 86_400_000).toISOString()
        : to;
    const action = stringQuery(request, 'action');
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (from !== null) {
      params.push(from);
      conditions.push(`created_at >= $${params.length}::timestamptz`);
    }
    if (toExclusive !== null) {
      params.push(toExclusive);
      conditions.push(`created_at < $${params.length}::timestamptz`);
    }
    if (action !== null) {
      params.push(`%${action}%`);
      conditions.push(`action ILIKE $${params.length}`);
    }
    const where = conditions.length === 0 ? '' : `WHERE ${conditions.join(' AND ')}`;
    const result = await options.pool.query<{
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
         FROM admin_audit ${where}
        ORDER BY created_at DESC
        LIMIT ${EXPORT_LIMIT}`,
      params,
    );
    await options.auth.audit(
      session.actor,
      'admin.audit.export',
      'admin_audit',
      'export',
      null,
      null,
      { from, to, action, rows: result.rows.length },
    );
    const lines = [
      ['id', 'fecha', 'actor_id', 'rol', 'accion', 'objetivo_tipo', 'objetivo_id', 'motivo'],
      ...result.rows.map((row) => [
        row.audit_id,
        row.created_at.toISOString(),
        row.actor_id,
        row.actor_role,
        row.action,
        row.target_type,
        row.target_id,
        row.reason,
      ]),
    ].map((cells) => cells.map(csvCell).join(','));
    const stamp = new Date().toISOString().slice(0, 10);
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="auditoria-${stamp}.csv"`)
      .header('cache-control', 'no-store')
      .send(`${lines.join('\n')}\n`);
  });
}
