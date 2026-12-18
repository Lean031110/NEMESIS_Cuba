/**
 * Verifica las migraciones 0017 a 0030 sobre una base que ya contiene 0001–0016
 * y datos de chat, además de comprobar la actualización desde 0021 con datos
 * NPC existentes, la llegada de 0025–0030 sobre ese historial y la
 * reejecución/checksum del historial.
 * PostgreSQL real; sin mocks.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import {
  labDatabaseUrl as connectionString,
  startPostgres,
  REPO_ROOT,
} from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { EconomyStore } from '../../packages/economy-store/dist/index.js';
import { ORIGIN_TERRITORY_IDS } from '../../packages/domain/dist/index.js';

const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const worldId = 'migration-lab';

async function dropFixture(client, name) {
  assert.ok(
    [`migration_${RUN_ID}`, `migration_${RUN_ID}_clean`, `migration_${RUN_ID}_custom`].includes(
      name,
    ),
  );
  const sql = `DROP DATABASE IF EXISTS "${name}"`;
  try {
    await client.query(sql);
  } catch (error) {
    if (error.code !== '55006') throw error;
    await client.query(sql + ' WITH (FORCE)');
  }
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
    const openAdmin = () =>
      createPgPool({
        connectionString: externalUrl,
        maxConnections: 1,
        applicationName: 'migration-admin',
      });
    const admin = openAdmin();
    try {
      await admin.query(`CREATE DATABASE "${database}"`);
    } finally {
      await admin.end();
    }
    const target = new URL(externalUrl);
    target.pathname = `/${database}`;
    pool = createPgPool({
      connectionString: target.toString(),
      maxConnections: 4,
      applicationName: 'migration-lab',
    });
    cleanup = async () => {
      await pool.end();
      const admin = openAdmin();
      try {
        // The pool has drained. Drop normally so PostgreSQL waits for the last
        // disconnect instead of sending 57P01 to a socket still closing.
        await dropFixture(admin, database);
      } finally {
        await admin.end();
      }
    };
  } else {
    const server = await startPostgres({ database });
    pool = createPgPool({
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
    // Independent clean installation on the same PostgreSQL major, without API or worker.
    const firstCustom = database + '_custom';
    await client.query(`CREATE DATABASE "${firstCustom}"`);
    const customUrl = new URL(pool.options.connectionString);
    customUrl.pathname = '/' + firstCustom;
    const firstPool = createPgPool({ connectionString: customUrl.href, maxConnections: 2 });
    const migrate = (...args) =>
      execFileSync(process.execPath, ['packages/runtime/dist/migrate-cli.js', ...args], {
        cwd: REPO_ROOT,
        stdio: 'pipe',
        env: {
          ...process.env,
          NODE_ENV: 'test',
          DATABASE_URL: customUrl.href,
          MIGRATION_DATABASE_URL: args.includes('--service-start') ? 'invalid' : customUrl.href,
          MIGRATIONS_DIR: path.join(REPO_ROOT, 'db', 'migrations'),
        },
      });
    try {
      for (const args of [
        [],
        ['--service-start', '--dry-run'],
        ['--service-start', '--apply'],
        ['--apply', '--apply'],
        ['--apply', '--dry-run'],
        ['--service-start', '--prepare-food-bootstrap'],
      ]) {
        assert.throws(
          () => migrate(...args),
          (error) => error.status === 2,
        );
      }
      for (const direct of ['', 'postgres://example-pooler.neon.tech/test']) {
        assert.throws(
          () =>
            execFileSync(process.execPath, ['packages/runtime/dist/migrate-cli.js', '--apply'], {
              cwd: REPO_ROOT,
              stdio: 'pipe',
              env: {
                ...process.env,
                NODE_ENV: 'test',
                DATABASE_URL: customUrl.href,
                MIGRATION_DATABASE_URL: direct,
              },
            }),
          (error) => error.status === 2,
        );
      }
      const incompatible = () =>
        assert.throws(
          () => migrate('--service-start'),
          (error) => error.status === 1,
        );
      incompatible();
      for (const arg of ['--prepare-food-bootstra', '--dryrun', 'unexpected']) {
        assert.throws(
          () => migrate(arg),
          (error) =>
            error.status === 2 && /opción de migración desconocida/.test(String(error.stderr)),
        );
      }
      assert.equal(
        (await firstPool.query("SELECT to_regclass('public.schema_migrations') IS NULL AS empty"))
          .rows[0].empty,
        true,
      );
      const resume = () => migrate('--prepare-food-bootstrap', '--resume-isolated-food-bootstrap');
      assert.throws(resume, (error) => error.status === 1);
      assert.equal(
        (await firstPool.query("SELECT to_regclass('public.schema_migrations') AS history")).rows[0]
          .history,
        null,
      );
      const partial = await firstPool.connect();
      try {
        await runMigrations(
          sqlClientFrom(partial),
          files.filter((f) => f.version === '0001'),
        );
      } finally {
        partial.release();
      }
      assert.throws(
        () => migrate('--prepare-food-bootstrap'),
        (error) => /corte de mantenimiento/.test(String(error.stderr)),
      );
      incompatible();
      assert.equal((await firstPool.query('SELECT * FROM schema_migrations')).rowCount, 1);
      {
        assert.throws(
          () => migrate('--prepare-food-bootstrap', '--dry-run'),
          (error) => /corte de mantenimiento/.test(String(error.stderr)),
        );
      }
      migrate('--dry-run');
      resume();
      assert.equal(
        (await firstPool.query('SELECT max(version) AS v FROM schema_migrations')).rows[0].v,
        '0027',
      );
      assert.throws(resume, /prefijo existente/);
      const rules = structuredClone(new EconomyStore({ pool: firstPool }).rules);
      Object.assign(
        rules.stateMarket.products.find((p) => p.productId === 'pan'),
        { priceMinor: 200, maxPerBuyer: 2 },
      );
      const store = new EconomyStore({ pool: firstPool, ruleSet: rules, nodeEnv: 'test' });
      await store.bootstrap('nemesis-cuba');
      const catalog = async () =>
        (
          await firstPool.query(
            "SELECT product_id,price_minor,max_per_buyer FROM economy_state_product WHERE world_id='nemesis-cuba' ORDER BY product_id",
          )
        ).rows;
      const authorized = await catalog();
      assert.deepEqual(
        authorized.find((p) => p.product_id === 'pan'),
        { product_id: 'pan', price_minor: '200', max_per_buyer: 2 },
      );
      assert.throws(
        () => migrate('--service-start'),
        (error) => /0028 requiere un corte/.test(String(error.stderr)),
      );
      migrate('--apply');
      assert.deepEqual(await catalog(), authorized);
      migrate('--service-start');
      await store.bootstrap('nemesis-cuba');
      assert.deepEqual(
        (
          await firstPool.query(
            "SELECT price_minor,max_per_buyer,satiety_per_unit FROM economy_state_product JOIN game_food_effect USING(world_id,product_id) WHERE world_id='nemesis-cuba' AND product_id='pan'",
          )
        ).rows,
        [{ price_minor: '200', max_per_buyer: 2, satiety_per_unit: 12 }],
      );
      const history = async () =>
        (await firstPool.query('SELECT * FROM schema_migrations ORDER BY version')).rows;
      const before = await history();
      // New CLI connections must succeed even when PostgreSQL itself rejects writes.
      await client.query(`ALTER DATABASE "${firstCustom}" SET default_transaction_read_only = on`);
      try {
        migrate('--service-start');
        assert.deepEqual(await history(), before);
        await firstPool.query(
          "UPDATE schema_migrations SET checksum=repeat('0',64) WHERE version='0001'",
        );
        incompatible();
        await firstPool.query('UPDATE schema_migrations SET checksum=$1 WHERE version=$2', [
          before[0].checksum,
          '0001',
        ]);
        await firstPool.query(
          "INSERT INTO schema_migrations(version,name,checksum,duration_ms) VALUES ('9999','future',repeat('a',64),0)",
        );
        incompatible();
        await firstPool.query("DELETE FROM schema_migrations WHERE version='9999'");
      } finally {
        await client.query(`ALTER DATABASE "${firstCustom}" RESET default_transaction_read_only`);
      }
      assert.throws(
        () => migrate('--prepare-food-bootstrap'),
        (error) => /0028.*está aplicada pero no existe/.test(String(error.stderr)),
      );
      assert.deepEqual(await history(), before);
      // Trigger for a valid new world, before any rerun or backfill.
      await store.bootstrap('world-after-food');
      assert.equal(
        (
          await firstPool.query(
            "SELECT count(*)::int AS n FROM game_food_effect WHERE world_id='world-after-food' AND NOT test_only",
          )
        ).rows[0].n,
        4,
      );
    } finally {
      await firstPool.end();
      await dropFixture(client, firstCustom);
    }
    const cleanName = database + '_clean';
    await client.query(`CREATE DATABASE "${cleanName}"`);
    const cleanUrl = new URL(pool.options.connectionString);
    cleanUrl.pathname = '/' + cleanName;
    const cleanPool = createPgPool({ connectionString: cleanUrl.toString(), maxConnections: 1 });
    let clean;
    try {
      clean = await cleanPool.connect();
      await assert.rejects(
        runMigrations(sqlClientFrom(clean), files, { serviceStartup: true }),
        /schema_migrations/,
      );
      await runMigrations(sqlClientFrom(clean), files);
      const food = await clean.query(
        "SELECT product_id,satiety_per_unit,energy_per_unit FROM game_food_effect JOIN economy_state_product USING(world_id,product_id) WHERE world_id='nemesis-cuba' AND NOT test_only ORDER BY product_id",
      );
      assert.deepEqual(food.rows.map(Object.values), [
        ['aceite', 20, 15],
        ['arroz', 30, 6],
        ['frijol', 28, 5],
        ['pan', 12, 2],
      ]);
      await clean.query("UPDATE game_food_effect SET energy_per_unit=9 WHERE product_id='pan'");
      await runMigrations(sqlClientFrom(clean), files, { serviceStartup: true });
      await clean.query(files.find((f) => f.version === '0028').sql);
      assert.equal(
        (await clean.query("SELECT energy_per_unit FROM game_food_effect WHERE product_id='pan'"))
          .rows[0].energy_per_unit,
        9,
      );
      // An applied seed cannot prove ownership of a persisted price. Reject conflicting rules atomically.
      await clean.query(
        "UPDATE economy_state_product SET price_minor=333 WHERE world_id='nemesis-cuba' AND product_id='arroz'",
      );
      clean.release();
      clean = undefined;
      const rules = structuredClone(new EconomyStore({ pool: cleanPool }).rules);
      rules.stateMarket.products.find((p) => p.productId === 'pan').priceMinor = 200;
      const economy = new EconomyStore({ pool: cleanPool, ruleSet: rules });
      await assert.rejects(
        economy.bootstrap('nemesis-cuba'),
        (err) => err.code === 'rule_set_mismatch',
      );
      const caps = structuredClone(new EconomyStore({ pool: cleanPool }).rules);
      caps.stateMarket.products.find((p) => p.productId === 'pan').maxPerBuyer = 2;
      await assert.rejects(
        new EconomyStore({ pool: cleanPool, ruleSet: caps }).bootstrap('nemesis-cuba'),
        (err) => err.code === 'rule_set_mismatch',
      );
      await new EconomyStore({ pool: cleanPool }).bootstrap('nemesis-cuba');
      clean = await cleanPool.connect();
      assert.deepEqual(
        (
          await clean.query(
            "SELECT product_id, price_minor FROM economy_state_product WHERE world_id='nemesis-cuba' AND product_id IN ('pan','arroz') ORDER BY product_id",
          )
        ).rows.map(Object.values),
        [
          ['arroz', '333'],
          ['pan', '100'],
        ],
      );
      await assert.rejects(
        runMigrations(
          sqlClientFrom(clean),
          files.map((f) => (f.version === '0025' ? { ...f, checksum: '0'.repeat(64) } : f)),
        ),
        /checksum/i,
      );
    } finally {
      clean?.release();
      await cleanPool.end();
      await dropFixture(client, cleanName);
    }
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

    await runMigrations(
      sqlClientFrom(client),
      files.filter((f) => f.version <= '0026'),
    );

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
    // The operator initializes custom rules on 0026, before the immutable
    // 0028 seed can add prices to a character-only world.
    const customWorld = 'migration-custom';
    await client.query(
      "INSERT INTO character (character_id,account_id,name,world_id) VALUES(gen_random_uuid(),$1,'Especial',$2)",
      [islaAccount.rows[0].account_id, customWorld],
    );
    assert.equal(
      (await client.query('SELECT 1 FROM economy_state_product WHERE world_id=$1', [customWorld]))
        .rowCount,
      0,
    );
    const preflight = await readFile(
      path.join(REPO_ROOT, 'tools/migrations/food-preflight.sql'),
      'utf8',
    );
    const beforeFood = (await client.query(preflight)).rows;
    for (const id of ['nemesis-cuba', customWorld]) {
      assert.equal(beforeFood.filter((r) => r.world_id === id && r.missing).length, 4);
    }
    const customRules = structuredClone(new EconomyStore({ pool }).rules);
    customRules.stateMarket.products.find((p) => p.productId === 'pan').priceMinor = 200;
    customRules.stateMarket.products.find((p) => p.productId === 'arroz').maxPerBuyer = 9;
    const customized = new EconomyStore({ pool, ruleSet: customRules });
    await customized.bootstrap(customWorld);
    const prepared = (await client.query(preflight)).rows.find(
      (r) => r.world_id === customWorld && r.product_id === 'pan',
    );
    assert.equal(prepared.price_minor, '200');
    assert.ok(prepared.checksum && !prepared.missing);
    const rice = async () =>
      (await client.query(preflight)).rows.find(
        (r) => r.world_id === customWorld && r.product_id === 'arroz',
      );
    const beforeRice = await rice();
    assert.equal(Number(beforeRice.price_minor), beforeRice.seed_price_minor);
    assert.equal(beforeRice.max_per_buyer, 9);
    assert.equal(beforeRice.seed_max_per_buyer, 4);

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
    await client.query(
      "INSERT INTO economy_state_product(world_id,product_id,display_name,category,unit,price_minor,stock_units,restock_units,max_per_buyer) VALUES($1,'pan','Pan local','alimentos','u',77,9,1,1)",
      [worldId],
    );
    const addLegacyProduct = (product) =>
      client.query(
        `INSERT INTO economy_state_product(world_id,product_id,display_name,category,unit,price_minor,stock_units,restock_units,max_per_buyer)
       VALUES($1,$2,'Producto legado','alimentos','u',77,9,1,1)`,
        ['x'.repeat(65), product],
      );
    const partial = (await client.query(preflight)).rows.filter((r) => r.world_id === worldId);
    assert.equal(partial.filter((r) => r.missing).length, 3);
    assert.deepEqual(
      partial
        .filter((r) => !r.missing)
        .map((r) => [r.product_id, Number(r.price_minor), Number(r.stock_units)]),
      [['pan', 77, 9]],
    );
    await addLegacyProduct('pan'); // Antes de 0028: seed y backfill.
    // A 0026 row can outlive a closed global pause; there is no history
    // from which 0027 could reconstruct the missing overlap.
    const legacyLife = await client.query(
      `INSERT INTO game_character_life(world_id,character_id,last_applied_ms,siesta_started_ms,
        siesta_ends_ms,siesta_world_start_ms,time_offset_ms)
       VALUES($1,$2,1000,1000,31000,1000,177) RETURNING *`,
      [worldId, characterId],
    );
    await assert.rejects(
      runMigrations(sqlClientFrom(client), files),
      /0027: unsettled legacy siestas/,
    );
    assert.throws(
      () =>
        execFileSync(process.execPath, ['packages/runtime/dist/migrate-cli.js', '--apply'], {
          cwd: REPO_ROOT,
          stdio: 'pipe',
          timeout: 15000,
          env: {
            ...process.env,
            NODE_ENV: 'test',
            MIGRATION_DATABASE_URL: pool.options.connectionString,
            MIGRATIONS_DIR: path.join(REPO_ROOT, 'db', 'migrations'),
          },
        }),
      (e) =>
        e.status === 1 &&
        String(e.stderr).includes('verifica el historial completo de pausas') &&
        String(e.stderr).includes('detente sin modificar datos'),
    );
    assert.deepEqual(
      (
        await client.query(
          'SELECT * FROM game_character_life WHERE world_id=$1 AND character_id=$2',
          [worldId, characterId],
        )
      ).rows,
      legacyLife.rows,
    );
    assert.equal(
      (await client.query('SELECT max(version) AS v FROM schema_migrations')).rows[0].v,
      '0026',
    );
    // Seed the known post-settlement state of this synthetic fixture; never
    // use this UPDATE to settle a real character.
    await client.query(
      `UPDATE game_character_life SET siesta_started_ms=NULL, siesta_ends_ms=NULL,
      siesta_world_start_ms=NULL, time_offset_ms=20177, last_applied_ms=31000
      WHERE world_id=$1 AND character_id=$2`,
      [worldId, characterId],
    );
    await assert.rejects(
      runMigrations(sqlClientFrom(client), files, { serviceStartup: true }),
      /0027 requiere un corte/,
    );
    assert.equal(
      (await client.query('SELECT max(version) AS v FROM schema_migrations')).rows[0].v,
      '0026',
    );
    // Apply the immutable #65 prefix first; OMEGA must upgrade a populated 0029.
    await runMigrations(
      sqlClientFrom(client),
      files.filter((f) => f.version <= '0029'),
    );
    assert.equal(
      (await client.query('SELECT max(version) AS v FROM schema_migrations')).rows[0].v,
      '0029',
    );
    const oldHistory = (await client.query('SELECT * FROM schema_migrations ORDER BY version'))
      .rows;
    const institutionId = (
      await client.query(
        `INSERT INTO player_institution(institution_id,world_id,kind,name,slug,owner_character_id,idempotency_key)
      VALUES(gen_random_uuid(),$1,'community','Club conservado','club-conservado',$2,'fixture-0030') RETURNING institution_id`,
        [worldId, characterId],
      )
    ).rows[0].institution_id;
    await client.query(
      `INSERT INTO player_institution_membership(world_id,institution_id,character_id,role_key,status)
      VALUES($1,$2,$3,'owner','active')`,
      [worldId, institutionId, characterId],
    );
    const readPersistedMembership = async () =>
      (
        await client.query(
          `SELECT m.*,i.name FROM player_institution_membership m JOIN player_institution i USING(world_id,institution_id) WHERE m.world_id=$1 AND m.institution_id=$2`,
          [worldId, institutionId],
        )
      ).rows;
    const membersBefore = await readPersistedMembership();
    assert.equal(membersBefore.length, 1);
    await client.query(
      `ALTER TABLE economy_account ADD CONSTRAINT local_owner_guard CHECK (length(owner_kind) > 0)`,
    );
    const balances = async () =>
      (await client.query('SELECT * FROM economy_account ORDER BY world_id, id')).rows;
    const priorAccounts = await balances();
    assert.ok(priorAccounts.length > 0);
    await assert.rejects(runMigrations(sqlClientFrom(client), files), /0030: restricción local/);
    assert.deepEqual(await balances(), priorAccounts);
    assert.equal(
      (await client.query('SELECT max(version) AS v FROM schema_migrations')).rows[0].v,
      '0029',
    );
    assert.equal(
      (
        await client.query(
          `SELECT 1 FROM pg_constraint WHERE conname='local_owner_guard' AND conrelid='economy_account'::regclass`,
        )
      ).rowCount,
      1,
    );
    // Remove only the synthetic guard installed above and retry the same manifest.
    await client.query('ALTER TABLE economy_account DROP CONSTRAINT local_owner_guard');
    // 0030 checks constraint names globally. A namesake must roll back all its DDL.
    await client.query(
      'CREATE TEMP TABLE lab_shadow_fk (id int CONSTRAINT economy_facility_raw_warehouse_fk CHECK (id>0))',
    );
    await assert.rejects(
      runMigrations(sqlClientFrom(client), files),
      /0030: faltan referencias de almacenes/,
    );
    assert.deepEqual(await balances(), priorAccounts);
    assert.deepEqual(
      (
        await client.query(
          "SELECT max(version) AS v, to_regclass('public.economy_facility') AS facility FROM schema_migrations",
        )
      ).rows[0],
      { v: '0029', facility: null },
    );
    await client.query('DROP TABLE pg_temp.lab_shadow_fk');
    await runMigrations(
      sqlClientFrom(client),
      files.filter((f) => f.version <= '0030'),
    );
    assert.equal(
      (await client.query('SELECT max(version) AS v FROM schema_migrations')).rows[0].v,
      '0030',
    );
    await runMigrations(sqlClientFrom(client), files);
    assert.deepEqual(await readPersistedMembership(), membersBefore);
    assert.deepEqual(
      (await client.query("SELECT * FROM schema_migrations WHERE version<='0029' ORDER BY version"))
        .rows,
      oldHistory,
    );
    assert.deepEqual(await balances(), priorAccounts);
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
              to_regclass('public.economy_inventory_reservation') AS reservation,
              to_regclass('public.economy_company') AS company,
              to_regclass('public.economy_payroll_run') AS payroll,
              to_regclass('public.economy_shipment') AS shipment,
              to_regclass('public.economy_household_cohort') AS household,
              to_regclass('public.economy_indicator_snapshot') AS indicator,
              to_regclass('public.economy_inventory_lot_reconciliation') AS reconciliation`,
    );
    for (const [key, value] of Object.entries(economyTables.rows[0])) {
      assert.ok(value !== null, `0030 requiere la tabla ${key}`);
    }

    assert.equal(
      (
        await client.query(
          'SELECT time_offset_ms FROM game_character_life WHERE world_id=$1 AND character_id=$2',
          [worldId, characterId],
        )
      ).rows[0].time_offset_ms,
      '20177',
    );
    await customized.bootstrap(customWorld);
    assert.equal(
      (
        await client.query(
          "SELECT price_minor FROM economy_state_product JOIN game_food_effect USING(world_id,product_id) WHERE world_id=$1 AND product_id='pan'",
          [customWorld],
        )
      ).rows[0].price_minor,
      '200',
    );
    assert.deepEqual(await rice(), beforeRice); // 0028 preserves even a cap-only customization.
    await addLegacyProduct('arroz'); // Después de 0028: trigger.
    assert.deepEqual(
      (
        await client.query(
          "SELECT display_name,price_minor,stock_units FROM economy_state_product WHERE world_id=$1 AND product_id='pan'",
          [worldId],
        )
      ).rows[0],
      { display_name: 'Pan local', price_minor: '77', stock_units: '9' },
    );
    await runMigrations(sqlClientFrom(client), files);
    const food = await client.query(
      'SELECT product_id,satiety_per_unit,energy_per_unit FROM game_food_effect JOIN economy_state_product USING(world_id,product_id) WHERE world_id=$1 AND NOT test_only ORDER BY product_id',
      [worldId],
    );
    assert.deepEqual(food.rows.map(Object.values), [
      ['aceite', 20, 15],
      ['arroz', 30, 6],
      ['frijol', 28, 5],
      ['pan', 12, 2],
    ]);
    const legacyWorld = 'x'.repeat(65);
    const legacy = await client.query(
      `SELECT product_id FROM economy_state_product WHERE world_id=$1 ORDER BY product_id`,
      [legacyWorld],
    );
    assert.deepEqual(
      legacy.rows.map((row) => row.product_id),
      ['arroz', 'pan'],
    );
    assert.equal(
      (await client.query('SELECT 1 FROM game_food_effect WHERE world_id=$1', [legacyWorld]))
        .rowCount,
      0,
    );
    assert.equal(
      (await client.query("SELECT to_regclass('player_institution_membership') AS name")).rows[0]
        .name,
      'player_institution_membership',
    );
    const history = await client.query(`SELECT version FROM schema_migrations ORDER BY version`);
    assert.equal(history.rows.length, files.length, 'el historial queda completo y sin duplicados');
    const editorial = await client.query(
      `SELECT count(*)::int AS total FROM editorial_entry WHERE slug = 'migracion-0019'`,
    );
    assert.equal(editorial.rows[0].total, 1, 'la segunda ejecución no duplica el contenido');
    console.log(
      'RESULTADO: MIGRACIONES OK — 0016 → 0030, origen cerrado por FK, portal sobre 0024 y actualización desde 0021 con datos preservados',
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
