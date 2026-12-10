/**
 * Verifica la actualización 0017 → 0019 sobre una base que ya contiene
 * 0001–0017 y datos sintéticos de identidad, personaje y chat. Comprueba que
 * las tablas nuevas existen, que los datos previos sobreviven y que una
 * segunda ejecución reutiliza el historial sin duplicar migraciones.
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
  const before = files.filter((file) => file.version <= '0017');
  const upgrade = files.filter((file) => file.version > '0017');
  assert.equal(before.length, 17, 'deben existir 0001–0017');
  assert.equal(upgrade.length, 2, 'deben existir 0018 y 0019');
  assert.deepEqual(
    upgrade.map((file) => file.version),
    ['0018', '0019'],
    'la actualización debe ser aditiva y en orden',
  );

  const database = `migration_${RUN_ID}`;
  const externalUrl = process.env['NEMESIS_TEST_PG_URL'];
  let pool;
  let cleanup;

  if (externalUrl !== undefined && externalUrl.trim() !== '') {
    const admin = createPgPool({
      connectionString: externalUrl,
      maxConnections: 1,
      applicationName: 'migration-admin',
    });
    await admin.query(`CREATE DATABASE "${database}"`);
    const target = new URL(externalUrl);
    target.pathname = `/${database}`;
    pool = createPgPool({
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

    const tables = await client.query(
      `SELECT
         to_regclass('public.character_origin') IS NOT NULL AS origin,
         to_regclass('public.community_thread') IS NOT NULL AS threads,
         to_regclass('public.public_report') IS NOT NULL AS reports,
         to_regclass('public.public_suggestion') IS NOT NULL AS suggestions,
         to_regclass('public.player_presence') IS NOT NULL AS presence,
         to_regclass('public.admin_account') IS NOT NULL AS admin,
         to_regclass('public.editorial_entry') IS NOT NULL AS editorial`,
    );
    assert.deepEqual(tables.rows[0], {
      origin: true,
      threads: true,
      reports: true,
      suggestions: true,
      presence: true,
      admin: true,
      editorial: true,
    });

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
    assert.equal(resolved.rows[0].resolution, 'Revisado', '0019 añade resolución de reportes');

    await client.query(
      `INSERT INTO editorial_entry
         (entry_id, kind, slug, title, summary, body_markdown, category, author,
          status, published_at, created_by, updated_by)
       VALUES (gen_random_uuid(), 'news', 'migracion-0019',
               'Noticia de migración', 'Resumen sintético de la migración.',
               '# Contenido', 'general', 'Migración', 'published', now(),
               'migration-lab', 'migration-lab')`,
    );

    await runMigrations(sqlClientFrom(client), files);
    const history = await client.query(`SELECT version FROM schema_migrations ORDER BY version`);
    assert.equal(history.rows.length, files.length, 'el historial queda completo y sin duplicados');
    const editorial = await client.query(
      `SELECT count(*)::int AS total FROM editorial_entry WHERE slug = 'migracion-0019'`,
    );
    assert.equal(editorial.rows[0].total, 1, 'la segunda ejecución no duplica el contenido');
    console.log(
      'RESULTADO: MIGRACIONES OK — 0017 → 0019, datos preservados, tablas nuevas y checksum reutilizado',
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
