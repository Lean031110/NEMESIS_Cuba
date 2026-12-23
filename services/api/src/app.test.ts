import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import type { MigrationIdentity } from '@nemesis/runtime';
import { API_SERVICE_ID, buildApp } from './app.js';
import { createStaticTokenPrincipalResolver } from './identity.js';
import type { MovementService, PlayerStateView } from './movement.js';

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

const STATE: PlayerStateView = {
  worldId: 'test-zone-01',
  playerId: 'player-1',
  zoneId: 'barrio-primer-encuentro',
  x: 2_000,
  y: 2_000,
  facing: 'south',
  version: 1,
  sequence: 0,
  updatedAtMs: 1_000,
};

function fakeService(overrides: Partial<MovementService> = {}): MovementService {
  return {
    async getState() {
      return STATE;
    },
    async move() {
      return { kind: 'moved', state: STATE, replayed: false };
    },
    ...overrides,
  };
}

const PRINCIPALS = createStaticTokenPrincipalResolver({
  'test-token': { playerId: 'player-1', worldIds: ['test-zone-01'] },
});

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
    const alias = await app.inject({ method: 'GET', url: '/health/live' });

    expect(response.statusCode).toBe(200);
    expect(alias.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: 'ok', service: API_SERVICE_ID });
    expect(alias.json()).toMatchObject({ status: 'ok', service: API_SERVICE_ID });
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
    const alias = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(200);
    expect(alias.statusCode).toBe(200);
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

