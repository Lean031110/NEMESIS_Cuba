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
import {
  FIRST_NEIGHBORHOOD,
  TEST_ZONE,
  pathIsClear,
  positionAlongRoute,
} from '../../packages/domain/dist/index.js';
import { municipalityByCode } from '../../packages/geography/dist/index.js';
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

function destinationRequest(options = {}) {
  const {
    token = 'p2-token',
    world = WORLD,
    version = 1,
    sequence = 1,
    key = idempotencyKey('dest'),
    destination = { x: 10_000, y: 13_400 },
  } = options;
  return {
    method: 'POST',
    url: `/worlds/${world}/players/me/movement/destination`,
    headers: {
      authorization: `Bearer ${token}`,
      'if-match': `"${version}"`,
      'idempotency-key': key,
    },
    payload: { destination, sequence },
  };
}

function cancelRequest(options = {}) {
  const {
    token = 'p2-token',
    world = WORLD,
    version = 1,
    sequence = 1,
    key = idempotencyKey('cancel'),
  } = options;
  return {
    method: 'POST',
    url: `/worlds/${world}/players/me/movement/destination/cancel`,
    headers: {
      authorization: `Bearer ${token}`,
      'if-match': `"${version}"`,
      'idempotency-key': key,
    },
    payload: { sequence },
  };
}

function travelRequest(options = {}) {
  const {
    token = 'p2-token',
    world = WORLD,
    version = 1,
    sequence = 1,
    key = idempotencyKey('travel'),
    destination = '3008',
    mode = 'car',
  } = options;
  return {
    method: 'POST',
    url: `/worlds/${world}/players/me/travel`,
    headers: {
      authorization: `Bearer ${token}`,
      'if-match': `"${version}"`,
      'idempotency-key': key,
    },
    payload: { destination, mode, sequence },
  };
}

function interiorEntryRequest(options = {}) {
  const {
    token = 'p2-token',
    world = WORLD,
    version = 1,
    sequence = 1,
    key = idempotencyKey('enter'),
    buildingId = 'bldg-3008-21',
  } = options;
  return {
    method: 'POST',
    url: `/worlds/${world}/players/me/interiors/enter`,
    headers: {
      authorization: `Bearer ${token}`,
      'if-match': `"${version}"`,
      'idempotency-key': key,
    },
    payload: { buildingId, sequence },
  };
}

