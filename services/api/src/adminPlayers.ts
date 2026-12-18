/**
 * Consulta de soporte y moderación sobre jugadores.
 *
 * Solo lectura: devuelve identidad pública del personaje, presencia, silencios
 * vigentes y actividad de moderación. No expone correo, contraseña ni perfiles
 * privados, y no permite modificar nada desde aquí.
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
const PAGE_SIZE = 20;

export interface AdminPlayerRouteOptions {
  readonly auth: AdminAuthStore;
  readonly authOptions: AdminAuthRouteOptions;
  readonly pool: Pool;
  readonly worldId: string;
}

function pageFrom(request: FastifyRequest): number {
  const raw = (request.query as Record<string, unknown>)['page'];
  const value = Number(raw ?? '1');
  return Number.isSafeInteger(value) && value >= 1 && value <= 1000 ? value : 1;
}

function queryFrom(request: FastifyRequest): string | null {
  const raw = (request.query as Record<string, unknown>)['q'];
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  return value === '' ? null : value;
}

interface PlayerRow {
  character_id: string;
  name: string;
  account_id: string;
  username: string;
  created_at: Date;
  online: boolean;
  last_seen_at: Date | null;
  muted_until: Date | null;
  open_reports: string;
  moderation_actions: string;
}

const PLAYER_COLUMNS = `c.character_id, c.name, a.account_id, a.username, c.created_at,
  EXISTS (
    SELECT 1 FROM player_presence p
     WHERE p.character_id = c.character_id
       AND p.disconnected_at IS NULL AND p.expires_at > now()
  ) AS online,
  (
    SELECT max(p.last_heartbeat_at) FROM player_presence p
     WHERE p.character_id = c.character_id
  ) AS last_seen_at,
  (
    SELECT max(m.muted_until) FROM chat_conversation_member m
     WHERE m.world_id = c.world_id AND m.character_id = c.character_id
       AND m.muted_until > now()
  ) AS muted_until,
  (
    SELECT count(*)::text FROM chat_report r
      JOIN chat_message msg ON msg.message_id = r.message_id
     WHERE r.world_id = c.world_id AND msg.sender_id = c.character_id AND r.status = 'open'
  ) AS open_reports,
  (
    SELECT count(*)::text FROM chat_moderation_action x
     WHERE x.world_id = c.world_id AND x.target_character_id = c.character_id
  ) AS moderation_actions`;

function toView(row: PlayerRow) {
  return {
    characterId: row.character_id,
    name: row.name,
    accountId: row.account_id,
    username: row.username,
    createdAt: row.created_at.toISOString(),
    online: row.online,
    lastSeenAt: row.last_seen_at === null ? null : row.last_seen_at.toISOString(),
    mutedUntil: row.muted_until === null ? null : row.muted_until.toISOString(),
    openReports: Number(row.open_reports),
    moderationActions: Number(row.moderation_actions),
  };
}

export function registerAdminPlayerRoutes(
  app: FastifyInstance,
  options: AdminPlayerRouteOptions,
): void {
  const guard = (
    request: FastifyRequest,
    reply: FastifyReply,
    permission: AdminPermission,
    mutate: boolean,
  ): Promise<AdminSession | null> =>
    requireAdmin(request, reply, options.authOptions, permission, mutate);

  app.get('/admin/players', async (request, reply) => {
    if ((await guard(request, reply, 'moderation.read', false)) === null) return reply;
    const q = queryFrom(request);
    if (q === null || q.length < 2) {
      return reply.code(400).send({ error: 'invalid_query' });
    }
    const page = pageFrom(request);
    const exactId = UUID_PATTERN.test(q) ? q : null;
    const result = await options.pool.query<PlayerRow>(
      `SELECT ${PLAYER_COLUMNS}
         FROM character c
         JOIN account a ON a.account_id = c.account_id
        WHERE c.world_id = $1
          AND (
                ($2::uuid IS NOT NULL AND c.character_id = $2::uuid)
                OR ($2::uuid IS NULL AND (c.name ILIKE $3 OR a.username ILIKE $3))
              )
        ORDER BY c.name
        LIMIT $4 OFFSET $5`,
      [options.worldId, exactId, `%${q}%`, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE],
    );
    return reply.send({
      items: result.rows.slice(0, PAGE_SIZE).map(toView),
      page,
      pageSize: PAGE_SIZE,
      hasMore: result.rows.length > PAGE_SIZE,
    });
  });

  app.get<{ Params: { characterId: string } }>(
    '/admin/players/:characterId',
    async (request, reply) => {
      if ((await guard(request, reply, 'moderation.read', false)) === null) return reply;
      const { characterId } = request.params;
      if (!UUID_PATTERN.test(characterId)) {
        return reply.code(400).send({ error: 'invalid_request' });
      }
      const result = await options.pool.query<PlayerRow>(
        `SELECT ${PLAYER_COLUMNS}
           FROM character c
           JOIN account a ON a.account_id = c.account_id
          WHERE c.world_id = $1 AND c.character_id = $2::uuid`,
        [options.worldId, characterId],
      );
      const row = result.rows[0];
      if (row === undefined) return reply.code(404).send({ error: 'character_not_found' });
      const [actions, reports] = await Promise.all([
        options.pool.query<{
          action_id: string;
          action: string;
          reason: string;
          created_at: Date;
          actor_username: string | null;
        }>(
          `SELECT m.action_id, m.action, m.reason, m.created_at, a.username AS actor_username
             FROM chat_moderation_action m
             LEFT JOIN admin_account a ON a.admin_id::text = m.admin_id
            WHERE m.world_id = $1 AND m.target_character_id = $2::uuid
            ORDER BY m.created_at DESC LIMIT 10`,
          [options.worldId, characterId],
        ),
        options.pool.query<{ report_id: string; reason: string; status: string; created_at: Date }>(
          `SELECT r.report_id, r.reason, r.status, r.created_at
             FROM chat_report r
             JOIN chat_message msg ON msg.message_id = r.message_id
            WHERE r.world_id = $1 AND msg.sender_id = $2::uuid
            ORDER BY r.created_at DESC LIMIT 10`,
          [options.worldId, characterId],
        ),
      ]);
      return reply.send({
        ...toView(row),
        recentModeration: actions.rows.map((entry) => ({
          id: entry.action_id,
          action: entry.action,
          reason: entry.reason,
          createdAt: entry.created_at.toISOString(),
          actor: entry.actor_username ?? 'token de despliegue',
        })),
        recentReports: reports.rows.map((entry) => ({
          id: entry.report_id,
          reason: entry.reason,
          status: entry.status,
          createdAt: entry.created_at.toISOString(),
        })),
      });
    },
  );
}
