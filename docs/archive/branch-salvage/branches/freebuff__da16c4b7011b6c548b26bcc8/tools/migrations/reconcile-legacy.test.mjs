/**
 * Regresión de la reconciliación del historial heredado PR #44 (0018/0019).
 *
 * Reproduce en PostgreSQL real una base con 0001–0017 canónicas y el linaje
 * antiguo del portal (0018_public_portal, 0019_admin_presence_editorial), con
 * datos sintéticos de personaje, origen, hilo comunitario, reporte y nota.
 * Comprueba que:
 * - el migrador falla antes de reconciliar (nombre distinto para 0018);
 * - `--inspect` no escribe nada;
 * - la reconciliación aplica 0018–0031 reales, conserva datos, archiva el
 *   historial heredado y es idempotente;
 * - una segunda ejecución no duplica filas ni migraciones.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  parseMigrations,
  planMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import {
  LEGACY_MANIFEST,
  inspectLegacy,
  reconcileLegacyPortal,
} from './reconcile-legacy-portal.mjs';

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

async function legacyFiles(canonical) {
  const fixturesDir = path.join(REPO_ROOT, 'tools', 'migrations', 'fixtures', 'legacy-pr44');
  const legacy = await Promise.all(
    Object.values(LEGACY_MANIFEST).map(async (entry) => ({
      name: entry.name,
      sql: await readFile(path.join(fixturesDir, entry.name), 'utf8'),
    })),
  );
  return parseMigrations([
    ...canonical
      .filter((file) => file.version <= '0017')
      .map((file) => ({ name: file.name, sql: file.sql })),
    ...legacy,
  ]);
}

test('reconciliación PR #44: falla antes, inspecciona sin escribir y migra sin perder datos', async () => {
  const database = `reconcile_${Date.now().toString(36)}`;
  const server = await startPostgres({ database });
  const pool = createPgPool({
    connectionString: connectionString(server, database),
    maxConnections: 4,
    applicationName: 'reconcile-legacy-test',
  });
  try {
    const canonical = loadMigrations(path.join(REPO_ROOT, 'db', 'migrations'));
    const legacy = await legacyFiles(canonical);
    assert.equal(legacy.length, 19, 'el linaje heredado tiene 19 migraciones');
    assert.equal(
      legacy[17].checksum,
      LEGACY_MANIFEST['0018'].checksum,
      'el fixture 0018 coincide con el checksum histórico',
    );

    const client = await pool.connect();
    try {
      await runMigrations(sqlClientFrom(client), legacy);
      const seeded = await client.query(
        `WITH a AS (
           INSERT INTO account (account_id, username, username_normalized, email,
                                email_normalized, password_hash)
           VALUES (gen_random_uuid(), 'legacy_player', 'legacy_player',
                   'legacy@example.invalid', 'legacy@example.invalid', repeat('x', 32))
           RETURNING account_id
         ), c AS (
           INSERT INTO character (character_id, account_id, name, world_id)
           SELECT gen_random_uuid(), account_id, 'Heredado', 'reconcile-lab' FROM a
           RETURNING character_id
         ), o AS (
           INSERT INTO character_origin
             (world_id, character_id, province_id, municipality_id, catalog_version)
           SELECT 'reconcile-lab', character_id, 'cu-camaguey',
                  'cu-camaguey-carlos-m-de-cespedes', 'v1'
             FROM c
         ), t AS (
           INSERT INTO community_thread
             (thread_id, slug, category, title, body, author_character_id)
           SELECT gen_random_uuid(), 'hilo-heredado-001', 'general',
                  'Hilo heredado', 'Cuerpo suficientemente largo del hilo heredado.',
                  character_id
             FROM c
           RETURNING thread_id
         ), r AS (
           INSERT INTO public_report
             (report_id, tracking_code, reporter_character_id, category, title, description)
           SELECT gen_random_uuid(), 'NC-ABC12345', character_id, 'visual',
                  'Reporte heredado', 'Descripción suficientemente larga del reporte heredado.'
             FROM c
           RETURNING report_id
         )
         INSERT INTO public_report_note (note_id, report_id, author_id, body)
         SELECT gen_random_uuid(), report_id, 'legacy-admin', 'Nota interna heredada' FROM r
         RETURNING note_id`,
      );
      assert.ok(seeded.rows[0].note_id);
    } finally {
      client.release();
    }

    // El migrador canónico debe rechazar el historial heredado.
    assert.throws(
      () => planMigrations(canonical, legacy),
      /nombre distinto para la migración 0018: aplicada 0018_public_portal\.sql/,
    );

    const before = await inspectLegacy(pool, canonical);
    assert.equal(before.state, 'legacy_pr44_pending');
    assert.equal(before.canAutoReconcile, true);
    assert.equal(before.legacyMatch, true);
    assert.equal(before.archived, 0);

    const dry = await reconcileLegacyPortal({ pool, files: canonical, apply: false });
    assert.equal(dry.reconciliation, 'dry-run');
    const stillLegacy = await inspectLegacy(pool, canonical);
    assert.equal(stillLegacy.state, 'legacy_pr44_pending', 'la inspección no escribe');

    const lines = [];
    const applied = await reconcileLegacyPortal({
      pool,
      files: canonical,
      apply: true,
      log: (line) => lines.push(line),
    });
    assert.equal(applied.reconciliation, 'applied');
    assert.equal(applied.report.state, 'canonical_complete');
    assert.deepEqual(applied.report.pending, []);

    const verifyClient = await pool.connect();
    try {
      const history = await verifyClient.query(
        'SELECT version, name, checksum FROM schema_migrations ORDER BY version',
      );
      assert.equal(history.rows.length, canonical.length);
      assert.equal(history.rows[17].name, '0018_notifications.sql');
      assert.equal(history.rows[18].name, '0019_notification_retention_and_chat_mute.sql');
      assert.equal(history.rows.at(-1).name, '0031_continuous_clock_and_siesta.sql');

      const archived = await verifyClient.query(
        'SELECT version, name, checksum FROM schema_migrations_legacy ORDER BY version',
      );
      assert.deepEqual(
        archived.rows.map((row) => [row.version, row.name, String(row.checksum).trim()]),
        [
          ['0018', LEGACY_MANIFEST['0018'].name, LEGACY_MANIFEST['0018'].checksum],
          ['0019', LEGACY_MANIFEST['0019'].name, LEGACY_MANIFEST['0019'].checksum],
        ],
      );

      const data = await verifyClient.query(
        `SELECT
           (SELECT count(*)::int FROM community_thread WHERE slug = 'hilo-heredado-001') AS threads,
           (SELECT count(*)::int FROM public_report WHERE tracking_code = 'NC-ABC12345') AS reports,
           (SELECT count(*)::int FROM public_report_note WHERE body = 'Nota interna heredada') AS notes,
           (SELECT count(*)::int FROM character_origin WHERE municipality_id = 'cu-camaguey-carlos-m-de-cespedes') AS origins,
           (SELECT origin_territory_id FROM character WHERE name = 'Heredado') AS origin_id,
           (SELECT count(*)::int FROM legacy_0018_character_origin) AS legacy_origins,
           (SELECT count(*)::int FROM legacy_0019_public_report_note) AS legacy_notes,
           (SELECT count(*)::int FROM staging_reconciliation_log) AS log_rows`,
      );
      assert.deepEqual(data.rows[0], {
        threads: 1,
        reports: 1,
        notes: 1,
        origins: 1,
        origin_id: 'cu-camaguey',
        legacy_origins: 1,
        legacy_notes: 1,
        log_rows: 1,
      });

      // El esquema canónico acepta escrituras nuevas en las tablas reconciliadas.
      const fresh = await verifyClient.query(
        `INSERT INTO community_thread
           (thread_id, slug, category, title, body, author_character_id)
         SELECT gen_random_uuid(), 'hilo-canonico-002', 'general',
                'Hilo canónico', 'Cuerpo suficientemente largo del hilo canónico.',
                character_id
           FROM character WHERE name = 'Heredado'
         RETURNING thread_id`,
      );
      assert.ok(fresh.rows[0].thread_id);

      // No queda ninguna pausa abierta ni compensación de siesta tras 0031.
      const normalized = await verifyClient.query(
        `SELECT
           (SELECT count(*)::int FROM game_world_clock WHERE paused_at_ms IS NOT NULL) AS paused,
           (SELECT count(*)::int FROM game_clock_pause WHERE end_ms IS NULL) AS open_pauses`,
      );
      assert.deepEqual(normalized.rows[0], { paused: 0, open_pauses: 0 });
    } finally {
      verifyClient.release();
    }

    const again = await reconcileLegacyPortal({ pool, files: canonical, apply: true });
    assert.equal(again.reconciliation, 'already-complete');
    const counts = await pool.query(
      `SELECT (SELECT count(*)::int FROM community_thread) AS threads,
              (SELECT count(*)::int FROM staging_reconciliation_log) AS log_rows`,
    );
    assert.deepEqual(counts.rows[0], { threads: 2, log_rows: 1 });
  } finally {
    await pool.end();
    await server.stop();
  }
});
