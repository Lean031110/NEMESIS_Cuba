import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import type { MigrationIdentity } from '@nemesis/runtime';
import { API_SERVICE_ID, buildApp } from './app.js';

interface PoolBehaviour {
  connect?: () => Promise<void>;
  historyTable?: boolean;
  applied?: readonly { version: string; name?: string; checksum?: string }[];
}

const MIGRATION_ONE: MigrationIdentity = {
  version: '0001',
  name: '0001_a.sql',
  checksum: 'a'.repeat(64),
};
const MIGRATION_TWO: MigrationIdentity = {
  version: '0002',
  name: '0002_b.sql',
  checksum: 'b'.repeat(64),
};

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
        return {
          rows: (behaviour.applied ?? []).map((row) => ({
            version: row.version,
            name: row.name ?? `0001_a.sql`,
            checksum: row.checksum ?? 'a'.repeat(64),
          })),
        };
      }
      return { rows: [{ ok: 1 }] };
    },
  } as unknown as Pool;
}

function applied(...migrations: readonly MigrationIdentity[]) {
  return migrations.map((migration) => ({
    version: migration.version,
    name: migration.name,
    checksum: migration.checksum,
  }));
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
      expectedMigrations: [MIGRATION_ONE],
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
      expectedMigrations: [MIGRATION_ONE],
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
      expectedMigrations: [MIGRATION_ONE],
    });

    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json().reason).toBe('migrations_missing');
  });

  it('/ready devuelve 503 migrations_pending si falta una versión esperada', async () => {
    const app = buildApp({
      pool: fakePool({ applied: applied(MIGRATION_ONE, MIGRATION_TWO) }),
      expectedMigrations: [
        MIGRATION_ONE,
        MIGRATION_TWO,
        { version: '0003', name: '0003_c.sql', checksum: 'c'.repeat(64) },
      ],
      nodeEnv: 'test',
      logger: false,
    });

    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json().reason).toBe('migrations_pending');
  });

  it('/ready distingue una migración desconocida aplicada', async () => {
    const app = buildApp({
      pool: fakePool({
        applied: [...applied(MIGRATION_ONE), { version: '9999' }],
      }),
      expectedMigrations: [MIGRATION_ONE],
      nodeEnv: 'test',
      logger: false,
    });

    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json().reason).toBe('migrations_unknown');
  });

  it('/ready distingue checksum y nombre incoherentes', async () => {
    const badChecksum = buildApp({
      pool: fakePool({ applied: [{ ...MIGRATION_ONE, checksum: 'f'.repeat(64) }] }),
      expectedMigrations: [MIGRATION_ONE],
      nodeEnv: 'test',
      logger: false,
    });
    const checksumResponse = await badChecksum.inject({ method: 'GET', url: '/ready' });
    expect(checksumResponse.statusCode).toBe(503);
    expect(checksumResponse.json().reason).toBe('migrations_incoherent');

    const badName = buildApp({
      pool: fakePool({ applied: [{ ...MIGRATION_ONE, name: '0001_otro.sql' }] }),
      expectedMigrations: [MIGRATION_ONE],
      nodeEnv: 'test',
      logger: false,
    });
    const nameResponse = await badName.inject({ method: 'GET', url: '/ready' });
    expect(nameResponse.statusCode).toBe(503);
    expect(nameResponse.json().reason).toBe('migrations_incoherent');
  });

  it('/ready devuelve 200 cuando la base responde y el esquema coincide exactamente', async () => {
    const app = buildApp({
      pool: fakePool({ applied: applied(MIGRATION_ONE, MIGRATION_TWO) }),
      expectedMigrations: [MIGRATION_ONE, MIGRATION_TWO],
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

  it('producción no arranca con una lista de migraciones vacía', () => {
    expect(() =>
      buildApp({
        pool: fakePool({}),
        nodeEnv: 'production',
        logger: false,
        expectedMigrations: [],
      }),
    ).toThrow(/producción exige/i);
  });

  it('no filtra detalles internos en un error 500', async () => {
    const app = buildApp({
      pool: fakePool({}),
      nodeEnv: 'test',
      logger: false,
      expectedMigrations: [MIGRATION_ONE],
    });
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
    const app = buildApp({
      pool: fakePool({}),
      nodeEnv: 'test',
      logger: false,
      expectedMigrations: [MIGRATION_ONE],
    });

    const response = await app.inject({ method: 'GET', url: '/no-existe' });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });
});
