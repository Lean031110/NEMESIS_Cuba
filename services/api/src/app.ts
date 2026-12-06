import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { MIGRATIONS_TABLE } from '@nemesis/runtime';

export const API_SERVICE_ID = 'nemesis-cuba-api';
export const API_VERSION = '0.1.0';

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  uptimeMs: number;
}

export interface ReadyResponse {
  status: 'ready';
  database: 'ok';
  migrations: { applied: number; expected: number };
}

export interface NotReadyResponse {
  status: 'not_ready';
  reason: 'database_unavailable' | 'migrations_missing' | 'migrations_pending';
}

export interface BuildAppOptions {
  readonly pool: Pool;
  readonly nodeEnv: string;
  /** Versiones que el despliegue espera encontrar aplicadas. */
  readonly expectedMigrations?: readonly string[];
  readonly version?: string;
  readonly logger?: boolean;
}

const startedAt = Date.now();

/**
 * Construye la instancia HTTP.
 *
 * - `/health` es **liveness**: solo dice que el proceso responde. No toca la
 *   base, para que un reinicio de PostgreSQL no reinicie la API en cascada.
 * - `/ready` es **readiness**: comprueba la conexión y que las migraciones
 *   esperadas estén aplicadas. Devuelve 503 con un motivo enumerado, nunca el
 *   error interno ni la cadena de conexión.
 * - El manejador de errores responde `internal_error` con el id de petición y
 *   registra el detalle solo en el log del servidor.
 */
export function buildApp(options: BuildAppOptions): FastifyInstance {
  const app = Fastify({
    logger:
      options.logger === false ? false : { level: options.nodeEnv === 'test' ? 'silent' : 'info' },
    bodyLimit: 64 * 1024,
  });

  const expected = options.expectedMigrations ?? [];

  app.get<{ Reply: HealthResponse }>('/health', async () => ({
    status: 'ok',
    service: API_SERVICE_ID,
    version: options.version ?? API_VERSION,
    uptimeMs: Date.now() - startedAt,
  }));

  app.get('/ready', async (request, reply) => {
    try {
      await options.pool.query('SELECT 1');
    } catch {
      return reply.code(503).send({ status: 'not_ready', reason: 'database_unavailable' });
    }

    let applied: string[];
    try {
      const table = await options.pool.query<{ exists: boolean }>(
        `SELECT to_regclass($1) IS NOT NULL AS exists`,
        [`public.${MIGRATIONS_TABLE}`],
      );
      if (table.rows[0]?.exists !== true) {
        return reply.code(503).send({ status: 'not_ready', reason: 'migrations_missing' });
      }
      const rows = await options.pool.query<{ version: string }>(
        `SELECT version FROM ${MIGRATIONS_TABLE} ORDER BY version`,
      );
      applied = rows.rows.map((row) => row.version);
    } catch (error) {
      request.log.error({ event: 'ready.query_failed', error: String(error) });
      return reply.code(503).send({ status: 'not_ready', reason: 'database_unavailable' });
    }

    const pending = expected.filter((version) => !applied.includes(version));
    if (pending.length > 0) {
      request.log.warn({ event: 'ready.migrations_pending', pending });
      return reply.code(503).send({ status: 'not_ready', reason: 'migrations_pending' });
    }

    return reply.send({
      status: 'ready',
      database: 'ok',
      migrations: { applied: applied.length, expected: expected.length },
    });
  });

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({ error: 'not_found' });
  });

  app.setErrorHandler(async (error: unknown, request, reply) => {
    // Nunca se devuelve el mensaje interno: puede citar SQL, rutas o configuración.
    request.log.error({ event: 'request.error', error: String(error), url: request.url });
    const declared = (error as { statusCode?: unknown }).statusCode;
    const statusCode =
      typeof declared === 'number' && declared >= 400 && declared < 500 ? declared : 500;
    return reply.code(statusCode).send({
      error: statusCode >= 500 ? 'internal_error' : 'bad_request',
      requestId: request.id,
    });
  });

  return app;
}
