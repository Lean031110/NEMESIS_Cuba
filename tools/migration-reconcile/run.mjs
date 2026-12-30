/**
 * Ensayo de la secuencia de migraciones #139 → #142 sobre PostgreSQL real.
 *
 * Escenario A: main 0001–0032 + las migraciones de esta rama 0033–0040.
 * Escenario B: main 0001–0032 + #139 0033/0034 + las migraciones de esta rama
 * renumeradas EN MEMORIA a 0035–0042. No se renombra ningún archivo de
 * producto: el dueño decide la secuencia. El ensayo comprueba datos, checksums,
 * reejecución y rollback atómico antes de proponerla.
 */
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import {
  checksumOf,
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import {
  createDatabase,
  makeClient,
  REPO_ROOT,
  startPostgres,
} from '../runtime-hardening-pg17/lib/pg.mjs';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const FIXTURE_DIR = path.join(import.meta.dirname, 'fixtures', 'pr139');
const MANIFEST = JSON.parse(await readFile(path.join(FIXTURE_DIR, 'manifest.json'), 'utf8'));
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const WORLD = 'migration-reconcile';
const PLAYER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACCOUNT_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const NPC_ID = 'npc-migration-reconcile';

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

async function fixtureFiles() {
  const compare = (left, right) => (left < right ? -1 : left > right ? 1 : 0);
  const names = (await readdir(FIXTURE_DIR)).filter((name) => name.endsWith('.sql')).sort(compare);
  assert.deepEqual(names, Object.keys(MANIFEST.files).sort(compare), 'fixtures #139 incompletas');
  return Promise.all(
    names.map(async (name) => {
      const sql = await readFile(path.join(FIXTURE_DIR, name), 'utf8');
      const checksum = checksumOf(sql);
      assert.equal(checksum, MANIFEST.files[name], `fixture #139 alterada: ${name}`);
      return { version: name.slice(0, 4), name, sql, checksum };
    }),
  );
}

function renumber(files, firstVersion) {
  const first = Number(firstVersion);
  return files.map((file, index) => {
    const version = String(first + index).padStart(4, '0');
    return {
      ...file,
      version,
      name: `${version}${file.name.slice(4)}`,
    };
  });
}

function migrationName(files, version) {
  return files.find((file) => file.version === version)?.name ?? null;
}

async function seedBeforeUpgrade(client) {
  await client.query(
    `INSERT INTO account
       (account_id, username, username_normalized, email, email_normalized, password_hash)
     VALUES ($1, 'reconcile_player', 'reconcile_player',
             'reconcile@example.invalid', 'reconcile@example.invalid', repeat('x', 32))`,
    [ACCOUNT_ID],
  );
  await client.query(
    `INSERT INTO character (character_id, account_id, name, world_id)
     VALUES ($1, $2, 'Conciliación', $3)`,
    [PLAYER_ID, ACCOUNT_ID, WORLD],
  );
  await client.query(
    `INSERT INTO world_player_state
       (world_id, player_id, x_milli, y_milli, facing, last_move_at_ms)
     VALUES ($1, $2, 5500, 5700, 'south', 1798333200000)`,
    [WORLD, PLAYER_ID],
  );
  await client.query(
    `INSERT INTO player_movement_route
       (world_id, player_id, route_id, status, destination_x_milli, destination_y_milli,
        path, route_length_milli, travelled_milli, started_at_ms, last_advanced_at_ms)
     VALUES ($1, $2, 'route-reconcile', 'active', 5500, 5700,
             '[]'::jsonb, 0, 0, 1798333200000, 1798333200000)`,
    [WORLD, PLAYER_ID],
  );
  await client.query(
    `INSERT INTO npc_agent (world_id, npc_id, display_name, location_id, state)
     VALUES ($1, $2, 'NPC de conciliación', 'bodega-la-esquina', '{"needs":[]}'::jsonb)`,
    [WORLD, NPC_ID],
  );
  await client.query(
    `INSERT INTO player_presence (presence_id, character_id, expires_at)
     VALUES (gen_random_uuid(), $1, now() + interval '5 minutes')`,
    [PLAYER_ID],
  );
}

async function seedSnapshot(client, hasZoneColumns) {
  const state = await client.query(
    `SELECT player_id, x_milli::text, y_milli::text, facing,
            ${hasZoneColumns ? 'zone_id' : "'sin-columna'"} AS zone_id
       FROM world_player_state WHERE world_id = $1 AND player_id = $2`,
    [WORLD, PLAYER_ID],
  );
  const route = await client.query(
    `SELECT route_id, status,
            ${hasZoneColumns ? 'zone_id' : "'sin-columna'"} AS zone_id
       FROM player_movement_route WHERE world_id = $1 AND player_id = $2`,
    [WORLD, PLAYER_ID],
  );
  const npc = await client.query(
    `SELECT display_name FROM npc_agent WHERE world_id = $1 AND npc_id = $2`,
    [WORLD, NPC_ID],
  );
  const presence = await client.query(
    `SELECT count(*)::int AS total FROM player_presence WHERE character_id = $1`,
    [PLAYER_ID],
  );
  assert.ok(state.rows[0] !== undefined, 'la posición previa debe sobrevivir');
  assert.ok(route.rows[0] !== undefined, 'la ruta previa debe sobrevivir');
  assert.equal(npc.rows[0]?.display_name, 'NPC de conciliación');
  assert.equal(presence.rows[0]?.total, 1);
  return {
    state: state.rows[0],
    route: route.rows[0],
  };
}

async function tableExists(client, name) {
  const result = await client.query(`SELECT to_regclass($1) AS name`, [`public.${name}`]);
  return result.rows[0]?.name !== null;
}

async function assertRollback(client, files) {
  const version = String(Number(files.at(-1)?.version ?? '0000') + 1).padStart(4, '0');
  const probe = {
    version,
    name: `${version}_rollback_probe.sql`,
    sql: 'CREATE TABLE migration_reconcile_rollback_probe (id integer PRIMARY KEY);\nSELECT 1/0;',
    checksum: checksumOf(
      'CREATE TABLE migration_reconcile_rollback_probe (id integer PRIMARY KEY);\nSELECT 1/0;',
    ),
  };
  await assert.rejects(
    () => runMigrations(sqlClientFrom(client), [...files, probe]),
    /falló la migración 00\d+_rollback_probe\.sql/,
  );
  assert.equal(
    await tableExists(client, 'migration_reconcile_rollback_probe'),
    false,
    'el rollback debe retirar la tabla de la migración fallida',
  );
  const applied = await client.query(
    `SELECT count(*)::int AS total FROM schema_migrations WHERE version = $1`,
    [version],
  );
  assert.equal(applied.rows[0]?.total, 0, 'el rollback no debe registrar la migración fallida');
}

async function runScenario({ server, database, files, base, hasZoneColumns, expectedCount }) {
  await createDatabase(server, database);
  const pool = createPgPool({
    connectionString: connectionString(server, database),
    maxConnections: 2,
    applicationName: `migration-reconcile-${database}`,
  });
  pool.on('error', (error) => {
    if (error.code !== '57P01') console.error(`pool: ${error.message}`);
  });
  const client = await pool.connect();
  try {
    await runMigrations(sqlClientFrom(client), base);
    const baseRows = await client.query(
      `SELECT version, name, checksum FROM schema_migrations ORDER BY version`,
    );
    assert.equal(baseRows.rows.length, 32, 'la base viva de main debe llegar a 0032');
    await seedBeforeUpgrade(client);
    const before = await seedSnapshot(client, false);

    const report = await runMigrations(sqlClientFrom(client), files);
    assert.deepEqual(report.pending, []);
    assert.equal(
      report.applied[0],
      migrationName(files, '0033'),
      'la primera migración aplicada debe ser la 0033',
    );

    const after = await seedSnapshot(client, hasZoneColumns);
    for (const key of ['player_id', 'x_milli', 'y_milli', 'facing']) {
      assert.equal(after.state[key], before.state[key], `la posición ${key} no se altera`);
    }
    assert.equal(after.route.route_id, before.route.route_id);
    assert.equal(after.route.status, before.route.status);

    if (hasZoneColumns) {
      assert.equal(after.state.zone_id, 'barrio-primer-encuentro');
      assert.equal(after.route.zone_id, 'barrio-primer-encuentro');
    }

    const history = await client.query(
      `SELECT version, name, checksum FROM schema_migrations ORDER BY version`,
    );
    for (const row of baseRows.rows) {
      const current = history.rows.find((item) => item.version === row.version);
      assert.deepEqual(current, row, `el checksum histórico de ${row.version} cambia`);
    }
    assert.equal(
      history.rows.length,
      expectedCount,
      'el número de migraciones aplicadas debe coincidir con la secuencia',
    );

    await client.query(
      `INSERT INTO npc_dialogue_session
         (world_id, player_id, npc_id, content_version, memory, turn_index)
       VALUES ($1, $2, $3, '0123456789abcdef', $4::jsonb, 0)`,
      [WORLD, PLAYER_ID, NPC_ID, JSON.stringify({ turnIndex: 0 })],
    );
    for (const table of [
      'npc_social_bond',
      'world_narrative_state',
      'world_safety_heartbeat',
      'npc_market_quote',
      'state_service_request',
      'npc_household',
      'npc_work_shift',
    ]) {
      assert.equal(await tableExists(client, table), true, `falta la tabla ${table}`);
    }

    const replay = await runMigrations(sqlClientFrom(client), files);
    assert.deepEqual(replay.applied, [], 'reejecutar no aplica nada');
    assert.equal(replay.pending.length, 0);

    await assertRollback(client, files);

    return {
      database,
      applied: report.applied,
      migrations: history.rows.length,
      before,
      after,
      first: report.applied[0],
    };
  } finally {
    client.release();
    await pool.end();
  }
}

async function dropDatabase(server, database) {
  const admin = makeClient(server, 'postgres');
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
  } finally {
    await admin.end();
  }
}

