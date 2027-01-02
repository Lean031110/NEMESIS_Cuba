/**
 * Verifica las migraciones 0017 a 0032 sobre una base que ya contiene 0001–0016
 * y datos de chat, además de comprobar la actualización desde 0021 con datos
 * NPC existentes, la llegada de 0025/0026/0030/0032 sobre ese historial y la
 * reejecución/checksum del historial.
 * PostgreSQL real; sin mocks.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  LEGACY_MIGRATIONS_TABLE,
  LEGACY_PORTAL_RECONCILIATION,
  checksumOf,
  createPgPool,
  loadMigrations,
  reconcileLegacyPortalHistory,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { ORIGIN_TERRITORY_IDS } from '../../packages/domain/dist/index.js';

/**
 * El cierre de bases desechables usa `DROP DATABASE ... WITH FORCE`, que puede
 * terminar una conexión residual del pool. Ese cierre deliberado no debe
 * tumbar el proceso del laboratorio; cualquier otro error del pool sí se
 * propaga.
 */
function createLabPool(config) {
  const pool = createPgPool(config);
  pool.on('error', (error) => {
    if (error.code !== '57P01') {
      console.error(`pool error: ${error.message}`);
      process.exitCode = 1;
    }
  });
  return pool;
}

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
  const originTerritory = files.filter((file) => file.version === '0023');
  const originReference = files.filter((file) => file.version === '0024');
  const publicPortal = files.filter((file) => file.version === '0025');
  const adminPresenceEditorial = files.filter((file) => file.version === '0026');
  const metabolismFood = files.filter((file) => file.version === '0027');
  const foodCatalogBase = files.filter((file) => file.version === '0028');
  const playerInstitutions = files.filter((file) => file.version === '0029');
  const economyWorld = files.filter((file) => file.version === '0030');
  const playerDestinationRoute = files.filter((file) => file.version === '0031');
  const continuousWorldClock = files.filter((file) => file.version === '0032');
  assert.equal(before.length, 16, 'deben existir 0001–0016');
  assert.equal(upgrade.length, 1, 'debe existir 0017');
  assert.equal(notifications.length, 1, 'debe existir 0018');
  assert.equal(retention.length, 1, 'debe existir 0019');
  assert.equal(npcAutonomy.length, 1, 'debe existir 0020');
  assert.equal(leaseFencing.length, 1, 'debe existir 0021');
  assert.equal(npcEconomy.length, 1, 'debe existir 0022');
  assert.equal(originTerritory.length, 1, 'debe existir 0023');
  assert.equal(originReference.length, 1, 'debe existir 0024');
  assert.equal(publicPortal.length, 1, 'debe existir 0025');
  assert.equal(adminPresenceEditorial.length, 1, 'debe existir 0026');
  assert.equal(metabolismFood.length, 1, 'debe existir 0027');
  assert.equal(foodCatalogBase.length, 1, 'debe existir 0028');
  assert.equal(playerInstitutions.length, 1, 'debe existir 0029');
  assert.equal(economyWorld.length, 1, 'debe existir 0030');
  assert.equal(playerDestinationRoute.length, 1, 'debe existir 0031');
  assert.equal(continuousWorldClock.length, 1, 'debe existir 0032');
  assert.equal(
    files.filter((file) => file.version === '0018').length,
    1,
    '0018 no se reutiliza para dos archivos',
  );

  const database = `migration_${RUN_ID}`;
  const externalUrl = process.env['NEMESIS_TEST_PG_URL'];
  let pool;
  let cleanup;

  if (externalUrl !== undefined && externalUrl.trim() !== '') {
    const admin = createLabPool({
      connectionString: externalUrl,
      maxConnections: 1,
      applicationName: 'migration-admin',
    });
    await admin.query(`CREATE DATABASE "${database}"`);
    const target = new URL(externalUrl);
    target.pathname = `/${database}`;
    pool = createLabPool({
      connectionString: target.toString(),
      maxConnections: 4,
      applicationName: 'migration-lab',
    });
    cleanup = async () => {
      await pool.end();
      await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
      await admin.end();
    };
  } else {
    const server = await startPostgres({ database });
    pool = createLabPool({
      connectionString: connectionString(server, database),
      maxConnections: 4,
      applicationName: 'migration-lab',
    });
    cleanup = async () => {
      await pool.end();
      await server.stop();
    };
  }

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

    // 0022, 0023 y 0024 se aplican al final, en orden, para probar la
    // actualización sobre datos existentes sin saltarse el orden del historial.
    const deferred = new Set([
      '0022',
      '0023',
      '0024',
      '0025',
      '0026',
      '0027',
      '0028',
      '0029',
      '0030',
      '0031',
      '0032',
      '0033',
      '0034',
      '0035',
      '0036',
      '0037',
      '0038',
      '0039',
      '0040',
    ]);
    await runMigrations(
      sqlClientFrom(client),
      files.filter((file) => !deferred.has(file.version)),
    );
    const previous = await client.query(
      `SELECT sender_kind, admin_id FROM chat_message WHERE conversation_id = $1`,
      [conversationId],
    );
    assert.equal(previous.rows[0].sender_kind, 'player');
    assert.equal(previous.rows[0].admin_id, null);

    const preserved = await client.query(
      `SELECT
         (SELECT count(*)::int FROM account) AS accounts,
         (SELECT count(*)::int FROM character) AS characters,
         (SELECT count(*)::int FROM chat_message WHERE conversation_id = $1) AS messages`,
      [conversationId],
    );
    assert.equal(preserved.rows[0].accounts, 1, 'la cuenta previa debe sobrevivir');
    assert.equal(preserved.rows[0].characters, 1, 'el personaje previo debe sobrevivir');
    assert.equal(preserved.rows[0].messages, 1, 'el mensaje previo debe sobrevivir');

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

    const dialogueTables = await client.query(
      `SELECT to_regclass('public.npc_dialogue_session') AS session,
              to_regclass('public.npc_dialogue_turn') AS turn`,
    );
    assert.equal(dialogueTables.rows[0].session, 'npc_dialogue_session');
    assert.equal(dialogueTables.rows[0].turn, 'npc_dialogue_turn');
    const dialogueColumns = await client.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'npc_dialogue_session'
          AND column_name IN ('memory', 'content_version', 'turn_index')`,
    );
    assert.equal(dialogueColumns.rows.length, 3, 'columnas de diálogo presentes');

    const worldTables = await client.query(
      `SELECT to_regclass('public.npc_social_bond') AS bond,
              to_regclass('public.npc_social_encounter') AS encounter,
              to_regclass('public.world_narrative_state') AS narrative,
              to_regclass('public.world_storylet_log') AS log,
              to_regclass('public.world_safety_heartbeat') AS heartbeat,
              to_regclass('public.npc_market_quote') AS market_quote,
              to_regclass('public.state_service_request') AS state_request,
              to_regclass('public.state_policy_cycle') AS state_policy,
              to_regclass('public.state_legitimacy_snapshot') AS state_legitimacy`,
    );
    assert.equal(worldTables.rows[0].bond, 'npc_social_bond');
    assert.equal(worldTables.rows[0].encounter, 'npc_social_encounter');
    assert.equal(worldTables.rows[0].narrative, 'world_narrative_state');
    assert.equal(worldTables.rows[0].log, 'world_storylet_log');
    assert.equal(worldTables.rows[0].heartbeat, 'world_safety_heartbeat');
    assert.equal(worldTables.rows[0].market_quote, 'npc_market_quote');
    assert.equal(worldTables.rows[0].state_request, 'state_service_request');
    assert.equal(worldTables.rows[0].state_policy, 'state_policy_cycle');
    assert.equal(worldTables.rows[0].state_legitimacy, 'state_legitimacy_snapshot');

    await client.query(
      `INSERT INTO editorial_entry
         (entry_id, kind, slug, title, summary, body_markdown, category, author,
          status, published_at, created_by, updated_by)
       VALUES (gen_random_uuid(), 'news', 'migracion-0019',
               'Noticia de migración', 'Resumen sintético de la migración.',
               '# Contenido', 'general', 'Migración', 'published', now(),
               'migration-lab', 'migration-lab')`,
    );
    const report = await client.query(
      `INSERT INTO public_report
         (report_id, tracking_code, reporter_character_id, category, title, description)
       SELECT gen_random_uuid(), 'NC-ABC12345', character_id, 'visual',
              'Reporte de migración', 'Descripción sintética del reporte de migración.'
         FROM character LIMIT 1
       RETURNING report_id`,
    );
    await client.query(`UPDATE public_report SET resolution = 'Revisado' WHERE report_id = $1`, [
      report.rows[0].report_id,
    ]);
    const resolved = await client.query(
      `SELECT resolution FROM public_report WHERE report_id = $1`,
      [report.rows[0].report_id],
    );
    assert.equal(resolved.rows[0].resolution, 'Revisado', '0026 añade resolución de reportes');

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

    const originColumn = await client.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'character'
          AND column_name = 'origin_territory_id'`,
    );
    assert.equal(originColumn.rows.length, 1, 'columna de origen de 0023 presente');

    const originReferenceRows = await client.query(
      'SELECT territory_id FROM origin_territory_reference ORDER BY territory_id',
    );
    assert.deepEqual(
      originReferenceRows.rows.map((row) => row.territory_id),
      [...ORIGIN_TERRITORY_IDS].sort(),
      'la lista de PostgreSQL y la del dominio deben coincidir exactamente',
    );
    const specialRow = await client.query(
      "SELECT territory_type FROM origin_territory_reference WHERE territory_id = 'cu-isla-de-la-juventud'",
    );
    assert.equal(specialRow.rows[0].territory_type, 'special-municipality');

    const migratedCharacter = await client.query(
      'SELECT character_id, origin_territory_id FROM character WHERE world_id = $1 LIMIT 1',
      [worldId],
    );
    const characterId = migratedCharacter.rows[0].character_id;
    assert.equal(
      migratedCharacter.rows[0].origin_territory_id,
      null,
      'los personajes anteriores conservan NULL',
    );

    const setOrigin = (id) =>
      client.query('UPDATE character SET origin_territory_id = $2 WHERE character_id = $1', [
        characterId,
        id,
      ]);
    await setOrigin('cu-camaguey');
    const provinceValue = await client.query(
      'SELECT origin_territory_id FROM character WHERE character_id = $1',
      [characterId],
    );
    assert.equal(provinceValue.rows[0].origin_territory_id, 'cu-camaguey');
    await setOrigin(null);
    await setOrigin('cu-isla-de-la-juventud');
    const specialValue = await client.query(
      'SELECT origin_territory_id FROM character WHERE character_id = $1',
      [characterId],
    );
    assert.equal(specialValue.rows[0].origin_territory_id, 'cu-isla-de-la-juventud');
    for (const invalid of ['cu-camaguey-camaguey', 'cu-narnia', 'CU-CAMAGUEY', 'cu-']) {
      await assert.rejects(
        () => setOrigin(invalid),
        /foreign key|violates/i,
        `PostgreSQL debe rechazar ${invalid} sin pasar por la API`,
      );
    }
    await setOrigin('cu-camaguey');
    assert.equal(
      (
        await client.query('SELECT origin_territory_id FROM character WHERE character_id = $1', [
          characterId,
        ])
      ).rows[0].origin_territory_id,
      'cu-camaguey',
      'la actualización conserva los datos válidos',
    );

    const catalog = JSON.parse(
      await readFile(
        path.join(REPO_ROOT, 'apps/web/src/territory/data/cuba-territories.json'),
        'utf8',
      ),
    );
    const municipalities = catalog.territories
      .filter((t) => t.type === 'municipality')
      .map((t) => ({ municipality_id: t.id, province_id: t.parentId, name: t.name }))
      .sort((a, b) => (a.municipality_id < b.municipality_id ? -1 : 1));
    assert.equal(municipalities.length, 167);
    const references = await client.query(
      'SELECT municipality_id, province_id, name FROM municipality_reference ORDER BY municipality_id COLLATE "C"',
    );
    assert.deepEqual(references.rows, municipalities);

    // Validación municipal en PostgreSQL (0025).
    await client.query(
      `INSERT INTO character_origin (world_id, character_id, municipality_id, catalog_version)
       VALUES ($1, $2, 'cu-camaguey-camaguey', '1.0.0')
       ON CONFLICT (world_id, character_id) DO UPDATE
         SET municipality_id = EXCLUDED.municipality_id, catalog_version = EXCLUDED.catalog_version,
             updated_at = now()`,
      [worldId, characterId],
    );
    const validMuni = await client.query(
      `SELECT municipality_id FROM character_origin WHERE world_id = $1 AND character_id = $2`,
      [worldId, characterId],
    );
    assert.equal(
      validMuni.rows[0].municipality_id,
      'cu-camaguey-camaguey',
      'municipio válido dentro de su provincia',
    );

    // Repetición de la misma operación es idempotente.
    await client.query(
      `INSERT INTO character_origin (world_id, character_id, municipality_id, catalog_version)
       VALUES ($1, $2, 'cu-camaguey-camaguey', '1.0.0')
       ON CONFLICT (world_id, character_id) DO UPDATE
         SET municipality_id = EXCLUDED.municipality_id, catalog_version = EXCLUDED.catalog_version,
             updated_at = now()`,
      [worldId, characterId],
    );
    const repeated = await client.query(
      `SELECT municipality_id FROM character_origin WHERE world_id = $1 AND character_id = $2`,
      [worldId, characterId],
    );
    assert.equal(
      repeated.rows[0].municipality_id,
      'cu-camaguey-camaguey',
      'repetición idempotente',
    );

    await assert.rejects(() => setOrigin('cu-matanzas'), /no pertenece/);
    await assert.rejects(() => setOrigin(null), /no pertenece/);

    // Municipio inexistente.
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO character_origin (world_id, character_id, municipality_id, catalog_version)
           VALUES ($1, $2, 'cu-camaguey-narnia', '1.0.0')
           ON CONFLICT (world_id, character_id) DO UPDATE
             SET municipality_id = EXCLUDED.municipality_id`,
          [worldId, characterId],
        ),
      /inexistente|foreign key|violates/i,
      'PostgreSQL rechaza municipio inexistente',
    );

    // Municipio válido pero de otra provincia.
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO character_origin (world_id, character_id, municipality_id, catalog_version)
           VALUES ($1, $2, 'cu-matanzas-matanzas', '1.0.0')
           ON CONFLICT (world_id, character_id) DO UPDATE
             SET municipality_id = EXCLUDED.municipality_id`,
          [worldId, characterId],
        ),
      /no pertenece|violates/i,
      'PostgreSQL rechaza municipio de otra provincia',
    );

    // Isla de la Juventud: intento de asignar municipio hijo.
    const islaAccount = await client.query(
      `INSERT INTO account (account_id, username, username_normalized, email, email_normalized, password_hash)
       VALUES (gen_random_uuid(), 'isla_player', 'isla_player', 'isla@example.invalid', 'isla@example.invalid', repeat('x', 32))
       RETURNING account_id`,
    );
    const islaChar = await client.query(
      `INSERT INTO character (character_id, account_id, name, world_id, origin_territory_id)
       VALUES (gen_random_uuid(), $2, 'Isla', $1, 'cu-isla-de-la-juventud')
       RETURNING character_id`,
      [worldId, islaAccount.rows[0].account_id],
    );
    const islaId = islaChar.rows[0].character_id;
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO character_origin (world_id, character_id, municipality_id, catalog_version)
           VALUES ($1, $2, 'cu-la-habana-playa', '1.0.0')`,
          [worldId, islaId],
        ),
      /no pertenece|violates|inexistente/i,
      'Isla de la Juventud no acepta municipio hijo',
    );
    // Limpieza de la fila de prueba.
    await client.query(`DELETE FROM character WHERE character_id = $1`, [islaId]);
    const portalTables = await client.query(
      `SELECT to_regclass('public.character_origin') AS origin,
              to_regclass('public.character_appearance') AS appearance,
              to_regclass('public.community_thread') AS thread,
              to_regclass('public.public_report') AS report,
              to_regclass('public.public_suggestion') AS suggestion,
              to_regclass('public.suggestion_vote') AS vote`,
    );
    for (const [key, value] of Object.entries(portalTables.rows[0])) {
      assert.ok(value !== null, `0025 debe crear la tabla ${key}`);
    }
    const originColumns = await client.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'character_origin'`,
    );
    const originColumnNames = originColumns.rows.map((row) => row.column_name);
    assert.ok(originColumnNames.includes('municipality_id'), 'el municipio es un dato del origen');
    assert.ok(
      !originColumnNames.includes('province_id'),
      'character_origin no duplica la provincia canónica',
    );
    await client.query(
      `INSERT INTO character_origin
         (world_id, character_id, municipality_id, catalog_version)
       VALUES ($1, $2, 'cu-camaguey-camaguey', '1.0.0')
       ON CONFLICT (world_id, character_id) DO NOTHING`,
      [worldId, characterId],
    );
    const adminTables = await client.query(
      `SELECT to_regclass('public.player_presence') AS presence,
              to_regclass('public.admin_account') AS admin,
              to_regclass('public.admin_session') AS session,
              to_regclass('public.admin_audit') AS audit,
              to_regclass('public.editorial_entry') AS entry,
              to_regclass('public.editorial_revision') AS revision`,
    );
    for (const [key, value] of Object.entries(adminTables.rows[0])) {
      assert.ok(value !== null, `0026 debe crear la tabla ${key}`);
    }
    const metabolismTables = await client.query(
      `SELECT to_regclass('public.game_food_effect') AS effect,
              to_regclass('public.game_food_default') AS food_default,
              to_regclass('public.player_institution') AS institution,
              to_regclass('public.player_institution_membership') AS membership,
              to_regclass('public.player_institution_invitation') AS invitation`,
    );
    for (const [key, value] of Object.entries(metabolismTables.rows[0])) {
      assert.ok(value !== null, `0027–0029 debe crear la tabla ${key}`);
    }
    const economyTables = await client.query(
      `SELECT to_regclass('public.economy_good') AS good,
              to_regclass('public.economy_recipe') AS recipe,
              to_regclass('public.economy_production_order') AS production,
              to_regclass('public.economy_inventory_lot') AS lot,
              to_regclass('public.economy_company') AS company,
              to_regclass('public.economy_payroll_run') AS payroll,
              to_regclass('public.economy_shipment') AS shipment,
              to_regclass('public.economy_household_cohort') AS household,
              to_regclass('public.economy_indicator_snapshot') AS indicator,
              to_regclass('public.economy_operation') AS operation`,
    );
    for (const [key, value] of Object.entries(economyTables.rows[0])) {
      assert.ok(value !== null, `0030 debe crear la tabla ${key}`);
    }
    const routeTables = await client.query(
      `SELECT to_regclass('public.player_movement_route') AS route,
              to_regclass('public.player_movement_event') AS event`,
    );
    assert.ok(routeTables.rows[0].route !== null, '0031 debe crear player_movement_route');
    assert.ok(routeTables.rows[0].event !== null, '0031 conserva player_movement_event');
    const clockConstraints = await client.query(
      `SELECT count(*)::int AS n FROM pg_constraint
        WHERE conname IN ('game_world_clock_never_paused', 'game_character_life_no_time_offset')`,
    );
    assert.equal(clockConstraints.rows[0].n, 2, '0032 impide pausas y compensaciones de tiempo');
    const clockState = await client.query(
      `SELECT count(*)::int AS n FROM game_world_clock
        WHERE paused_at_ms IS NOT NULL OR pause_reason IS NOT NULL`,
    );
    assert.equal(clockState.rows[0].n, 0, '0032 normaliza cualquier pausa abierta');

    const history = await client.query(`SELECT version FROM schema_migrations ORDER BY version`);
    assert.equal(history.rows.length, files.length, 'el historial queda completo y sin duplicados');
    const editorial = await client.query(
      `SELECT count(*)::int AS total FROM editorial_entry WHERE slug = 'migracion-0019'`,
    );
    assert.equal(editorial.rows[0].total, 1, 'la segunda ejecución no duplica el contenido');
    console.log(
      'RESULTADO: MIGRACIONES OK — 0016 → 0040, origen cerrado por FK, portal sobre 0024, economía viva, ruta de destino persistente, reloj continuo sin pausa, vínculos sociales, narrativa durable y actualización desde 0021 con datos preservados',
    );
  } finally {
    client.release();
    await cleanup();
  }
  await legacyPortalScenario(files);
}

