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
    const service = new PlayerStateStore({ environment: 'test', allowTestOnly: true, pool });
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
      await suite.test(
        'política territorial: deniega todas las vías en producción y conserva filas antiguas',
        async () => {
          await withApp(async ({ pool, app }) => {
            const get = (path) => ({
              method: 'GET',
              url: '/worlds/' + WORLD + path,
              headers: { authorization: 'Bearer p2-token' },
            });
            const read = get('/players/me/position');
            const door = {
              ...moveRequest({ payload: { zoneId: 'interior-bodega-la-esquina', sequence: 1 } }),
              url: '/worlds/' + WORLD + '/players/me/zone',
            };
            for (const environment of ['production', 'staging', 'development']) {
              const service = new PlayerStateStore({
                pool,
                environment,
                allowTestOnly: environment !== 'development',
              });
              const locked = buildApp({
                pool,
                nodeEnv: environment,
                logger: false,
                expectedMigrations: migrationIdentities(files),
                movement: { service, principals: PRINCIPALS },
              });
              try {
                for (const input of [
                  get('/neighborhood'),
                  get('/neighborhood?zone=interior-consultorio-28&allowTestOnly=true'),
                  read,
                  moveRequest(),
                  destinationRequest(),
                  cancelRequest(),
                  door,
                ]) {
                  assert.equal((await locked.inject(input)).statusCode, 503, input.url);
                }
                await assert.rejects(service.getState(WORLD, 'player-a', 1000));
                assert.equal((await pool.query('SELECT * FROM world_player_state')).rowCount, 0);
              } finally {
                await locked.close();
              }
            }
            const allowed = new PlayerStateStore({
              pool,
              environment: 'development',
              allowTestOnly: true,
            });
            assert.equal(
              (await allowed.getState(WORLD, 'player-a', 1000)).zoneId,
              'barrio-primer-encuentro',
            );
            await pool.query("UPDATE world_player_state SET zone_id='interior-bodega-la-esquina'");
            const restricted = new PlayerStateStore({
              pool,
              environment: 'test',
              allowTestOnly: true,
              zones: [allowed.zone],
            });
            const limited = buildApp({
              pool,
              nodeEnv: 'test',
              logger: false,
              expectedMigrations: migrationIdentities(files),
              movement: { service: restricted, principals: PRINCIPALS },
            });
            try {
              for (const input of [read, moveRequest(), destinationRequest(), cancelRequest()])
                assert.equal((await limited.inject(input)).statusCode, 503, input.url);
              assert.equal(
                (await pool.query('SELECT zone_id FROM world_player_state')).rows[0].zone_id,
                'interior-bodega-la-esquina',
              );
              assert.equal((await app.inject(read)).statusCode, 200);
            } finally {
              await limited.close();
            }
          });
        },
      );
      await suite.test('puerta: distancia, concurrencia, replay, reconexión y vuelta', async () => {
        await withApp(async ({ app, pool }) => {
          const zoneId = 'interior-bodega-la-esquina';
          const door = (target, sequence) => ({
            ...moveRequest({ version: sequence, payload: { zoneId: target, sequence } }),
            url: '/worlds/' + WORLD + '/players/me/zone',
          });
          const read = () =>
            app.inject({
              method: 'GET',
              url: '/worlds/' + WORLD + '/players/me/position',
              headers: { authorization: 'Bearer p2-token' },
            });
          await read();
          assert.equal((await app.inject(door(zoneId, 1))).statusCode, 422);
          const forged = door(zoneId, 1);
          forged.payload.x = 5500;
          assert.equal((await app.inject(forged)).statusCode, 400);
          await pool.query(
            "UPDATE world_player_state SET x_milli=5500,y_milli=5700 WHERE player_id='player-a'",
          );
          await pool.query(
            `INSERT INTO player_movement_route
            (world_id,player_id,route_id,status,destination_x_milli,destination_y_milli,path,route_length_milli,travelled_milli,started_at_ms,last_advanced_at_ms)
            VALUES ($1,'player-a','outside','cancelled',5500,5700,'[{"x":5500,"y":5700}]',0,0,0,0)`,
            [WORLD],
          );
          const clinic = 'interior-consultorio-28';
          assert.equal((await app.inject(door(clinic, 1))).statusCode, 422);
          const request = door(zoneId, 1);
          const results = await Promise.all([app.inject(request), app.inject(request)]);
          for (const r of results) {
            assert.equal(r.statusCode, 200, r.body);
            assert.equal(r.json().zoneId, zoneId);
            assert.equal(r.json().version, 2);
          }
          const restored = await new PlayerStateStore({
            environment: 'test',
            allowTestOnly: true,
            pool,
          }).getState(WORLD, 'player-a', 1000001);
          assert.equal(restored.zoneId, zoneId);
          assert.equal(restored.route, null);
          assert.equal(restored.y, 14500);
          assert.equal((await app.inject(door(zoneId, 2))).statusCode, 422);
          assert.equal((await app.inject(door(clinic, 2))).statusCode, 422);
          const back = await app.inject(door('barrio-primer-encuentro', 2));
          assert.equal(back.statusCode, 200, back.body);
          assert.equal(back.json().x, 5500);
          assert.equal((await read()).json().version, 3);
          await pool.query(
            "UPDATE world_player_state SET x_milli=10600,y_milli=5900 WHERE player_id='player-a'",
          );
          const entered = await app.inject(door(clinic, 3));
          assert.equal(entered.statusCode, 200, entered.body);
          assert.equal((await read()).json().zoneId, clinic);
          assert.equal((await app.inject(door(zoneId, 4))).statusCode, 422);
          const exit = await app.inject(door('barrio-primer-encuentro', 4));
          assert.equal(exit.statusCode, 200, exit.body);
          assert.equal(exit.json().x, 10600);
          assert.equal(exit.json().y, 5900);
        });
      });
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
            service: new PlayerStateStore({
              environment: 'test',
              allowTestOnly: true,
              pool,
              zone: BLOCKED_ZONE,
            }),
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

      await suite.test(
        'una llegada concurrente no mezcla la ruta cerrada con la versión anterior',
        async () => {
          await withApp(async ({ app, pool, advance }) => {
            const first = await app.inject(
              destinationRequest({ destination: { x: 10000, y: 1000 } }),
            );
            assert.equal(first.statusCode, 200);
            advance(120000);
            // Intercalar otra conexión real justo después de obtener la fila del jugador.
            let closed;
            const reader = new PlayerStateStore({
              environment: 'test',
              allowTestOnly: true,
              pool: {
                async connect() {
                  const client = await pool.connect();
                  return {
                    release: () => client.release(),
                    async query(sql, params) {
                      const result = await client.query(sql, params);
                      if (
                        !closed &&
                        /FROM world_player_state/.test(sql) &&
                        !sql.includes('FOR UPDATE')
                      ) {
                        closed = await app.inject({
                          method: 'GET',
                          url: `/worlds/${WORLD}/players/me/position`,
                          headers: { authorization: 'Bearer p2-token' },
                        });
                      }
                      return result;
                    },
                  };
                },
              },
            });
            const state = await reader.getState(WORLD, 'player-a', 1120000);
            assert.equal(closed.statusCode, 200);
            assert.equal(state.route.status, 'arrived');
            assert.equal(state.version, first.json().version + 1);
            assert.equal(state.version, closed.json().version);
            assert.deepEqual([state.x, state.y], [10000, 1000]);
          });
        },
      );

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
              service: new PlayerStateStore({ environment: 'test', allowTestOnly: true, pool }),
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
              service: new PlayerStateStore({ environment: 'test', allowTestOnly: true, pool }),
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
