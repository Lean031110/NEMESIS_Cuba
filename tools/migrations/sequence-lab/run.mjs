/**
 * Laboratorio desechable de la secuencia canónica de migraciones propuesta en
 * docs/operations/MIGRATION_SEQUENCE_RECONCILIATION.md.
 *
 * No toca Neon ni ninguna base real: usa PostgreSQL 17/18 embebido o el
 * servicio desechable indicado por NEMESIS_TEST_PG_URL (CI).
 *
 * Comprueba:
 *  1. Los fixtures coinciden con su manifiesto (SHA-256) y con la fuente.
 *  2. Instalación desde cero: 0001 → 0043 y reejecución idempotente.
 *  3. Actualización desde 0032 con datos sintéticos: posición, ruta y NPC se
 *     conservan y las columnas nuevas toman su valor por defecto.
 *  4. Deriva de checksum detectada si cambia una migración ya aplicada.
 *  5. Fallo dentro de una migración deja la transacción y el historial en 0042.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  copyFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  startPostgres,
  makeClient,
  asSqlClient,
  REPO_ROOT,
} from '../../runtime-hardening-pg17/lib/pg.mjs';
import {
  checksumOf,
  loadMigrations,
  parseMigrations,
  runMigrations,
} from '../../../packages/runtime/dist/index.js';

const FIXTURE_DIR = path.join(REPO_ROOT, 'tools', 'migrations', 'sequence-lab', 'fixtures');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const evidenceArg = process.argv.indexOf('--evidence');
const evidencePath = evidenceArg === -1 ? null : process.argv[evidenceArg + 1];

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function validateFixtures() {
  const manifest = JSON.parse(readFileSync(path.join(FIXTURE_DIR, 'manifest.json'), 'utf8'));
  assert.equal(manifest.baseLast, '0032');
  assert.equal(manifest.migrations.length, 11);
  const canonicalNames = manifest.migrations.map((item) => item.canonical);
  assert.deepEqual(
    canonicalNames,
    [...canonicalNames].sort((a, b) => a.localeCompare(b)),
    'fixtures en orden canónico',
  );
  for (const item of manifest.migrations) {
    const sql = readFileSync(path.join(FIXTURE_DIR, `${item.canonical}.txt`), 'utf8');
    assert.equal(sha256(sql), item.checksum, `checksum de fixture ${item.canonical}`);
  }
  return manifest;
}

function assemble(manifest) {
  const dir = mkdtempSync(path.join(tmpdir(), 'nemesis-sequence-'));
  const mainFiles = readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith('.sql'));
  assert.equal(mainFiles.length, 32, 'main debe contener 0001–0032');
  assert.equal(mainFiles.sort().at(-1), '0032_continuous_world_clock.sql');
  for (const name of mainFiles) {
    copyFileSync(path.join(MIGRATIONS_DIR, name), path.join(dir, name));
  }
  for (const item of manifest.migrations) {
    copyFileSync(path.join(FIXTURE_DIR, `${item.canonical}.txt`), path.join(dir, item.canonical));
  }
  return dir;
}

async function connect(server, database) {
  const client = makeClient(server, database);
  await client.connect();
  return client;
}

async function createDatabase(server, name) {
  const admin = await connect(server, 'postgres');
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
}

async function main() {
  const manifest = validateFixtures();
  const assembled = assemble(manifest);
  const files = loadMigrations(assembled);
  assert.equal(files.length, 43);
  assert.equal(files.at(-1).version, '0043');
  const base = files.filter((file) => file.version <= '0032');

  const server = await startPostgres({ database: 'seq_lab' });
  const evidence = {
    postgres: server.version ?? null,
    canonicalLast: files.at(-1).name,
    fixtures: manifest.migrations.map((item) => ({
      canonical: item.canonical,
      pr: item.pr,
      sourceFile: item.sourceFile,
      head: item.head,
      checksum: item.checksum,
    })),
    fresh: null,
    upgrade: null,
    checksumDrift: null,
    rollback: null,
  };

  try {
    // 1) Instalación desde cero y reejecución idempotente.
    await createDatabase(server, 'seq_fresh');
    let client = await connect(server, 'seq_fresh');
    const fresh = await runMigrations(asSqlClient(client), files);
    assert.equal(fresh.applied.length, 43);
    assert.equal(fresh.applied.at(-1), '0043_npc_activity_buying.sql');
    const again = await runMigrations(asSqlClient(client), files);
    assert.equal(again.applied.length, 0);
    assert.equal(again.pending.length, 0);
    const history = await client.query(
      `SELECT count(*)::int AS total, min(version) AS first, max(version) AS last
         FROM schema_migrations`,
    );
    assert.deepEqual(
      { total: history.rows[0].total, first: history.rows[0].first, last: history.rows[0].last },
      { total: 43, first: '0001', last: '0043' },
    );
    evidence.fresh = { applied: fresh.applied.length, history: history.rows[0] };
    await client.end();

    // 2) Actualización desde 0032 con datos sintéticos.
    await createDatabase(server, 'seq_upgrade');
    client = await connect(server, 'seq_upgrade');
    await runMigrations(asSqlClient(client), base);
    const worldId = 'mig-canary';
    await client.query(
      `INSERT INTO world_player_state
         (world_id, player_id, x_milli, y_milli, facing, last_move_at_ms)
       VALUES ($1, 'p1', 100, 200, 'north', 1)`,
      [worldId],
    );
    await client.query(
      `INSERT INTO player_movement_route
         (world_id, player_id, route_id, status, destination_x_milli,
          destination_y_milli, path, route_length_milli, travelled_milli,
          started_at_ms, last_advanced_at_ms)
       VALUES ($1, 'p1', 'route-1', 'active', 100, 200, '[]'::jsonb, 0, 0, 1, 1)`,
      [worldId],
    );
    await client.query(
      `INSERT INTO npc_agent (world_id, npc_id, display_name, location_id, state)
       VALUES ($1, 'n1', 'NPC', 'casa-de-barrio', '{}'::jsonb)`,
      [worldId],
    );
    const upgrade = await runMigrations(asSqlClient(client), files);
    assert.equal(upgrade.applied.length, 11);
    assert.equal(upgrade.applied.at(-1), '0043_npc_activity_buying.sql');
    const row = await client.query(
      `SELECT x_milli, y_milli, facing, version, municipality_code, scene_id, zone_id
         FROM world_player_state WHERE world_id = $1 AND player_id = 'p1'`,
      [worldId],
    );
    assert.equal(Number(row.rows[0].x_milli), 100);
    assert.equal(Number(row.rows[0].y_milli), 200);
    assert.equal(row.rows[0].facing, 'north');
    assert.equal(row.rows[0].municipality_code, '2301');
    assert.equal(row.rows[0].scene_id, 'barrio-primer-encuentro');
    assert.equal(row.rows[0].zone_id, 'barrio-primer-encuentro');
    const route = await client.query(
      `SELECT zone_id, status FROM player_movement_route WHERE route_id = 'route-1'`,
    );
    assert.equal(route.rows[0].zone_id, 'barrio-primer-encuentro');
    assert.equal(route.rows[0].status, 'active');
    const npc = await client.query(
      `SELECT display_name FROM npc_agent WHERE world_id = $1 AND npc_id = 'n1'`,
      [worldId],
    );
    assert.equal(npc.rows[0].display_name, 'NPC');
    const tables = await client.query(
      `SELECT count(*)::int AS total FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN (
            'player_geography_travel', 'npc_dialogue_session', 'npc_dialogue_turn',
            'npc_social_bond', 'npc_social_encounter', 'world_narrative_state',
            'world_storylet_log', 'world_safety_heartbeat', 'npc_market_quote',
            'state_service_request', 'state_policy_cycle', 'state_legitimacy_snapshot',
            'npc_household', 'npc_household_member', 'npc_work_shift'
          )`,
    );
    assert.equal(tables.rows[0].total, 15);
    evidence.upgrade = {
      applied: upgrade.applied.length,
      preserved: row.rows[0],
      newTables: tables.rows[0].total,
    };

    // 3) Deriva de checksum en una migración ya aplicada.
    const tampered = parseMigrations(
      files.map((file) => ({
        name: file.name,
        sql: file.name === '0043_npc_activity_buying.sql' ? `${file.sql}\n-- tampered\n` : file.sql,
      })),
    );
    await assert.rejects(() => runMigrations(asSqlClient(client), tampered), /checksum distinto/);
    evidence.checksumDrift = 'detectada';
    await client.end();

    // 4) Rollback atómico: el fallo de 0043 no deja cambios ni fila de historial.
    await createDatabase(server, 'seq_rollback');
    client = await connect(server, 'seq_rollback');
    const upTo42 = files.filter((file) => file.version <= '0042');
    await runMigrations(asSqlClient(client), upTo42);
    const badSql = `${readFileSync(path.join(assembled, '0043_npc_activity_buying.sql'), 'utf8')}\nSELECT 1/0;\n`;
    const bad = {
      version: '0043',
      name: '0043_npc_activity_buying.sql',
      sql: badSql,
      checksum: checksumOf(badSql),
    };
    await assert.rejects(
      () => runMigrations(asSqlClient(client), [...upTo42, bad]),
      /falló la migración 0043_npc_activity_buying\.sql/,
    );
    const rollback = await client.query(
      `SELECT count(*)::int AS total, max(version) AS last FROM schema_migrations`,
    );
    assert.equal(rollback.rows[0].last, '0042');
    assert.equal(rollback.rows[0].total, 42);
    const constraint = await client.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conrelid = 'npc_agent'::regclass
          AND conname = 'npc_agent_activity_kind_check'`,
    );
    assert.ok(constraint.rows[0]?.def, 'la restricción previa de 0042 sigue presente');
    assert.ok(
      !constraint.rows[0].def.includes("'buying'"),
      '0043 no dejó su valor nuevo tras el rollback',
    );
    evidence.rollback = { last: rollback.rows[0].last, constraintRestored: true };
    await client.end();

    console.log('SECUENCIA CANÓNICA OK — 0001 → 0043 en PG real');
    console.log(JSON.stringify(evidence, null, 2));
    if (evidencePath !== null) {
      writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`);
    }
  } finally {
    await server.stop();
    rmSync(assembled, { recursive: true, force: true });
  }
}

await main();
