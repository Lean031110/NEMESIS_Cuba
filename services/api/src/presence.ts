/**
 * Presencia de jugadores.
 *
 * Una fila por conexión autenticada. La presencia expira por `expires_at`, de
 * modo que un proceso que muere no deja jugadores «en línea» para siempre. Las
 * consultas cuentan `character_id` distintos: tres pestañas son un jugador.
 */
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { readCookie, SESSION_COOKIE, type IdentityStore } from './auth.js';

export const PRESENCE_HEARTBEAT_MS = 25_000;
export const PRESENCE_TTL_MS = 90_000;

export interface PresenceStats {
  readonly onlineNow: number;
  readonly active24h: number;
  readonly active7d: number;
}

export interface PresenceService {
  connect(
    characterId: string,
    sessionId: string,
    now: Date,
  ): Promise<{ presenceId: string; expiresAt: Date }>;
  heartbeat(presenceId: string, now: Date): Promise<boolean>;
  disconnect(presenceId: string, now: Date): Promise<void>;
  disconnectSession(sessionId: string, now: Date): Promise<void>;
  stats(now: Date): Promise<PresenceStats>;
}

export class PresenceStore implements PresenceService {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async connect(
    characterId: string,
    sessionId: string,
    now: Date,
  ): Promise<{ presenceId: string; expiresAt: Date }> {
    const presenceId = randomUUID();
    const expiresAt = new Date(now.getTime() + PRESENCE_TTL_MS);
    await this.#pool.query(
      `INSERT INTO player_presence
         (presence_id, character_id, session_id, connected_at, last_heartbeat_at, expires_at)
       VALUES ($1, $2, $3, $4, $4, $5)`,
      [presenceId, characterId, sessionId, now, expiresAt],
    );
    return { presenceId, expiresAt };
  }

  async heartbeat(presenceId: string, now: Date): Promise<boolean> {
    const result = await this.#pool.query(
      `UPDATE player_presence
          SET last_heartbeat_at = $2,
              expires_at = $3
        WHERE presence_id = $1 AND disconnected_at IS NULL`,
      [presenceId, now, new Date(now.getTime() + PRESENCE_TTL_MS)],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async disconnect(presenceId: string, now: Date): Promise<void> {
    await this.#pool.query(
      `UPDATE player_presence SET disconnected_at = $2
        WHERE presence_id = $1 AND disconnected_at IS NULL`,
      [presenceId, now],
    );
  }

  async disconnectSession(sessionId: string, now: Date): Promise<void> {
    await this.#pool.query(
      `UPDATE player_presence SET disconnected_at = $2
        WHERE session_id = $1 AND disconnected_at IS NULL`,
      [sessionId, now],
    );
  }

  async stats(now: Date): Promise<PresenceStats> {
    const online = await this.#pool.query<{ count: string }>(
      `SELECT count(DISTINCT character_id)::text AS count
         FROM player_presence
        WHERE disconnected_at IS NULL AND expires_at > $1`,
      [now],
    );
    const activity = await this.#pool.query<{ active24h: string; active7d: string }>(
      `WITH activity AS (
         SELECT character_id, last_heartbeat_at AS at
           FROM player_presence
          WHERE last_heartbeat_at > $1 - interval '7 days'
         UNION ALL
         SELECT character_id, last_seen_at
           FROM player_session
          WHERE revoked_at IS NULL AND last_seen_at > $1 - interval '7 days'
         UNION ALL
         SELECT player_id, recorded_at
           FROM player_movement_event
          WHERE recorded_at > $1 - interval '7 days'
         UNION ALL
         SELECT author_character_id, created_at
           FROM community_thread
          WHERE created_at > $1 - interval '7 days'
         UNION ALL
         SELECT author_character_id, created_at
           FROM community_post
          WHERE created_at > $1 - interval '7 days'
       )
       SELECT count(DISTINCT character_id) FILTER (WHERE at > $1 - interval '24 hours')::text AS active24h,
              count(DISTINCT character_id)::text AS active7d
         FROM activity`,
      [now],
    );
    return {
      onlineNow: Number(online.rows[0]?.count ?? '0'),
      active24h: Number(activity.rows[0]?.active24h ?? '0'),
      active7d: Number(activity.rows[0]?.active7d ?? '0'),
    };
  }
}

export interface PresenceRouteOptions {
  readonly service: PresenceService;
  readonly identity: IdentityStore;
  readonly allowedOrigins: readonly string[];
  readonly sessionCheckIntervalMs?: number;
  readonly now?: () => Date;
}

export function registerPresenceRoutes(app: FastifyInstance, options: PresenceRouteOptions): void {
  const now = (): Date => options.now?.() ?? new Date();

  app.get('/ws/presence', { websocket: true }, async (socket, request: FastifyRequest) => {
    const origin = request.headers.origin;
    if (typeof origin !== 'string' || !options.allowedOrigins.includes(origin)) {
      socket.close(1008, 'origin_forbidden');
      return;
    }
    const token = readCookie(request.headers.cookie, SESSION_COOKIE);
    if (token === null) {
      socket.close(1008, 'unauthenticated');
      return;
    }
    const session = await options.identity.getSession(token, now());
    if (session === null) {
      socket.close(1008, 'unauthenticated');
      return;
    }
    let presenceId: string;
    try {
      const presence = await options.service.connect(
        session.character.characterId,
        session.sessionId,
        now(),
      );
      presenceId = presence.presenceId;
    } catch {
      socket.close(1011, 'presence_unavailable');
      return;
    }

    let closed = false;
    const cleanup = (): void => {
      if (closed) return;
      closed = true;
      clearInterval(sessionTimer);
      void options.service.disconnect(presenceId, now()).catch(() => undefined);
    };
    const sessionTimer = setInterval(() => {
      void options.identity
        .getSession(token, now())
        .then((current) => {
          if (closed) return;
          if (current === null || current.sessionId !== session.sessionId) {
            socket.close(1008, 'session_revoked');
          }
        })
        .catch(() => {
          if (!closed) socket.close(1011, 'session_check_failed');
        });
    }, options.sessionCheckIntervalMs ?? 30_000);
    sessionTimer.unref?.();

    socket.send(
      JSON.stringify({
        type: 'presence',
        status: 'online',
        heartbeatMs: PRESENCE_HEARTBEAT_MS,
        expiresInMs: PRESENCE_TTL_MS,
      }),
    );
    socket.on('close', cleanup);
    socket.on('error', cleanup);
    socket.on('message', (raw: unknown) => {
      void (async () => {
        let message: Record<string, unknown>;
        try {
          message = JSON.parse(String(raw)) as Record<string, unknown>;
        } catch {
          socket.send(JSON.stringify({ type: 'error', error: 'invalid_json' }));
          return;
        }
        if (message['type'] === 'ping') {
          socket.send(JSON.stringify({ type: 'pong' }));
          return;
        }
        if (message['type'] !== 'heartbeat') {
          socket.send(JSON.stringify({ type: 'error', error: 'unsupported' }));
          return;
        }
        const alive = await options.service.heartbeat(presenceId, now());
        if (!alive) {
          socket.close(1008, 'presence_expired');
          return;
        }
        socket.send(JSON.stringify({ type: 'heartbeat', status: 'ok' }));
      })().catch(() => {
        socket.send(JSON.stringify({ type: 'error', error: 'heartbeat_failed' }));
      });
    });
  });
}
