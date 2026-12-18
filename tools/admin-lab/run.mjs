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
import { PublicPortalStore } from '../../services/api/dist/portal.js';
import { ChatStore } from '../../packages/game-store/dist/index.js';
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
  const EDITOR_SECRET = generateTotpSecret();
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

  await pool.query(
    `INSERT INTO admin_account
       (admin_id, username, username_normalized, password_hash, role,
        totp_secret_encrypted, totp_confirmed_at)
     VALUES ($1, 'redactora', 'redactora', $2, 'editor', $3, now())`,
    [randomUUID(), await hash(PASSWORD), encryptSecret(SECRET_KEY, EDITOR_SECRET)],
  );

  const chat = new ChatStore({ pool });
  const chatService = {
    chatAdminOverview: (worldId, nowMs) => chat.adminOverview(worldId, nowMs),
    listChatMembers: (worldId, conversationId) => chat.listMembers(worldId, conversationId),
    moderateChat: (worldId, adminId, input) =>
      chat.moderate(worldId, adminId, input, {
        actorId: adminId,
        actorKind: 'admin',
        action: `chat.moderation.${input.action}`,
        ...(input.conversationId === null || input.conversationId === undefined
          ? {}
          : { subject: input.conversationId }),
      }),
    createChatChannel: (worldId, adminId, input) =>
      chat.createChannel(worldId, adminId, input, {
        actorId: adminId,
        actorKind: 'admin',
        action: 'chat.channel.upsert',
      }),
    resolveChatReport: (worldId, adminId, reportId, status, resolution) =>
      chat.resolveReport(worldId, adminId, reportId, status, resolution, {
        actorId: adminId,
        actorKind: 'admin',
        action: 'chat.report.resolve',
        subject: reportId,
      }),
  };
  const portal = new PublicPortalStore({
    pool,
    expectedMigrations: migrationIdentities(files),
  });
  const adminAuthOptions = {
    store: adminAuth,
    appOrigin: ORIGIN,
    nodeEnv: 'test',
    adminEnabled: true,
  };
  const WORLD_ID = 'nemesis-cuba';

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
    adminChat: {
      auth: adminAuth,
      authOptions: adminAuthOptions,
      pool,
      chat: chatService,
      worldId: WORLD_ID,
      now: () => Date.now(),
    },
    adminSecurity: {
      auth: adminAuth,
      authOptions: adminAuthOptions,
      pool,
    },
    adminPlayers: {
      auth: adminAuth,
      authOptions: adminAuthOptions,
      pool,
      worldId: WORLD_ID,
    },
    adminStatus: {
      auth: adminAuth,
      authOptions: adminAuthOptions,
      pool,
      portal,
      expectedMigrations: migrationIdentities(files),
      worldId: WORLD_ID,
      version: 'test',
      chat: chatService,
      now: () => Date.now(),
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
    console.log('\n▶ moderación de chat con sesión administrativa');

    const loginAs = async (username, secret, remoteAddress) => {
      const code = totpCode(secret, Math.floor(Date.now() / 30_000));
      const response = await app.inject({
        method: 'POST',
        url: '/admin/auth/login',
        headers: { origin: ORIGIN },
        payload: { username, password: PASSWORD, totp: code },
        ...(remoteAddress === undefined ? {} : { remoteAddress }),
      });
      assert.equal(response.statusCode, 200, response.body);
      return { jar: cookies(response), csrf: response.json().csrfToken };
    };

    const moderator = await loginAs('moderadora', MODERATOR_SECRET, '10.20.0.1');
    const auditor = await loginAs('recuperadora', RECOVERY_SECRET, '10.20.0.2');
    const editorOnly = await loginAs('redactora', EDITOR_SECRET, '10.20.0.3');

    const senderAccount = randomUUID();
    const reporterAccount = randomUUID();
    const senderCharacter = randomUUID();
    const reporterCharacter = randomUUID();
    const conversationId = randomUUID();
    const messageId = randomUUID();
    const reportId = randomUUID();
    for (const [accountId, username] of [
      [senderAccount, 'sintetica-remitente'],
      [reporterAccount, 'sintetica-denunciante'],
    ]) {
      await pool.query(
        `INSERT INTO account
           (account_id, username, username_normalized, email, email_normalized, password_hash)
         VALUES ($1, $2, $2, $3, $3, $4)`,
        [accountId, username, `${username}@example.test`, 'hash-sintetico-de-laboratorio-0001'],
      );
    }
    await pool.query(
      `INSERT INTO character (character_id, account_id, name, world_id)
       VALUES ($1, $2, 'Remitente', $4), ($3, $5, 'Denunciante', $4)`,
      [senderCharacter, senderAccount, reporterCharacter, WORLD_ID, reporterAccount],
    );
    await pool.query(
      `INSERT INTO chat_conversation
         (conversation_id, world_id, kind, scope_id, title, status)
       VALUES ($1, $2, 'private', $3, 'Prueba de moderación', 'active')`,
      [conversationId, WORLD_ID, [senderCharacter, reporterCharacter].sort().join(':')],
    );
    await pool.query(
      `INSERT INTO chat_conversation_member (conversation_id, world_id, character_id)
       VALUES ($1, $2, $3), ($1, $2, $4)`,
      [conversationId, WORLD_ID, senderCharacter, reporterCharacter],
    );
    await pool.query(
      `INSERT INTO chat_message
         (message_id, conversation_id, world_id, sender_id, seq, body, idempotency_key)
       VALUES ($1, $2, $3, $4, 1, $5, 'idem-moderacion-0001')`,
      [messageId, conversationId, WORLD_ID, senderCharacter, 'Mensaje sintético reportado.'],
    );
    await pool.query(
      `INSERT INTO chat_report
         (report_id, world_id, conversation_id, message_id, reporter_id, reason)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [reportId, WORLD_ID, conversationId, messageId, reporterCharacter, 'Insulto sintético'],
    );

    await test('sin sesión administrativa responde 401', async () => {
      const response = await app.inject({ method: 'GET', url: '/admin/chat/overview' });
      assert.equal(response.statusCode, 401);
    });
    await test('un token Bearer no abre la moderación', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/chat/overview',
        headers: { authorization: 'Bearer token-de-despliegue-de-prueba' },
      });
      assert.equal(response.statusCode, 401);
    });
    await test('una cookie de jugador no abre la moderación', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/chat/overview',
        headers: { cookie: '__Host-nemesis_session=cookie-de-jugador' },
      });
      assert.equal(response.statusCode, 401);
    });
    await test('un rol sin moderation.read recibe 403', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/chat/overview',
        headers: { cookie: cookieHeader(editorOnly.jar) },
      });
      assert.equal(response.statusCode, 403);
    });
    await test('el moderador lee el resumen con indicadores reales', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/chat/overview',
        headers: { cookie: cookieHeader(moderator.jar) },
      });
      assert.equal(response.statusCode, 200, response.body);
      const body = response.json();
      assert.equal(body.reports.open, 1);
      assert.equal(body.reports.total, 1);
      assert.equal(body.openReports, 1);
      assert.ok(body.conversations >= 1);
    });
    await test('la bandeja enriquece reporte, mensaje y conversación', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/chat/reports?status=open',
        headers: { cookie: cookieHeader(moderator.jar) },
      });
      assert.equal(response.statusCode, 200, response.body);
      const body = response.json();
      assert.equal(body.items.length, 1);
      const item = body.items[0];
      assert.equal(item.reportId, reportId);
      assert.equal(item.reporter.name, 'Denunciante');
      assert.equal(item.message.senderName, 'Remitente');
      assert.equal(item.message.body, 'Mensaje sintético reportado.');
      assert.equal(item.conversation.id, conversationId);
      assert.equal(body.hasMore, false);
    });
    await test('un filtro de estado inválido responde 400', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/chat/reports?status=inventado',
        headers: { cookie: cookieHeader(moderator.jar) },
      });
      assert.equal(response.statusCode, 400);
    });
    await test('un expediente inexistente responde 404', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/admin/chat/reports/${randomUUID()}`,
        headers: { cookie: cookieHeader(moderator.jar) },
      });
      assert.equal(response.statusCode, 404);
    });
    await test('el auditor consulta pero no modera', async () => {
      const read = await app.inject({
        method: 'GET',
        url: '/admin/chat/reports',
        headers: { cookie: cookieHeader(auditor.jar) },
      });
      assert.equal(read.statusCode, 200);
      const write = await app.inject({
        method: 'POST',
        url: '/admin/chat/moderation',
        headers: {
          cookie: cookieHeader(auditor.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': auditor.csrf,
        },
        payload: {
          action: 'warn',
          targetCharacterId: senderCharacter,
          reason: 'Intento sin permiso',
        },
      });
      assert.equal(write.statusCode, 403);
      const resolve = await app.inject({
        method: 'POST',
        url: `/admin/chat/reports/${reportId}/resolve`,
        headers: {
          cookie: cookieHeader(auditor.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': auditor.csrf,
        },
        payload: { status: 'reviewed', resolution: 'Intento sin permiso' },
      });
      assert.equal(resolve.statusCode, 403);
    });

    const actionCount = async () => {
      const result = await pool.query('SELECT count(*)::int AS count FROM chat_moderation_action');
      return result.rows[0].count;
    };
    const actionsBeforeRejected = await actionCount();

    await test('rechaza una mutación sin CSRF y no deja efectos', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/chat/moderation',
        headers: { cookie: cookieHeader(moderator.jar), origin: ORIGIN },
        payload: {
          action: 'remove_message',
          messageId,
          reason: 'Intento sin CSRF',
        },
      });
      assert.equal(response.statusCode, 403);
      assert.equal(await actionCount(), actionsBeforeRejected);
      const message = await pool.query(
        'SELECT deleted_at FROM chat_message WHERE message_id = $1',
        [messageId],
      );
      assert.equal(message.rows[0].deleted_at, null);
    });
    await test('rechaza un origen no permitido y no deja efectos', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/chat/moderation',
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: 'http://origen-no-permitido.test',
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: { action: 'remove_message', messageId, reason: 'Origen no permitido' },
      });
      assert.equal(response.statusCode, 403);
      assert.equal(await actionCount(), actionsBeforeRejected);
    });
    await test('rechaza una duración de silencio inválida', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/chat/moderation',
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: {
          action: 'mute',
          conversationId,
          targetCharacterId: senderCharacter,
          untilMinutes: 0,
          reason: 'Duración inválida',
        },
      });
      assert.equal(response.statusCode, 400);
      assert.equal(await actionCount(), actionsBeforeRejected);
    });
    await test('rechaza un silencio sin conversación', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/chat/moderation',
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: {
          action: 'mute',
          targetCharacterId: senderCharacter,
          untilMinutes: 30,
          reason: 'Sin conversación',
        },
      });
      assert.equal(response.statusCode, 400);
      assert.equal(await actionCount(), actionsBeforeRejected);
    });
    await test('advertir registra acción, auditoría y evento de juego', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/chat/moderation',
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: {
          action: 'warn',
          targetCharacterId: senderCharacter,
          conversationId,
          reason: 'Lenguaje ofensivo sintético',
        },
      });
      assert.equal(response.statusCode, 201, response.body);
      const moderation = response.json().moderation;
      assert.equal(moderation.action, 'warn');
      assert.equal(moderation.targetCharacterId, senderCharacter);
      const audit = await pool.query(
        `SELECT action FROM admin_audit WHERE action = 'chat.moderation.warn'`,
      );
      assert.equal(audit.rowCount, 1);
      const gameAudit = await pool.query(
        `SELECT action FROM game_audit_log WHERE action = 'chat.moderation.warn'`,
      );
      assert.equal(gameAudit.rowCount, 1);
    });
    await test('silenciar temporalmente actualiza la membresía', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/chat/moderation',
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: {
          action: 'mute',
          conversationId,
          targetCharacterId: senderCharacter,
          untilMinutes: 60,
          reason: 'Silencio temporal sintético',
        },
      });
      assert.equal(response.statusCode, 201, response.body);
      const member = await pool.query(
        `SELECT muted_until FROM chat_conversation_member
          WHERE conversation_id = $1 AND character_id = $2`,
        [conversationId, senderCharacter],
      );
      assert.ok(member.rows[0].muted_until instanceof Date);
      assert.ok(member.rows[0].muted_until.getTime() > Date.now());
    });
    await test('retirar el mensaje es lógico y conserva el cuerpo', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/chat/moderation',
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: {
          action: 'remove_message',
          messageId,
          conversationId,
          reason: 'Retirada lógica sintética',
        },
      });
      assert.equal(response.statusCode, 201, response.body);
      const message = await pool.query(
        'SELECT body, deleted_at FROM chat_message WHERE message_id = $1',
        [messageId],
      );
      assert.equal(message.rows[0].body, 'Mensaje sintético reportado.');
      assert.ok(message.rows[0].deleted_at instanceof Date);
    });
    await test('repetir la retirada responde 404 sin nueva acción', async () => {
      const before = await actionCount();
      const response = await app.inject({
        method: 'POST',
        url: '/admin/chat/moderation',
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: {
          action: 'remove_message',
          messageId,
          conversationId,
          reason: 'Repetición de retirada',
        },
      });
      assert.equal(response.statusCode, 404);
      assert.equal(await actionCount(), before);
    });
    await test('resolver una denuncia inexistente responde 404', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/admin/chat/reports/${randomUUID()}/resolve`,
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: { status: 'reviewed', resolution: 'Caso inexistente' },
      });
      assert.equal(response.statusCode, 404);
    });
    await test('una resolución demasiado corta responde 400', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/admin/chat/reports/${reportId}/resolve`,
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: { status: 'reviewed', resolution: 'no' },
      });
      assert.equal(response.statusCode, 400);
    });
    await test('un estado de resolución inválido responde 400', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/admin/chat/reports/${reportId}/resolve`,
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: { status: 'open', resolution: 'Estado no permitido' },
      });
      assert.equal(response.statusCode, 400);
    });
    await test('resuelve la denuncia y la repetición responde 409', async () => {
      const first = await app.inject({
        method: 'POST',
        url: `/admin/chat/reports/${reportId}/resolve`,
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: { status: 'actioned', resolution: 'Advertencia aplicada y mensaje retirado' },
      });
      assert.equal(first.statusCode, 200, first.body);
      assert.equal(first.json().report.status, 'actioned');
      assert.ok(first.json().report.reviewedBy.length > 0);
      const second = await app.inject({
        method: 'POST',
        url: `/admin/chat/reports/${reportId}/resolve`,
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: { status: 'reviewed', resolution: 'Segundo intento sobre el mismo caso' },
      });
      assert.equal(second.statusCode, 409);
      const stored = await pool.query(
        'SELECT status, resolution FROM chat_report WHERE report_id = $1',
        [reportId],
      );
      assert.equal(stored.rows[0].status, 'actioned');
      assert.equal(stored.rows[0].resolution, 'Advertencia aplicada y mensaje retirado');
    });
    await test('el historial muestra actor, objetivo y resultado', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/chat/history',
        headers: { cookie: cookieHeader(moderator.jar) },
      });
      assert.equal(response.statusCode, 200, response.body);
      const items = response.json().items;
      assert.ok(items.length >= 4);
      const warn = items.find((entry) => entry.action === 'warn');
      assert.equal(warn.actor, 'moderadora');
      assert.equal(warn.targetName, 'Remitente');
      assert.equal(warn.outcome, 'warn');
      const resolved = items.find((entry) => entry.kind === 'report');
      assert.equal(resolved.outcome, 'actioned');
    });
    await test('lista miembros de la conversación', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/admin/chat/conversations/${conversationId}/members`,
        headers: { cookie: cookieHeader(moderator.jar) },
      });
      assert.equal(response.statusCode, 200, response.body);
      const names = response
        .json()
        .items.map((member) => member.name)
        .sort();
      assert.deepEqual(names, ['Denunciante', 'Remitente']);
    });
    await test('el estado del mundo es de solo lectura y real', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/status',
        headers: { cookie: cookieHeader(auditor.jar) },
      });
      assert.equal(response.statusCode, 200, response.body);
      const body = response.json();
      assert.equal(body.readiness.database, 'ok');
      assert.equal(body.readiness.migrations, 'ready');
      assert.ok(body.population.accounts >= 2);
      assert.ok(body.unavailable.some((entry) => entry.id === 'worker'));
      assert.ok(Array.isArray(body.recentAdminActions));
    });
    await test('el moderador no accede al estado del mundo', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/status',
        headers: { cookie: cookieHeader(moderator.jar) },
      });
      assert.equal(response.statusCode, 403);
    });

    console.log('\n▶ búsqueda de reportes privados');
    await test('el moderador busca reportes por texto', async () => {
      await pool.query(
        `INSERT INTO public_report
           (report_id, tracking_code, reporter_character_id, category, title, description, status)
         VALUES ($1, 'NC-BUSQ0001', $2, 'conducta',
                 'Fallo de prueba de búsqueda', 'Descripción sintética de laboratorio para buscar.', 'open')`,
        [randomUUID(), senderCharacter],
      );
      const found = await app.inject({
        method: 'GET',
        url: '/admin/reports?q=b%C3%BAsqueda',
        headers: { cookie: cookieHeader(moderator.jar) },
      });
      assert.equal(found.statusCode, 200, found.body);
      assert.equal(found.json().items.length, 1);
      assert.equal(found.json().items[0].trackingCode, 'NC-BUSQ0001');
      const empty = await app.inject({
        method: 'GET',
        url: '/admin/reports?q=sin-coincidencias',
        headers: { cookie: cookieHeader(moderator.jar) },
      });
      assert.equal(empty.statusCode, 200, empty.body);
      assert.equal(empty.json().items.length, 0);
    });

    console.log('\n▶ soporte de jugadores');
    await test('la búsqueda exige sesión administrativa', async () => {
      const response = await app.inject({ method: 'GET', url: '/admin/players?q=Remitente' });
      assert.equal(response.statusCode, 401);
    });
    await test('una cookie de jugador no abre la búsqueda', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/players?q=Remitente',
        headers: { cookie: '__Host-nemesis_session=cookie-de-jugador' },
      });
      assert.equal(response.statusCode, 401);
    });
    await test('la búsqueda exige al menos dos caracteres', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/players?q=R',
        headers: { cookie: cookieHeader(auditor.jar) },
      });
      assert.equal(response.statusCode, 400);
    });
    await test('el auditor encuentra un personaje por nombre', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/players?q=Remitente',
        headers: { cookie: cookieHeader(auditor.jar) },
      });
      assert.equal(response.statusCode, 200, response.body);
      const body = response.json();
      assert.equal(body.items.length, 1);
      assert.equal(body.items[0].name, 'Remitente');
      assert.equal(body.items[0].username, 'sintetica-remitente');
    });
    await test('el expediente no expone correo ni datos privados', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/admin/players/${senderCharacter}`,
        headers: { cookie: cookieHeader(auditor.jar) },
      });
      assert.equal(response.statusCode, 200, response.body);
      assert.equal(response.body.includes('@example.test'), false);
      assert.equal(response.body.includes('email'), false);
      assert.equal(response.json().characterId, senderCharacter);
    });
    await test('un personaje inexistente responde 404', async () => {
      const response = await app.inject({
        method: 'GET',
        url: `/admin/players/${randomUUID()}`,
        headers: { cookie: cookieHeader(auditor.jar) },
      });
      assert.equal(response.statusCode, 404);
    });

    console.log('\n▶ canales de chat');
    await test('el auditor lista canales sin modificarlos', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/chat/conversations',
        headers: { cookie: cookieHeader(auditor.jar) },
      });
      assert.equal(response.statusCode, 200, response.body);
      assert.ok(Array.isArray(response.json().items));
    });
    await test('crear un canal exige CSRF', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/chat/conversations',
        headers: { cookie: cookieHeader(moderator.jar), origin: ORIGIN },
        payload: { kind: 'group', scopeId: 'sin-csrf', title: 'Sin CSRF', status: 'active' },
      });
      assert.equal(response.statusCode, 403);
      assert.equal(response.json().error, 'csrf_failed');
    });
    await test('el auditor no puede crear canales', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/chat/conversations',
        headers: {
          cookie: cookieHeader(auditor.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': auditor.csrf,
        },
        payload: { kind: 'group', scopeId: 'auditor', title: 'Auditor', status: 'active' },
      });
      assert.equal(response.statusCode, 403);
    });
    await test('un canal nacional solo admite lectura', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/admin/chat/conversations',
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: { kind: 'country', scopeId: 'cuba', title: 'Cuba', status: 'active' },
      });
      assert.equal(response.statusCode, 400);
    });
    await test('crear y actualizar un canal queda auditado', async () => {
      const created = await app.inject({
        method: 'POST',
        url: '/admin/chat/conversations',
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: { kind: 'group', scopeId: 'soporte-lab', title: 'Soporte', status: 'active' },
      });
      assert.equal(created.statusCode, 201, created.body);
      const conversationId = created.json().conversation.conversationId;
      const updated = await app.inject({
        method: 'POST',
        url: '/admin/chat/conversations',
        headers: {
          cookie: cookieHeader(moderator.jar),
          origin: ORIGIN,
          'x-admin-csrf-token': moderator.csrf,
        },
        payload: {
          kind: 'group',
          scopeId: 'soporte-lab',
          title: 'Soporte técnico',
          status: 'read_only',
        },
      });
      assert.equal(updated.statusCode, 201, updated.body);
      assert.equal(updated.json().conversation.conversationId, conversationId);
      assert.equal(updated.json().conversation.title, 'Soporte técnico');
      const audit = await pool.query(
        `SELECT count(*)::int AS total FROM admin_audit
          WHERE action = 'chat.channel.upsert' AND target_id = $1`,
        [conversationId],
      );
      assert.equal(audit.rows[0].total, 2);
    });

    console.log('\n▶ cuentas y sesiones administrativas');
    await test('el moderador no gestiona cuentas administrativas', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/security/accounts',
        headers: { cookie: cookieHeader(moderator.jar) },
      });
      assert.equal(response.statusCode, 403);
    });
    await test('el superadmin lista cuentas y sesiones activas', async () => {
      const accounts = await app.inject({
        method: 'GET',
        url: '/admin/security/accounts',
        headers: { cookie: cookieHeader(jar) },
      });
      assert.equal(accounts.statusCode, 200, accounts.body);
      assert.ok(accounts.json().items.some((entry) => entry.username === 'editora'));
      const sessions = await app.inject({
        method: 'GET',
        url: '/admin/security/sessions',
        headers: { cookie: cookieHeader(jar) },
      });
      assert.equal(sessions.statusCode, 200, sessions.body);
      assert.ok(sessions.json().items.some((entry) => entry.current === true));
    });
    await test('nadie puede deshabilitar su propia cuenta', async () => {
      const me = await app.inject({
        method: 'GET',
        url: '/admin/auth/session',
        headers: { cookie: cookieHeader(jar) },
      });
      const response = await app.inject({
        method: 'POST',
        url: `/admin/security/accounts/${me.json().admin.id}/disable`,
        headers: { cookie: cookieHeader(jar), origin: ORIGIN, 'x-admin-csrf-token': csrf },
      });
      assert.equal(response.statusCode, 400);
      assert.equal(response.json().error, 'cannot_disable_self');
    });
    await test('revocar la sesión actual se rechaza', async () => {
      const sessions = await app.inject({
        method: 'GET',
        url: '/admin/security/sessions',
        headers: { cookie: cookieHeader(jar) },
      });
      const current = sessions.json().items.find((entry) => entry.current === true);
      const response = await app.inject({
        method: 'POST',
        url: `/admin/security/sessions/${current.id}/revoke`,
        headers: { cookie: cookieHeader(jar), origin: ORIGIN, 'x-admin-csrf-token': csrf },
      });
      assert.equal(response.statusCode, 400);
    });
    await test('revocar una sesión inexistente responde 404', async () => {
      const response = await app.inject({
        method: 'POST',
        url: `/admin/security/sessions/${randomUUID()}/revoke`,
        headers: { cookie: cookieHeader(jar), origin: ORIGIN, 'x-admin-csrf-token': csrf },
      });
      assert.equal(response.statusCode, 404);
    });
    await test('deshabilitar una cuenta revoca sus sesiones y se audita', async () => {
      const accounts = await app.inject({
        method: 'GET',
        url: '/admin/security/accounts',
        headers: { cookie: cookieHeader(jar) },
      });
      const redactora = accounts.json().items.find((entry) => entry.username === 'redactora');
      const disabled = await app.inject({
        method: 'POST',
        url: `/admin/security/accounts/${redactora.id}/disable`,
        headers: { cookie: cookieHeader(jar), origin: ORIGIN, 'x-admin-csrf-token': csrf },
      });
      assert.equal(disabled.statusCode, 200, disabled.body);
      const session = await app.inject({
        method: 'GET',
        url: '/admin/auth/session',
        headers: { cookie: cookieHeader(editorOnly.jar) },
      });
      assert.equal(session.statusCode, 401);
      const audit = await pool.query(
        `SELECT count(*)::int AS total FROM admin_audit
          WHERE action = 'admin.account.disable' AND target_id = $1`,
        [redactora.id],
      );
      assert.equal(audit.rows[0].total, 1);
      const repeated = await app.inject({
        method: 'POST',
        url: `/admin/security/accounts/${redactora.id}/disable`,
        headers: { cookie: cookieHeader(jar), origin: ORIGIN, 'x-admin-csrf-token': csrf },
      });
      assert.equal(repeated.statusCode, 409);
      const enabled = await app.inject({
        method: 'POST',
        url: `/admin/security/accounts/${redactora.id}/enable`,
        headers: { cookie: cookieHeader(jar), origin: ORIGIN, 'x-admin-csrf-token': csrf },
      });
      assert.equal(enabled.statusCode, 200, enabled.body);
    });

    console.log('\n▶ exportación de auditoría');
    await test('el moderador no exporta la auditoría', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/audit/export',
        headers: { cookie: cookieHeader(moderator.jar) },
      });
      assert.equal(response.statusCode, 403);
    });
    await test('el auditor descarga un CSV y la descarga queda auditada', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/audit/export?action=chat.channel.upsert',
        headers: { cookie: cookieHeader(auditor.jar) },
      });
      assert.equal(response.statusCode, 200, response.body);
      assert.match(response.headers['content-type'], /text\/csv/);
      assert.match(response.body, /"accion"/);
      assert.match(response.body, /chat\.channel\.upsert/);
      const audit = await pool.query(
        `SELECT count(*)::int AS total FROM admin_audit
          WHERE action = 'admin.audit.export'`,
      );
      assert.equal(audit.rows[0].total, 1);
    });
    await test('la exportación rechaza una navegación de otro sitio', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/audit/export',
        headers: { cookie: cookieHeader(auditor.jar), 'sec-fetch-site': 'cross-site' },
      });
      assert.equal(response.statusCode, 403);
      assert.equal(response.json().error, 'forbidden_origin');
    });
    await test('la exportación acepta una fecha sin hora como día completo', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/audit/export?from=2000-01-01&to=2999-12-31',
        headers: { cookie: cookieHeader(auditor.jar), 'sec-fetch-site': 'same-origin' },
      });
      assert.equal(response.statusCode, 200, response.body);
      assert.match(response.body, /"accion"/);
    });
    await test('la exportación valida las fechas', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/admin/audit/export?from=no-es-fecha',
        headers: { cookie: cookieHeader(auditor.jar) },
      });
      assert.equal(response.statusCode, 400);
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