describe('services/api — identidad y contrato de movimiento', () => {
  function movementApp(overrides: Partial<MovementService> = {}) {
    return buildApp({
      pool: fakePool({}),
      nodeEnv: 'test',
      logger: false,
      expectedMigrations: [MIGRATION_ONE],
      movement: { service: fakeService(overrides), principals: PRINCIPALS, now: () => 2_000 },
    });
  }

  const MOVE = {
    method: 'POST' as const,
    url: '/worlds/test-zone-01/players/me/movement',
    headers: {
      authorization: 'Bearer test-token',
      'if-match': '"1"',
      'idempotency-key': 'command-0001',
    },
    payload: { direction: 'east', sequence: 1 },
  };

  it('sin principal autenticado devuelve 401 y no mueve a nadie', async () => {
    const app = movementApp();
    const response = await app.inject({
      ...MOVE,
      headers: { ...MOVE.headers, authorization: 'Bearer desconocido' },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'unauthenticated' });
  });

  it('rechaza un mundo fuera de la autorización del principal', async () => {
    const app = movementApp();
    const response = await app.inject({
      ...MOVE,
      url: '/worlds/otro-mundo/players/me/movement',
    });

    expect(response.statusCode).toBe(403);
  });

  it('exige If-Match e Idempotency-Key', async () => {
    const app = movementApp();
    const noVersion = await app.inject({
      ...MOVE,
      headers: { authorization: 'Bearer test-token', 'idempotency-key': 'command-0001' },
    });
    expect(noVersion.statusCode).toBe(428);
    expect(noVersion.json().error).toBe('precondition_required');
    expect(noVersion.headers['access-control-allow-origin']).toBeUndefined();

    const noKey = await app.inject({
      ...MOVE,
      headers: { authorization: 'Bearer test-token', 'if-match': '"1"' },
    });
    expect(noKey.statusCode).toBe(400);
    expect(noKey.json().error).toBe('invalid_request');
  });

  it('rechaza cuerpos con campos extra o tipos incorrectos', async () => {
    const app = movementApp();
    const withPlayerId = await app.inject({
      ...MOVE,
      payload: { direction: 'east', sequence: 1, playerId: 'otro' },
    });
    expect(withPlayerId.statusCode).toBe(400);

    const badDirection = await app.inject({
      ...MOVE,
      payload: { direction: 'diagonal', sequence: 1 },
    });
    expect(badDirection.statusCode).toBe(400);

    const badSequence = await app.inject({
      ...MOVE,
      payload: { direction: 'east', sequence: 0 },
    });
    expect(badSequence.statusCode).toBe(400);
  });

  it('devuelve la posición confirmada con ETag y sin caché', async () => {
    const app = movementApp();
    const response = await app.inject(MOVE);

    expect(response.statusCode).toBe(200);
    expect(response.headers['etag']).toBe('"1"');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toMatchObject({ playerId: 'player-1', x: 2_000, version: 1 });
  });

  it('una versión obsoleta es 412 Precondition Failed (RFC 9110)', async () => {
    const versionConflict = movementApp({
      async move() {
        return { kind: 'version_conflict', state: STATE };
      },
    });
    const versionResponse = await versionConflict.inject(MOVE);
    expect(versionResponse.statusCode).toBe(412);
    expect(versionResponse.json().error).toBe('version_conflict');
    expect(versionResponse.json().current.version).toBe(1);
    expect(versionResponse.headers.etag).toBe('"1"');
  });

  it('solo acepta ETags fuertes y distingue If-Match ausente de inválido', async () => {
    const app = movementApp();

    const weak = await app.inject({
      ...MOVE,
      headers: { ...MOVE.headers, 'if-match': 'W/"1"' },
    });
    expect(weak.statusCode).toBe(400);
    expect(weak.json().error).toBe('invalid_request');

    const unquoted = await app.inject({
      ...MOVE,
      headers: { ...MOVE.headers, 'if-match': '1' },
    });
    expect(unquoted.statusCode).toBe(400);

    const absent = await app.inject({
      ...MOVE,
      headers: { authorization: 'Bearer test-token', 'idempotency-key': 'command-0001' },
    });
    expect(absent.statusCode).toBe(428);
    expect(absent.json().error).toBe('precondition_required');
  });

  it('traduce un conflicto de secuencia a 409', async () => {
    const sequenceConflict = movementApp({
      async move() {
        return { kind: 'sequence_conflict', state: STATE };
      },
    });
    const sequenceResponse = await sequenceConflict.inject(MOVE);
    expect(sequenceResponse.statusCode).toBe(409);
    expect(sequenceResponse.json().error).toBe('sequence_conflict');
  });

  it('traduce una intención inválida a 422 y una clave reutilizada a 409', async () => {
    const invalid = movementApp({
      async move() {
        return { kind: 'invalid', reason: 'blocked' };
      },
    });
    const invalidResponse = await invalid.inject(MOVE);
    expect(invalidResponse.statusCode).toBe(422);
    expect(invalidResponse.json()).toEqual({ error: 'invalid_move', reason: 'blocked' });

    const reused = movementApp({
      async move() {
        return { kind: 'idempotency_conflict' };
      },
    });
    const reusedResponse = await reused.inject(MOVE);
    expect(reusedResponse.statusCode).toBe(409);
    expect(reusedResponse.json().error).toBe('idempotency_conflict');
  });

  it('GET position deriva el jugador del principal', async () => {
    const app = movementApp();
    const response = await app.inject({
      method: 'GET',
      url: '/worlds/test-zone-01/players/me/position',
      headers: { authorization: 'Bearer test-token' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ playerId: 'player-1', version: 1 });
  });

  it('GET neighborhood exige sesión y devuelve lugares y geometría', async () => {
    const app = movementApp();
    const denied = await app.inject({
      method: 'GET',
      url: '/worlds/test-zone-01/neighborhood',
    });
    expect(denied.statusCode).toBe(401);

    const response = await app.inject({
      method: 'GET',
      url: '/worlds/test-zone-01/neighborhood',
      headers: { authorization: 'Bearer test-token' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      id: 'barrio-primer-encuentro',
      name: 'Barrio Primer Encuentro',
      testOnly: true,
    });
    expect(response.json().places.length).toBeGreaterThanOrEqual(5);
    expect(response.json().places[0]).toMatchObject({ kind: 'bodega', app: 'economy' });
  });

  it('GET neighborhood?zone= devuelve la zona registrada pedida', async () => {
    const app = movementApp();
    const response = await app.inject({
      method: 'GET',
      url: '/worlds/test-zone-01/neighborhood?zone=barrio-camaguey-sintetico',
      headers: { authorization: 'Bearer test-token' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      id: 'barrio-camaguey-sintetico',
      width: 480,
      height: 360,
    });
    expect(response.json().places.length).toBe(7);

    const unknown = await app.inject({
      method: 'GET',
      url: '/worlds/test-zone-01/neighborhood?zone=no-existe',
      headers: { authorization: 'Bearer test-token' },
    });
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toEqual({ error: 'zone_not_found' });
  });

  it('POST zone exige sesión, precondiciones y cuerpo válido', async () => {
    const seen: unknown[] = [];
    const app = movementApp({
      async changeZone(request) {
        seen.push(request);
        return {
          kind: 'ok',
          state: { ...STATE, zoneId: request.zoneId, version: 2, sequence: 1 },
          replayed: false,
        };
      },
    });
    const headers = {
      authorization: 'Bearer test-token',
      'if-match': '"1"',
      'idempotency-key': 'zone-0001',
    };
    const denied = await app.inject({
      method: 'POST',
      url: '/worlds/test-zone-01/players/me/zone',
      headers: { ...headers, authorization: 'Bearer desconocido' },
      payload: { zoneId: 'barrio-camaguey-sintetico', sequence: 1 },
    });
    expect(denied.statusCode).toBe(401);

    const response = await app.inject({
      method: 'POST',
      url: '/worlds/test-zone-01/players/me/zone',
      headers,
      payload: { zoneId: 'barrio-camaguey-sintetico', sequence: 1 },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      zoneId: 'barrio-camaguey-sintetico',
      version: 2,
      sequence: 1,
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      worldId: 'test-zone-01',
      zoneId: 'barrio-camaguey-sintetico',
      sequence: 1,
      expectedVersion: 1,
    });

    const badBody = await app.inject({
      method: 'POST',
      url: '/worlds/test-zone-01/players/me/zone',
      headers: { ...headers, 'idempotency-key': 'zone-0002' },
      payload: { zoneId: 'barrio-camaguey-sintetico', sequence: 1, playerId: 'otro' },
    });
    expect(badBody.statusCode).toBe(400);
  });
});

describe('services/api — kernel', () => {
  it('expone /health/kernel y bloquea readiness si el kernel falló', async () => {
    const failed = {
      snapshot: () => ({
        state: 'FAILED' as const,
        modules: [],
        startedAt: '2026-12-08T00:00:00.000Z',
        stoppedAt: null,
      }),
    };
    const app = buildApp({
      pool: fakePool({ applied: applied(MIGRATION_ONE) }),
      expectedMigrations: [MIGRATION_ONE],
      nodeEnv: 'test',
      logger: false,
      kernel: failed,
    });
    const kernel = await app.inject({ method: 'GET', url: '/health/kernel' });
    expect(kernel.statusCode).toBe(200);
    expect(kernel.json().state).toBe('FAILED');
    const ready = await app.inject({ method: 'GET', url: '/ready' });
    expect(ready.statusCode).toBe(503);
    expect(ready.json().reason).toBe('kernel_failed');
    await app.close();
  });

  it('sin kernel configurado /health/kernel responde 404 explícito', async () => {
    const app = buildApp({
      pool: fakePool({}),
      expectedMigrations: [],
      nodeEnv: 'test',
      logger: false,
    });
    const response = await app.inject({ method: 'GET', url: '/health/kernel' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'kernel_not_configured' });
    await app.close();
  });
});

describe('services/api — secreto de borde', () => {
  const secret = 's'.repeat(32);

  function edgeApp() {
    return buildApp({
      pool: fakePool({}),
      nodeEnv: 'test',
      logger: false,
      expectedMigrations: [MIGRATION_ONE],
      edgeProxy: { secret },
    });
  }

  it('deja abiertos liveness y readiness', async () => {
    const app = edgeApp();
    const health = await app.inject({ method: 'GET', url: '/health' });
    const ready = await app.inject({ method: 'GET', url: '/ready' });
    expect(health.statusCode).toBe(200);
    expect(ready.statusCode).not.toBe(403);
  });

  it('rechaza rutas privadas sin el secreto o con uno incorrecto', async () => {
    const app = edgeApp();
    const missing = await app.inject({ method: 'GET', url: '/health/kernel' });
    const wrong = await app.inject({
      method: 'GET',
      url: '/health/kernel',
      headers: { 'x-nemesis-edge-secret': 'x'.repeat(32) },
    });
    expect(missing.statusCode).toBe(403);
    expect(missing.json()).toEqual({ error: 'forbidden' });
    expect(wrong.statusCode).toBe(403);
  });

  it('permite la petición con el secreto correcto', async () => {
    const app = edgeApp();
    const response = await app.inject({
      method: 'GET',
      url: '/health/kernel',
      headers: { 'x-nemesis-edge-secret': secret },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'kernel_not_configured' });
  });
});
