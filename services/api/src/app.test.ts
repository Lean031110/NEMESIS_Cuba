import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { API_SERVICE_ID, buildApp } from './app.js';

interface PoolBehaviour {
  connect?: () => Promise<void>;
  historyTable?: boolean;
  applied?: readonly string[];
}

/** Pool falso: los tests no necesitan PostgreSQL para probar el contrato HTTP. */
function fakePool(behaviour: PoolBehaviour): Pool {
  return {
    async query(text: string) {
      if (behaviour.connect) {
        await behaviour.connect();
      }
      if (text.includes('to_regclass')) {
        return { rows: [{ exists: behaviour.historyTable ?? true }] };
      }
      if (text.includes('schema_migrations')) {
        return { rows: (behaviour.applied ?? []).map((version) => ({ version })) };
      }
      return { rows: [{ ok: 1 }] };
    },
  } as unknown as Pool;
}

describe('services/api — liveness y readiness', () => {
  it('/health responde 200 sin tocar la base de datos', async () => {
    const app = buildApp({
      pool: fakePool({
        connect: async () => {
          throw new Error('la base no debe consultarse en /health');
        },
      }),
      nodeEnv: 'test',
      logger: false,
    });

    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'ok', service: API_SERVICE_ID });
    expect(typeof response.json().uptimeMs).toBe('number');
  });

  it('/ready devuelve 503 database_unavailable si la base no responde', async () => {
    const app = buildApp({
      pool: fakePool({
        connect: async () => {
          throw new Error('connection refused');
        },
      }),
      nodeEnv: 'test',
      logger: false,
    });

    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: 'not_ready', reason: 'database_unavailable' });
  });

  it('/ready devuelve 503 migrations_missing si no hay historial', async () => {
    const app = buildApp({
      pool: fakePool({ historyTable: false }),
      nodeEnv: 'test',
      logger: false,
    });

    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json().reason).toBe('migrations_missing');
  });

  it('/ready devuelve 503 migrations_pending si falta una versión esperada', async () => {
    const app = buildApp({
      pool: fakePool({ applied: ['0001', '0002'] }),
      expectedMigrations: ['0001', '0002', '0003'],
      nodeEnv: 'test',
      logger: false,
    });

    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json().reason).toBe('migrations_pending');
  });

  it('/ready devuelve 200 cuando la base responde y el esquema está al día', async () => {
    const app = buildApp({
      pool: fakePool({ applied: ['0001', '0002'] }),
      expectedMigrations: ['0001', '0002'],
      nodeEnv: 'test',
      logger: false,
    });

    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'ready',
      database: 'ok',
      migrations: { applied: 2, expected: 2 },
    });
  });

  it('no filtra detalles internos en un error 500', async () => {
    const app = buildApp({ pool: fakePool({}), nodeEnv: 'test', logger: false });
    app.get('/boom', async () => {
      throw new Error('SELECT * FROM secretos: fallo con contraseña sup3r');
    });

    const response = await app.inject({ method: 'GET', url: '/boom' });

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('secretos');
    expect(response.body).not.toContain('sup3r');
    expect(response.json().error).toBe('internal_error');
    expect(typeof response.json().requestId).toBe('string');
  });

  it('devuelve 404 en rutas desconocidas (deny-by-default de ruta)', async () => {
    const app = buildApp({ pool: fakePool({}), nodeEnv: 'test', logger: false });

    const response = await app.inject({ method: 'GET', url: '/no-existe' });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });
});