async function main() {
  const files = loadMigrations(MIGRATIONS_DIR);
  const base = files.filter((file) => file.version <= '0032');
  const ours = files.filter((file) => file.version >= '0033');
  assert.equal(base.length, 32, 'faltan migraciones base de main');
  assert.deepEqual(
    ours.map((file) => file.version),
    ['0033', '0034', '0035', '0036', '0037', '0038', '0039', '0040'],
    'las migraciones de la rama deben ser 0033–0040',
  );

  const predecessor = await fixtureFiles();
  assert.deepEqual(
    predecessor.map((file) => file.version),
    ['0033', '0034'],
    'la fixture de #139 debe ocupar 0033/0034',
  );
  const renumbered = renumber(ours, '0035');
  assert.deepEqual(
    renumbered.map((file) => file.name),
    [
      '0035_npc_dialogue.sql',
      '0036_npc_social_bonds.sql',
      '0037_world_narrative.sql',
      '0038_world_safety_heartbeat.sql',
      '0039_npc_market_quotes.sql',
      '0040_state_intelligence.sql',
      '0041_npc_employment_households.sql',
      '0042_npc_activity_buying.sql',
    ],
    'la renumeración en memoria debe ser determinista',
  );

  const server = await startPostgres({ database: `migration_reconcile_${RUN_ID}_a` });
  const directDatabase = `migration_reconcile_${RUN_ID}_a`;
  const afterDatabase = `migration_reconcile_${RUN_ID}_b`;
  try {
    const direct = await runScenario({
      server,
      database: directDatabase,
      files: [...base, ...ours],
      base,
      hasZoneColumns: false,
      expectedCount: 40,
    });
    const after139 = await runScenario({
      server,
      database: afterDatabase,
      files: [...base, ...predecessor, ...renumbered],
      base,
      hasZoneColumns: true,
      expectedCount: 42,
    });
    const summary = {
      direct: { migrations: direct.migrations, first: direct.first },
      after139: { migrations: after139.migrations, first: after139.first },
      baseChecksums: '0001–0032 intactos',
      dataPreserved: true,
      rollback: 'atómico',
      predecessor: {
        pullRequest: MANIFEST.sourcePullRequest,
        sha: MANIFEST.sourceSha,
      },
      mapping: Object.fromEntries(ours.map((file, index) => [file.name, renumbered[index].name])),
    };
    process.stdout.write(`MIGRACIÓN RECONCILIADA OK — ${JSON.stringify(summary)}\n`);
  } finally {
    await dropDatabase(server, directDatabase);
    await dropDatabase(server, afterDatabase);
    await server.stop();
  }
}

try {
  await main();
} catch (error) {
  console.error(`MIGRACIÓN RECONCILIADA FALLÓ — ${String(error)}`);
  process.exitCode = 1;
}
