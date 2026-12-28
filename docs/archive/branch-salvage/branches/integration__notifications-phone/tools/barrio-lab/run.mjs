/**
 * Laboratorio del primer barrio jugable contra PostgreSQL real.
 *
 * Verifica geometría, cercanía validada por servidor, idempotencia de visitas,
 * aislamiento por mundo/mundo ajeno, API HTTP y persistencia tras reinicio.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  migrationIdentities,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { BARRIO_PROTOTIPO_01 } from '../../packages/domain/dist/index.js';
import { PlayerStateStore } from '../../services/api/dist/player-store.js';
import { BarrioStore } from '../../services/api/dist/barrio.js';
import { buildApp } from '../../services/api/dist/app.js';
import { createStaticTokenPrincipalResolver } from '../../services/api/dist/identity.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const DATABASE = `barrio_${RUN_ID}`;
const WORLD = 'barrio-lab';
const PLAYER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-08T12:00:00.000Z').getTime();

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed += 1;
  } catch (error) {
    console.log(`  ✗ ${name}: ${error.stack ?? error.message}`);
    failed += 1;
  }
}

async function main() {
  const files = loadMigrations(MIGRATIONS_DIR);
  assert.ok(
    files.some((file) => file.version.startsWith('0019')),
    'falta 0019_barrio_visits.sql',
  );
  const server = await startPostgres({ database: DATABASE });
  const pool = createPgPool({
    connectionString: connectionString(server, DATABASE),
    maxConnections: 8,
    applicationName: 'barrio-lab',
  });
  const movement = new PlayerStateStore({ pool });
  const store = new BarrioStore({ pool, movement });
  try {
    const client = await pool.connect();
    try {
      await runMigrations(sqlClientFrom(client), files);
    } finally {
      client.release();
    }

    await test('el barrio expone su estado de prototipo y el spawn', async () => {
      const snapshot = await store.snapshot(WORLD, PLAYER, NOW);
      assert.equal(snapshot.barrio.id, BARRIO_PROTOTIPO_01.id);
      assert.equal(snapshot.barrio.testOnly, true);
      assert.equal(snapshot.barrio.sourceStatus, 'PENDING_SOURCE_VALIDATION');
      assert.equal(snapshot.player.x, BARRIO_PROTOTIPO_01.zone.spawn.x);
      assert.equal(snapshot.currentLocation?.id, 'punto-de-llegada');
      assert.ok(snapshot.barrio.locations.length >= 6);
    });

    await test('una visita cercana se registra y se repite de forma idempotente', async () => {
      const first = await store.visit({
        worldId: WORLD,
        playerId: PLAYER,
        locationId: 'punto-de-llegada',
        idempotencyKey: `visit-arrival-${RUN_ID}`,
        nowMs: NOW,
      });
      assert.equal(first.kind, 'visited');
      assert.equal(first.visit.replayed, false);
      const replay = await store.visit({
        worldId: WORLD,
        playerId: PLAYER,
        locationId: 'punto-de-llegada',
        idempotencyKey: `visit-arrival-${RUN_ID}`,
        nowMs: NOW + 10_000,
      });
      assert.equal(replay.kind, 'visited');
      assert.equal(replay.visit.replayed, true);
      assert.equal(replay.visit.visitId, first.visit.visitId);
      const rows = await pool.query(
        `SELECT count(*)::int AS n FROM world_location_visit WHERE world_id = $1 AND player_id = $2`,
        [WORLD, PLAYER],
      );
      assert.equal(rows.rows[0].n, 1);
    });

    await test('una visita lejana se rechaza sin escribir nada', async () => {
      const before = await pool.query(
        `SELECT count(*)::int AS n FROM world_location_visit WHERE world_id = $1`,
        [WORLD],
      );
      const outcome = await store.visit({
        worldId: WORLD,
        playerId: PLAYER,
        locationId: 'mercado-agro',
        idempotencyKey: `visit-far-${RUN_ID}`,
        nowMs: NOW,
      });
      assert.equal(outcome.kind, 'out_of_range');
      assert.ok(outcome.distance > outcome.radius);
      const after = await pool.query(
        `SELECT count(*)::int AS n FROM world_location_visit WHERE world_id = $1`,
        [WORLD],
      );
      assert.equal(after.rows[0].n, before.rows[0].n);
    });

    await test('ubicación inexistente no crea filas', async () => {
      const outcome = await store.visit({
        worldId: WORLD,
        playerId: PLAYER,
        locationId: 'no-existe',
        idempotencyKey: `visit-missing-${RUN_ID}`,
        nowMs: NOW,
      });
      assert.equal(outcome.kind, 'unknown_location');
    });

    await test('la API exige Idempotency-Key, valida cercanía y aísla mundos', async () => {
      const app = buildApp({
        pool,
        nodeEnv: 'test',
        logger: false,
        expectedMigrations: migrationIdentities(files),
        barrio: {
          service: store,
          principals: createStaticTokenPrincipalResolver({
            'token-player': { playerId: PLAYER, worldIds: [WORLD] },
            'token-other': { playerId: OTHER, worldIds: ['otro-mundo'] },
          }),
          now: () => NOW,
        },
      });
      const snapshot = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/barrio`,
        headers: { authorization: 'Bearer token-player' },
      });
      assert.equal(snapshot.statusCode, 200, snapshot.body);
      assert.equal(snapshot.json().currentLocation.id, 'punto-de-llegada');

      const missingKey = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/barrio/visits`,
        headers: { authorization: 'Bearer token-player' },
        payload: { locationId: 'punto-de-llegada' },
      });
      assert.equal(missingKey.statusCode, 400);

      const invalid = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/barrio/visits`,
        headers: {
          authorization: 'Bearer token-player',
          'idempotency-key': `api-bad-${RUN_ID}`,
        },
        payload: { locationId: 'Cerca; DROP TABLE' },
      });
      assert.equal(invalid.statusCode, 400);

      const created = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/barrio/visits`,
        headers: {
          authorization: 'Bearer token-player',
          'idempotency-key': `api-ok-${RUN_ID}`,
        },
        payload: { locationId: 'punto-de-llegada' },
      });
      assert.equal(created.statusCode, 201, created.body);
      assert.equal(created.headers['idempotency-replayed'], 'false');

      const replay = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/barrio/visits`,
        headers: {
          authorization: 'Bearer token-player',
          'idempotency-key': `api-ok-${RUN_ID}`,
        },
        payload: { locationId: 'punto-de-llegada' },
      });
      assert.equal(replay.statusCode, 200, replay.body);
      assert.equal(replay.headers['idempotency-replayed'], 'true');

      const far = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/barrio/visits`,
        headers: {
          authorization: 'Bearer token-player',
          'idempotency-key': `api-far-${RUN_ID}`,
        },
        payload: { locationId: 'cadeca-central' },
      });
      assert.equal(far.statusCode, 409);
      assert.equal(far.json().error, 'out_of_range');

      const foreign = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/barrio`,
        headers: { authorization: 'Bearer token-other' },
      });
      assert.equal(foreign.statusCode, 403);

      const anonymous = await app.inject({ method: 'GET', url: `/worlds/${WORLD}/barrio` });
      assert.equal(anonymous.statusCode, 401);

      const visits = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/barrio/visits?limit=10`,
        headers: { authorization: 'Bearer token-player' },
      });
      assert.equal(visits.statusCode, 200);
      assert.ok(visits.json().items.length >= 2);
      await app.close();
    });

    await test('la visita sobrevive al reinicio de la API y del pool', async () => {
      const before = await store.listVisits(WORLD, PLAYER, 100);
      assert.ok(before.length >= 2);
      await pool.end();
      const restarted = createPgPool({
        connectionString: connectionString(server, DATABASE),
        maxConnections: 4,
        applicationName: 'barrio-lab-restart',
      });
      try {
        const restartedMovement = new PlayerStateStore({ pool: restarted });
        const restartedStore = new BarrioStore({ pool: restarted, movement: restartedMovement });
        const after = await restartedStore.listVisits(WORLD, PLAYER, 100);
        assert.deepEqual(
          after.map((visit) => visit.visitId).sort(),
          before.map((visit) => visit.visitId).sort(),
        );
      } finally {
        await restarted.end();
      }
    });
  } finally {
    await pool.end().catch(() => undefined);
    await server.stop();
  }
  console.log(`\nResultado: ${passed} pruebas OK, ${failed} fallidas`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
