/**
 * Laboratorio P2: movimiento autoritativo contra PostgreSQL **real**.
 *
 * Cada prueba usa una base desechable. No hay datos reales ni credenciales de
 * ningún entorno. Cubre dominio, identidad, idempotencia, concurrencia,
 * persistencia y migraciones 0001→0003.
 *
 * Ejecutar (desde la raíz, tras `npm run build`):
 *   node tools/p2-movement/run.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { readdirSync } from 'node:fs';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import { createSuite } from '../runtime-hardening-pg17/lib/harness.mjs';
import {
  createPgPool,
  loadMigrations,
  migrationIdentities,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { TEST_ZONE } from '../../packages/domain/dist/index.js';
import { buildApp } from '../../services/api/dist/app.js';
import { createStaticTokenPrincipalResolver } from '../../services/api/dist/identity.js';
import { PlayerStateStore } from '../../services/api/dist/player-store.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const WORLD = TEST_ZONE.id;

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

function admin(server) {
  return createPgPool({
    connectionString: connectionString(server, 'postgres'),
    maxConnections: 1,
    applicationName: 'nemesis-p2-admin',
  });
}

async function freshDatabase(server, suffix) {
  const name = `p2_${suffix}_${RUN_ID}`;
  const pool = admin(server);
  try {
    await pool.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await pool.query(`CREATE DATABASE ${name}`);
  } finally {
    await pool.end();
  }
  return { name, url: connectionString(server, name) };
}

function poolFor(url) {
  return createPgPool({
    connectionString: url,
    maxConnections: 8,
    applicationName: 'nemesis-p2-test',
  });
}

const PRINCIPALS = createStaticTokenPrincipalResolver({
  'p2-token': { playerId: 'player-a', worldIds: [WORLD] },
  'p2-token-b': { playerId: 'player-b', worldIds: [WORLD] },
  'multi-token': { playerId: 'player-multi', worldIds: [WORLD, 'other-zone'] },
  'blocked-token': { playerId: 'player-blocked', worldIds: ['blocked-zone'] },
});

const BLOCKED_ZONE = {
  ...TEST_ZONE,
  id: 'blocked-zone',
  spawn: { x: 7_900, y: 4_500 },
};

let keyCounter = 0;
function idempotencyKey(label) {
  keyCounter += 1;
  return `${label}-${String(keyCounter).padStart(8, '0')}`;
}

function moveRequest(options = {}) {
  const {
    token = 'p2-token',
    world = WORLD,
    version = 1,
    direction = 'east',
    sequence = 1,
    key = idempotencyKey('move'),
    payload,
  } = options;
  return {
    method: 'POST',
    url: `/worlds/${world}/players/me/movement`,
    headers: {
      authorization: `Bearer ${token}`,
      'if-match': `"${version}"`,
      'idempotency-key': key,
    },
    payload: payload ?? { direction, sequence },
  };
}

async function main() {
  assert.ok(
    readdirSync(MIGRATIONS_DIR).some((name) => name.endsWith('_player_state.sql')),
    'falta la migración de estado del jugador',
  );

  const server = await startPostgres({ database: `p2_admin_${RUN_ID}` });
  const created = [];
  console.log(`PostgreSQL: ${server.version} (${server.source})`);

  const files = loadMigrations(MIGRATIONS_DIR);
  console.log(`Migraciones: ${files.map((file) => file.version).join(', ')}`);

  let passed = 0;
  let failed = 0;
  const only = (process.env['P2_LAB_ONLY'] ?? '').trim().toLowerCase();
  async function group(name, fn) {
    if (only !== '' && !name.toLowerCase().includes(only)) {
      return;
    }
    const suite = createSuite(name);
    console.log(`\n▶ ${name}`);
    try {
      await fn(suite);
    } catch (error) {
      console.log(`  ✗ el grupo lanzó fuera de una prueba: ${error.message}`);
      suite.results.push({ title: 'grupo', status: 'fail', ms: 0, error: error.message });
    }
    passed += suite.results.filter((result) => result.status === 'pass').length;
    failed += suite.results.filter((result) => result.status === 'fail').length;
  }

  async function withApp(fn) {
    const { name, url } = await freshDatabase(server, `app_${created.length}`);
    created.push(name);
    const pool = poolFor(url);
    const client = await pool.connect();
    try {
      await runMigrations(sqlClientFrom(client), files);
    } finally {
      client.release();
    }
    let now = 1_000_000;
    const service = new PlayerStateStore({ pool });
    const app = buildApp({
      pool,
      nodeEnv: 'test',
      logger: false,
      expectedMigrations: migrationIdentities(files),
      movement: {
        service,
        principals: PRINCIPALS,
        now: () => now,
      },
    });
    try {
      await fn({ app, pool, url, advance: (ms) => (now += ms) });
    } finally {
      await app.close();
      await pool.end();
    }
  }

  try {
    await group('posición y movimiento', async (suite) => {
      await suite.test('aparición confirmada y movimiento dentro de límites', async () => {
        await withApp(async ({ app, advance }) => {
          const spawn = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/players/me/position`,
            headers: { authorization: 'Bearer p2-token' },
          });
          assert.equal(spawn.statusCode, 200);
          assert.deepEqual(
            { x: spawn.json().x, y: spawn.json().y, version: spawn.json().version },
            { x: TEST_ZONE.spawn.x, y: TEST_ZONE.spawn.y, version: 1 },
          );

          advance(500);
          const moved = await app.inject(moveRequest({ key: idempotencyKey('valid') }));
          assert.equal(moved.statusCode, 200);
          assert.equal(moved.json().x, TEST_ZONE.spawn.x + 1_500);
          assert.equal(moved.json().version, 2);
          assert.equal(moved.headers.etag, '"2"');
        });
      });

      await suite.test('tiempo insuficiente no concede distancia', async () => {
        await withApp(async ({ app, advance }) => {
          await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/players/me/position`,
            headers: { authorization: 'Bearer p2-token' },
          });
          advance(10);
          const moved = await app.inject(moveRequest({ key: idempotencyKey('short') }));
          assert.equal(moved.statusCode, 200);
          assert.equal(
            moved.json().x,
            TEST_ZONE.spawn.x + Math.floor(TEST_ZONE.speedPerSecond / 100),
            '10 ms solo justifican una fracción proporcional',
          );
        });
      });

      await suite.test(
        'no se supera la velocidad máxima aunque el reloj avance mucho',
        async () => {
          await withApp(async ({ app, advance }) => {
            await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            advance(60_000);
            const moved = await app.inject(moveRequest({ key: idempotencyKey('speed') }));
            assert.equal(moved.statusCode, 200);
            assert.equal(moved.json().x, TEST_ZONE.spawn.x + TEST_ZONE.speedPerSecond);
          });
        },
      );

      await suite.test('rechaza salir de los límites', async () => {
        await withApp(async ({ app, advance }) => {
          const position = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/players/me/position`,
            headers: { authorization: 'Bearer p2-token' },
          });
          advance(1_000);
          const moved = await app.inject(
            moveRequest({ direction: 'west', version: position.json().version }),
          );
          assert.equal(moved.statusCode, 422);
          assert.equal(moved.json().reason, 'out_of_bounds');
        });
      });
    });

    await group('colisiones', async (suite) => {
      await suite.test('rechaza entrar o atravesar un obstáculo', async () => {
        const { name, url } = await freshDatabase(server, 'blocked');
        created.push(name);
        const pool = poolFor(url);
        const client = await pool.connect();
        try {
          await runMigrations(sqlClientFrom(client), files);
        } finally {
          client.release();
        }
        let now = 5_000;
        const app = buildApp({
          pool,
          nodeEnv: 'test',
          logger: false,
          expectedMigrations: migrationIdentities(files),
          movement: {
            service: new PlayerStateStore({ pool, zone: BLOCKED_ZONE }),
            principals: PRINCIPALS,
            now: () => now,
          },
        });
        try {
          const position = await app.inject({
            method: 'GET',
            url: '/worlds/blocked-zone/players/me/position',
            headers: { authorization: 'Bearer blocked-token' },
          });
          now += 1_000;
          const moved = await app.inject(
            moveRequest({
              token: 'blocked-token',
              world: 'blocked-zone',
              version: position.json().version,
              key: idempotencyKey('blocked'),
            }),
          );
          assert.equal(moved.statusCode, 422);
          assert.equal(moved.json().reason, 'blocked');
        } finally {
          await app.close();
          await pool.end();
        }
      });
    });

    await group('identidad y validación', async (suite) => {
      await suite.test('sin autenticación no se mueve a ningún jugador', async () => {
        await withApp(async ({ app, advance }) => {
          advance(1_000);
          const response = await app.inject({
            ...moveRequest({ key: idempotencyKey('anon') }),
            headers: {
              'if-match': '"1"',
              'idempotency-key': idempotencyKey('anon'),
            },
          });
          assert.equal(response.statusCode, 401);
        });
      });

      await suite.test('rechaza un mundo no autorizado y datos manipulados', async () => {
        await withApp(async ({ app, advance }) => {
          advance(1_000);
          const forbidden = await app.inject(
            moveRequest({ world: 'other-zone', token: 'p2-token', key: idempotencyKey('foreign') }),
          );
          assert.equal(forbidden.statusCode, 403);

          const injected = await app.inject(
            moveRequest({
              payload: { direction: 'east', sequence: 1, playerId: 'player-b', x: 1, y: 1 },
              key: idempotencyKey('inject'),
            }),
          );
          assert.equal(injected.statusCode, 400);
        });
      });

      await suite.test('versión obsoleta es 412 y secuencia desordenada es 409', async () => {
        await withApp(async ({ app, advance }) => {
          advance(1_000);
          const stale = await app.inject(
            moveRequest({ version: 99, key: idempotencyKey('stale') }),
          );
          assert.equal(stale.statusCode, 412);
          assert.equal(stale.json().error, 'version_conflict');
          assert.equal(stale.json().current.version, 1);
          assert.equal(stale.headers.etag, '"1"');

          const disorder = await app.inject(
            moveRequest({ sequence: 7, key: idempotencyKey('disorder') }),
          );
          assert.equal(disorder.statusCode, 409);
          assert.equal(disorder.json().error, 'sequence_conflict');
        });
      });

      await suite.test('If-Match: ausente 428, inválido 400 y ETag débil rechazado', async () => {
        await withApp(async ({ app, advance }) => {
          advance(1_000);
          const missing = await app.inject({
            ...moveRequest({ key: idempotencyKey('no-match') }),
            headers: { authorization: 'Bearer p2-token', 'idempotency-key': idempotencyKey('nm') },
          });
          assert.equal(missing.statusCode, 428);
          assert.equal(missing.json().error, 'precondition_required');

          for (const weak of ['W/"1"', '1', '"1"junk', '']) {
            const response = await app.inject({
              ...moveRequest({ key: idempotencyKey('weak') }),
              headers: {
                authorization: 'Bearer p2-token',
                'if-match': weak,
                'idempotency-key': idempotencyKey('weak'),
              },
            });
            assert.equal(response.statusCode, 400, `If-Match ${JSON.stringify(weak)}`);
          }
        });
      });
    });

    await group('idempotencia y concurrencia', async (suite) => {
      await suite.test('la misma clave con el mismo cuerpo no vuelve a mover', async () => {
        await withApp(async ({ app, pool, advance }) => {
          advance(500);
          const key = idempotencyKey('idem');
          const first = await app.inject(moveRequest({ key }));
          assert.equal(first.statusCode, 200);
          const observed = first.json();

          advance(5_000);
          // El reintento de la misma operación conserva también su If-Match.
          const replay = await app.inject(moveRequest({ key }));
          assert.equal(replay.statusCode, 200);
          assert.equal(replay.headers['idempotency-replayed'], 'true');
          assert.equal(replay.json().x, observed.x);
          assert.equal(replay.json().version, observed.version);

          const events = await pool.query(
            `SELECT count(*)::int AS n FROM player_movement_event
              WHERE world_id = $1 AND player_id = $2`,
            [WORLD, 'player-a'],
          );
          assert.equal(events.rows[0].n, 1, 'el evento no se duplica');
        });
      });

      await suite.test('la misma clave con otro cuerpo es conflicto', async () => {
        await withApp(async ({ app, advance }) => {
          advance(500);
          const key = idempotencyKey('samekey');
          await app.inject(moveRequest({ key, direction: 'east' }));
          const conflict = await app.inject(moveRequest({ key, direction: 'south', sequence: 2 }));
          assert.equal(conflict.statusCode, 409);
          assert.equal(conflict.json().error, 'idempotency_conflict');
        });
      });

      await suite.test(
        'la misma clave con otra secuencia o con otro If-Match es conflicto',
        async () => {
          await withApp(async ({ app, advance }) => {
            advance(500);
            const key = idempotencyKey('fingerprint');
            const first = await app.inject(moveRequest({ key, direction: 'east', sequence: 1 }));
            assert.equal(first.statusCode, 200);

            const otherSequence = await app.inject(
              moveRequest({ key, direction: 'east', sequence: 2 }),
            );
            assert.equal(otherSequence.statusCode, 409);
            assert.equal(otherSequence.json().error, 'idempotency_conflict');

            // Mismo cuerpo pero otra versión esperada: tampoco es la misma petición.
            const otherVersion = await app.inject(
              moveRequest({ key, direction: 'east', sequence: 1, version: 2 }),
            );
            assert.equal(otherVersion.statusCode, 409);
            assert.equal(otherVersion.json().error, 'idempotency_conflict');
          });
        },
      );

      await suite.test('una repetición tardía conserva el significado original', async () => {
        await withApp(async ({ app, advance }) => {
          advance(500);
          const key = idempotencyKey('late-replay');
          const first = await app.inject(moveRequest({ key }));
          assert.equal(first.statusCode, 200);
          const observed = first.json();

          // El mundo avanza con otra intención; la respuesta original no cambia.
          advance(500);
          const next = await app.inject(
            moveRequest({ key: idempotencyKey('later'), sequence: 2, version: observed.version }),
          );
          assert.equal(next.statusCode, 200);

          advance(10_000);
          // La respuesta guardada se devuelve aunque la versión ya no sea la vigente,
          // porque el reintento repite la petición original (mismo If-Match).
          const replay = await app.inject(moveRequest({ key }));
          assert.equal(replay.statusCode, 200);
          assert.equal(replay.headers['idempotency-replayed'], 'true');
          assert.equal(replay.json().x, observed.x);
          assert.equal(replay.json().version, observed.version);
        });
      });

      await suite.test('dos sesiones con la misma versión: solo una gana', async () => {
        await withApp(async ({ app, advance }) => {
          advance(500);
          const [a, b] = await Promise.all([
            app.inject(moveRequest({ key: idempotencyKey('race-a') })),
            app.inject(moveRequest({ key: idempotencyKey('race-b') })),
          ]);
          const codes = [a.statusCode, b.statusCode].sort();
          assert.deepEqual(codes, [200, 412]);
          const winner = a.statusCode === 200 ? a : b;
          const loser = a.statusCode === 200 ? b : a;
          assert.equal(loser.json().error, 'version_conflict');
          assert.equal(loser.json().current.version, winner.json().version);
        });
      });

      await suite.test('dos jugadores y dos mundos son independientes', async () => {
        await withApp(async ({ app, advance }) => {
          const spawnB = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/players/me/position`,
            headers: { authorization: 'Bearer p2-token-b' },
          });
          assert.equal(spawnB.statusCode, 200);
          advance(500);
          const a = await app.inject(moveRequest({ key: idempotencyKey('pa') }));
          const b = await app.inject(
            moveRequest({ token: 'p2-token-b', key: idempotencyKey('pb') }),
          );
          assert.equal(a.statusCode, 200);
          assert.equal(b.statusCode, 200);
          assert.notEqual(a.json().playerId, b.json().playerId);
          assert.equal(b.json().x, TEST_ZONE.spawn.x + 1_500, 'mismo spawn, estado distinto');

          const other = await app.inject(
            moveRequest({
              token: 'multi-token',
              world: 'other-zone',
              key: idempotencyKey('other-world'),
            }),
          );
          assert.equal(other.statusCode, 200);
          assert.equal(other.json().worldId, 'other-zone');

          const back = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/players/me/position`,
            headers: { authorization: 'Bearer multi-token' },
          });
          assert.equal(back.json().x, TEST_ZONE.spawn.x, 'el otro mundo no comparte posición');
        });
      });
    });

    await group('persistencia y migraciones', async (suite) => {
      await suite.test('la posición se recupera en un proceso nuevo', async () => {
        await withApp(async ({ app, pool, advance }) => {
          advance(500);
          const moved = await app.inject(moveRequest({ key: idempotencyKey('persist') }));
          assert.equal(moved.statusCode, 200);

          const restarted = buildApp({
            pool,
            nodeEnv: 'test',
            logger: false,
            expectedMigrations: migrationIdentities(files),
            movement: {
              service: new PlayerStateStore({ pool }),
              principals: PRINCIPALS,
              now: () => 2_000_000,
            },
          });
          const recovered = await restarted.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/players/me/position`,
            headers: { authorization: 'Bearer p2-token' },
          });
          assert.equal(recovered.statusCode, 200);
          assert.equal(recovered.json().x, moved.json().x);
          assert.equal(recovered.json().version, moved.json().version);
          await restarted.close();
        });
      });

      await suite.test('0003 se aplica desde cero y sobre 0001/0002', async () => {
        const { name, url } = await freshDatabase(server, 'upgrade');
        created.push(name);
        const pool = poolFor(url);
        const client = await pool.connect();
        try {
          const base = await runMigrations(sqlClientFrom(client), files.slice(0, 2));
          assert.deepEqual(base.applied, [
            '0001_runtime_core.sql',
            '0002_outbox_durable_lease.sql',
          ]);
          const before = await client.query(
            `SELECT to_regclass('public.world_player_state') IS NOT NULL AS exists`,
          );
          assert.equal(before.rows[0].exists, false);

          const upgrade = await runMigrations(sqlClientFrom(client), files);
          assert.deepEqual(
            upgrade.applied,
            files.slice(2).map((file) => file.name),
            'aplican todas las migraciones pendientes en orden',
          );
          const after = await client.query(
            `SELECT to_regclass('public.world_player_state') IS NOT NULL AS exists`,
          );
          assert.equal(after.rows[0].exists, true);
        } finally {
          client.release();
          await pool.end();
        }
      });

      await suite.test('un movimiento inválido no deja estado ni evento', async () => {
        await withApp(async ({ app, pool, advance }) => {
          await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/players/me/position`,
            headers: { authorization: 'Bearer p2-token' },
          });
          advance(1_000);
          const rejected = await app.inject(
            moveRequest({ direction: 'west', key: idempotencyKey('reject') }),
          );
          assert.equal(rejected.statusCode, 422);
          const state = await pool.query(
            `SELECT version, last_sequence FROM world_player_state
              WHERE world_id = $1 AND player_id = $2`,
            [WORLD, 'player-a'],
          );
          assert.equal(state.rows[0].version, '1');
          assert.equal(state.rows[0].last_sequence, '0');
          const events = await pool.query('SELECT count(*)::int AS n FROM player_movement_event');
          assert.equal(events.rows[0].n, 0);
        });
      });
    });
  } finally {
    const cleanup = admin(server);
    try {
      for (const name of created) {
        await cleanup.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`).catch(() => undefined);
      }
    } finally {
      await cleanup.end().catch(() => undefined);
    }
    await server.stop();
  }

  console.log('\n════════════════════════════════════════════');
  console.log(`RESULTADO: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  console.log('════════════════════════════════════════════');
  process.exitCode = failed > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error('FATAL', error);
  process.exitCode = 2;
});
