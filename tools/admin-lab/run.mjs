/**
 * Laboratorio de administración real: MFA, CSRF, permisos, CMS y auditoría
 * contra PostgreSQL 17. Sin mocks.
 *
 * Ejecutar tras `npm run build`:
 *   LD_LIBRARY_PATH=... node tools/admin-lab/run.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  migrationIdentities,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { buildApp } from '../../services/api/dist/app.js';
import { AdminAuthStore } from '../../services/api/dist/adminAuth.js';
import { EditorialStore } from '../../services/api/dist/editorial.js';
import {
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  totpCode,
} from '../../services/api/dist/adminCrypto.js';

const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'admin-password-2026';
const SECRET_KEY = 'clave-de-administracion-de-32-caracteres';
const TOTP_SECRET = generateTotpSecret();

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

function cookies(response) {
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

function cookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
}

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  ✗ ${name}\n      → ${error.message}`);
  }
}

async function main() {
  const files = loadMigrations(path.join(REPO_ROOT, 'db', 'migrations'));
  const server = await startPostgres({ database: `admin_${RUN_ID}` });
  const pool = createPgPool({
    connectionString: connectionString(server, `admin_${RUN_ID}`),
    maxConnections: 4,
    applicationName: 'nemesis-admin-lab',
  });
  const client = await pool.connect();
  await runMigrations(sqlClientFrom(client), files);
  client.release();

  const adminAuth = new AdminAuthStore({ pool, secretKey: SECRET_KEY });
  const editorial = new EditorialStore(pool, adminAuth);
  const MODERATOR_SECRET = generateTotpSecret();
  const RECOVERY_SECRET = generateTotpSecret();
  const recoveryCodes = generateRecoveryCodes(2);
  const recoveryHashes = recoveryCodes.map((code) =>
    createHash('sha256').update(code.trim().toUpperCase()).digest('hex'),
  );
  await pool.query(
    `INSERT INTO admin_account
       (admin_id, username, username_normalized, password_hash, role,
        totp_secret_encrypted, totp_confirmed_at)
     VALUES ($1, 'editora', 'editora', $2, 'superadmin', $3, now())`,
    [randomUUID(), await hash(PASSWORD), encryptSecret(SECRET_KEY, TOTP_SECRET)],
  );
  await pool.query(
    `INSERT INTO admin_account
       (admin_id, username, username_normalized, password_hash, role,
        totp_secret_encrypted, totp_confirmed_at)
     VALUES ($1, 'moderadora', 'moderadora', $2, 'moderator', $3, now())`,
    [randomUUID(), await hash(PASSWORD), encryptSecret(SECRET_KEY, MODERATOR_SECRET)],
  );
  await pool.query(
    `INSERT INTO admin_account
       (admin_id, username, username_normalized, password_hash, role,
        totp_secret_encrypted, totp_confirmed_at, recovery_code_hashes)
     VALUES ($1, 'recuperadora', 'recuperadora', $2, 'auditor', $3, now(), $4)`,
    [
      randomUUID(),
      await hash(PASSWORD),
      encryptSecret(SECRET_KEY, RECOVERY_SECRET),
      recoveryHashes,
    ],
  );

  const app = buildApp({
    pool,
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: migrationIdentities(files),
    editorial: { service: editorial },
    admin: {
      auth: adminAuth,
      authOptions: { store: adminAuth, appOrigin: ORIGIN, nodeEnv: 'test', adminEnabled: true },
      portal: {
        moderateDebate: async () => false,
        setSuggestionStatus: async () => false,
      },
      editorial,
      pool,
    },
  });

  try {
    console.log('\n▶ autenticación administrativa');
    let jar = new Map();
    let csrf = '';
    await test('rechaza un TOTP incorrecto', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/auth/login',
        headers: { origin: ORIGIN },
        payload: { username: 'editora', password: PASSWORD, totp: '000000' },
      });
      assert.equal(response.statusCode, 401);
    });
    await test('entra con contraseña y TOTP', async () => {
      const code = totpCode(TOTP_SECRET, Math.floor(Date.now() / 30_000));
      const response = await app.inject({
        method: 'POST',
        url: '/admin/auth/login',
        headers: { origin: ORIGIN },
        payload: { username: 'editora', password: PASSWORD, totp: code },
      });
      assert.equal(response.statusCode, 200, response.body);
      jar = cookies(response);
      csrf = response.json().csrfToken;
      assert.ok(csrf.length > 20);
    });
    await test('la sesión administrativa funciona', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/auth/session',
        headers: { cookie: cookieHeader(jar) },
      });
      assert.equal(response.statusCode, 200);
      assert.equal(response.json().admin.role, 'superadmin');
    });
    await test('un token Bearer de despliegue no abre sesión administrativa', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/overview',
        headers: { authorization: 'Bearer admin-token' },
      });
      assert.equal(response.statusCode, 401);
    });
    await test('una cookie de jugador no abre sesión administrativa', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/overview',
        headers: { cookie: '__Host-nemesis_session=cookie-de-jugador' },
      });
      assert.equal(response.statusCode, 401);
    });
    await test('un rol sin permiso de contenido recibe 403', async () => {
      const code = totpCode(MODERATOR_SECRET, Math.floor(Date.now() / 30_000));
      const login = await app.inject({
        method: 'POST',
        url: '/admin/auth/login',
        headers: { origin: ORIGIN },
        payload: { username: 'moderadora', password: PASSWORD, totp: code },
      });
      assert.equal(login.statusCode, 200, login.body);
      const moderatorJar = cookies(login);
      const response = await app.inject({
        method: 'POST',
        url: '/admin/content/news',
        headers: {
          cookie: cookieHeader(moderatorJar),
          origin: ORIGIN,
          'x-admin-csrf-token': login.json().csrfToken,
        },
        payload: {
          slug: 'sin-permiso',
          title: 'Sin permiso',
          summary: 'No debe crearse',
          bodyMarkdown: 'Texto',
          category: 'anuncio',
          author: 'Equipo',
          status: 'draft',
          metadata: { featured: false, readingMinutes: 3 },
        },
      });
      assert.equal(response.statusCode, 403);
    });
    await test('el código de recuperación se consume una sola vez', async () => {
      const recoveryCode = recoveryCodes[0];
      const first = await app.inject({
        method: 'POST',
        url: '/admin/auth/login',
        headers: { origin: ORIGIN },
        payload: { username: 'recuperadora', password: PASSWORD, recoveryCode },
      });
      assert.equal(first.statusCode, 200, first.body);
      const second = await app.inject({
        method: 'POST',
        url: '/admin/auth/login',
        headers: { origin: ORIGIN },
        payload: { username: 'recuperadora', password: PASSWORD, recoveryCode },
      });
      assert.equal(second.statusCode, 401);
    });
    await test('dos usos concurrentes del mismo código dejan una sola sesión', async () => {
      const payload = {
        username: 'recuperadora',
        password: PASSWORD,
        recoveryCode: recoveryCodes[1],
      };
      const [left, right] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/admin/auth/login',
          headers: { origin: ORIGIN },
          payload,
          remoteAddress: '10.10.0.1',
        }),
        app.inject({
          method: 'POST',
          url: '/admin/auth/login',
          headers: { origin: ORIGIN },
          payload,
          remoteAddress: '10.10.0.1',
        }),
      ]);
      const statuses = [left.statusCode, right.statusCode].sort();
      assert.deepEqual(statuses, [200, 401]);
    });
    await test('el logout revoca la sesión administrativa', async () => {
      const logoutJar = new Map(jar);
      const response = await app.inject({
        method: 'POST',
        url: '/admin/auth/logout',
        headers: {
          cookie: cookieHeader(logoutJar),
          origin: ORIGIN,
          'x-admin-csrf-token': csrf,
        },
      });
      assert.equal(response.statusCode, 204);
      const session = await app.inject({
        method: 'GET',
        url: '/admin/auth/session',
        headers: { cookie: cookieHeader(logoutJar) },
      });
      assert.equal(session.statusCode, 401);
    });
    await test('vuelve a iniciar sesión para el CMS', async () => {
      const code = totpCode(TOTP_SECRET, Math.floor(Date.now() / 30_000));
      const response = await app.inject({
        method: 'POST',
        url: '/admin/auth/login',
        headers: { origin: ORIGIN },
        payload: { username: 'editora', password: PASSWORD, totp: code },
      });
      assert.equal(response.statusCode, 200, response.body);
      jar = cookies(response);
      csrf = response.json().csrfToken;
    });

    await test('rechaza mutaciones sin CSRF', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/content/news',
        headers: { cookie: cookieHeader(jar), origin: ORIGIN },
        payload: {
          slug: 'sin-csrf',
          title: 'Sin CSRF',
          summary: 'No debe crearse',
          bodyMarkdown: 'Texto',
          category: 'anuncio',
          author: 'Equipo',
          status: 'draft',
          metadata: { featured: false, readingMinutes: 3 },
        },
      });
      assert.equal(response.statusCode, 403);
    });

    console.log('\n▶ CMS editorial');
    let entryId = '';
    await test('crea un borrador con CSRF', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/content/news',
        headers: { cookie: cookieHeader(jar), origin: ORIGIN, 'x-admin-csrf-token': csrf },
        payload: {
          slug: 'noticia-de-prueba',
          title: 'Noticia de prueba',
          summary: 'Resumen verificable',
          bodyMarkdown: '## Título\n\nTexto **fuerte** y [enlace](https://ejemplo.test).',
          category: 'anuncio',
          author: 'Equipo',
          status: 'draft',
          metadata: { featured: false, readingMinutes: 3 },
        },
      });
      assert.equal(response.statusCode, 201, response.body);
      entryId = response.json().entry.id;
      assert.equal(response.json().entry.status, 'draft');
    });
    await test('el borrador no aparece en el portal', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/public/content/news/noticia-de-prueba',
      });
      assert.equal(response.statusCode, 404);
    });
    await test('publica con control de versión', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/admin/content/${entryId}/status`,
        headers: { cookie: cookieHeader(jar), origin: ORIGIN, 'x-admin-csrf-token': csrf },
        payload: { status: 'published', version: 1 },
      });
      assert.equal(response.statusCode, 200, response.body);
      assert.equal(response.json().entry.status, 'published');
    });
    await test('el portal sirve el HTML saneado', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/public/content/news/noticia-de-prueba',
      });
      assert.equal(response.statusCode, 200);
      assert.ok(response.json().entry.bodyHtml.includes('<strong>fuerte</strong>'));
      assert.ok(!response.json().entry.bodyHtml.includes('<script'));
    });
    await test('detecta conflicto de versión', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/admin/content/${entryId}/status`,
        headers: { cookie: cookieHeader(jar), origin: ORIGIN, 'x-admin-csrf-token': csrf },
        payload: { status: 'archived', version: 1 },
      });
      assert.equal(response.statusCode, 409);
    });
    await test('la auditoría registra las acciones', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/audit',
        headers: { cookie: cookieHeader(jar) },
      });
      assert.equal(response.statusCode, 200);
      const actions = response.json().items.map((item) => item.action);
      assert.ok(actions.includes('admin.login'));
      assert.ok(actions.includes('content.create'));
      assert.ok(actions.includes('content.published'));
    });
  } finally {
    await app.close();
    await pool.end();
    await server.stop();
  }
  console.log(`\nResultado: ${passed} pruebas correctas, ${failed} fallidas`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('ADMIN LAB FALLÓ —', error);
  process.exitCode = 1;
});
