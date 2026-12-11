/**
 * Laboratorio del portal público y la configuración inicial del personaje
 * contra PostgreSQL real.
 *
 * Datos sintéticos. Ejecutar tras `npm run build`:
 *   node tools/portal-lab/run.mjs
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
import { DEFAULT_APPEARANCE, TEST_ZONE } from '../../packages/domain/dist/index.js';
import { buildApp } from '../../services/api/dist/app.js';
import {
  CaptureEmailTransport,
  CSRF_COOKIE,
  IdentityStore,
  SessionPrincipalResolver,
} from '../../services/api/dist/auth.js';
import { CharacterOnboardingStore } from '../../services/api/dist/onboarding.js';
import { PublicPortalStore } from '../../services/api/dist/portal.js';
import { StaticAdminResolver } from '../../services/api/dist/admin.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const WORLD = TEST_ZONE.id;
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct-horse-battery-2026';
const ADMIN_TOKEN = 'admin-token-para-laboratorio-2026';

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

async function freshDatabase(server, suffix) {
  const name = `portal_${suffix}_${RUN_ID}`;
  const pool = createPgPool({
    connectionString: connectionString(server, 'postgres'),
    maxConnections: 1,
    applicationName: 'nemesis-portal-admin',
  });
  try {
    await pool.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await pool.query(`CREATE DATABASE ${name}`);
  } finally {
    await pool.end();
  }
  return { name, url: connectionString(server, name) };
}

function setCookies(response) {
  const raw = response.headers['set-cookie'];
  const list = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
  const jar = new Map();
  for (const cookie of list) {
    const [pair] = String(cookie).split(';');
    const index = pair.indexOf('=');
    if (index > 0) jar.set(pair.slice(0, index), pair.slice(index + 1));
  }
  return jar;
}

const cookieHeader = (jar) =>
  [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');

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
    readdirSync(MIGRATIONS_DIR).some((name) => name.endsWith('_public_portal.sql')),
    'falta la migración 0018_public_portal.sql',
  );

  const server = await startPostgres({ database: `portal_admin_${RUN_ID}` });
  const created = [];
  console.log(`PostgreSQL: ${server.version} (${server.source})`);

  const files = loadMigrations(MIGRATIONS_DIR);
  console.log(`Migraciones: ${files.length} archivos`);

  let passed = 0;
  let failed = 0;
  async function group(name, fn) {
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
    const pool = createPgPool({
      connectionString: url,
      maxConnections: 8,
      applicationName: 'nemesis-portal-test',
    });
    const client = await pool.connect();
    try {
      await runMigrations(sqlClientFrom(client), files);
    } finally {
      client.release();
    }
    const mail = new CaptureEmailTransport();
    const now = () => new Date('2026-12-10T12:00:00.000Z');
    const store = new IdentityStore(pool);
    const principals = new SessionPrincipalResolver(store, now);
    const kernel = { snapshot: () => ({ state: 'READY', modules: [{ status: 'READY' }] }) };
    const app = buildApp({
      pool,
      nodeEnv: 'test',
      logger: false,
      expectedMigrations: migrationIdentities(files),
      auth: {
        store,
        config: {
          nodeEnv: 'test',
          appOrigin: ORIGIN,
          mail,
          now,
          sessionTtlMs: 60 * 60 * 1_000,
          emailTokenTtlMs: 60 * 60 * 1_000,
          resetTokenTtlMs: 30 * 60 * 1_000,
        },
      },
      onboarding: { service: new CharacterOnboardingStore(pool), principals },
      portal: {
        service: new PublicPortalStore({
          pool,
          kernel,
          expectedMigrations: migrationIdentities(files),
        }),
        principals,
        admins: new StaticAdminResolver({ [ADMIN_TOKEN]: 'admin-lab' }),
        kernel,
        expectedMigrations: migrationIdentities(files),
        now,
      },
    });
    try {
      await fn({ app, pool, mail });
    } finally {
      await app.close();
      await pool.end();
    }
  }

  const register = (app, body) =>
    app.inject({
      method: 'POST',
      url: '/auth/register',
      remoteAddress: '127.0.0.1',
      headers: { origin: ORIGIN },
      payload: body,
    });

  async function createVerified(app, mail, username, email) {
    const registered = await register(app, { username, email, password: PASSWORD });
    assert.equal(registered.statusCode, 201, registered.body);
    const verified = await app.inject({
      method: 'POST',
      url: '/auth/verify-email',
      remoteAddress: '127.0.0.1',
      headers: { origin: ORIGIN },
      payload: { token: tokenFromMail(mail, '/verificar-correo') },
    });
    assert.equal(verified.statusCode, 200, verified.body);
    const session = await app.inject({
      method: 'POST',
      url: '/auth/login',
      remoteAddress: '127.0.0.1',
      headers: { origin: ORIGIN },
      payload: { identifier: username, password: PASSWORD },
    });
    assert.equal(session.statusCode, 200, session.body);
    return { jar: setCookies(session), body: session.json() };
  }

  const authHeaders = (jar) => ({
    origin: ORIGIN,
    cookie: cookieHeader(jar),
    'x-csrf-token': jar.get(CSRF_COOKIE) ?? '',
  });

  const post = (app, jar, url, payload) =>
    app.inject({
      method: 'POST',
      url,
      remoteAddress: '127.0.0.1',
      headers: authHeaders(jar),
      payload,
    });

  await group('onboarding del personaje', async (t) => {
    await withApp(async ({ app, mail }) => {
      const { jar } = await createVerified(app, mail, 'lean', 'lean@example.test');

      await t.test('exige sesión', async () => {
        const response = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/onboarding`,
        });
        assert.equal(response.statusCode, 401);
      });

      await t.test('devuelve el personaje creado por el registro', async () => {
        const response = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/onboarding`,
          headers: { cookie: cookieHeader(jar) },
        });
        assert.equal(response.statusCode, 200);
        const body = response.json();
        assert.equal(body.onboarding.completed, false);
        assert.equal(body.onboarding.displayName, 'lean');
        assert.equal(body.appearanceCatalog.default.skin, 'skin-canela');
      });

      await t.test('rechaza un municipio de otra provincia', async () => {
        const response = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/players/me/onboarding`,
          headers: authHeaders(jar),
          payload: {
            origin: { originTerritoryId: 'cu-la-habana', municipalityId: 'cu-artemisa' },
            appearance: {},
          },
        });
        assert.equal(response.statusCode, 400);
        assert.equal(response.json().error, 'invalid_origin');
      });

      await t.test('rechaza una apariencia fuera de catálogo', async () => {
        const response = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/players/me/onboarding`,
          headers: authHeaders(jar),
          payload: {
            origin: { originTerritoryId: 'cu-la-habana', municipalityId: 'cu-la-habana-playa' },
            appearance: { skin: 'skin-inexistente' },
          },
        });
        assert.equal(response.statusCode, 400);
        assert.equal(response.json().error, 'invalid_appearance');
      });

      await t.test('persiste nombre, apariencia y origen', async () => {
        const response = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/players/me/onboarding`,
          headers: authHeaders(jar),
          payload: {
            displayName: 'Lean del Caribe',
            origin: { originTerritoryId: 'cu-la-habana', municipalityId: 'cu-la-habana-playa' },
            appearance: {
              skin: 'skin-canela',
              hairStyle: 'hair-corto',
              hairColor: 'haircolor-negro',
              outfit: 'outfit-camiseta',
              accessory: 'accessory-gorra',
            },
          },
        });
        assert.equal(response.statusCode, 201, response.body);
        assert.equal(response.json().onboarding.completed, true);
        assert.equal(response.json().onboarding.origin.label, 'Playa, La Habana');

        const reloaded = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/onboarding`,
          headers: { cookie: cookieHeader(jar) },
        });
        assert.equal(reloaded.json().onboarding.displayName, 'Lean del Caribe');
        assert.equal(reloaded.json().onboarding.origin.originTerritoryId, 'cu-la-habana');
      });

      await t.test('bloquea cambios posteriores', async () => {
        const response = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/players/me/onboarding`,
          headers: authHeaders(jar),
          payload: {
            displayName: 'Otro nombre',
            origin: { originTerritoryId: 'cu-la-habana', municipalityId: 'cu-la-habana-playa' },
            appearance: {
              skin: 'skin-canela',
              hairStyle: 'hair-corto',
              hairColor: 'haircolor-negro',
              outfit: 'outfit-camiseta',
              accessory: 'accessory-ninguno',
            },
          },
        });
        assert.equal(response.statusCode, 409);
        assert.equal(response.json().error, 'onboarding_locked');
      });
    });
  });

  await group('origen anterior a 0025', async (t) => {
    await withApp(async ({ app, mail, pool }) => {
      await t.test('conserva provincia y serializa dos confirmaciones', async () => {
        const { jar } = await createVerified(app, mail, 'antiguo', 'antiguo@example.test');
        const url = `/worlds/${WORLD}/players/me/onboarding`;
        const get = async () => {
          const response = await app.inject({ method: 'GET', url, headers: authHeaders(jar) });
          assert.equal(response.statusCode, 200);
          return response.json().onboarding;
        };
        const character = await get();
        await pool.query(
          "UPDATE character SET origin_territory_id = 'cu-camaguey' WHERE character_id = $1",
          [character.characterId],
        );
        const before = await get();
        assert.equal(before.completed, false);
        assert.equal(before.origin.originTerritoryId, 'cu-camaguey');
        assert.equal(before.origin.municipalityId, null);
        const save = (displayName, originTerritoryId, municipalityId) =>
          app.inject({
            method: 'PUT',
            url,
            headers: authHeaders(jar),
            payload: {
              displayName,
              origin: { originTerritoryId, municipalityId },
              appearance: DEFAULT_APPEARANCE,
            },
          });
        assert.equal((await save('Cambio', 'cu-matanzas', 'cu-matanzas-matanzas')).statusCode, 409);
        const confirm = (name) => save(name, 'cu-camaguey', 'cu-camaguey-camaguey');
        const results = await Promise.all([confirm('Primero'), confirm('Segundo')]);
        assert.deepEqual(results.map((r) => r.statusCode).sort(), [201, 409]);
        const winner = results.find((r) => r.statusCode === 201).json().onboarding;
        const after = await get();
        assert.equal(after.completed, true);
        assert.equal(after.displayName, winner.displayName);
        assert.equal(after.origin.municipalityId, 'cu-camaguey-camaguey');
        assert.deepEqual(after.appearance, DEFAULT_APPEARANCE);
        assert.equal((await confirm(after.displayName)).statusCode, 200);
      });
    });
  });

  await group('comunidad, sugerencias y reportes', async (t) => {
    await withApp(async ({ app, mail, pool }) => {
      const { jar } = await createVerified(app, mail, 'carla', 'carla@example.test');

      await t.test('crea un debate y lo publica', async () => {
        const created = await post(app, jar, '/public/debates', {
          category: 'mundo',
          title: 'Cómo imaginamos el barrio',
          body: 'Quiero compartir una idea sobre el barrio de prueba y sus servicios.',
        });
        assert.equal(created.statusCode, 201, created.body);
        assert.match(created.json().slug, /^como-imaginamos-el-barrio-[0-9a-f]{8}$/);
      });

      await t.test('exige CSRF para publicar', async () => {
        const response = await app.inject({
          method: 'POST',
          url: '/public/debates',
          remoteAddress: '127.0.0.1',
          headers: { origin: ORIGIN, cookie: cookieHeader(jar) },
          payload: {
            category: 'general',
            title: 'Sin token csrf',
            body: 'Este cuerpo tiene longitud suficiente para pasar la validación.',
          },
        });
        assert.equal(response.statusCode, 403);
      });

      await t.test('lista el debate con el nombre visible del personaje', async () => {
        const list = await app.inject({ method: 'GET', url: '/public/debates?sort=recent' });
        assert.equal(list.statusCode, 200);
        const item = list.json().items[0];
        assert.equal(item.author, 'carla');
        assert.equal(item.category, 'mundo');
      });

      await t.test('responde y reacciona', async () => {
        const list = await app.inject({ method: 'GET', url: '/public/debates' });
        const slug = list.json().items[0].slug;
        const reply = await post(app, jar, `/public/debates/${slug}/replies`, {
          body: 'Me parece una buena idea para el barrio.',
        });
        assert.equal(reply.statusCode, 201, reply.body);
        const reaction = await post(app, jar, `/public/debates/${slug}/reactions`, {});
        assert.equal(reaction.statusCode, 200, reaction.body);
        assert.equal(reaction.json().reacted, true);
        const detail = await app.inject({
          method: 'GET',
          url: `/public/debates/${slug}`,
          headers: { cookie: cookieHeader(jar) },
        });
        assert.equal(detail.json().replies.length, 1);
        assert.equal(detail.json().viewer.reacted, true);
        assert.equal(detail.json().reactionCount, 1);
      });

      await t.test('crea una sugerencia pública y no permite votarla', async () => {
        const created = await post(app, jar, '/public/suggestions', {
          category: 'mundo',
          title: 'Más paradas de guagua',
          body: 'Propongo añadir paradas intermedias en el barrio de prueba.',
          consentPublic: true,
        });
        assert.equal(created.statusCode, 201, created.body);
        const suggestion = created.json().suggestion;
        assert.equal(suggestion.own, true);
        const vote = await post(
          app,
          jar,
          `/public/suggestions/${suggestion.suggestionId}/votes`,
          {},
        );
        assert.equal(vote.statusCode, 409);
        assert.equal(vote.json().error, 'suggestion_own_vote');
        const list = await app.inject({ method: 'GET', url: '/public/suggestions' });
        assert.ok(list.json().items.some((item) => item.title === 'Más paradas de guagua'));
      });

      await t.test('la sugerencia privada no aparece en el listado público', async () => {
        const created = await post(app, jar, '/public/suggestions', {
          category: 'social',
          title: 'Una idea privada',
          body: 'Esta propuesta no debería aparecer en el listado público.',
          consentPublic: false,
        });
        assert.equal(created.statusCode, 201);
        const list = await app.inject({ method: 'GET', url: '/public/suggestions' });
        assert.ok(!list.json().items.some((item) => item.title === 'Una idea privada'));
      });

      await t.test('registra un reporte privado con seguimiento', async () => {
        const created = await post(app, jar, '/public/reports', {
          category: 'visual',
          title: 'Botón fuera de la tarjeta',
          description: 'En 360 px el botón de guardar se sale de la tarjeta de perfil.',
          steps: 'Abrir Mi personaje en 360x640.',
          expected: 'El botón debe quedar dentro.',
          actual: 'Se desborda 8 px.',
          device: 'Android',
          browser: 'Chrome 131',
        });
        assert.equal(created.statusCode, 201, created.body);
        assert.match(created.json().trackingCode, /^NC-[A-Z0-9]{8}$/);
        const mine = await app.inject({
          method: 'GET',
          url: '/public/reports/mine',
          headers: { cookie: cookieHeader(jar) },
        });
        assert.equal(mine.statusCode, 200);
        assert.equal(mine.json().items[0].trackingCode, created.json().trackingCode);
      });

      await t.test('el reporte no se publica en el portal', async () => {
        const rows = await pool.query('SELECT count(*)::int AS count FROM public_report');
        assert.equal(rows.rows[0].count, 1);
        const debates = await app.inject({ method: 'GET', url: '/public/debates' });
        assert.ok(!debates.body.includes('Botón fuera de la tarjeta'));
      });

      await t.test('la moderación no se expone en la superficie pública', async () => {
        const list = await app.inject({ method: 'GET', url: '/public/debates' });
        const slug = list.json().items[0].slug;
        const asPlayer = await post(app, jar, `/public/admin/debates/${slug}/moderate`, {
          action: 'hide',
        });
        assert.equal(asPlayer.statusCode, 404);
        const asToken = await app.inject({
          method: 'POST',
          url: `/public/admin/debates/${slug}/moderate`,
          remoteAddress: '127.0.0.1',
          headers: { origin: ORIGIN, authorization: `Bearer ${ADMIN_TOKEN}` },
          payload: { action: 'hide' },
        });
        assert.equal(asToken.statusCode, 404);
        const after = await app.inject({ method: 'GET', url: `/public/debates/${slug}` });
        assert.equal(after.statusCode, 200);
      });
    });
  });

  await group('estado y estadísticas agregadas', async (t) => {
    await withApp(async ({ app, mail }) => {
      await createVerified(app, mail, 'dunia', 'dunia@example.test');

      await t.test('el estado reporta componentes reales', async () => {
        const response = await app.inject({ method: 'GET', url: '/public/status' });
        assert.equal(response.statusCode, 200);
        const body = response.json();
        assert.equal(body.status, 'operational');
        const ids = body.components.map((component) => component.id);
        for (const id of ['api', 'database', 'migrations', 'kernel']) {
          assert.ok(ids.includes(id), `falta el componente ${id}`);
        }
      });

      await t.test('las estadísticas no exponen datos privados', async () => {
        const response = await app.inject({ method: 'GET', url: '/public/stats' });
        assert.equal(response.statusCode, 200);
        const body = response.json();
        assert.equal(body.accounts.registered, 1);
        assert.equal(body.characters.total, 1);
        assert.equal(body.territories.registered, 184);
        assert.equal(body.territories.firstLevel, 16);
        assert.ok(body.presenceRule.length > 0);
        assert.ok(!response.body.includes('dunia@example.test'));
        assert.ok(!response.body.includes('dunia'));
      });
    });
  });

  console.log(`\nResultado: ${passed} pruebas correctas, ${failed} fallidas`);
  await server.stop();
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
