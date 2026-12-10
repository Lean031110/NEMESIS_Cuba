/**
 * Verifica las migraciones 0017 a 0026 sobre una base que ya contiene 0001–0016
 * y datos de chat, además de comprobar la actualización desde 0021 con datos
 * NPC existentes y la reejecución/checksum del historial.
 * PostgreSQL real; sin mocks.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';

const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const worldId = 'migration-lab';

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

async function main() {
  const files = loadMigrations(path.join(REPO_ROOT, 'db', 'migrations'));
  const before = files.filter((file) => file.version < '0017');
  const upgrade = files.filter((file) => file.version === '0017');
  const notifications = files.filter((file) => file.version === '0018');
  const retention = files.filter((file) => file.version === '0019');
  const npcAutonomy = files.filter((file) => file.version === '0020');
  const leaseFencing = files.filter((file) => file.version === '0021');
  const npcEconomy = files.filter((file) => file.version === '0022');
  const metabolism = files.filter((file) => file.version === '0023');
  const foodCatalog = files.filter((file) => file.version === '0024');
  const institutions = files.filter((file) => file.version === '0025');
  const missionWindows = files.filter((file) => file.version === '0026');
  assert.equal(before.length, 16, 'deben existir 0001–0016');
  assert.equal(upgrade.length, 1, 'debe existir 0017');
  assert.equal(notifications.length, 1, 'debe existir 0018');
  assert.equal(retention.length, 1, 'debe existir 0019');
  assert.equal(npcAutonomy.length, 1, 'debe existir 0020');
  assert.equal(leaseFencing.length, 1, 'debe existir 0021');
  assert.equal(npcEconomy.length, 1, 'debe existir 0022');
  assert.equal(metabolism.length, 1, 'debe existir 0023');
  assert.equal(foodCatalog.length, 1, 'debe existir 0024');
  assert.equal(institutions.length, 1, 'debe existir 0025');
  assert.equal(missionWindows.length, 1, 'debe existir 0026');

  const server = await startPostgres({ database: `migration_${RUN_ID}` });
  const pool = createPgPool({
    connectionString: connectionString(server, `migration_${RUN_ID}`),
    maxConnections: 4,
    applicationName: 'migration-lab',
  });
  const client = await pool.connect();
  try {
    await runMigrations(sqlClientFrom(client), before);
    const rows = await client.query(
      `WITH a AS (
         INSERT INTO account (account_id, username, username_normalized, email,
                              email_normalized, password_hash)
         VALUES (gen_random_uuid(), 'migration_player', 'migration_player',
                 'migration@example.invalid', 'migration@example.invalid',
                 repeat('x', 32))
         RETURNING account_id
       ), c AS (
         INSERT INTO character (character_id, account_id, name, world_id)
         SELECT gen_random_uuid(), account_id, 'Migración', $1 FROM a
         RETURNING character_id
       ), conv AS (
         INSERT INTO chat_conversation
           (conversation_id, world_id, kind, scope_id, title, status, created_by)
         SELECT gen_random_uuid(), $1, 'private', 'migration-pair', NULL, 'active', character_id
           FROM c
         RETURNING conversation_id
       )
       INSERT INTO chat_message
         (message_id, conversation_id, world_id, sender_id, seq, body, idempotency_key)
       SELECT gen_random_uuid(), conversation_id, $1, (SELECT character_id FROM c), 1,
              'mensaje previo a 0017', 'migration-before-0017'
         FROM conv
       RETURNING message_id, conversation_id`,
      [worldId],
    );
    const conversationId = rows.rows[0].conversation_id;
    await client.query(
      `INSERT INTO chat_conversation_member
         (conversation_id, world_id, character_id, role, last_read_seq)
       SELECT $1::uuid, $2, character_id, 'member', 0 FROM character
        WHERE world_id = $2 LIMIT 1`,
      [conversationId, worldId],
    );

    await runMigrations(
      sqlClientFrom(client),
      files.filter((file) => file.version < '0022'),
    );
    const previous = await client.query(
      `SELECT sender_kind, admin_id FROM chat_message WHERE conversation_id = $1`,
      [conversationId],
    );
    assert.equal(previous.rows[0].sender_kind, 'player');
    assert.equal(previous.rows[0].admin_id, null);

    const admin = await client.query(
      `INSERT INTO chat_message
         (message_id, conversation_id, world_id, sender_id, sender_kind, admin_id,
          seq, body, idempotency_key)
       VALUES (gen_random_uuid(), $1::uuid, $2, NULL, 'admin', 'migration-admin',
               2, 'aviso posterior a 0017', 'migration-admin-0017')
       RETURNING sender_kind, sender_id, admin_id`,
      [conversationId, worldId],
    );
    assert.equal(admin.rows[0].sender_kind, 'admin');
    assert.equal(admin.rows[0].sender_id, null);
    assert.equal(admin.rows[0].admin_id, 'migration-admin');
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO chat_message
             (message_id, conversation_id, world_id, sender_id, sender_kind, admin_id,
              seq, body, idempotency_key)
           VALUES (gen_random_uuid(), $1::uuid, $2, NULL, 'admin', NULL,
                   3, 'inválido', 'migration-invalid-0017')`,
          [conversationId, worldId],
        ),
      /chat_message_admin_shape_check/,
    );

    const notificationTables = await client.query(
      `SELECT to_regclass('public.notification') AS notification,
              to_regclass('public.notification_event') AS event,
              to_regclass('public.notification_preference') AS preference,
              to_regclass('public.notification_event_archive') AS archive`,
    );
    assert.equal(notificationTables.rows[0].notification, 'notification');
    assert.equal(notificationTables.rows[0].event, 'notification_event');
    assert.equal(notificationTables.rows[0].preference, 'notification_preference');
    assert.equal(notificationTables.rows[0].archive, 'notification_event_archive');
    const columns = await client.query(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'public'
          AND ((table_name = 'notification_event' AND column_name IN ('reviewed_at', 'reviewed_by'))
            OR (table_name = 'chat_conversation_member' AND column_name = 'notify_muted_until'))`,
    );
    assert.equal(columns.rows.length, 3, 'columnas aditivas de 0019 presentes');
    const notification = await client.query(
      `INSERT INTO notification
         (world_id, character_id, category, topic, kind, title, body, origin_type,
          origin_id, dedupe_key, expires_at)
       SELECT $1, character_id, 'chat', 'chat_private', 'migration_check',
              'Migración 0018', 'fila de prueba', 'chat_message', 'migration-message',
              'migration-0018', now() + interval '24 hours'
         FROM character WHERE world_id = $1 LIMIT 1
       RETURNING notification_id`,
      [worldId],
    );
    assert.ok(notification.rows[0].notification_id);
    const archived = await client.query(
      `INSERT INTO notification_event_archive
         (event_id, world_id, event_type, dedupe_key, occurred_at, status, attempts,
          archive_reason)
       VALUES (gen_random_uuid(), $1, 'social.friend_request.created', 'migration-archive',
               now(), 'done', 1, 'done_retention')
       RETURNING archive_id`,
      [worldId],
    );
    assert.ok(archived.rows[0].archive_id);

    const npcTables = await client.query(
      `SELECT to_regclass('public.npc_routine') AS routine,
              to_regclass('public.npc_provision') AS provision,
              to_regclass('public.npc_simulation_run') AS run`,
    );
    assert.equal(npcTables.rows[0].routine, 'npc_routine');
    assert.equal(npcTables.rows[0].provision, 'npc_provision');
    assert.equal(npcTables.rows[0].run, 'npc_simulation_run');
    const npcColumns = await client.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'npc_agent'
          AND column_name IN ('position_x', 'activity_kind', 'routine_id', 'simulation_level')`,
    );
    assert.equal(npcColumns.rows.length, 4, 'columnas aditivas de 0020 presentes');
    const fencingColumn = await client.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'npc_simulation_run'
          AND column_name = 'lease_token'`,
    );
    assert.equal(fencingColumn.rows.length, 1, 'columna de fencing de 0021 presente');

    await client.query(
      `INSERT INTO npc_agent
         (world_id, npc_id, display_name, location_id, state, activity_started_ms)
       VALUES ($1, 'migration-npc', 'NPC previo a 0022', 'casa-de-barrio',
               '{"needs":[]}'::jsonb, $2)`,
      [worldId, 1_700_000_000_000],
    );
    await client.query(
      `INSERT INTO npc_provision (world_id, npc_id, product_id, units)
       VALUES ($1, 'migration-npc', 'pan', 4)`,
      [worldId],
    );
    await client.query(
      `INSERT INTO npc_agent
         (world_id, npc_id, display_name, location_id, state, activity_started_ms)
       VALUES ($1, 'migration-npc-zero', 'NPC sin inicio', 'casa-de-barrio',
               '{"needs":[]}'::jsonb, 0)`,
      [worldId],
    );

    await runMigrations(sqlClientFrom(client), files);
    const npcUpgrade = await client.query(
      `SELECT a.display_name, a.needs_updated_at_ms,
              p.unit_price_minor,
              to_regclass('public.institution') AS institution,
              to_regclass('public.institution_member') AS membership,
              to_regclass('public.npc_economy_profile') AS profile,
              to_regclass('public.npc_purchase') AS purchase
         FROM npc_agent a
         JOIN npc_provision p
           ON p.world_id = a.world_id AND p.npc_id = a.npc_id AND p.product_id = 'pan'
        WHERE a.world_id = $1 AND a.npc_id = 'migration-npc'`,
      [worldId],
    );
    assert.equal(npcUpgrade.rows[0].display_name, 'NPC previo a 0022', 'datos NPC preservados');
    assert.equal(Number(npcUpgrade.rows[0].needs_updated_at_ms), 1_700_000_000_000);
    assert.equal(Number(npcUpgrade.rows[0].unit_price_minor), 1_200);
    const zeroStart = await client.query(
      `SELECT needs_updated_at_ms FROM npc_agent
        WHERE world_id = $1 AND npc_id = 'migration-npc-zero'`,
      [worldId],
    );
    assert.ok(
      Number(zeroStart.rows[0].needs_updated_at_ms) > 1_000_000_000_000,
      'un NPC sin actividad no decae desde epoch',
    );
    assert.equal(npcUpgrade.rows[0].institution, 'institution');
    assert.equal(npcUpgrade.rows[0].membership, 'institution_member');
    assert.equal(npcUpgrade.rows[0].profile, 'npc_economy_profile');
    assert.equal(npcUpgrade.rows[0].purchase, 'npc_purchase');
    const ownerKinds = await client.query(
      `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
        WHERE conrelid = 'economy_account'::regclass AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%owner_kind%'`,
    );
    assert.ok(
      ownerKinds.rows.some((row) => row.definition.includes("'npc'")),
      'economy_account acepta owner_kind npc',
    );
    await client.query(
      `INSERT INTO institution
         (world_id, institution_id, place_id, name, kind, description)
       VALUES ($1, 'migration-bodega', 'bodega-la-esquina', 'Bodega migración',
               'bodega', 'prueba')`,
      [worldId],
    );
    await client.query(
      `INSERT INTO institution_member (world_id, institution_id, npc_id, role)
       VALUES ($1, 'migration-bodega', 'migration-npc', 'dependiente')`,
      [worldId],
    );

    const metabolismTables = await client.query(
      `SELECT to_regclass('public.game_food_effect') AS effect,
              to_regclass('public.game_food_consumption') AS consumption`,
    );
    assert.equal(metabolismTables.rows[0].effect, 'game_food_effect');
    assert.equal(metabolismTables.rows[0].consumption, 'game_food_consumption');

    const playerInstitutionTables = await client.query(
      `SELECT to_regclass('public.player_institution') AS institution,
              to_regclass('public.player_institution_membership') AS membership,
              to_regclass('public.player_institution_invitation') AS invitation`,
    );
    assert.equal(playerInstitutionTables.rows[0].institution, 'player_institution');
    assert.equal(playerInstitutionTables.rows[0].membership, 'player_institution_membership');
    assert.equal(playerInstitutionTables.rows[0].invitation, 'player_institution_invitation');
    const pendingIndex = await client.query(
      `SELECT indexname FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'player_institution_invitation'
          AND indexname = 'player_institution_invitation_pending_idx'`,
    );
    assert.equal(
      pendingIndex.rows.length,
      1,
      'existe el índice de una sola invitación pendiente de jugador',
    );
    const playerFks = await client.query(
      `SELECT conname FROM pg_constraint
        WHERE conrelid IN ('player_institution'::regclass,
                           'player_institution_membership'::regclass,
                           'player_institution_invitation'::regclass)
          AND contype = 'f'
        ORDER BY conname`,
    );
    assert.ok(playerFks.rows.length >= 5, 'las tablas de jugador conservan sus claves foráneas');
    const npcInstitutionRows = await client.query(
      `SELECT count(*)::int AS total FROM institution WHERE world_id = $1`,
      [worldId],
    );
    assert.equal(npcInstitutionRows.rows[0].total, 1, 'la institución NPC sobrevive a 0023–0026');

    const missionWindowColumns = await client.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'game_mission'
          AND column_name IN ('starts_at_ms', 'expires_at_ms')`,
    );
    assert.equal(missionWindowColumns.rows.length, 2, 'columnas de ventana de 0026 presentes');
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO game_mission
             (world_id, mission_id, title, condition, starts_at_ms, expires_at_ms)
           VALUES ($1, 'ventana-invalida', 'Ventana inválida', '{"type":"movement_count","min":1}'::jsonb, 200, 200)`,
          [worldId],
        ),
      /game_mission_window_order_check/,
    );

    const history = await client.query(`SELECT version FROM schema_migrations ORDER BY version`);
    assert.equal(history.rows.length, files.length, 'el historial queda completo y sin duplicados');
    console.log('RESULTADO: MIGRACIONES OK — 0016 → 0026, NPC, economía y jugador preservados');
  } finally {
    client.release();
    await pool.end();
    await server.stop();
  }
}

main().catch((error) => {
  console.error(`RESULTADO: MIGRACIONES FALLÓ — ${error.stack ?? error.message}`);
  process.exitCode = 1;
});
