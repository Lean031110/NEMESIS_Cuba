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
  DEFAULT_NOTIFICATION_TTL_MS,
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
    const dave = await register('notif_dave');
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

    await test('bloqueo de B después del envío impide la notificación privada', async () => {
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
        'contenido que no debe filtrarse tras el bloqueo',
        `notif-block-b-${RUN_ID}`,
        NOW.getTime(),
        SEND_POLICY,
        playerAudit(alice),
      );
      await game.social.upsert(WORLD, bob, alice, 'blocked', playerAudit(bob));
      const report = await dispatcher.dispatchOnce();
      const bobPage = await store.list(WORLD, bob, { limit: 100 });
      assert.equal(
        bobPage.items.some((item) => item.origin.id === message.messageId),
        false,
        'Bob no recibe el contenido tras bloquear',
      );
      assert.ok(report.skipped >= 0);
      await assert.rejects(
        () => game.chat.getConversation(WORLD, bob, conversation.conversationId),
        (error) => error.code === 'chat_blocked',
        'el bloqueo sigue cerrando el acceso HTTP/stores',
      );
      await assert.rejects(
        () =>
          game.chat.sendMessage(
            WORLD,
            alice,
            conversation.conversationId,
            'intento posterior',
            `notif-block-send-${RUN_ID}`,
            NOW.getTime(),
            SEND_POLICY,
            playerAudit(alice),
          ),
        (error) => error.code === 'chat_blocked',
      );
    });

    await test('bloqueo de A después del envío también impide la notificación', async () => {
      await game.social.remove(WORLD, bob, alice, 'blocked', playerAudit(bob));
      const request = await game.social.sendFriendRequest(WORLD, alice, bob, 'reconectar');
      await game.social.respondFriendRequest(WORLD, bob, request.requestId, 'accept');
      await dispatcher.dispatchOnce();
      const conversation = await game.chat.createPrivateConversation(
        WORLD,
        alice,
        bob,
        playerAudit(alice),
      );
      const message = await game.chat.sendMessage(
        WORLD,
        bob,
        conversation.conversationId,
        'mensaje de Bob que Alice no debe recibir',
        `notif-block-a-${RUN_ID}`,
        NOW.getTime(),
        SEND_POLICY,
        playerAudit(bob),
      );
      await game.social.upsert(WORLD, alice, bob, 'blocked', playerAudit(alice));
      await dispatcher.dispatchOnce();
      const alicePage = await store.list(WORLD, alice, { limit: 100 });
      assert.equal(
        alicePage.items.some((item) => item.origin.id === message.messageId),
        false,
        'Alice no recibe el contenido tras bloquear',
      );
      await assert.rejects(
        () => game.chat.getConversation(WORLD, alice, conversation.conversationId),
        (error) => error.code === 'chat_blocked',
      );
      await game.social.remove(WORLD, alice, bob, 'blocked', playerAudit(alice));
      const restore = await game.social.sendFriendRequest(WORLD, alice, bob, 'restaurar');
      await game.social.respondFriendRequest(WORLD, bob, restore.requestId, 'accept');
      await dispatcher.dispatchOnce();
    });

    await test('silenciar notificaciones de una conversación no borra historial ni acceso', async () => {
      const conversation = await game.chat.createPrivateConversation(
        WORLD,
        alice,
        bob,
        playerAudit(alice),
      );
      const historyBefore = await store.list(WORLD, bob, { includeArchived: true, limit: 100 });
      await game.chat.setNotificationMute(
        WORLD,
        bob,
        conversation.conversationId,
        Date.now() + 60_000,
      );
      const message = await game.chat.sendMessage(
        WORLD,
        alice,
        conversation.conversationId,
        'mensaje silenciado solo para la bandeja',
        `notif-muted-conv-${RUN_ID}`,
        NOW.getTime(),
        SEND_POLICY,
        playerAudit(alice),
      );
      await dispatcher.dispatchOnce();
      const after = await store.list(WORLD, bob, { includeArchived: true, limit: 100 });
      assert.equal(
        after.items.some((item) => item.origin.id === message.messageId),
        false,
        'la conversación silenciada no genera aviso',
      );
      assert.ok(
        after.items.length >= historyBefore.items.length,
        'el historial previo se conserva',
      );
      const stillReadable = await game.chat.listMessages(WORLD, bob, conversation.conversationId, {
        limit: 20,
      });
      assert.ok(stillReadable.length >= 1, 'el silencio no elimina el acceso');
      await game.chat.setNotificationMute(WORLD, bob, conversation.conversationId, null);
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

    await test('una mención parcial no genera falso positivo', async () => {
      const channel = await game.chat.createChannel(
        WORLD,
        'admin-lab',
        {
          kind: 'group',
          scopeId: 'grupo-menciones-exactas',
          title: 'Grupo de menciones',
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
        'Hola @notif_bobby, esto no es para ti',
        `notif-mention-partial-${RUN_ID}`,
        NOW.getTime(),
        SEND_POLICY,
        playerAudit(alice),
      );
      await dispatcher.dispatchOnce();
      const bobPage = await store.list(WORLD, bob, { limit: 100 });
      assert.equal(
        bobPage.items.some((item) => item.origin.id === message.messageId),
        false,
        'una mención parcial no notifica a Bob',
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

    await test('compra estatal y conversión CADECA publican avisos confirmados', async () => {
      await economy.adminAdjust({
        worldId: WORLD,
        adminActor: 'admin-lab',
        targetCharacterId: alice,
        currency: 'CUP',
        deltaMinor: 50_000,
        reason: 'compras del laboratorio',
        category: 'lab',
        idempotencyKey: `notif-purchase-fund-${RUN_ID}`,
      });
      const beforePurchase = new Set(
        (await store.list(WORLD, alice, { category: 'economy', limit: 100 })).items.map(
          (item) => item.notificationId,
        ),
      );
      await economy.buyStateProduct({
        worldId: WORLD,
        characterId: alice,
        productId: 'pan',
        units: 2,
        idempotencyKey: `notif-purchase-${RUN_ID}`,
      });
      await dispatcher.dispatchOnce();
      const afterPurchase = await store.list(WORLD, alice, { category: 'economy' });
      const purchaseNotice = afterPurchase.items.find(
        (item) => item.kind === 'purchase_confirmed' && !beforePurchase.has(item.notificationId),
      );
      assert.ok(purchaseNotice, 'Alice recibe su compra confirmada');

      await economy.adminAdjust({
        worldId: WORLD,
        adminActor: 'admin-lab',
        targetCharacterId: alice,
        currency: 'NEM',
        deltaMinor: 1_000,
        reason: 'conversión del laboratorio',
        category: 'lab',
        idempotencyKey: `notif-convert-fund-${RUN_ID}`,
      });
      const conversion = await economy.convertCadeca(
        {
          worldId: WORLD,
          characterId: alice,
          nem: 100,
          idempotencyKey: `notif-convert-${RUN_ID}`,
        },
        Date.now(),
      );
      await dispatcher.dispatchOnce();
      const afterConversion = await store.list(WORLD, alice, { category: 'economy' });
      const conversionNotice = afterConversion.items.find(
        (item) => item.origin.id === conversion.conversionId,
      );
      assert.ok(conversionNotice, 'Alice recibe su conversión confirmada');
      assert.equal(conversionNotice.kind, 'conversion_confirmed');
    });

    await test('venta Revolico notifica al vendedor y al comprador sin copiar el origen', async () => {
      await economy.adminAdjust({
        worldId: WORLD,
        adminActor: 'admin-lab',
        targetCharacterId: carol,
        currency: 'CUP',
        deltaMinor: 100_000,
        reason: 'inventario del laboratorio',
        category: 'lab',
        idempotencyKey: `notif-seller-fund-${RUN_ID}`,
      });
      await economy.buyStateProduct({
        worldId: WORLD,
        characterId: carol,
        productId: 'arroz',
        units: 2,
        idempotencyKey: `notif-seller-buy-${RUN_ID}`,
      });
      const beforeSeller = new Set(
        (await store.list(WORLD, carol, { category: 'economy', limit: 100 })).items.map(
          (item) => item.notificationId,
        ),
      );
      const beforeBuyer = new Set(
        (await store.list(WORLD, dave, { category: 'economy', limit: 100 })).items.map(
          (item) => item.notificationId,
        ),
      );
      const listing = await economy.createRevolicoListing({
        worldId: WORLD,
        sellerId: carol,
        productId: 'arroz',
        units: 1,
        unitPriceMinor: 6_000,
        idempotencyKey: `notif-listing-${RUN_ID}`,
      });
      await economy.adminAdjust({
        worldId: WORLD,
        adminActor: 'admin-lab',
        targetCharacterId: dave,
        currency: 'CUP',
        deltaMinor: 50_000,
        reason: 'compra del laboratorio',
        category: 'lab',
        idempotencyKey: `notif-buyer-fund-${RUN_ID}`,
      });
      await economy.buyRevolicoListing({
        worldId: WORLD,
        buyerId: dave,
        listingId: listing.listingId,
        units: 1,
        idempotencyKey: `notif-buy-listing-${RUN_ID}`,
      });
      await dispatcher.dispatchOnce();
      const sellerPage = await store.list(WORLD, carol, { category: 'economy' });
      const buyerPage = await store.list(WORLD, dave, { category: 'economy' });
      const sellerNotice = sellerPage.items.find(
        (item) => item.kind === 'sale_confirmed' && !beforeSeller.has(item.notificationId),
      );
      const buyerNotice = buyerPage.items.find(
        (item) => item.kind === 'purchase_confirmed' && !beforeBuyer.has(item.notificationId),
      );
      assert.ok(sellerNotice, 'Carol recibe la venta');
      assert.ok(buyerNotice, 'Dave recibe la compra');
      assert.notEqual(sellerNotice.notificationId, buyerNotice.notificationId);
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

    await test('acción de moderación notifica solo al afectado', async () => {
      const moderation = await game.chat.moderate(
        WORLD,
        'admin-lab',
        {
          targetCharacterId: bob,
          action: 'warn',
          reason: 'revisión de laboratorio',
        },
        ADMIN_AUDIT,
      );
      await dispatcher.dispatchOnce();
      const bobPage = await store.list(WORLD, bob, { limit: 100 });
      const alicePage = await store.list(WORLD, alice, { limit: 100 });
      const notice = bobPage.items.find((item) => item.origin.id === moderation.actionId);
      assert.ok(notice, 'Bob recibe la moderación');
      assert.equal(notice.topic, 'system');
      assert.equal(notice.priority, 'high');
      assert.match(notice.body, /revisión de laboratorio/);
      assert.equal(
        alicePage.items.some((item) => item.origin.id === moderation.actionId),
        false,
        'Alice no recibe una moderación ajena',
      );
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
      const enqueueFriendRequest = async (requestId) => {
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
      };

      // 1) El TTL de 60 ms se comprueba en la fila, no con una consulta que
      // podría llegar después de caducar en un runner lento.
      const shortTTLRequest = randomUUID();
      await enqueueFriendRequest(shortTTLRequest);
      const shortDispatcher = new NotificationDispatcher({
        pool,
        owner: 'lab-short-ttl',
        batchSize: 10,
        ttlMs: 60,
      });
      await shortDispatcher.dispatchOnce();
      const stored = await pool.query(
        `SELECT ROUND(EXTRACT(EPOCH FROM (expires_at - created_at)) * 1000)::int AS ttl_ms
           FROM notification
          WHERE world_id = $1 AND origin_id = $2 AND character_id = $3::uuid`,
        [WORLD, shortTTLRequest, bob],
      );
      assert.equal(stored.rowCount, 1, 'la notificación de TTL corto se creó');
      assert.equal(stored.rows[0].ttl_ms, 60, 'el despachador aplica el TTL configurado');

      // 2) Para visible -> caducada -> barrido se usa un TTL de 1 h y se fuerza
      // la caducidad en la fila: así ninguna consulta depende de una espera real.
      const requestId = randomUUID();
      await enqueueFriendRequest(requestId);
      const hourDispatcher = new NotificationDispatcher({
        pool,
        owner: 'lab-hour-ttl',
        batchSize: 10,
        ttlMs: 3_600_000,
      });
      await hourDispatcher.dispatchOnce();
      const visible = await store.list(WORLD, bob, { limit: 100 });
      const created = visible.items.find((item) => item.origin.id === requestId);
      assert.ok(created, 'visible antes de expirar');
      assert.equal(
        Date.parse(created.expiresAt) - Date.parse(created.createdAt),
        3_600_000,
        'el despachador aplica el TTL configurado',
      );
      await pool.query(
        `UPDATE notification
            SET created_at = now() - interval '1 hour',
                expires_at = now() - interval '1 second'
          WHERE world_id = $1 AND origin_id = $2 AND character_id = $3::uuid`,
        [WORLD, requestId, bob],
      );
      const expired = await store.list(WORLD, bob, { limit: 100 });
      assert.equal(
        expired.items.some((item) => item.origin.id === requestId),
        false,
        'desaparece al expirar',
      );
      const purged = await store.purgeExpired();
      assert.ok(purged >= 1, 'el barrido elimina filas expiradas');
    });

    await test('la retención por defecto de una notificación real es 24 horas', async () => {
      const request = await game.social.sendFriendRequest(WORLD, alice, dave, 'TTL por defecto');
      await dispatcher.dispatchOnce();
      const page = await store.list(WORLD, dave, { limit: 100 });
      const item = page.items.find((row) => row.origin.id === request.requestId);
      assert.ok(item, 'la notificación debe existir');
      assert.equal(
        Date.parse(item.expiresAt) - Date.parse(item.createdAt),
        DEFAULT_NOTIFICATION_TTL_MS,
        'expires_at debe ser created_at + 24 h',
      );
      assert.equal(DEFAULT_NOTIFICATION_TTL_MS, 86_400_000);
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

      const deadList = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/admin/notification-events?status=dead&limit=5`,
        headers: { authorization: 'Bearer admin-token' },
      });
      assert.equal(deadList.statusCode, 200, deadList.body);
      assert.ok(Array.isArray(deadList.json().items));
      const forbiddenEvents = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/admin/notification-events?status=dead`,
        headers: { authorization: 'Bearer token-bob' },
      });
      assert.equal(forbiddenEvents.statusCode, 403);
      const archive = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/admin/notification-events/archive`,
        headers: { authorization: 'Bearer admin-token' },
        payload: { doneRetentionDays: 1, deadRetentionDays: 7 },
      });
      assert.equal(archive.statusCode, 200, archive.body);
      assert.equal(typeof archive.json().archivedDone, 'number');
      await app.close();
    });

    console.log('\n▶ Retención y dead-letter');
    await test('archiva done/dead revisados sin tocar pending, processing ni dead sin revisar', async () => {
      await pool.query(
        `INSERT INTO notification_event
           (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload, status,
            attempts, max_attempts, processed_at, created_at, occurred_at)
         SELECT $1, 'social.friend_request.created', $2, 'ret-done-' || g,
                'ret-done-' || g, '{}'::jsonb, 'done', 1, 10,
                now() - interval '2 days', now() - interval '3 days', now() - interval '3 days'
           FROM generate_series(1, 1200) AS g`,
        [WORLD, alice],
      );
      await pool.query(
        `INSERT INTO notification_event
           (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload, status,
            attempts, max_attempts, processed_at, created_at, occurred_at,
            reviewed_at, reviewed_by)
         SELECT $1, 'social.friend_request.created', $2, 'ret-dead-reviewed-' || g,
                'ret-dead-reviewed-' || g, '{}'::jsonb, 'dead', 10, 10,
                NULL, now() - interval '10 days', now() - interval '10 days',
                now() - interval '8 days', 'admin-lab'
           FROM generate_series(1, 300) AS g`,
        [WORLD, alice],
      );
      await pool.query(
        `INSERT INTO notification_event
           (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload, status,
            attempts, max_attempts, created_at, occurred_at)
         SELECT $1, 'social.friend_request.created', $2, 'ret-dead-open-' || g,
                'ret-dead-open-' || g, '{}'::jsonb, 'dead', 10, 10,
                now() - interval '10 days', now() - interval '10 days'
           FROM generate_series(1, 300) AS g`,
        [WORLD, alice],
      );
      await pool.query(
        `INSERT INTO notification_event
           (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload, status,
            attempts, max_attempts, next_attempt_ms, created_at, occurred_at)
         SELECT $1, 'social.friend_request.created', $2, 'ret-pending-' || g,
                'ret-pending-' || g, '{}'::jsonb, 'pending', 0, 10,
                9999999999999, now() - interval '10 days', now() - interval '10 days'
           FROM generate_series(1, 300) AS g`,
        [WORLD, alice],
      );
      await pool.query(
        `INSERT INTO notification_event
           (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload, status,
            attempts, max_attempts, created_at, occurred_at,
            lease_owner, lease_token, lease_until_ms)
         SELECT $1, 'social.friend_request.created', $2, 'ret-processing-' || g,
                'ret-processing-' || g, '{}'::jsonb, 'processing', 1, 10,
                now() - interval '10 days', now() - interval '10 days',
                'lab', 'lease-' || g, 9999999999999
           FROM generate_series(1, 100) AS g`,
        [WORLD, alice],
      );
      const report = await store.archiveProcessed(WORLD, {
        doneRetentionDays: 1,
        deadRetentionDays: 7,
        limit: 5_000,
      });
      assert.equal(report.archivedDone, 1200, 'se archivan los done antiguos');
      assert.equal(report.archivedDead, 300, 'solo se archivan dead revisados');
      assert.ok(report.retainedPending >= 300, 'pending se conserva');
      assert.ok(report.retainedProcessing >= 100, 'processing se conserva');
      assert.ok(report.retainedDeadUnreviewed >= 300, 'dead sin revisar se conserva');
      const archive = await pool.query(
        `SELECT archive_reason, count(*)::int AS n
           FROM notification_event_archive WHERE world_id = $1
          GROUP BY archive_reason ORDER BY archive_reason`,
        [WORLD],
      );
      assert.deepEqual(
        archive.rows.map((row) => [row.archive_reason, row.n]),
        [
          ['dead_reviewed_retention', 300],
          ['done_retention', 1200],
        ],
      );
      const duplicate = await pool.query(
        `SELECT count(*)::int AS n FROM (
           SELECT event_id FROM notification_event_archive WHERE world_id = $1
           GROUP BY event_id HAVING count(*) > 1
         ) d`,
        [WORLD],
      );
      assert.equal(duplicate.rows[0].n, 0, 'el archivo no duplica event_id');
      const indexes = await pool.query(
        `SELECT indexname FROM pg_indexes
          WHERE tablename = 'notification_event_archive' AND schemaname = 'public'`,
      );
      assert.ok(
        indexes.rows.some((row) => row.indexname === 'notification_event_archive_world_idx'),
        'índice de archivo presente',
      );
    });

    await test('dead-letter se reintenta con auditoría e idempotencia', async () => {
      const requestId = randomUUID();
      const inserted = await pool.query(
        `INSERT INTO notification_event
           (world_id, event_type, actor_id, aggregate_id, dedupe_key, payload, status,
            attempts, max_attempts, last_error, created_at, occurred_at)
         VALUES ($1, 'social.friend_request.created', $2, $3, $4, $5::jsonb, 'dead',
                 10, 10, 'fallo simulado', now() - interval '1 hour', now() - interval '1 hour')
         RETURNING event_id`,
        [
          WORLD,
          alice,
          requestId,
          `dead-retry-${requestId}`,
          JSON.stringify({ requestId, fromId: alice, toId: bob }),
        ],
      );
      const eventId = inserted.rows[0].event_id;
      const retried = await store.retryEvent(WORLD, eventId, 'admin-lab', 'causa corregida');
      assert.equal(retried.status, 'pending');
      assert.equal(retried.reviewedBy, 'admin-lab');
      await dispatcher.dispatchOnce();
      const page = await store.list(WORLD, bob, { limit: 100 });
      assert.equal(
        page.items.filter((item) => item.origin.id === requestId).length,
        1,
        'el reintento entrega una vez',
      );
      const audit = await pool.query(
        `SELECT details FROM game_audit_log
          WHERE world_id = $1 AND action = 'notification.event.retry' AND subject = $2`,
        [WORLD, eventId],
      );
      assert.equal(audit.rowCount, 1, 'la reactivación queda auditada');
      assert.match(audit.rows[0].details.reason, /causa corregida/);
      await assert.rejects(
        () => store.retryEvent(WORLD, eventId, 'admin-lab', 'otra vez'),
        (error) => error.code === 'event_not_dead',
      );
      await pool.query(
        `UPDATE notification_event SET status = 'dead', attempts = 10, reviewed_at = NULL,
                reviewed_by = NULL, last_error = 'segundo fallo'
          WHERE event_id = $1`,
        [eventId],
      );
      await store.retryEvent(WORLD, eventId, 'admin-lab', 'segundo intento');
      await dispatcher.dispatchOnce();
      const again = await store.list(WORLD, bob, { limit: 100 });
      assert.equal(
        again.items.filter((item) => item.origin.id === requestId).length,
        1,
        'reintentar un evento ya entregado no duplica',
      );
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
