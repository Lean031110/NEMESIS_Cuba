/**
 * Laboratorio de identidad propia (P2.1) contra PostgreSQL **real**.
 *
 * Cubre registro, verificación, inicio/cierre de sesión, recuperación de
 * contraseña, CSRF, origen, límites de intentos, aislamiento entre cuentas y la
 * conexión cuenta → personaje → movimiento autoritativo.
 *
 * Datos exclusivamente sintéticos. Ejecutar tras `npm run build`:
 *   node tools/auth-lab/run.mjs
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
import { PlayerStateStore } from '../../services/api/dist/player-store.js';
import {
  CaptureEmailTransport,
  IdentityStore,
  SESSION_COOKIE,
  CSRF_COOKIE,
  SessionPrincipalResolver,
} from '../../services/api/dist/auth.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const WORLD = TEST_ZONE.id;
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct-horse-battery-2026';
const NEW_PASSWORD = 'otra-clave-larga-2026';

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
    applicationName: 'nemesis-auth-admin',
  });
}

async function freshDatabase(server, suffix) {
  const name = `auth_${suffix}_${RUN_ID}`;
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
    applicationName: 'nemesis-auth-test',
  });
}

function setCookies(response) {
  const raw = response.headers['set-cookie'];
  const list = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
  const jar = new Map();
  for (const cookie of list) {
    const [pair] = String(cookie).split(';');
    const index = pair.indexOf('=');
    if (index > 0) {
      jar.set(pair.slice(0, index), pair.slice(index + 1));
    }
  }
  return jar;
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
}

function tokenFromMail(mail, pathname) {
  const last = mail.messages.at(-1);
  assert.ok(last, 'el transportista de captura debe tener un mensaje');
  const escaped = pathname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped}\\?token=([A-Za-z0-9_-]+)`).exec(last.text);
  assert.ok(match, `el correo debe contener ${pathname}?token=`);
  return match[1];
}

async function main() {
  assert.ok(
    readdirSync(MIGRATIONS_DIR).some((name) => name.endsWith('_account_identity.sql')),
    'falta la migración de identidad',
  );

  const server = await startPostgres({ database: `auth_admin_${RUN_ID}` });
  const created = [];
  console.log(`PostgreSQL: ${server.version} (${server.source})`);

  const files = loadMigrations(MIGRATIONS_DIR);
  console.log(`Migraciones: ${files.map((file) => file.version).join(', ')}`);

  let passed = 0;
  let failed = 0;
  const only = (process.env['AUTH_LAB_ONLY'] ?? '').trim().toLowerCase();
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

  async function withApp(fn, options = {}) {
    const { name, url } = await freshDatabase(server, `app_${created.length}`);
    created.push(name);
    const pool = poolFor(url);
    const client = await pool.connect();
    try {
      await runMigrations(sqlClientFrom(client), files);
    } finally {
      client.release();
    }
    const mail = new CaptureEmailTransport();
    let now = new Date('2026-03-01T00:00:00.000Z');
    const store = new IdentityStore(pool);
    const config = {
      nodeEnv: 'test',
      appOrigin: ORIGIN,
      mail,
      now: () => now,
      sessionTtlMs: options.sessionTtlMs ?? 60 * 60 * 1_000,
      emailTokenTtlMs: options.emailTokenTtlMs ?? 60 * 60 * 1_000,
      resetTokenTtlMs: options.resetTokenTtlMs ?? 30 * 60 * 1_000,
    };
    const app = buildApp({
      pool,
      nodeEnv: 'test',
      logger: false,
      expectedMigrations: migrationIdentities(files),
      auth: { store, config },
      movement: {
        service: new PlayerStateStore({ environment: 'test', allowTestOnly: true, pool }),
        principals: new SessionPrincipalResolver(store, () => now),
        now: () => now.getTime(),
      },
    });
    try {
      await fn({
        app,
        pool,
        mail,
        store,
        advance: (ms) => {
          now = new Date(now.getTime() + ms);
        },
      });
    } finally {
      await app.close();
      await pool.end();
    }
  }

  function register(app, ip, body) {
    return app.inject({
      method: 'POST',
      url: '/auth/register',
      remoteAddress: ip,
      headers: { origin: ORIGIN },
      payload: body,
    });
  }

  function login(app, ip, identifier, password = PASSWORD) {
    return app.inject({
      method: 'POST',
      url: '/auth/login',
      remoteAddress: ip,
      headers: { origin: ORIGIN },
      payload: { identifier, password },
    });
  }

  function verify(app, ip, token) {
    return app.inject({
      method: 'POST',
      url: '/auth/verify-email',
      remoteAddress: ip,
      headers: { origin: ORIGIN },
      payload: { token },
    });
  }

  async function createVerified(app, mail, ip, username, email) {
    const registered = await register(app, ip, { username, email, password: PASSWORD });
    assert.equal(registered.statusCode, 201, registered.body);
    const verified = await verify(app, ip, tokenFromMail(mail, '/verificar-correo'));
    assert.equal(verified.statusCode, 200);
    const session = await login(app, ip, username);
    assert.equal(session.statusCode, 200, session.body);
    const jar = setCookies(session);
    return { jar, body: session.json() };
  }

  function movement(app, ip, jar, body, extra = {}) {
    return app.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/players/me/movement`,
      remoteAddress: ip,
      headers: {
        origin: ORIGIN,
        cookie: cookieHeader(jar),
        'x-csrf-token': jar.get(CSRF_COOKIE) ?? '',
        'if-match': '"1"',
        'idempotency-key': `auth-lab-${Math.random().toString(36).slice(2)}-${Date.now()}`,
        ...extra,
      },
      payload: body,
    });
  }

  try {
    await group('registro', async (suite) => {
      await suite.test('crea cuenta y personaje separados y envía verificación', async () => {
        await withApp(async ({ app, pool, mail }) => {
          const response = await register(app, '10.0.0.1', {
            username: 'jugadora_uno',
            email: 'Uno@Example.com',
            password: PASSWORD,
          });
          assert.equal(response.statusCode, 201, response.body);
          assert.deepEqual(response.json().account, { username: 'jugadora_uno' });
          assert.equal(mail.messages.length, 1);
          assert.match(mail.messages[0].text, /\/verificar-correo\?token=/);
          assert.match(mail.messages[0].html ?? '', /\/verificar-correo\?token=/);
          assert.match(mail.messages[0].html ?? '', /Verificar mi correo/);

          const rows = await pool.query(
            `SELECT a.username, a.email_normalized, c.name, c.character_id
               FROM account a JOIN character c ON c.account_id = a.account_id`,
          );
          assert.equal(rows.rows.length, 1);
          assert.equal(rows.rows[0].email_normalized, 'uno@example.com');
          assert.equal(rows.rows[0].name, 'jugadora_uno');
          assert.match(rows.rows[0].character_id, /^[0-9a-f-]{36}$/);
        });
      });

      await suite.test('rechaza username y correo duplicados normalizados', async () => {
        await withApp(async ({ app }) => {
          const first = await register(app, '10.0.0.2', {
            username: 'JugadorUno',
            email: 'uno@example.com',
            password: PASSWORD,
          });
          assert.equal(first.statusCode, 201);

          const sameUser = await register(app, '10.0.0.3', {
            username: 'jugadoruno',
            email: 'otro@example.com',
            password: PASSWORD,
          });
          assert.equal(sameUser.statusCode, 409);
          assert.equal(sameUser.json().error, 'username_taken');

          const sameEmail = await register(app, '10.0.0.4', {
            username: 'otro_nombre',
            email: 'UNO@example.com',
            password: PASSWORD,
          });
          assert.equal(sameEmail.statusCode, 409);
          assert.equal(sameEmail.json().error, 'email_taken');
        });
      });

      await suite.test('valida contraseña, correo y campos exactos', async () => {
        await withApp(async ({ app }) => {
          const short = await register(app, '10.0.0.5', {
            username: 'corto',
            email: 'corto@example.com',
            password: 'corta',
          });
          assert.equal(short.statusCode, 400);

          const extra = await register(app, '10.0.0.6', {
            username: 'extras',
            email: 'extras@example.com',
            password: PASSWORD,
            fullName: 'No debe pedirse',
          });
          assert.equal(extra.statusCode, 400);
        });
      });
    });

    await group('verificación de correo', async (suite) => {
      await suite.test('verifica una vez y rechaza reutilización y expiración', async () => {
        await withApp(async ({ app, mail, advance }) => {
          const registered = await register(app, '10.0.1.1', {
            username: 'verifica',
            email: 'verifica@example.com',
            password: PASSWORD,
          });
          assert.equal(registered.statusCode, 201);
          const token = tokenFromMail(mail, '/verificar-correo');

          const unverified = await login(app, '10.0.1.1', 'verifica');
          assert.equal(unverified.statusCode, 403);
          assert.equal(unverified.json().error, 'email_not_verified');

          assert.equal((await verify(app, '10.0.1.1', token)).statusCode, 200);
          const reused = await verify(app, '10.0.1.1', token);
          assert.equal(reused.statusCode, 400);

          const second = await register(app, '10.0.1.2', {
            username: 'expira',
            email: 'expira@example.com',
            password: PASSWORD,
          });
          assert.equal(second.statusCode, 201);
          const expiredToken = tokenFromMail(mail, '/verificar-correo');
          advance(2 * 60 * 60 * 1_000);
          const expired = await verify(app, '10.0.1.2', expiredToken);
          assert.equal(expired.statusCode, 400);
        });
      });

      await suite.test('reenvío con límite de frecuencia y respuesta uniforme', async () => {
        await withApp(async ({ app, mail }) => {
          await register(app, '10.0.2.1', {
            username: 'reenvio',
            email: 'reenvio@example.com',
            password: PASSWORD,
          });
          const before = mail.messages.length;
          const first = await app.inject({
            method: 'POST',
            url: '/auth/resend-verification',
            remoteAddress: '10.0.2.1',
            headers: { origin: ORIGIN },
            payload: { email: 'reenvio@example.com' },
          });
          assert.equal(first.statusCode, 202);
          assert.equal(mail.messages.length, before + 1);

          const unknown = await app.inject({
            method: 'POST',
            url: '/auth/resend-verification',
            remoteAddress: '10.0.2.2',
            headers: { origin: ORIGIN },
            payload: { email: 'no-existe@example.com' },
          });
          assert.equal(unknown.statusCode, 202, 'no revela si la cuenta existe');
          assert.equal(JSON.stringify(unknown.json()), JSON.stringify(first.json()));

          let limited = null;
          for (let attempt = 0; attempt < 4; attempt += 1) {
            limited = await app.inject({
              method: 'POST',
              url: '/auth/resend-verification',
              remoteAddress: '10.0.2.1',
              headers: { origin: ORIGIN },
              payload: { email: 'reenvio@example.com' },
            });
          }
          assert.equal(limited.statusCode, 429);
        });
      });
    });

    await group('sesión y cookie', async (suite) => {
      await suite.test(
        'login emite cookies __Host-, guarda solo el hash y resuelve el personaje',
        async () => {
          await withApp(async ({ app, pool, mail }) => {
            const registered = await register(app, '10.0.3.1', {
              username: 'sesion_uno',
              email: 'sesion@example.com',
              password: PASSWORD,
            });
            assert.equal(registered.statusCode, 201);
            await verify(app, '10.0.3.1', tokenFromMail(mail, '/verificar-correo'));

            const response = await login(app, '10.0.3.1', 'SESION@example.com');
            assert.equal(response.statusCode, 200, response.body);
            const raw = response.headers['set-cookie'];
            const cookies = Array.isArray(raw) ? raw.join('\n') : String(raw);
            assert.match(cookies, /__Host-nemesis_session=/);
            assert.match(cookies, /HttpOnly/);
            assert.match(cookies, /Secure/);
            assert.match(cookies, /SameSite=Lax/);
            assert.match(cookies, /Path=\//);
            assert.equal(response.body.includes(PASSWORD), false);

            const sessionToken = setCookies(response).get(SESSION_COOKIE);
            const stored = await pool.query('SELECT token_hash FROM player_session');
            assert.equal(stored.rows.length, 1);
            assert.match(stored.rows[0].token_hash, /^[0-9a-f]{64}$/);
            assert.notEqual(stored.rows[0].token_hash, sessionToken);

            const state = await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              remoteAddress: '10.0.3.1',
              headers: { cookie: cookieHeader(setCookies(response)) },
            });
            assert.equal(state.statusCode, 200);
            assert.equal(state.json().playerId, response.json().character.characterId);
            assert.equal(state.json().playerId === response.json().account.username, false);
          });
        },
      );

      await suite.test('logout revoca de verdad y la sesión caducada no sirve', async () => {
        await withApp(
          async ({ app, mail, advance }) => {
            const session = await createVerified(
              app,
              mail,
              '10.0.4.1',
              'cierra_sesion',
              'cierra@example.com',
            );
            const out = await app.inject({
              method: 'POST',
              url: '/auth/logout',
              remoteAddress: '10.0.4.1',
              headers: {
                origin: ORIGIN,
                cookie: cookieHeader(session.jar),
                'x-csrf-token': session.jar.get(CSRF_COOKIE),
              },
            });
            assert.equal(out.statusCode, 204);
            const after = await app.inject({
              method: 'GET',
              url: '/auth/session',
              remoteAddress: '10.0.4.1',
              headers: { cookie: cookieHeader(session.jar) },
            });
            assert.equal(after.statusCode, 401);

            const again = await createVerified(
              app,
              mail,
              '10.0.4.2',
              'caduca_sesion',
              'caduca@example.com',
            );
            advance(61 * 60 * 1_000);
            const expired = await app.inject({
              method: 'GET',
              url: '/auth/session',
              remoteAddress: '10.0.4.2',
              headers: { cookie: cookieHeader(again.jar) },
            });
            assert.equal(expired.statusCode, 401);
          },
          { sessionTtlMs: 60 * 60 * 1_000 },
        );
      });
    });

    await group('origen del personaje', async (suite) => {
      await suite.test('se establece una vez, es idempotente y rechaza cambios', async () => {
        await withApp(async ({ app, mail, pool }) => {
          const session = await createVerified(
            app,
            mail,
            '10.0.13.1',
            'origen_uno',
            'origen@example.com',
          );
          const put = (id, extra = {}) =>
            app.inject({
              method: 'PUT',
              url: '/auth/character/origin',
              remoteAddress: '10.0.13.1',
              headers: {
                origin: ORIGIN,
                cookie: cookieHeader(session.jar),
                'x-csrf-token': session.jar.get(CSRF_COOKIE) ?? '',
                ...extra,
              },
              payload: { originTerritoryId: id },
            });
          const position = () =>
            app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              remoteAddress: '10.0.13.1',
              headers: { cookie: cookieHeader(session.jar) },
            });

          const before = await position();
          assert.equal(before.statusCode, 200);

          const first = await put('cu-camaguey');
          assert.equal(first.statusCode, 200, first.body);
          assert.equal(first.json().originTerritoryId, 'cu-camaguey');
          const repeated = await put('cu-camaguey');
          assert.equal(repeated.statusCode, 200, 'repetir la misma selección es idempotente');
          const change = await put('cu-la-habana');
          assert.equal(change.statusCode, 409);
          assert.equal(change.json().error, 'origin_already_set');
          const invalid = await put('cu-camaguey-camaguey');
          assert.equal(invalid.statusCode, 400, 'un municipio subordinado no es origen válido');
          const missingCsrf = await app.inject({
            method: 'PUT',
            url: '/auth/character/origin',
            remoteAddress: '10.0.13.1',
            headers: { origin: ORIGIN, cookie: cookieHeader(session.jar) },
            payload: { originTerritoryId: 'cu-holguin' },
          });
          assert.equal(missingCsrf.statusCode, 403);

          const after = await position();
          assert.equal(after.statusCode, 200);
          assert.equal(after.json().x, before.json().x, 'el origen no altera la posición');
          assert.equal(after.json().y, before.json().y);
          const stored = await pool.query(
            'SELECT origin_territory_id FROM character WHERE character_id = $1',
            [session.body.character.characterId],
          );
          assert.equal(stored.rows[0].origin_territory_id, 'cu-camaguey');
        });
      });

      await suite.test('dos solicitudes simultáneas no se sobrescriben', async () => {
        await withApp(async ({ app, mail, pool }) => {
          const session = await createVerified(
            app,
            mail,
            '10.0.13.2',
            'origen_dos',
            'origen-dos@example.com',
          );
          const put = (id) =>
            app.inject({
              method: 'PUT',
              url: '/auth/character/origin',
              remoteAddress: '10.0.13.2',
              headers: {
                origin: ORIGIN,
                cookie: cookieHeader(session.jar),
                'x-csrf-token': session.jar.get(CSRF_COOKIE) ?? '',
              },
              payload: { originTerritoryId: id },
            });
          const responses = await Promise.all([put('cu-camaguey'), put('cu-holguin')]);
          const statuses = responses.map((response) => response.statusCode).sort();
          assert.deepEqual(statuses, [200, 409], 'solo una escritura puede ganar');
          const stored = await pool.query(
            'SELECT origin_territory_id FROM character WHERE character_id = $1',
            [session.body.character.characterId],
          );
          assert.ok(
            ['cu-camaguey', 'cu-holguin'].includes(stored.rows[0].origin_territory_id),
            'el valor guardado es uno de los dos, no una mezcla',
          );
        });
      });
    });

    await group('contraseñas y recuperación', async (suite) => {
      await suite.test('credenciales incorrectas no distinguen cuenta inexistente', async () => {
        await withApp(async ({ app, mail }) => {
          await createVerified(app, mail, '10.0.5.1', 'clave_uno', 'clave@example.com');
          const wrong = await login(app, '10.0.5.2', 'clave_uno', 'incorrecta-larga-2026');
          const missing = await login(app, '10.0.5.3', 'no_existe', 'incorrecta-larga-2026');
          assert.equal(wrong.statusCode, 401);
          assert.equal(missing.statusCode, 401);
          assert.deepEqual(wrong.json(), missing.json());
        });
      });

      await suite.test('recuperación: token de un uso, caduca y revoca sesiones', async () => {
        await withApp(async ({ app, mail, advance }) => {
          const session = await createVerified(
            app,
            mail,
            '10.0.6.1',
            'recupera_uno',
            'recupera@example.com',
          );
          const forgot = await app.inject({
            method: 'POST',
            url: '/auth/password/forgot',
            remoteAddress: '10.0.6.1',
            headers: { origin: ORIGIN },
            payload: { email: 'recupera@example.com' },
          });
          assert.equal(forgot.statusCode, 202);
          assert.match(mail.messages.at(-1)?.html ?? '', /\/restablecer\?token=/);
          assert.match(mail.messages.at(-1)?.html ?? '', /Crear contraseña nueva/);
          const token = tokenFromMail(mail, '/restablecer');

          const reset = await app.inject({
            method: 'POST',
            url: '/auth/password/reset',
            remoteAddress: '10.0.6.1',
            headers: { origin: ORIGIN },
            payload: { token, password: NEW_PASSWORD },
          });
          assert.equal(reset.statusCode, 200);

          const revoked = await app.inject({
            method: 'GET',
            url: '/auth/session',
            remoteAddress: '10.0.6.1',
            headers: { cookie: cookieHeader(session.jar) },
          });
          assert.equal(revoked.statusCode, 401);

          const reusable = await app.inject({
            method: 'POST',
            url: '/auth/password/reset',
            remoteAddress: '10.0.6.1',
            headers: { origin: ORIGIN },
            payload: { token, password: NEW_PASSWORD },
          });
          assert.equal(reusable.statusCode, 400);

          assert.equal((await login(app, '10.0.6.2', 'recupera_uno', PASSWORD)).statusCode, 401);
          assert.equal(
            (await login(app, '10.0.6.3', 'recupera_uno', NEW_PASSWORD)).statusCode,
            200,
          );

          const expiring = await app.inject({
            method: 'POST',
            url: '/auth/password/forgot',
            remoteAddress: '10.0.6.4',
            headers: { origin: ORIGIN },
            payload: { email: 'recupera@example.com' },
          });
          assert.equal(expiring.statusCode, 202);
          const expiredToken = tokenFromMail(mail, '/restablecer');
          advance(2 * 60 * 60 * 1_000);
          const expired = await app.inject({
            method: 'POST',
            url: '/auth/password/reset',
            remoteAddress: '10.0.6.4',
            headers: { origin: ORIGIN },
            payload: { token: expiredToken, password: NEW_PASSWORD },
          });
          assert.equal(expired.statusCode, 400);
        });
      });
    });

    await group('CSRF, origen y fuerza bruta', async (suite) => {
      await suite.test(
        'rechaza mutaciones sin CSRF, con CSRF ajeno y con origen extraño',
        async () => {
          await withApp(async ({ app, mail }) => {
            const session = await createVerified(
              app,
              mail,
              '10.0.7.1',
              'csrf_uno',
              'csrf@example.com',
            );
            const noCsrf = await movement(
              app,
              '10.0.7.1',
              session.jar,
              {
                direction: 'east',
                sequence: 1,
              },
              { 'x-csrf-token': '' },
            );
            assert.equal(noCsrf.statusCode, 403);
            assert.equal(noCsrf.json().error, 'invalid_csrf');

            const badCsrf = await movement(
              app,
              '10.0.7.1',
              session.jar,
              { direction: 'east', sequence: 1 },
              { 'x-csrf-token': 'a'.repeat(43) },
            );
            assert.equal(badCsrf.statusCode, 403);

            const foreignOrigin = await movement(
              app,
              '10.0.7.1',
              session.jar,
              { direction: 'east', sequence: 1 },
              { origin: 'https://atacante.example' },
            );
            assert.equal(foreignOrigin.statusCode, 403);
            assert.equal(foreignOrigin.json().error, 'forbidden_origin');

            const ok = await movement(app, '10.0.7.1', session.jar, {
              direction: 'east',
              sequence: 1,
            });
            assert.equal(ok.statusCode, 200, ok.body);
          });
        },
      );

      await suite.test('limita intentos de inicio de sesión', async () => {
        await withApp(async ({ app, mail }) => {
          await createVerified(app, mail, '10.0.8.1', 'brutal_uno', 'brutal@example.com');
          let last = null;
          for (let attempt = 0; attempt < 12; attempt += 1) {
            last = await login(app, '10.0.8.9', 'brutal_uno', `mala-${attempt}-suficiente`);
          }
          assert.equal(last.statusCode, 429);
        });
      });
    });

    await group('cuenta, personaje y movimiento', async (suite) => {
      await suite.test('el playerId sale del personaje y nunca del cliente', async () => {
        await withApp(async ({ app, mail }) => {
          const one = await createVerified(app, mail, '10.0.9.1', 'mueve_uno', 'mueve@example.com');
          const two = await createVerified(
            app,
            mail,
            '10.0.9.2',
            'mueve_dos',
            'mueve2@example.com',
          );
          assert.notEqual(one.body.character.characterId, two.body.character.characterId);

          const injected = await movement(app, '10.0.9.1', one.jar, {
            direction: 'east',
            sequence: 1,
            playerId: two.body.character.characterId,
          });
          assert.equal(injected.statusCode, 400);

          const moved = await movement(app, '10.0.9.1', one.jar, {
            direction: 'east',
            sequence: 1,
          });
          assert.equal(moved.statusCode, 200, moved.body);
          assert.equal(moved.json().playerId, one.body.character.characterId);

          const otherState = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/players/me/position`,
            remoteAddress: '10.0.9.2',
            headers: { cookie: cookieHeader(two.jar) },
          });
          assert.equal(otherState.statusCode, 200);
          assert.equal(otherState.json().x, TEST_ZONE.spawn.x, 'estado aislado por personaje');
        });
      });

      await suite.test(
        'dos sesiones de la misma cuenta respetan la versión optimista',
        async () => {
          await withApp(async ({ app, mail }) => {
            const first = await createVerified(
              app,
              mail,
              '10.0.10.1',
              'doble_sesion',
              'doble@example.com',
            );
            const secondLogin = await login(app, '10.0.10.2', 'doble_sesion');
            assert.equal(secondLogin.statusCode, 200);
            const secondJar = setCookies(secondLogin);

            const [a, b] = await Promise.all([
              movement(app, '10.0.10.1', first.jar, { direction: 'east', sequence: 1 }),
              movement(app, '10.0.10.2', secondJar, { direction: 'east', sequence: 1 }),
            ]);
            const codes = [a.statusCode, b.statusCode].sort();
            assert.deepEqual(codes, [200, 412]);
          });
        },
      );

      await suite.test(
        'sin sesión el movimiento es 401 y el token no aparece en la respuesta',
        async () => {
          await withApp(async ({ app }) => {
            const anonymous = await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              remoteAddress: '10.0.11.1',
            });
            assert.equal(anonymous.statusCode, 401);

            const unknown = await app.inject({
              method: 'GET',
              url: `/worlds/${WORLD}/players/me/position`,
              remoteAddress: '10.0.11.1',
              headers: { cookie: `${SESSION_COOKIE}=token-invalido` },
            });
            assert.equal(unknown.statusCode, 401);
          });
        },
      );
    });

    await group('migraciones de identidad', async (suite) => {
      await suite.test('0004 se aplica desde cero y sobre 0001-0003', async () => {
        const { name, url } = await freshDatabase(server, 'upgrade');
        created.push(name);
        const pool = poolFor(url);
        const client = await pool.connect();
        try {
          const base = await runMigrations(sqlClientFrom(client), files.slice(0, 3));
          assert.deepEqual(base.applied, [
            '0001_runtime_core.sql',
            '0002_outbox_durable_lease.sql',
            '0003_player_state.sql',
          ]);
          const before = await client.query(
            `SELECT to_regclass('public.account') IS NOT NULL AS exists`,
          );
          assert.equal(before.rows[0].exists, false);

          const upgrade = await runMigrations(sqlClientFrom(client), files);
          // Desde 0004 se aplican todas las migraciones posteriores; la prueba
          // confirma que el salto incremental sigue siendo contiguo y verificable.
          assert.deepEqual(
            upgrade.applied,
            files.slice(3).map((file) => file.name),
          );
          const after = await client.query(
            `SELECT to_regclass('public.account') IS NOT NULL AS exists,
                    to_regclass('public.player_session') IS NOT NULL AS session_exists`,
          );
          assert.equal(after.rows[0].exists, true);
          assert.equal(after.rows[0].session_exists, true);
        } finally {
          client.release();
          await pool.end();
        }
      });

      await suite.test(
        'la cuenta y el personaje se borran en cascada sin dejar secretos',
        async () => {
          await withApp(async ({ app, pool, mail }) => {
            const session = await createVerified(
              app,
              mail,
              '10.0.12.1',
              'borra_cuenta',
              'borra@example.com',
            );
            await pool.query('DELETE FROM account WHERE username = $1', ['borra_cuenta']);
            const counts = await pool.query(
              `SELECT (SELECT count(*)::int FROM player_session) AS sessions,
                    (SELECT count(*)::int FROM character) AS characters,
                    (SELECT count(*)::int FROM email_verification_token) AS verifications`,
            );
            assert.equal(counts.rows[0].sessions, 0);
            assert.equal(counts.rows[0].characters, 0);
            assert.equal(counts.rows[0].verifications, 0);

            const after = await app.inject({
              method: 'GET',
              url: '/auth/session',
              remoteAddress: '10.0.12.1',
              headers: { cookie: cookieHeader(session.jar) },
            });
            assert.equal(after.statusCode, 401);
          });
        },
      );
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
