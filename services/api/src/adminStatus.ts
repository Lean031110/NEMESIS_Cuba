/**
 * Estado del mundo: vista de solo lectura para el propietario.
 *
 * Solo presenta datos que alguna fuente real expone. Las capacidades sin
 * fuente (worker, scheduler, reloj) se enumeran como no expuestas en vez de
 * deducirse del hecho de que la API responda.
 */
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { KernelSnapshot } from '@nemesis/kernel';
import type { MigrationIdentity } from '@nemesis/runtime';
import {
  requireAdmin,
  type AdminAuthRouteOptions,
  type AdminAuthStore,
  type AdminSession,
} from './adminAuth.js';
import type { ChatService } from './chat.js';
import { inspectReadiness } from './readiness.js';
import type { PublicPortalService } from './portal.js';

export interface AdminStatusRouteOptions {
  readonly auth: AdminAuthStore;
  readonly authOptions: AdminAuthRouteOptions;
  readonly pool: Pool;
  readonly portal: Pick<PublicPortalService, 'status' | 'stats'>;
  readonly expectedMigrations: readonly MigrationIdentity[];
  readonly worldId: string;
  readonly version: string;
  readonly kernel?: { snapshot(): KernelSnapshot };
  readonly economy?: { adminOverview(worldId: string): Promise<unknown> };
  readonly chat?: ChatService;
  readonly now?: () => number;
}

export function registerAdminStatusRoutes(
  app: FastifyInstance,
  options: AdminStatusRouteOptions,
): void {
  const now = options.now ?? (() => Date.now());

  app.get('/admin/status', async (request, reply) => {
    const session: AdminSession | null = await requireAdmin(
      request,
      reply,
      options.authOptions,
      'audit.read',
      false,
    );
    if (session === null) return reply;

    const startedAt = Date.now();
    const inspection = await inspectReadiness(
      options.pool,
      options.expectedMigrations,
      options.kernel,
    );
    const latencyMs = Date.now() - startedAt;

    const [stats, serviceStatus, counts, audit] = await Promise.all([
      options.portal.stats(),
      options.portal.status(),
      options.pool.query<{
        reports_open: string;
        suggestions_review: string;
        threads_hidden: string;
      }>(
        `SELECT
           (SELECT count(*) FROM public_report WHERE status IN ('open','triaged'))::text AS reports_open,
           (SELECT count(*) FROM public_suggestion WHERE status = 'review')::text AS suggestions_review,
           (SELECT count(*) FROM community_thread WHERE status = 'hidden')::text AS threads_hidden`,
      ),
      options.auth.listAudit(1, 8),
    ]);

    const [economy, chat] = await Promise.all([
      options.economy === undefined
        ? Promise.resolve(null)
        : options.economy.adminOverview(options.worldId).catch(() => null),
      options.chat === undefined
        ? Promise.resolve(null)
        : options.chat.chatAdminOverview(options.worldId, now()).catch(() => null),
    ]);

    const row = counts.rows[0];
    const modules = options.kernel?.snapshot().modules ?? [];

    return reply.send({
      updatedAt: new Date(now()).toISOString(),
      api: {
        status: 'operational',
        version: options.version,
        uptimeSeconds: Math.round(process.uptime()),
      },
      readiness: {
        database: inspection.database,
        migrations: inspection.migrations,
        applied: inspection.applied,
        expected: inspection.expected,
        kernel: inspection.kernel,
      },
      services: serviceStatus.components.map((component) => ({
        id: component.id,
        name: component.name,
        status: component.status,
        detail: component.detail,
      })),
      modules: modules.map((module) => ({
        id: module.id,
        status: module.status,
        kind: module.kind,
        version: module.version,
        health: module.health?.state ?? null,
        detail: module.health?.detail ?? null,
      })),
      database: {
        connected: inspection.database === 'ok',
        probeLatencyMs: latencyMs,
      },
      population: {
        accounts: stats.accounts.registered,
        characters: stats.characters.total,
        sessionsActive: stats.sessions.active,
        playersOnline: stats.players.onlineNow,
        active24h: stats.players.active24h,
        active7d: stats.players.active7d,
      },
      community: {
        threads: stats.community.threads,
        replies: stats.community.replies,
        reportsOpen: Number(row?.reports_open ?? '0'),
        suggestionsInReview: Number(row?.suggestions_review ?? '0'),
        hiddenThreads: Number(row?.threads_hidden ?? '0'),
      },
      economy,
      chat,
      recentAdminActions: audit.items,
      unavailable: [
        {
          id: 'worker',
          label: 'Worker y scheduler',
          reason: 'La API no expone el estado del worker; no se deduce de su disponibilidad.',
        },
        {
          id: 'world-clock',
          label: 'Reloj del mundo',
          reason: 'No hay un endpoint administrativo de solo lectura para el reloj.',
        },
        {
          id: 'queues',
          label: 'Colas y reintentos',
          reason: 'No existe una fuente de métricas de cola expuesta al panel.',
        },
      ],
    });
  });
}
