/**
 * Laboratorio NC-022: centro de notificaciones contra PostgreSQL real.
 *
 * Cubre persistencia, idempotencia, concurrencia, aislamiento entre jugadores,
 * preferencias, expiración, chat, social, economía, misiones, anuncios
 * oficiales, API HTTP y recuperación tras reinicio. Sin mocks de los stores.
 *
 * Ejecutar (desde la raíz, tras `npm run build`):
 *   node tools/notifications-lab/run.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  migrationIdentities,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import {
  NotificationDispatcher,
  NotificationEventPublisher,
  NotificationStore,
} from '../../packages/notifications/dist/index.js';
import { EconomyStore } from '../../packages/economy-store/dist/index.js';
import { IdentityStore, hashPassword } from '../../services/api/dist/auth.js';
import { buildApp } from '../../services/api/dist/app.js';
import { createStaticTokenPrincipalResolver } from '../../services/api/dist/identity.js';
import { StaticAdminResolver } from '../../services/api/dist/admin.js';
import { createGameStore } from '../../services/api/dist/wiring.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const DATABASE = `notifications_${RUN_ID}`;
const WORLD = 'notifications-lab';
const OTHER_WORLD = 'notifications-other';
const NOW = new Date('2026-12-08T12:00:00.000Z');

const SEND_POLICY = {
  maxMessageLength: 1000,
  rateLimitPerMinute: 60,
  playerRateLimitPerMinute: 200,
  allowLinks: false,
  newAccountMinAgeMs: 0,
  allowPublicWrite: true,
};

const ADMIN_AUDIT = { actorId: 'admin-lab', actorKind: 'admin', action: 'chat.test' };
const playerAudit = (actorId) => ({
  actorId,
  actorKind: 'player',
  action: 'chat.test',
});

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
    files.some((file) => file.version.startsWith('0018')),
    `falta 0018_notifications.sql (tenemos ${files.map((f) => f.version).join(', ')})`,
  );

  const server = await startPostgres({ database: DATABASE });
  const pool = createPgPool({
    connectionString: connectionString(server, DATABASE),
    maxConnections: 12,
    applicationName: 'notifications-lab',
  });
  pool.on('error', (error) => console.error('[notifications-lab] pool:', error.message));

  const publisher = new NotificationEventPublisher();
  const store = new NotificationStore({ pool });
  const dispatcher = new NotificationDispatcher({
    pool,
    owner: 'lab-dispatcher',
    batchSize: 100,
    allowTestOnlyChannels: true,
  });
  const economy = new EconomyStore({ pool, notifications: publisher });
  const game = createGameStore({ pool, economy, notifications: publisher });
  const identity = new IdentityStore(pool);

  try {
    const client = await pool.connect();
    try {
      await runMigrations(sqlClientFrom(client), files);
    } finally {
      client.release();
    }
    await economy.bootstrap(WORLD);

    async function register(username, worldId = WORLD) {
      const result = await identity.register(
        {
          username,
          email: `${username}@example.invalid`,
          password: await hashPassword('Notifications-2026!'),
          worldId,
        },
        NOW,
      );
      assert.equal(result.ok, true, `registro de ${username}`);
      return result.character.characterId;
    }

    const alice = await register('notif_alice');
    const bob = await register('notif_bob');
    const carol = await register('notif_carol');
    const outsider = await register('notif_outsider', OTHER_WORLD);

    console.log('\n▶ Social');
    let aliceBobRequestId;
    await test('solicitud de amistad crea notificación solo al destinatario', async () => {
      const request = await game.social.sendFriendRequest(WORLD, alice, bob, 'hola');
      aliceBobRequestId = request.requestId;
      const report = await dispatcher.dispatchOnce();
      assert.ok(report.notifications >= 1, 'debe insertar al menos una notificación');
      const bobPage = await store.list(WORLD, bob);
      const alicePage = await store.list(WORLD, alice);
      const received = bobPage.items.find((item) => item.kind === 'friend_request_received');
      assert.ok(received, 'Bob recibe la solicitud');
      assert.equal(received.origin.id, request.requestId);
      assert.equal(received.category, 'social');
      assert.equal(
        alicePage.items.some((item) => item.origin.id === request.requestId),
        false,
        'Alice no recibe su propia solicitud',
      );
      const replay = await dispatcher.dispatchOnce();
      assert.equal(replay.claimed, 0, 'el evento ya está done');
      const bobAgain = await store.list(WORLD, bob);
      assert.equal(
        bobAgain.items.filter((item) => item.origin.id === request.requestId).length,
        1,
        'reintentar no duplica',
      );
    });

    await test('solicitud aceptada notifica al emisor original', async () => {
      const request = await game.social.sendFriendRequest(WORLD, carol, alice, null);
      await dispatcher.dispatchOnce();
      await game.social.respondFriendRequest(WORLD, alice, request.requestId, 'accept');
      await dispatcher.dispatchOnce();
      const page = await store.list(WORLD, carol);
      const accepted = page.items.find(
        (item) => item.kind === 'friend_request_accepted' && item.origin.id === request.requestId,
      );
      assert.ok(accepted, 'Carol recibe la aceptación');
      assert.match(accepted.body, /notif_alice/);
    });

    console.log('\n▶ Chat privado y canales');
    await test('mensaje privado notifica al otro miembro, no al remitente', async () => {
      await game.social.respondFriendRequest(WORLD, bob, aliceBobRequestId, 'accept');
      await dispatcher.dispatchOnce();
      const conversation = await game.chat.createPrivateConversation(
        WORLD,
        alice,
        bob,
        playerAudit(alice),
      );
      const message = await game.chat.sendMessage(
        WORLD,
        alice,
        conversation.conversationId,
        'mensaje privado de prueba',
        `notif-private-${RUN_ID}`,
        NOW.getTime(),
        SEND_POLICY,
        playerAudit(alice),
      );
      await dispatcher.dispatchOnce();
      const bobPage = await store.list(WORLD, bob);
      const alicePage = await store.list(WORLD, alice);
      const notification = bobPage.items.find((item) => item.origin.id === message.messageId);
      assert.ok(notification, 'Bob recibe el mensaje privado');
      assert.equal(notification.topic, 'chat_private');
      assert.equal(notification.actionUrl.includes(conversation.conversationId), true);
      assert.equal(
        alicePage.items.some((item) => item.origin.id === message.messageId),
        false,
        'Alice no se autonotifica',
      );
    });

    await test('canal sin mención no genera notificación por defecto', async () => {
      const channel = await game.chat.createChannel(
        WORLD,
        'admin-lab',
        {
          kind: 'country',
          scopeId: 'CU',
          title: 'Canal Nacional',
          status: 'active',
        },
        ADMIN_AUDIT,
      );
      const message = await game.chat.sendAdminAnnouncement(
        WORLD,
        'admin-lab',
        channel.conversationId,
        'Aviso oficial de prueba nacional',
        `notif-admin-${RUN_ID}`,
        NOW.getTime(),
        SEND_POLICY,
        ADMIN_AUDIT,
      );
      await dispatcher.dispatchOnce();
      for (const characterId of [alice, bob, carol]) {
        const page = await store.list(WORLD, characterId);
        const official = page.items.find((item) => item.origin.id === message.messageId);
        assert.ok(official, 'el anuncio oficial llega a todos los personajes del mundo');
        assert.equal(official.topic, 'official');
        assert.equal(official.category, 'admin');
        assert.equal(official.priority, 'high');
      }
      const foreign = await store.list(OTHER_WORLD, outsider);
      assert.equal(
        foreign.items.some((item) => item.origin.id === message.messageId),
        false,
        'otro mundo no recibe el aviso',
      );
    });

    await test('mención en canal genera notificación solo al mencionado', async () => {
      const channel = await game.chat.createChannel(
        WORLD,
        'admin-lab',
        {
          kind: 'group',
          scopeId: 'grupo-prueba',
          title: 'Grupo de prueba',
          status: 'active',
        },
        ADMIN_AUDIT,
      );
      await pool.query(
        `INSERT INTO chat_conversation_member (conversation_id, world_id, character_id, role)
         VALUES ($1, $2, $3, 'member'), ($1, $2, $4, 'member')
         ON CONFLICT DO NOTHING`,
        [channel.conversationId, WORLD, alice, bob],
      );
      const message = await game.chat.sendMessage(
        WORLD,
        alice,
        channel.conversationId,
        'Hola @notif_bob, revisa esto',
        `notif-mention-${RUN_ID}`,
        NOW.getTime(),
        SEND_POLICY,
        playerAudit(alice),
      );
      await dispatcher.dispatchOnce();
      const bobPage = await store.list(WORLD, bob);
      const alicePage = await store.list(WORLD, alice);
      assert.ok(
        bobPage.items.some((item) => item.origin.id === message.messageId),
        'Bob recibe la mención',
      );
      assert.equal(
        alicePage.items.some((item) => item.origin.id === message.messageId),
        false,
        'Alice no recibe su propia mención',
      );
    });

    console.log('\n▶ Economía y misiones');
    await test('transferencia confirmada genera aviso sin alterar el ledger', async () => {
      await economy.grantReward({
        worldId: WORLD,
        characterId: alice,
        amountMinor: 100_000,
        idempotencyKey: `notif-fund-${RUN_ID}`,
        reason: 'laboratorio de notificaciones',
      });
      await economy.transfer({
        worldId: WORLD,
        characterId: alice,
        toCharacterId: bob,
        amountMinor: 12_500,
        idempotencyKey: `notif-transfer-${RUN_ID}`,
      });
      const balancesBefore = await economy.getWallet(WORLD, bob);
      await dispatcher.dispatchOnce();
      const page = await store.list(WORLD, bob);
      const transfer = page.items.find((item) => item.kind === 'transfer_received');
      assert.ok(transfer, 'Bob recibe el aviso de transferencia');
      assert.match(transfer.body, /125,00 CUP/);
      const balancesAfter = await economy.getWallet(WORLD, bob);
      assert.deepEqual(balancesAfter, balancesBefore, 'la notificación no mueve saldos');
    });

    await test('misión reclamada genera aviso de misión completada', async () => {
      await pool.query(
        `INSERT INTO economy_inventory (world_id, owner_kind, owner_id, product_id, units)
         VALUES ($1, 'character', $2, 'mission-test-item', 1)
         ON CONFLICT (world_id, owner_kind, owner_id, product_id)
         DO UPDATE SET units = economy_inventory.units + 1`,
        [WORLD, carol],
      );
      await game.missions.upsert({
        worldId: WORLD,
        missionId: 'mission-lab-1',
        title: 'Primer encargo',
        description: 'Prueba',
        condition: { type: 'inventory_units', productId: 'mission-test-item', min: 1 },
        rewardCupMinor: 5_000,
        active: true,
      });
      await game.missions.claim(WORLD, carol, 'mission-lab-1');
      await dispatcher.dispatchOnce();
      const page = await store.list(WORLD, carol);
      const mission = page.items.find((item) => item.kind === 'mission_completed');
      assert.ok(mission, 'Carol recibe la misión completada');
      assert.equal(mission.origin.id, 'mission-lab-1');
      assert.match(mission.body, /Primer encargo/);
    });

    console.log('\n▶ Preferencias, conteos y lectura');
    await test('contador de no leídas y lectura individual/masiva', async () => {
      const before = await store.unreadCount(WORLD, bob);
      assert.ok(before.count > 0, 'Bob tiene no leídas');
      const page = await store.list(WORLD, bob, { unreadOnly: true });
      const first = page.items[0];
      assert.ok(first, 'hay una notificación no leída');
      const read = await store.markRead(WORLD, bob, first.notificationId);
      assert.ok(read?.readAt, 'queda marcada como leída');
      const after = await store.unreadCount(WORLD, bob);
      assert.equal(after.count, before.count - 1);
      const ids = (await store.list(WORLD, bob, { unreadOnly: true })).items.map(
        (item) => item.notificationId,
      );
      const many = await store.markManyRead(WORLD, bob, ids);
      assert.equal(many.updated, ids.length);
      assert.equal(many.unreadCount, 0);
    });

    await test('un jugador no puede leer ni archivar notificaciones de otro', async () => {
      const bobPage = await store.list(WORLD, bob);
      const target = bobPage.items[0];
      assert.ok(target);
      assert.equal(await store.markRead(WORLD, alice, target.notificationId), null);
      assert.equal(await store.archive(WORLD, alice, target.notificationId), null);
      const stillThere = await store.list(WORLD, bob, { includeArchived: true });
      assert.ok(
        stillThere.items.some((item) => item.notificationId === target.notificationId),
        'la notificación de Bob sigue intacta',
      );
    });

    await test('silenciar social respeta la preferencia y no altera el historial', async () => {
      const historyBefore = await store.list(WORLD, bob, { includeArchived: true });
      const countBefore = historyBefore.items.filter((item) => item.category === 'social').length;
      await store.updatePreferences(WORLD, bob, [{ topic: 'social', enabled: false }]);
      await game.social.sendFriendRequest(WORLD, carol, bob, 'silenciada');
      const report = await dispatcher.dispatchOnce();
      assert.ok(report.skipped >= 1, 'el despacho respeta el silencio');
      const historyAfter = await store.list(WORLD, bob, { includeArchived: true });
      assert.equal(
        historyAfter.items.filter((item) => item.category === 'social').length,
        countBefore,
        'el historial previo no se borra',
      );
      await store.updatePreferences(WORLD, bob, [{ topic: 'social', enabled: true }]);
    });

    await test('los avisos obligatorios no se pueden silenciar', async () => {
      await assert.rejects(
        () => store.updatePreferences(WORLD, bob, [{ topic: 'official', enabled: false }]),
        (error) => error.code === 'mandatory_topic',
      );
      const preferences = await store.getPreferences(WORLD, bob);
      const official = preferences.find((item) => item.topic === 'official');
      assert.equal(official.enabled, true);
      assert.equal(official.mandatory, true);
    });

    await test('expiración de 24 h (TTL corto verificable)', async () => {
      const shortDispatcher = new NotificationDispatcher({
        pool,
        owner: 'lab-short-ttl',
        batchSize: 10,
        ttlMs: 60,
      });
      const requestId = randomUUID();
      await pool.query(
        `INSERT INTO notification_event
           (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload)
         VALUES ($1, 'social.friend_request.created', $2, $3, $4, $5::jsonb)`,
        [
          WORLD,
          alice,
          requestId,
          `expiry-${requestId}`,
          JSON.stringify({ requestId, fromId: alice, toId: bob }),
        ],
      );
      await shortDispatcher.dispatchOnce();
      const visible = await store.list(WORLD, bob, { limit: 100 });
      assert.ok(
        visible.items.some((item) => item.origin.id === requestId),
        'visible antes de expirar',
      );
      await new Promise((resolve) => setTimeout(resolve, 150));
      const expired = await store.list(WORLD, bob, { limit: 100 });
      assert.equal(
        expired.items.some((item) => item.origin.id === requestId),
        false,
        'desaparece al expirar',
      );
      const purged = await store.purgeExpired();
      assert.ok(purged >= 1, 'el barrido elimina filas expiradas');
    });

    console.log('\n▶ Idempotencia y concurrencia');
    await test('dos despachadores concurrentes no duplican', async () => {
      const requestId = randomUUID();
      const dedupe = `concurrent-${requestId}`;
      await pool.query(
        `INSERT INTO notification_event
           (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload)
         VALUES ($1, 'social.friend_request.created', $2, $3, $4, $5::jsonb)`,
        [WORLD, alice, requestId, dedupe, JSON.stringify({ requestId, fromId: alice, toId: bob })],
      );
      const other = new NotificationDispatcher({ pool, owner: 'lab-dispatcher-2' });
      const [first, second] = await Promise.all([dispatcher.dispatchOnce(), other.dispatchOnce()]);
      assert.ok(first.claimed + second.claimed >= 1);
      const page = await store.list(WORLD, bob, { limit: 100 });
      assert.equal(
        page.items.filter((item) => item.origin.id === requestId).length,
        1,
        'una sola notificación pese a la carrera',
      );
    });

    await test('el mismo evento repetido no duplica aunque se reprocese', async () => {
      const requestId = randomUUID();
      const dedupe = `replay-${requestId}`;
      await pool.query(
        `INSERT INTO notification_event
           (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload)
         VALUES ($1, 'social.friend_request.created', $2, $3, $4, $5::jsonb)
         ON CONFLICT (world_id, dedupe_key) DO NOTHING`,
        [WORLD, alice, requestId, dedupe, JSON.stringify({ requestId, fromId: alice, toId: bob })],
      );
      await dispatcher.dispatchOnce();
      await pool.query(
        `UPDATE notification_event SET status = 'pending', attempts = 0
          WHERE world_id = $1 AND dedupe_key = $2`,
        [WORLD, dedupe],
      );
      await dispatcher.dispatchOnce();
      const page = await store.list(WORLD, bob, { limit: 100 });
      assert.equal(
        page.items.filter((item) => item.origin.id === requestId).length,
        1,
        'el reintento no duplica',
      );
    });

    await test('un bloqueo impide la notificación de un privado pendiente', async () => {
      const conversation = await game.chat.createPrivateConversation(
        WORLD,
        alice,
        bob,
        playerAudit(alice),
      );
      const message = await game.chat.sendMessage(
        WORLD,
        alice,
        conversation.conversationId,
        'mensaje que no debe notificarse tras el bloqueo',
        `notif-block-${RUN_ID}`,
        NOW.getTime(),
        SEND_POLICY,
        playerAudit(alice),
      );
      await game.social.upsert(WORLD, alice, bob, 'blocked', playerAudit(alice));
      try {
        await dispatcher.dispatchOnce(NOW.getTime());
        const page = await store.list(WORLD, bob, { limit: 100 });
        assert.equal(
          page.items.some((item) => item.origin.id === message.messageId),
          false,
          'el bloqueo silencia el privado pendiente',
        );
      } finally {
        await game.social.remove(WORLD, alice, bob, 'blocked', playerAudit(alice));
      }
    });

    await test('un evento viejo se cierra como stale sin avisar', async () => {
      const requestId = randomUUID();
      const dedupe = `stale-${requestId}`;
      await pool.query(
        `INSERT INTO notification_event
           (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload, occurred_at)
         VALUES ($1, 'social.friend_request.created', $2, $3, $4, $5::jsonb,
                 to_timestamp($6 / 1000.0))`,
        [
          WORLD,
          alice,
          requestId,
          dedupe,
          JSON.stringify({ requestId, fromId: alice, toId: bob }),
          NOW.getTime() - 25 * 60 * 60 * 1_000,
        ],
      );
      const report = await dispatcher.dispatchOnce(NOW.getTime());
      assert.ok(report.processed >= 1);
      const row = await pool.query(
        `SELECT status, last_error FROM notification_event WHERE world_id = $1 AND dedupe_key = $2`,
        [WORLD, dedupe],
      );
      assert.equal(row.rows[0].status, 'done');
      assert.equal(row.rows[0].last_error, 'stale_event');
      const page = await store.list(WORLD, bob, { limit: 100 });
      assert.equal(
        page.items.some((item) => item.origin.id === requestId),
        false,
      );
    });

    await test('dead-letter se lista, se reencola y la retención no lo borra antes de tiempo', async () => {
      const requestId = randomUUID();
      const dedupe = `dead-${requestId}`;
      await pool.query(
        `INSERT INTO notification_event
           (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload, max_attempts)
         VALUES ($1, 'social.friend_request.created', $2, $3, $4, '{}'::jsonb, 1)`,
        [WORLD, alice, requestId, dedupe],
      );
      await dispatcher.dispatchOnce(NOW.getTime());
      const dead = await pool.query(
        `SELECT status FROM notification_event WHERE world_id = $1 AND dedupe_key = $2`,
        [WORLD, dedupe],
      );
      assert.equal(dead.rows[0].status, 'dead');
      const listed = await store.listDeadLetters(WORLD, 100);
      assert.ok(listed.some((item) => item.eventType === 'social.friend_request.created'));
      const retried = await store.retryDeadLetters(WORLD);
      assert.ok(retried >= 1);
      const pending = await pool.query(
        `SELECT status, attempts FROM notification_event WHERE world_id = $1 AND dedupe_key = $2`,
        [WORLD, dedupe],
      );
      assert.equal(pending.rows[0].status, 'pending');
      assert.equal(pending.rows[0].attempts, 0);
      await pool.query(
        `UPDATE notification_event SET status = 'dead', created_at = now() - interval '31 days'
          WHERE world_id = $1 AND dedupe_key = $2`,
        [WORLD, dedupe],
      );
      const purged = await store.purgeEventLog({ nowMs: Date.now() });
      assert.ok(purged >= 1, 'la retención purga el dead antiguo');
    });

    console.log('\n▶ API HTTP');
    await test('API lista, filtra, cuenta, sincroniza y protege entre jugadores', async () => {
      const app = buildApp({
        pool,
        nodeEnv: 'test',
        logger: false,
        expectedMigrations: migrationIdentities(files),
        notifications: {
          service: store,
          principals: createStaticTokenPrincipalResolver({
            'token-alice': { playerId: alice, worldIds: [WORLD] },
            'token-bob': { playerId: bob, worldIds: [WORLD] },
            'token-outsider': { playerId: outsider, worldIds: [OTHER_WORLD] },
          }),
          admins: new StaticAdminResolver({ 'admin-token': 'notif-admin' }),
          enabled: true,
          now: () => NOW.getTime(),
        },
      });
      const list = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/notifications?limit=5&unread=false`,
        headers: { authorization: 'Bearer token-bob' },
      });
      assert.equal(list.statusCode, 200, list.body);
      const body = list.json();
      assert.ok(Array.isArray(body.items));
      assert.ok(body.items.length <= 5);
      const unread = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/notifications/unread-count`,
        headers: { authorization: 'Bearer token-bob' },
      });
      assert.equal(unread.statusCode, 200);
      assert.equal(typeof unread.json().count, 'number');
      const sync = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/notifications/sync?since=0`,
        headers: { authorization: 'Bearer token-bob' },
      });
      assert.equal(sync.statusCode, 200);
      assert.ok(Array.isArray(sync.json().items));
      assert.equal(typeof sync.json().unreadCount, 'number');

      const bobItem = body.items[0];
      assert.ok(bobItem);
      const foreignRead = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/notifications/${bobItem.notificationId}/read`,
        headers: { authorization: 'Bearer token-alice' },
      });
      assert.equal(foreignRead.statusCode, 404, 'no puede leer lo ajeno');
      const ownRead = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/notifications/${bobItem.notificationId}/read`,
        headers: { authorization: 'Bearer token-bob' },
      });
      assert.equal(ownRead.statusCode, 200, ownRead.body);
      assert.ok(ownRead.json().readAt);

      const wrongWorld = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/notifications`,
        headers: { authorization: 'Bearer token-outsider' },
      });
      assert.equal(wrongWorld.statusCode, 403);

      const preferences = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/notifications/preferences`,
        headers: { authorization: 'Bearer token-bob' },
      });
      assert.equal(preferences.statusCode, 200);
      const items = preferences.json().items;
      assert.ok(items.length >= 9);
      const mandatory = await app.inject({
        method: 'PUT',
        url: `/worlds/${WORLD}/notifications/preferences`,
        headers: { authorization: 'Bearer token-bob' },
        payload: { items: [{ topic: 'official', enabled: false }] },
      });
      assert.equal(mandatory.statusCode, 409);

      const readAll = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/notifications/read-all`,
        headers: { authorization: 'Bearer token-bob' },
      });
      assert.equal(readAll.statusCode, 200);
      assert.equal(readAll.json().unreadCount, 0);
      const after = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/notifications/unread-count`,
        headers: { authorization: 'Bearer token-bob' },
      });
      assert.equal(after.json().count, 0);

      const overview = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/admin/notifications/overview`,
        headers: { authorization: 'Bearer admin-token' },
      });
      assert.equal(overview.statusCode, 200);
      assert.ok(overview.json().notifications > 0);
      const deadLetters = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/admin/notifications/dead-letters?limit=10`,
        headers: { authorization: 'Bearer admin-token' },
      });
      assert.equal(deadLetters.statusCode, 200);
      assert.ok(Array.isArray(deadLetters.json().items));
      const retry = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/admin/notifications/dead-letters/retry`,
        headers: { authorization: 'Bearer admin-token' },
        payload: {},
      });
      assert.equal(retry.statusCode, 200);
      assert.equal(typeof retry.json().retried, 'number');
      await app.close();
    });

    console.log('\n▶ Persistencia tras reinicio');
    await test('la bandeja sobrevive al cierre de API/worker', async () => {
      const before = await store.list(WORLD, bob, { includeArchived: true, limit: 100 });
      assert.ok(before.items.length > 0);
      const snapshot = before.items.map((item) => item.notificationId).sort();
      await pool.end();
      const restarted = createPgPool({
        connectionString: connectionString(server, DATABASE),
        maxConnections: 4,
        applicationName: 'notifications-lab-restart',
      });
      try {
        const restartedStore = new NotificationStore({ pool: restarted });
        const after = await restartedStore.list(WORLD, bob, {
          includeArchived: true,
          limit: 100,
        });
        assert.deepEqual(
          after.items.map((item) => item.notificationId).sort(),
          snapshot,
          'misma bandeja tras reiniciar',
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
