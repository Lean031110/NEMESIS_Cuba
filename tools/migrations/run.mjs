/**
 * Verifica las migraciones 0017, 0018 y 0019 sobre una base que ya contiene 0001–0016
 * y datos de chat, además de comprobar la reejecución/checksum del historial.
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
  const metabolism = files.filter((file) => file.version === '0021');
  const foodCatalog = files.filter((file) => file.version === '0022');
  const institutions = files.filter((file) => file.version === '0023');
  assert.equal(before.length, 16, 'deben existir 0001–0016');
  assert.equal(upgrade.length, 1, 'debe existir 0017');
  assert.equal(notifications.length, 1, 'debe existir 0018');
  assert.equal(retention.length, 1, 'debe existir 0019');
  assert.equal(npcAutonomy.length, 1, 'debe existir 0020');
  assert.equal(metabolism.length, 1, 'debe existir 0021');
  assert.equal(foodCatalog.length, 1, 'debe existir 0022');
  assert.equal(institutions.length, 1, 'debe existir 0023');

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

    await runMigrations(sqlClientFrom(client), files);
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

    const metabolismTables = await client.query(
      `SELECT to_regclass('public.game_food_effect') AS effect,
              to_regclass('public.game_food_consumption') AS consumption`,
    );
    assert.equal(metabolismTables.rows[0].effect, 'game_food_effect');
    assert.equal(metabolismTables.rows[0].consumption, 'game_food_consumption');

    const institutionTables = await client.query(
      `SELECT to_regclass('public.institution') AS institution,
              to_regclass('public.institution_membership') AS membership,
              to_regclass('public.institution_invitation') AS invitation`,
    );
    assert.equal(institutionTables.rows[0].institution, 'institution');
    assert.equal(institutionTables.rows[0].membership, 'institution_membership');
    assert.equal(institutionTables.rows[0].invitation, 'institution_invitation');
    const pendingIndex = await client.query(
      `SELECT indexname FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'institution_invitation'
          AND indexname = 'institution_invitation_pending_idx'`,
    );
    assert.equal(pendingIndex.rows.length, 1, 'existe el índice de una sola invitación pendiente');

    await runMigrations(sqlClientFrom(client), files);
    const history = await client.query(`SELECT version FROM schema_migrations ORDER BY version`);
    assert.equal(history.rows.length, files.length, 'el historial queda completo y sin duplicados');
    console.log(
      'RESULTADO: MIGRACIONES OK — 0016 → 0023, datos preservados y checksum reutilizado',
    );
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