/**
 * Reproduce el estado real de staging: 0001–0017 canónicas más el portal
 * legado 0018_public_portal.sql y 0019_admin_presence_editorial.sql de la rama
 * feature/frontend-progressive-development. Después ejecuta la reconciliación
 * explícita y comprueba que el esquema, los datos y el historial quedan
 * coherentes sin reescribir migraciones ni checksums.
 */
async function legacyPortalScenario(files) {
  const database = `migration_legacy_${RUN_ID}`.slice(0, 60);
  const externalUrl = (process.env.NEMESIS_TEST_PG_URL ?? '').trim();
  let pool;
  let cleanup;
  if (externalUrl !== '') {
    const admin = createLabPool({
      connectionString: externalUrl,
      maxConnections: 1,
      applicationName: 'migration-admin',
    });
    await admin.query(`CREATE DATABASE "${database}"`);
    const target = new URL(externalUrl);
    target.pathname = `/${database}`;
    pool = createLabPool({
      connectionString: target.toString(),
      maxConnections: 4,
      applicationName: 'migration-legacy',
    });
    cleanup = async () => {
      await pool.end();
      await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
      await admin.end();
    };
  } else {
    const server = await startPostgres({ database });
    pool = createLabPool({
      connectionString: connectionString(server, database),
      maxConnections: 4,
      applicationName: 'migration-legacy',
    });
    cleanup = async () => {
      await pool.end();
      await server.stop();
    };
  }

  const fixtureDir = path.join(REPO_ROOT, 'tools', 'migrations', 'fixtures', 'legacy-portal');
  const legacyPortalSql = await readFile(path.join(fixtureDir, '0018_public_portal.sql'), 'utf8');
  const legacyAdminSql = await readFile(
    path.join(fixtureDir, '0019_admin_presence_editorial.sql'),
    'utf8',
  );
  for (const entry of LEGACY_PORTAL_RECONCILIATION) {
    const sql = entry.legacyVersion === '0018' ? legacyPortalSql : legacyAdminSql;
    assert.equal(
      checksumOf(sql),
      entry.legacyChecksum,
      `el fixture legado ${entry.legacyName} debe coincidir con el manifiesto`,
    );
  }

  const client = await pool.connect();
  try {
    const base = files.filter((file) => file.version <= '0017');
    const legacy = [
      {
        version: '0018',
        name: '0018_public_portal.sql',
        sql: legacyPortalSql,
      },
      {
        version: '0019',
        name: '0019_admin_presence_editorial.sql',
        sql: legacyAdminSql,
      },
    ];
    await runMigrations(sqlClientFrom(client), base);
    const player = await client.query(
      `WITH a AS (
         INSERT INTO account (account_id, username, username_normalized, email,
                              email_normalized, password_hash)
         VALUES (gen_random_uuid(), 'legacy_player', 'legacy_player',
                 'legacy@example.invalid', 'legacy@example.invalid', repeat('x', 32))
         RETURNING account_id
       )
       INSERT INTO character (character_id, account_id, name, world_id)
       SELECT gen_random_uuid(), account_id, 'Legado', $1 FROM a
       RETURNING character_id`,
      [worldId],
    );
    const characterId = player.rows[0].character_id;
    for (const item of legacy) {
      await client.query(item.sql);
      await client.query(
        `INSERT INTO schema_migrations (version, name, checksum, duration_ms)
         VALUES ($1, $2, $3, 1)`,
        [item.version, item.name, checksumOf(item.sql)],
      );
    }
    await client.query(
      `INSERT INTO character_origin (world_id, character_id, province_id, catalog_version)
       VALUES ($1, $2, 'cu-camaguey', '1.0.0')`,
      [worldId, characterId],
    );
    await client.query(
      `INSERT INTO public_report
         (report_id, tracking_code, reporter_character_id, category, title, description)
       VALUES (gen_random_uuid(), 'NC-LEG45678', $1, 'visual',
               'Reporte legado', 'Descripción sintética del reporte legado.')`,
      [characterId],
    );

    const beforeCount = await client.query('SELECT count(*)::int AS total FROM schema_migrations');
    assert.equal(beforeCount.rows[0].total, 19, 'estado legado con 19 filas aplicadas');
    const legacyRowsBefore = await client.query(
      `SELECT version, name, checksum, applied_at, duration_ms
         FROM schema_migrations WHERE version IN ('0018', '0019') ORDER BY version`,
    );

    // El migrador normal no reconcilia por su cuenta: el nombre legado de 0018
    // no coincide con el canónico y debe abortar sin escribir.
    await assert.rejects(
      () => runMigrations(sqlClientFrom(client), files),
      /nombre distinto|checksum distinto/,
      'sin --reconcile-legacy-portal el migrador normal no repara el historial',
    );
    assert.equal(
      (await client.query('SELECT count(*)::int AS total FROM schema_migrations')).rows[0].total,
      19,
      'el intento normal no altera el historial legado',
    );

    // Historial base incompleto: falta una fila canónica anterior a 0018.
    const missingBase = await client.query(
      `SELECT version, name, checksum, applied_at, duration_ms
         FROM schema_migrations WHERE version = '0005'`,
    );
    await client.query(`DELETE FROM schema_migrations WHERE version = '0005'`);
    await assert.rejects(
      () => reconcileLegacyPortalHistory(sqlClientFrom(client), files),
      /historial base debe contener exactamente/,
      'la reconciliación exige el historial base completo',
    );
    await client.query(
      `INSERT INTO schema_migrations (version, name, checksum, applied_at, duration_ms)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        missingBase.rows[0].version,
        missingBase.rows[0].name,
        missingBase.rows[0].checksum,
        missingBase.rows[0].applied_at,
        missingBase.rows[0].duration_ms,
      ],
    );

    // Checksum legado distinto: debe abortar sin archivar ni aplicar nada.
    await client.query(
      `UPDATE schema_migrations SET checksum = repeat('0', 64) WHERE version = '0018'`,
    );
    await assert.rejects(
      () => reconcileLegacyPortalHistory(sqlClientFrom(client), files),
      /no coincide con el historial legado conocido/,
      'un checksum legado distinto aborta la reconciliación',
    );
    await client.query(`UPDATE schema_migrations SET checksum = $1 WHERE version = '0018'`, [
      LEGACY_PORTAL_RECONCILIATION[0].legacyChecksum,
    ]);

    // Fila posterior inesperada: el estado no es el de partida soportado.
    await client.query(
      `INSERT INTO schema_migrations (version, name, checksum, duration_ms)
       VALUES ('0020', '0020_inesperada.sql', repeat('0', 64), 1)`,
    );
    await assert.rejects(
      () => reconcileLegacyPortalHistory(sqlClientFrom(client), files),
      /no coincide con el repositorio|posterior a 0019|historial base debe contener exactamente/,
      'una fila posterior inesperada aborta la reconciliación',
    );
    await client.query(`DELETE FROM schema_migrations WHERE version = '0020'`);

    const dry = await reconcileLegacyPortalHistory(sqlClientFrom(client), files, { dryRun: true });
    assert.equal(dry.status, 'reconciled');
    assert.equal(dry.applied.length, files.length - 17);
    const afterDry = await client.query('SELECT count(*)::int AS total FROM schema_migrations');
    assert.equal(afterDry.rows[0].total, 19, 'el dry-run no escribe historial');
    const noLegacyTable = await client.query(`SELECT to_regclass($1) AS table`, [
      `public.${LEGACY_MIGRATIONS_TABLE}`,
    ]);
    assert.equal(noLegacyTable.rows[0].table, null, 'el dry-run no crea la tabla de archivo');
    const dryTables = await client.query(
      `SELECT to_regclass('public.notification') AS notification,
              to_regclass('public.npc_routine') AS routine,
              to_regclass('public.economy_good') AS good,
              to_regclass('public.public_report') AS report`,
    );
    assert.equal(dryTables.rows[0].notification, null, 'el dry-run no aplica 0018 canónica');
    assert.equal(dryTables.rows[0].routine, null, 'el dry-run no aplica 0020');
    assert.equal(dryTables.rows[0].good, null, 'el dry-run no aplica 0030');
    assert.equal(dryTables.rows[0].report, 'public_report', 'las tablas legadas permanecen');
    assert.equal(
      (
        await client.query(
          `SELECT count(*)::int AS total FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'character_origin'
              AND column_name = 'province_id'`,
        )
      ).rows[0].total,
      1,
      'el dry-run no repara ni altera character_origin',
    );

    // Interrupción simulada al aplicar 0025: la transacción debe revertir el
    // archivo y las migraciones canónicas anteriores, sin tocar el historial.
    const interrupted = {
      async query(text, params) {
        if (text.includes('CREATE TABLE IF NOT EXISTS character_appearance')) {
          throw new Error('interrupción simulada en 0025');
        }
        return client.query(text, params);
      },
      async exec(text) {
        if (text.includes('CREATE TABLE IF NOT EXISTS character_appearance')) {
          throw new Error('interrupción simulada en 0025');
        }
        await client.query(text);
      },
    };
    await assert.rejects(
      () => reconcileLegacyPortalHistory(interrupted, files),
      /interrupción simulada en 0025/,
      'una interrupción durante la reconciliación se propaga',
    );
    const afterInterruption = await client.query(
      `SELECT count(*)::int AS total FROM schema_migrations`,
    );
    assert.equal(afterInterruption.rows[0].total, 19, 'la interrupción no deja historial parcial');
    assert.equal(
      (
        await client.query(
          `SELECT count(*)::int AS total FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'character_origin'
              AND column_name = 'province_id'`,
        )
      ).rows[0].total,
      1,
      'la interrupción no elimina la columna legada',
    );
    assert.equal(
      (await client.query(`SELECT to_regclass('public.${LEGACY_MIGRATIONS_TABLE}') AS table`))
        .rows[0].table,
      null,
      'la interrupción revierte la tabla de archivo',
    );

    const report = await reconcileLegacyPortalHistory(sqlClientFrom(client), files);
    assert.equal(report.status, 'reconciled');
    assert.deepEqual(report.archived, [
      '0018:0018_public_portal.sql',
      '0019:0019_admin_presence_editorial.sql',
    ]);
    assert.equal(report.applied[0], '0018_notifications.sql');
    assert.equal(report.applied.at(-1), '0040_npc_activity_buying.sql');

    const history = await client.query(
      'SELECT version, name, checksum FROM schema_migrations ORDER BY version',
    );
    assert.equal(history.rows.length, files.length, 'historial canónico completo tras reconciliar');
    assert.deepEqual(
      history.rows.map((row) => row.version),
      files.map((file) => file.version),
      'versiones contiguas sin huecos',
    );
    for (const file of files) {
      const row = history.rows.find((item) => item.version === file.version);
      assert.equal(row.name, file.name, `nombre canónico para ${file.version}`);
      assert.equal(row.checksum, file.checksum, `checksum canónico para ${file.version}`);
    }
    const archivedRows = await client.query(
      `SELECT version, name, checksum, applied_at, duration_ms, reason, canonical_version
         FROM ${LEGACY_MIGRATIONS_TABLE} ORDER BY version`,
    );
    assert.equal(archivedRows.rows.length, 2, 'las dos filas legadas quedan archivadas');
    assert.equal(
      archivedRows.rows[0].checksum.trim(),
      LEGACY_PORTAL_RECONCILIATION[0].legacyChecksum,
    );
    assert.equal(
      archivedRows.rows[1].checksum.trim(),
      LEGACY_PORTAL_RECONCILIATION[1].legacyChecksum,
    );
    assert.equal(archivedRows.rows[0].canonical_version, '0025');
    assert.equal(archivedRows.rows[1].canonical_version, '0026');
    assert.equal(
      archivedRows.rows[0].applied_at.toISOString(),
      legacyRowsBefore.rows[0].applied_at.toISOString(),
      'el archivo conserva applied_at original',
    );
    assert.equal(
      archivedRows.rows[0].duration_ms,
      legacyRowsBefore.rows[0].duration_ms,
      'el archivo conserva duration_ms original',
    );

    const origin = await client.query(
      'SELECT origin_territory_id, name FROM character WHERE character_id = $1',
      [characterId],
    );
    assert.equal(
      origin.rows[0].origin_territory_id,
      'cu-camaguey',
      'province_id legado pasa al origen canónico',
    );
    assert.equal(origin.rows[0].name, 'Legado', 'el personaje conserva sus datos');
    const originColumns = await client.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'character_origin'`,
    );
    assert.ok(
      !originColumns.rows.some((row) => row.column_name === 'province_id'),
      'character_origin pierde la columna heredada',
    );
    const municipalities = await client.query(
      'SELECT count(*)::int AS total FROM municipality_reference',
    );
    assert.equal(
      municipalities.rows[0].total,
      167,
      'la referencia municipal de 0025 queda poblada',
    );
    const trigger = await client.query(
      `SELECT 1 FROM pg_trigger WHERE tgname = 'character_origin_municipality_check'`,
    );
    assert.equal(trigger.rows.length, 1, 'el trigger municipal de 0025 queda creado');
    const resolution = await client.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'public_report'
          AND column_name = 'resolution'`,
    );
    assert.equal(
      resolution.rows.length,
      1,
      '0026 añade resolution aunque 0019 legado ya se aplicó',
    );
    const reportData = await client.query(
      "SELECT title FROM public_report WHERE tracking_code = 'NC-LEG45678'",
    );
    assert.equal(
      reportData.rows[0].title,
      'Reporte legado',
      'los datos del portal legado se conservan',
    );
    const preservedData = await client.query(
      `SELECT (SELECT count(*)::int FROM account) AS accounts,
              (SELECT count(*)::int FROM character) AS characters,
              (SELECT count(*)::int FROM public_report) AS reports,
              (SELECT count(*)::int FROM character_origin) AS origins`,
    );
    assert.equal(preservedData.rows[0].accounts, 1, 'la cuenta legada sobrevive');
    assert.equal(preservedData.rows[0].characters, 1, 'el personaje legado sobrevive');
    assert.equal(preservedData.rows[0].reports, 1, 'el reporte legado sobrevive');
    assert.equal(preservedData.rows[0].origins, 1, 'el origen territorial legado sobrevive');

    const again = await reconcileLegacyPortalHistory(sqlClientFrom(client), files);
    assert.equal(again.status, 'already_reconciled', 'repetir la reconciliación es idempotente');
    const normal = await runMigrations(sqlClientFrom(client), files);
    assert.equal(normal.pending.length, 0, 'el migrador normal queda al día tras reconciliar');
    assert.equal(normal.alreadyApplied.length, files.length);
    console.log(
      'RESULTADO: RECONCILIACIÓN LEGADO OK — 0018/0019 legados archivados, portal 0025 reparado, historial 0001 → 0040 sin reescribir archivos',
    );
  } finally {
    client.release();
    await cleanup();
  }
}

main().catch((error) => {
  console.error(`RESULTADO: MIGRACIONES FALLÓ — ${error.stack ?? error.message}`);
  process.exitCode = 1;
});