function interiorExitRequest(options = {}) {
  const {
    token = 'p2-token',
    world = WORLD,
    version = 1,
    sequence = 1,
    key = idempotencyKey('exit'),
  } = options;
  return {
    method: 'POST',
    url: `/worlds/${world}/players/me/interiors/exit`,
    headers: {
      authorization: `Bearer ${token}`,
      'if-match': `"${version}"`,
      'idempotency-key': key,
    },
    payload: { sequence },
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

    await group('destino autoritativo NC-103', async (suite) => {
      await suite.test(
        'acepta destino, persiste ruta y avanza con reloj del servidor',
        async () => {
          await withApp(async ({ app, pool, advance }) => {
            const target = { x: 10_000, y: 13_400 };
            const accepted = await app.inject(destinationRequest({ destination: target }));
            assert.equal(accepted.statusCode, 200, accepted.body);
            const first = accepted.json();
            assert.equal(first.version, 2);
            assert.equal(first.sequence, 1);
            assert.equal(first.route.status, 'active');
            assert.equal(first.route.destination.x, target.x);
            assert.match(first.route.routeId, /^[0-9a-f-]{36}$/);
            assert.ok(first.route.path.length >= 2, 'ruta canónica con waypoints');
            const raw = await pool.query(
              `SELECT status, route_id FROM player_movement_route WHERE player_id = 'player-a'`,
            );
            assert.equal(raw.rows.length, 1);
            assert.equal(raw.rows[0].status, 'active');

            advance(1_000);
            const moving = await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            assert.equal(moving.statusCode, 200);
            // Consultar no versiona ni escribe: el avance se deriva del reloj.
            assert.equal(moving.json().version, first.version);
            assert.ok(moving.json().route.travelled > 0);
            assert.ok(
              moving.json().x !== first.x || moving.json().y !== first.y,
              `el avance se deriva del tiempo del servidor: ${JSON.stringify({
                start: { x: first.x, y: first.y },
                later: { x: moving.json().x, y: moving.json().y },
                travelled: moving.json().route.travelled,
              })}`,
            );
            // La posición confirmada queda fuera de la huella de obstáculos.
            const inside = FIRST_NEIGHBORHOOD.obstacles.some(
              (rect) =>
                moving.json().x >= rect.x &&
                moving.json().x < rect.x + rect.width &&
                moving.json().y >= rect.y &&
                moving.json().y < rect.y + rect.height,
            );
            assert.equal(inside, false, 'la ruta no atraviesa edificios');

            advance(60_000);
            const arrived = await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            assert.equal(arrived.json().route.status, 'arrived');
            assert.equal(arrived.json().x, target.x);
            assert.equal(arrived.json().y, target.y);
          });
        },
      );

      await suite.test(
        'destino en edificio o borde se rechaza sin mover ni crear ruta',
        async () => {
          await withApp(async ({ app, pool }) => {
            await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            const obstacle = FIRST_NEIGHBORHOOD.obstacles[0];
            assert.ok(obstacle);
            const blocked = await app.inject(
              destinationRequest({
                destination: { x: obstacle.x + 100, y: obstacle.y + 100 },
              }),
            );
            assert.equal(blocked.statusCode, 422);
            assert.equal(blocked.json().reason, 'blocked');
            const outside = await app.inject(
              destinationRequest({ destination: { x: 999_999, y: 1_000 } }),
            );
            assert.equal(outside.statusCode, 422);
            assert.equal(outside.json().reason, 'out_of_bounds');
            const routes = await pool.query('SELECT count(*)::int AS n FROM player_movement_route');
            assert.equal(routes.rows[0].n, 0);
            const state = await pool.query('SELECT version, last_sequence FROM world_player_state');
            assert.equal(state.rows[0].version, '1');
            assert.equal(state.rows[0].last_sequence, '0');
          });
        },
      );

      await suite.test(
        'cambiar destino sustituye la ruta atómicamente y deja una sola activa',
        async () => {
          await withApp(async ({ app, pool, advance }) => {
            const first = await app.inject(
              destinationRequest({
                destination: { x: 10_000, y: 13_400 },
                key: idempotencyKey('d1'),
              }),
            );
            assert.equal(first.statusCode, 200);
            const oldId = first.json().route.routeId;
            advance(500);
            const second = await app.inject(
              destinationRequest({
                destination: { x: 4_000, y: 13_000 },
                version: first.json().version,
                sequence: 2,
                key: idempotencyKey('d2'),
              }),
            );
            assert.equal(second.statusCode, 200, second.body);
            assert.notEqual(second.json().route.routeId, oldId);
            const rows = await pool.query(
              `SELECT route_id, status FROM player_movement_route ORDER BY created_at, route_id`,
            );
            assert.equal(rows.rows.length, 2);
            assert.equal(rows.rows.filter((row) => row.status === 'active').length, 1);
            assert.equal(
              rows.rows.find((row) => row.route_id === oldId)?.status,
              'replaced',
              'la ruta anterior no sigue avanzando',
            );
          });
        },
      );

      await suite.test(
        'idempotencia: misma clave no duplica ruta; otra intención da 409',
        async () => {
          await withApp(async ({ app, pool, advance }) => {
            const key = idempotencyKey('idem-dest');
            const first = await app.inject(
              destinationRequest({ key, destination: { x: 10_000, y: 13_400 } }),
            );
            assert.equal(first.statusCode, 200);
            advance(5_000);
            const replay = await app.inject(
              destinationRequest({ key, destination: { x: 10_000, y: 13_400 } }),
            );
            assert.equal(replay.statusCode, 200);
            assert.equal(replay.headers['idempotency-replayed'], 'true');
            assert.equal(replay.json().route.routeId, first.json().route.routeId);
            assert.equal(replay.json().version, first.json().version);
            const conflict = await app.inject(
              destinationRequest({ key, destination: { x: 4_000, y: 13_000 } }),
            );
            assert.equal(conflict.statusCode, 409);
            assert.equal(conflict.json().error, 'idempotency_conflict');
            const count = await pool.query('SELECT count(*)::int AS n FROM player_movement_route');
            assert.equal(count.rows[0].n, 1);
          });
        },
      );

      await suite.test(
        'dos destinos concurrentes con la misma versión: uno gana y hay una ruta activa',
        async () => {
          await withApp(async ({ app, pool }) => {
            const [a, b] = await Promise.all([
              app.inject(
                destinationRequest({
                  key: idempotencyKey('race-d1'),
                  destination: { x: 10_000, y: 13_400 },
                }),
              ),
              app.inject(
                destinationRequest({
                  key: idempotencyKey('race-d2'),
                  destination: { x: 4_000, y: 13_000 },
                }),
              ),
            ]);
            assert.deepEqual([a.statusCode, b.statusCode].sort(), [200, 412]);
            const active = await pool.query(
              `SELECT count(*)::int AS n FROM player_movement_route WHERE status = 'active'`,
            );
            assert.equal(active.rows[0].n, 1);
          });
        },
      );

      await suite.test('cancelar congela la ruta y consultar después no avanza', async () => {
        await withApp(async ({ app, advance }) => {
          const first = await app.inject(
            destinationRequest({ destination: { x: 10_000, y: 13_400 } }),
          );
          assert.equal(first.statusCode, 200);
          advance(500);
          const cancelled = await app.inject(
            cancelRequest({
              version: first.json().version,
              sequence: 2,
              key: idempotencyKey('cancel-ok'),
            }),
          );
          assert.equal(cancelled.statusCode, 200, cancelled.body);
          assert.equal(cancelled.json().route.status, 'cancelled');
          const frozen = cancelled.json();
          advance(30_000);
          const later = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/players/me/position`,
            headers: { authorization: 'Bearer p2-token' },
          });
          assert.equal(later.json().x, frozen.x);
          assert.equal(later.json().y, frozen.y);
          assert.equal(later.json().route.status, 'cancelled');
        });
      });

      await suite.test('un paso cardinal manual cancela la ruta activa', async () => {
        await withApp(async ({ app, pool }) => {
          const first = await app.inject(
            destinationRequest({ destination: { x: 10_000, y: 13_400 } }),
          );
          assert.equal(first.statusCode, 200);
          const manual = await app.inject(
            moveRequest({
              direction: 'east',
              version: first.json().version,
              sequence: 2,
              key: idempotencyKey('manual-cancel'),
            }),
          );
          assert.equal(manual.statusCode, 200, manual.body);
          const rows = await pool.query(
            `SELECT status FROM player_movement_route WHERE route_id = $1`,
            [first.json().route.routeId],
          );
          assert.equal(rows.rows[0].status, 'cancelled');
        });
      });

      await suite.test(
        'consultar la posición durante el recorrido no escribe ni versiona',
        async () => {
          await withApp(async ({ app, pool, advance }) => {
            const first = await app.inject(
              destinationRequest({ destination: { x: 10_000, y: 1_000 } }),
            );
            assert.equal(first.statusCode, 200);
            advance(1_000);
            const before = await pool.query(
              `SELECT version::int AS version, last_move_at_ms::bigint AS last FROM world_player_state`,
            );
            const events = await pool.query(`SELECT count(*)::int AS n FROM player_movement_event`);
            const read = await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            assert.equal(read.statusCode, 200);
            assert.equal(read.json().version, before.rows[0].version);
            assert.ok(read.json().route.travelled > 0, 'la lectura deriva el avance');
            const after = await pool.query(
              `SELECT version::int AS version, last_move_at_ms::bigint AS last FROM world_player_state`,
            );
            assert.deepEqual(after.rows[0], before.rows[0], 'la lectura no escribe el estado');
            const eventsAfter = await pool.query(
              `SELECT count(*)::int AS n FROM player_movement_event`,
            );
            assert.equal(eventsAfter.rows[0].n, events.rows[0].n, 'la lectura no crea eventos');
            // Una respuesta repetida devuelve la misma posición: sin efectos.
            const again = await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            assert.deepEqual(
              { x: again.json().x, y: again.json().y, travelled: again.json().route.travelled },
              { x: read.json().x, y: read.json().y, travelled: read.json().route.travelled },
            );
          });
        },
      );

      await suite.test(
        'un paso cardinal a mitad de ruta no vuelve a consumir el tiempo de la ruta',
        async () => {
          await withApp(async ({ app, pool, advance }) => {
            const first = await app.inject(
              destinationRequest({ destination: { x: 10_000, y: 1_000 } }),
            );
            assert.equal(first.statusCode, 200);
            advance(2_000);
            // La ruta ya recorrió 6.000 en esos 2.000 ms (3.000 por segundo).
            const derived = positionAlongRoute(first.json().route.path, 6_000);
            const manual = await app.inject(
              moveRequest({
                direction: 'east',
                version: first.json().version,
                sequence: 2,
                key: idempotencyKey('manual-mid-route'),
              }),
            );
            assert.equal(manual.statusCode, 200, manual.body);
            assert.deepEqual(
              [manual.json().x, manual.json().y],
              [derived.position.x, derived.position.y],
              'el primer paso cardinal parte de la posición derivada sin crédito retroactivo',
            );
            const rows = await pool.query(
              `SELECT status, travelled_milli::int AS travelled
                 FROM player_movement_route WHERE route_id = $1`,
              [first.json().route.routeId],
            );
            assert.equal(rows.rows[0].status, 'cancelled');
            assert.equal(rows.rows[0].travelled, 6_000, 'la ruta cancelada conserva su progreso');

            // El paso posterior sí usa su propio intervalo, una sola vez.
            advance(1_000);
            const next = await app.inject(
              moveRequest({
                direction: 'east',
                version: manual.json().version,
                sequence: 3,
                key: idempotencyKey('manual-after-route'),
              }),
            );
            assert.equal(next.statusCode, 200, next.body);
            assert.equal(
              next.json().x,
              manual.json().x + 3_000,
              'el movimiento cardinal posterior avanza el intervalo normal una sola vez',
            );
            assert.equal(next.json().y, manual.json().y);
          });
        },
      );

      await suite.test('dos cancelaciones simultáneas cierran la ruta una sola vez', async () => {
        await withApp(async ({ app, pool, advance }) => {
          const first = await app.inject(
            destinationRequest({ destination: { x: 10_000, y: 13_400 } }),
          );
          assert.equal(first.statusCode, 200);
          advance(500);
          const [a, b] = await Promise.all([
            app.inject(
              cancelRequest({
                version: first.json().version,
                sequence: 2,
                key: idempotencyKey('cancel-a'),
              }),
            ),
            app.inject(
              cancelRequest({
                version: first.json().version,
                sequence: 2,
                key: idempotencyKey('cancel-b'),
              }),
            ),
          ]);
          assert.deepEqual([a.statusCode, b.statusCode].sort(), [200, 412]);
          const rows = await pool.query(
            `SELECT status, travelled_milli::int AS travelled
               FROM player_movement_route WHERE route_id = $1`,
            [first.json().route.routeId],
          );
          assert.equal(rows.rows[0].status, 'cancelled');
          assert.equal(rows.rows[0].travelled, 1_500, 'el progreso real se conserva una sola vez');
          const state = await pool.query(`SELECT version::int AS version FROM world_player_state`);
          assert.equal(state.rows[0].version, first.json().version + 1, 'un solo cierre');
        });
      });

      await suite.test('la ruta reemplazada conserva el progreso real', async () => {
        await withApp(async ({ app, pool, advance }) => {
          const first = await app.inject(
            destinationRequest({ destination: { x: 10_000, y: 1_000 } }),
          );
          assert.equal(first.statusCode, 200);
          advance(1_000);
          const second = await app.inject(
            destinationRequest({
              destination: { x: 4_000, y: 1_000 },
              version: first.json().version,
              sequence: 2,
              key: idempotencyKey('replace-progress'),
            }),
          );
          assert.equal(second.statusCode, 200, second.body);
          const rows = await pool.query(
            `SELECT status, travelled_milli::int AS travelled
               FROM player_movement_route WHERE route_id = $1`,
            [first.json().route.routeId],
          );
          assert.equal(rows.rows[0].status, 'replaced');
          assert.equal(rows.rows[0].travelled, 3_000, 'la ruta anterior no pierde el progreso');
          const derived = positionAlongRoute(first.json().route.path, 3_000);
          assert.deepEqual(
            [second.json().x, second.json().y],
            [derived.position.x, derived.position.y],
            'la ruta nueva parte de la posición derivada',
          );
        });
      });

      await suite.test('dos consultas simultáneas cierran la llegada una sola vez', async () => {
        await withApp(async ({ app, pool, advance }) => {
          const first = await app.inject(
            destinationRequest({ destination: { x: 10_000, y: 1_000 } }),
          );
          assert.equal(first.statusCode, 200);
          advance(120_000);
          const read = () =>
            app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
          const [a, b] = await Promise.all([read(), read()]);
          assert.equal(a.statusCode, 200, a.body);
          assert.equal(b.statusCode, 200, b.body);
          assert.equal(a.json().route.status, 'arrived');
          assert.equal(b.json().route.status, 'arrived');
          assert.equal(a.json().version, first.json().version + 1, 'un solo cierre');
          assert.equal(b.json().version, first.json().version + 1);
          assert.deepEqual([a.json().x, a.json().y], [10_000, 1_000]);
          const state = await pool.query(
            `SELECT version::int AS version, last_sequence::int AS seq FROM world_player_state`,
          );
          assert.deepEqual(state.rows[0], { version: first.json().version + 1, seq: 1 });
          const routes = await pool.query(
            `SELECT status, count(*)::int AS n FROM player_movement_route GROUP BY status`,
          );
          assert.deepEqual(routes.rows, [{ status: 'arrived', n: 1 }]);
          // El último destino sigue siendo posible con la secuencia del cliente.
          const next = await app.inject(
            destinationRequest({
              destination: { x: 4_000, y: 1_000 },
              version: first.json().version + 1,
              sequence: 2,
              key: idempotencyKey('after-arrival'),
            }),
          );
          assert.equal(next.statusCode, 200, next.body);
        });
      });

      await suite.test(
        'un paso manual tras la llegada registra la ruta como llegada, no como cancelada',
        async () => {
          await withApp(async ({ app, pool, advance }) => {
            const first = await app.inject(
              destinationRequest({ destination: { x: 10_000, y: 1_000 } }),
            );
            assert.equal(first.statusCode, 200, first.body);
            // El reloj supera la duración de la ruta sin ninguna lectura previa.
            advance(120_000);
            const key = idempotencyKey('move-after-arrival');
            const manual = await app.inject(
              moveRequest({
                direction: 'east',
                version: first.json().version,
                sequence: 2,
                key,
              }),
            );
            assert.equal(manual.statusCode, 200, manual.body);
            const route = await pool.query(
              `SELECT status, travelled_milli::int AS travelled,
                      route_length_milli::int AS total, arrived_at_ms, ended_at_ms
                 FROM player_movement_route WHERE route_id = $1`,
              [first.json().route.routeId],
            );
            assert.equal(route.rows[0].status, 'arrived', 'la ruta terminada no se cancela');
            assert.equal(route.rows[0].travelled, route.rows[0].total);
            assert.notEqual(route.rows[0].arrived_at_ms, null);
            assert.notEqual(route.rows[0].ended_at_ms, null);
            assert.equal(manual.json().route.status, 'arrived');
            assert.deepEqual([manual.json().x, manual.json().y], [10_000, 1_000]);
            const state = await pool.query(
              `SELECT x_milli::int AS x, y_milli::int AS y,
                      version::int AS version, last_sequence::int AS seq
                 FROM world_player_state`,
            );
            assert.deepEqual(state.rows[0], {
              x: 10_000,
              y: 1_000,
              version: first.json().version + 1,
              seq: 2,
            });
            const events = await pool.query(
              `SELECT sequence::int AS sequence, distance_milli::int AS distance
                 FROM player_movement_event ORDER BY sequence`,
            );
            assert.deepEqual(
              events.rows,
              [
                { sequence: 1, distance: 0 },
                { sequence: 2, distance: 0 },
              ],
              'no se duplica ni se pierde movimiento: la ruta y el paso desde el destino',
            );
            const later = await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            assert.equal(later.statusCode, 200);
            assert.equal(later.json().route.status, 'arrived');
            assert.equal(later.json().version, first.json().version + 1, 'un solo cierre');
            assert.deepEqual([later.json().x, later.json().y], [10_000, 1_000]);
            const replay = await app.inject(
              moveRequest({
                direction: 'east',
                version: first.json().version,
                sequence: 2,
                key,
              }),
            );
            assert.equal(replay.statusCode, 200);
            assert.deepEqual(replay.json(), manual.json(), 'la repetición es idempotente');
          });
        },
      );

      await suite.test(
        'un destino nuevo tras la llegada no registra la ruta como sustituida',
        async () => {
          await withApp(async ({ app, pool, advance }) => {
            const first = await app.inject(
              destinationRequest({ destination: { x: 10_000, y: 1_000 } }),
            );
            assert.equal(first.statusCode, 200, first.body);
            advance(120_000);
            const second = await app.inject(
              destinationRequest({
                destination: { x: 4_000, y: 1_000 },
                version: first.json().version,
                sequence: 2,
                key: idempotencyKey('dest-after-arrival'),
              }),
            );
            assert.equal(second.statusCode, 200, second.body);
            const previous = await pool.query(
              `SELECT status, travelled_milli::int AS travelled,
                      route_length_milli::int AS total
                 FROM player_movement_route WHERE route_id = $1`,
              [first.json().route.routeId],
            );
            assert.equal(previous.rows[0].status, 'arrived');
            assert.equal(previous.rows[0].travelled, previous.rows[0].total);
            assert.equal(second.json().route.status, 'active');
            assert.deepEqual([second.json().x, second.json().y], [10_000, 1_000]);
            const state = await pool.query(
              `SELECT x_milli::int AS x, y_milli::int AS y,
                      version::int AS version, last_sequence::int AS seq
                 FROM world_player_state`,
            );
            assert.deepEqual(state.rows[0], {
              x: 10_000,
              y: 1_000,
              version: first.json().version + 1,
              seq: 2,
            });
            const events = await pool.query(
              `SELECT sequence::int AS sequence, from_x_milli::int AS from_x,
                      from_y_milli::int AS from_y, to_x_milli::int AS to_x,
                      to_y_milli::int AS to_y
                 FROM player_movement_event ORDER BY sequence`,
            );
            assert.deepEqual(
              events.rows.map(({ sequence: _sequence, ...rest }) => rest),
              [
                { from_x: 2_000, from_y: 2_000, to_x: 2_000, to_y: 2_000 },
                { from_x: 10_000, from_y: 1_000, to_x: 10_000, to_y: 1_000 },
              ],
              'la ruta nueva parte de la posición de llegada sin repetir el trayecto',
            );
            const read = await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            assert.equal(read.json().version, first.json().version + 1);
            assert.equal(read.json().route.status, 'active');
            const routes = await pool.query(
              `SELECT status, count(*)::int AS n FROM player_movement_route GROUP BY status`,
            );
            assert.deepEqual(
              routes.rows.sort((a, b) => a.status.localeCompare(b.status)),
              [
                { status: 'active', n: 1 },
                { status: 'arrived', n: 1 },
              ],
            );
          });
        },
      );

      await suite.test(
        'una cancelación tras la llegada registra la ruta como llegada, no como cancelada',
        async () => {
          await withApp(async ({ app, pool, advance }) => {
            const first = await app.inject(
              destinationRequest({ destination: { x: 10_000, y: 1_000 } }),
            );
            assert.equal(first.statusCode, 200, first.body);
            advance(120_000);
            const key = idempotencyKey('cancel-after-arrival');
            const cancelled = await app.inject(
              cancelRequest({ version: first.json().version, sequence: 2, key }),
            );
            assert.equal(cancelled.statusCode, 200, cancelled.body);
            const route = await pool.query(
              `SELECT status, travelled_milli::int AS travelled,
                      route_length_milli::int AS total, arrived_at_ms
                 FROM player_movement_route WHERE route_id = $1`,
              [first.json().route.routeId],
            );
            assert.equal(route.rows[0].status, 'arrived');
            assert.equal(route.rows[0].travelled, route.rows[0].total);
            assert.notEqual(route.rows[0].arrived_at_ms, null);
            assert.equal(cancelled.json().route.status, 'arrived');
            assert.deepEqual([cancelled.json().x, cancelled.json().y], [10_000, 1_000]);
            const state = await pool.query(
              `SELECT x_milli::int AS x, y_milli::int AS y,
                      version::int AS version, last_sequence::int AS seq
                 FROM world_player_state`,
            );
            assert.deepEqual(state.rows[0], {
              x: 10_000,
              y: 1_000,
              version: first.json().version + 1,
              seq: 2,
            });
            const later = await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            assert.equal(later.json().version, first.json().version + 1, 'un solo cierre');
            assert.equal(later.json().route.status, 'arrived');
            const replay = await app.inject(
              cancelRequest({ version: first.json().version, sequence: 2, key }),
            );
            assert.equal(replay.statusCode, 200);
            assert.deepEqual(replay.json(), cancelled.json(), 'la repetición es idempotente');
          });
        },
      );

      await suite.test('la ruta persistida no tiene diagonales ni cruza edificios', async () => {
        await withApp(async ({ app }) => {
          const points = [
            { x: 10_000, y: 13_400 },
            { x: 10_000, y: 1_000 },
            { x: 23_000, y: 15_500 },
            { x: 500, y: 15_500 },
          ];
          let version = 1;
          let sequence = 0;
          for (const destination of points) {
            sequence += 1;
            const response = await app.inject(
              destinationRequest({ destination, version, sequence }),
            );
            assert.equal(response.statusCode, 200, response.body);
            version = response.json().version;
            const route = response.json().route;
            assert.deepEqual(route.path[0], { x: response.json().x, y: response.json().y });
            assert.deepEqual(route.path.at(-1), destination);
            for (let index = 1; index < route.path.length; index += 1) {
              const from = route.path[index - 1];
              const to = route.path[index];
              assert.ok(
                from.x === to.x || from.y === to.y,
                `tramo diagonal ${JSON.stringify(from)} → ${JSON.stringify(to)}`,
              );
              assert.equal(
                pathIsClear(FIRST_NEIGHBORHOOD, from, to),
                true,
                `tramo sobre un edificio ${JSON.stringify(from)} → ${JSON.stringify(to)}`,
              );
            }
            sequence += 1;
            const cancelled = await app.inject(cancelRequest({ version, sequence }));
            assert.equal(cancelled.statusCode, 200, cancelled.body);
            version = cancelled.json().version;
          }
        });
      });

      await suite.test('la ruta y su progreso sobreviven a un proceso nuevo', async () => {
        await withApp(async ({ app, pool, advance }) => {
          const first = await app.inject(
            destinationRequest({ destination: { x: 10_000, y: 13_400 } }),
          );
          assert.equal(first.statusCode, 200);
          advance(1_000);
          // Proceso nuevo con el mismo reloj del servidor: la ruta y el avance
          // se reconstruyen desde la base, sin caché del cliente.
          const now = { value: 1_001_000 };
          const restarted = buildApp({
            pool,
            nodeEnv: 'test',
            logger: false,
            expectedMigrations: migrationIdentities(files),
            movement: {
              service: new PlayerStateStore({ pool }),
              principals: PRINCIPALS,
              now: () => now.value,
            },
          });
          try {
            const recovered = await restarted.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            assert.equal(recovered.statusCode, 200);
            assert.equal(recovered.json().route.routeId, first.json().route.routeId);
            assert.equal(recovered.json().route.status, 'active');
            assert.ok(recovered.json().route.travelled > 0);
            const before = recovered.json();
            // Repetir la consulta con el mismo instante no vuelve a avanzar ni
            // incrementa versión/secuencia (idempotencia temporal).
            const repeat = await restarted.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            assert.equal(repeat.json().version, before.version);
            assert.equal(repeat.json().route.travelled, before.route.travelled);
            // El reintento de una consulta perdida tras reiniciar no duplica avance.
            now.value += 500;
            const next = await restarted.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            assert.ok(next.json().route.travelled > before.route.travelled);
          } finally {
            await restarted.close();
          }
        });
      });

      await suite.test('el destino exige versión, secuencia e idempotencia válidas', async () => {
        await withApp(async ({ app, advance }) => {
          advance(1_000);
          const stale = await app.inject(
            destinationRequest({ version: 9, destination: { x: 4_000, y: 13_000 } }),
          );
          assert.equal(stale.statusCode, 412);
          const disorder = await app.inject(
            destinationRequest({ sequence: 5, destination: { x: 4_000, y: 13_000 } }),
          );
          assert.equal(disorder.statusCode, 409);
          const injected = await app.inject({
            ...destinationRequest({ key: idempotencyKey('inject-dest') }),
            payload: {
              destination: { x: 4_000, y: 13_000 },
              sequence: 1,
              speed: 9_999,
            },
          });
          assert.equal(injected.statusCode, 400);
        });
      });
    });

    await group('viaje entre municipios', async (suite) => {
      await suite.test('cambia de zona, registra el viaje y conserva la versión', async () => {
        await withApp(async ({ app, pool }) => {
          const spawn = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/players/me/position`,
            headers: { authorization: 'Bearer p2-token' },
          });
          assert.equal(spawn.statusCode, 200);
          assert.equal(spawn.json().zone.municipalityCode, '2301');

          const response = await app.inject(travelRequest());
          assert.equal(response.statusCode, 200);
          const body = response.json();
          assert.equal(body.zone.municipalityCode, '3008');
          assert.equal(body.zone.sceneId, 'geo-3008');
          assert.equal(body.version, 2);
          assert.equal(body.sequence, 1);
          assert.ok(body.x >= 0 && body.x <= body.zone.width);
          assert.ok(body.y >= 0 && body.y <= body.zone.height);

          const travel = await pool.query(
            `SELECT from_municipality_code, to_municipality_code, mode, duration_minutes
               FROM player_geography_travel WHERE player_id = 'player-a'`,
          );
          assert.equal(travel.rowCount, 1);
          assert.equal(travel.rows[0].from_municipality_code, '2301');
          assert.equal(travel.rows[0].to_municipality_code, '3008');
          assert.equal(travel.rows[0].mode, 'car');
          assert.ok(travel.rows[0].duration_minutes >= 0);

          const persisted = await pool.query(
            `SELECT municipality_code, scene_id FROM world_player_state WHERE player_id = 'player-a'`,
          );
          assert.equal(persisted.rows[0].municipality_code, '3008');
          assert.equal(persisted.rows[0].scene_id, 'geo-3008');
        });
      });

      await suite.test('el viaje es idempotente y no duplica el registro', async () => {
        await withApp(async ({ app, pool }) => {
          const key = idempotencyKey('travel-idem');
          const first = await app.inject(travelRequest({ key }));
          assert.equal(first.statusCode, 200);
          const replay = await app.inject(travelRequest({ key }));
          assert.equal(replay.statusCode, 200);
          assert.equal(replay.headers['idempotency-replayed'], 'true');
          assert.equal(replay.json().version, first.json().version);
          const count = await pool.query(
            `SELECT count(*)::int AS n FROM player_geography_travel WHERE player_id = 'player-a'`,
          );
          assert.equal(count.rows[0].n, 1);
        });
      });

      await suite.test(
        'rechaza mismo municipio, destino inexistente y secuencia/versión',
        async () => {
          await withApp(async ({ app }) => {
            const same = await app.inject(travelRequest({ destination: '2301' }));
            assert.equal(same.statusCode, 422);
            assert.equal(same.json().reason, 'same_zone');

            const unknown = await app.inject(travelRequest({ destination: '9999' }));
            assert.equal(unknown.statusCode, 422);
            assert.equal(unknown.json().reason, 'unknown_municipality');

            const stale = await app.inject(travelRequest({ version: 9 }));
            assert.equal(stale.statusCode, 412);

            const first = await app.inject(travelRequest());
            assert.equal(first.statusCode, 200);
            const desync = await app.inject(
              travelRequest({ version: 2, sequence: 1, destination: '2301' }),
            );
            assert.equal(desync.statusCode, 409);
          });
        },
      );

      await suite.test('permite volver a La Habana tras un viaje', async () => {
        await withApp(async ({ app, pool }) => {
          const outbound = await app.inject(travelRequest());
          assert.equal(outbound.statusCode, 200);
          const inbound = await app.inject(
            travelRequest({ version: 2, sequence: 2, destination: '2301' }),
          );
          assert.equal(inbound.statusCode, 200);
          assert.equal(inbound.json().zone.sceneId, 'geo-2301');
          assert.equal(inbound.json().zone.municipalityCode, '2301');
          const persisted = await pool.query(
            `SELECT municipality_code, scene_id FROM world_player_state WHERE player_id = 'player-a'`,
          );
          assert.equal(persisted.rows[0].scene_id, 'geo-2301');
          const count = await pool.query(
            `SELECT count(*)::int AS n FROM player_geography_travel WHERE player_id = 'player-a'`,
          );
          assert.equal(count.rows[0].n, 2);
        });
      });

      await suite.test(
        'tras viajar, el movimiento cardinal usa la geometría municipal',
        async () => {
          await withApp(async ({ app }) => {
            const travel = await app.inject(travelRequest());
            assert.equal(travel.statusCode, 200);
            const moved = await app.inject(
              moveRequest({ version: 2, sequence: 2, direction: 'east' }),
            );
            assert.equal(moved.statusCode, 200);
            assert.equal(moved.json().zone.municipalityCode, '3008');
            assert.ok(moved.json().x > 0);
            assert.ok(moved.json().x <= moved.json().zone.width);
            assert.ok(moved.json().y <= moved.json().zone.height);
          });
        },
      );
    });

    await group('interiores autoritativos', async (suite) => {
      await suite.test('rechaza entrar lejos del acceso y fuera de municipio', async () => {
        await withApp(async ({ app }) => {
          const pilot = await app.inject(interiorEntryRequest({ version: 1, sequence: 1 }));
          assert.equal(pilot.statusCode, 422);
          assert.equal(pilot.json().reason, 'not_in_municipality');

          const travel = await app.inject(travelRequest());
          assert.equal(travel.statusCode, 200);
          const far = await app.inject(interiorEntryRequest({ version: 2, sequence: 2 }));
          assert.equal(far.statusCode, 422);
          assert.equal(far.json().reason, 'too-far');
        });
      });

      await suite.test(
        'entra tras caminar al acceso, persiste el plano y sale por la puerta',
        async () => {
          await withApp(async ({ app, pool, advance }) => {
            const pkg = municipalityByCode('3008');
            const building = pkg.buildings.find((item) => item.id === 'bldg-3008-21');
            assert.ok(building);
            const travel = await app.inject(travelRequest());
            assert.equal(travel.statusCode, 200);

            const walk = await app.inject(
              destinationRequest({
                version: 2,
                sequence: 2,
                destination: { x: building.entrance.x * 1_000, y: building.entrance.y * 1_000 },
              }),
            );
            assert.equal(walk.statusCode, 200);
            advance(20_000);
            const arrived = await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              headers: { authorization: 'Bearer p2-token' },
            });
            assert.equal(arrived.statusCode, 200);
            assert.equal(arrived.json().route.status, 'arrived');
            assert.ok(
              Math.hypot(
                arrived.json().x / 1_000 - building.entrance.x,
                arrived.json().y / 1_000 - building.entrance.y,
              ) <= 1,
              'la ruta municipal llega al acceso a la velocidad de la zona',
            );

            const enter = await app.inject(interiorEntryRequest({ version: 4, sequence: 3 }));
            assert.equal(enter.statusCode, 200);
            const inside = enter.json();
            assert.equal(inside.zone.kind, 'interior');
            assert.equal(inside.zone.interiorId, 'int-bldg-3008-21');
            assert.equal(inside.zone.sceneId, 'interior-int-bldg-3008-21');
            assert.equal(inside.zone.buildingId, 'bldg-3008-21');
            assert.ok(inside.x >= 0 && inside.x <= inside.zone.width);
            assert.ok(inside.y >= 0 && inside.y <= inside.zone.height);
            assert.equal(inside.version, 5);
            const persisted = await pool.query(
              `SELECT municipality_code, scene_id FROM world_player_state WHERE player_id = 'player-a'`,
            );
            assert.equal(persisted.rows[0].municipality_code, '3008');
            assert.equal(persisted.rows[0].scene_id, 'interior-int-bldg-3008-21');

            const again = await app.inject(interiorEntryRequest({ version: 5, sequence: 4 }));
            assert.equal(again.statusCode, 422);
            assert.equal(again.json().reason, 'already_inside');

            const exit = await app.inject(interiorExitRequest({ version: 5, sequence: 4 }));
            assert.equal(exit.statusCode, 200);
            const outside = exit.json();
            assert.equal(outside.zone.kind, undefined);
            assert.equal(outside.zone.sceneId, 'geo-3008');
            assert.equal(outside.x, building.entrance.x * 1_000);
            assert.equal(outside.y, building.entrance.y * 1_000);
            assert.equal(outside.version, 6);
          });
        },
      );

      await suite.test('la entrada es idempotente y exige cercanía a la salida', async () => {
        await withApp(async ({ app, pool, advance }) => {
          const pkg = municipalityByCode('3008');
          const building = pkg.buildings.find((item) => item.id === 'bldg-3008-21');
          assert.ok(building);
          const travel = await app.inject(travelRequest());
          assert.equal(travel.statusCode, 200);
          const walk = await app.inject(
            destinationRequest({
              version: 2,
              sequence: 2,
              destination: { x: building.entrance.x * 1_000, y: building.entrance.y * 1_000 },
            }),
          );
          assert.equal(walk.statusCode, 200);
          advance(20_000);
          const key = idempotencyKey('enter-idem');
          const first = await app.inject(interiorEntryRequest({ version: 3, sequence: 3, key }));
          assert.equal(first.statusCode, 200);
          const replay = await app.inject(interiorEntryRequest({ version: 3, sequence: 3, key }));
          assert.equal(replay.statusCode, 200);
          assert.equal(replay.headers['idempotency-replayed'], 'true');
          assert.equal(replay.json().version, first.json().version);

          const interior = pkg.interiors.find((item) => item.id === 'int-bldg-3008-21');
          const room = interior.rooms.find((item) => item.kind !== 'hall');
          const toRoom = await app.inject(
            destinationRequest({
              version: 4,
              sequence: 4,
              destination: {
                x: Math.round((room.x + room.width / 2 - interior.bounds.x) * 1_000),
                y: Math.round((room.y + room.height / 2 - interior.bounds.y) * 1_000),
              },
            }),
          );
          assert.equal(toRoom.statusCode, 200);
          advance(5_000);
          const farExit = await app.inject(interiorExitRequest({ version: 5, sequence: 5 }));
          assert.equal(farExit.statusCode, 422);
          assert.equal(farExit.json().reason, 'too_far');
          const persisted = await pool.query(
            `SELECT scene_id FROM world_player_state WHERE player_id = 'player-a'`,
          );
          assert.equal(persisted.rows[0].scene_id, 'interior-int-bldg-3008-21');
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
