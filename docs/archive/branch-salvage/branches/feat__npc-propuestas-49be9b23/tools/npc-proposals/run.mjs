import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import {
  loadMigrations,
  parseMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { propose, archive } from './propose.mjs';
const url = new URL(process.env.NEMESIS_TEST_PG_URL);
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.pathname, '/postgres');
const database = 'proposal_' + randomUUID().replaceAll('-', '');
const admin = new Client({ connectionString: url.href });
await admin.connect();
const clients = [];
async function connect() {
  const c = new Client({ connectionString: url.href });
  await c.connect();
  clients.push(c);
  return c;
}
try {
  await admin.query(`CREATE DATABASE ${database}`);
  url.pathname = '/' + database;
  const a = await connect(),
    b = await connect(),
    db = sqlClientFrom(a);
  const base = loadMigrations('db/migrations');
  await runMigrations(db, base);
  const version = String(Number(base.at(-1).version) + 1).padStart(4, '0');
  const plan = parseMigrations([
    ...base,
    {
      name: `${version}_npc_proposals.sql`,
      sql: readFileSync(new URL('./proposals.sql', import.meta.url), 'utf8'),
    },
  ]);
  await runMigrations(db, plan);
  await runMigrations(db, plan);
  const decision = randomUUID();
  await a.query(
    `INSERT INTO npc_agent(world_id,npc_id,display_name,location_id,state) VALUES ('w','n','N','l','{}'),('z','n','N','l','{}'),('w','m','M','l','{}')`,
  );
  await a.query(
    `INSERT INTO npc_decision_log(world_id,id,npc_id,decision,perception,policy_version) VALUES('w',$1,'n','{}','{}','npc-v1')`,
    [decision],
  );
  const input = {
    world: 'w',
    npc: 'n',
    decision,
    kind: 'food_subsidy',
    summary: 'Revisar disponibilidad de alimentos',
  };
  await assert.rejects(propose(a, { ...input, world: 'z' }), { code: '23503' });
  await assert.rejects(propose(a, { ...input, npc: 'm' }), { code: '23503' });
  await assert.rejects(propose(a, { ...input, kind: 'transfer' }), { code: '23514' });
  await a.query('BEGIN');
  assert.equal(await propose(a, input), 'created');
  await a.query('ROLLBACK');
  assert.deepEqual((await Promise.all([propose(a, input), propose(b, input)])).sort(), [
    'created',
    'replayed',
  ]);
  await assert.rejects(propose(b, { ...input, kind: 'public_works' }), /incompatible/);
  assert.equal(await propose(await connect(), input), 'replayed');
  await assert.rejects(a.query('DELETE FROM npc_decision_log WHERE id=$1', [decision]), {
    code: /^(23503|23001)$/,
    constraint: 'npc_policy_origin',
  });
  assert.equal(
    (await a.query('SELECT 1 FROM npc_decision_log WHERE id=$1', [decision])).rowCount,
    1,
  );
  assert.equal((await a.query('SELECT * FROM npc_policy_proposal')).rowCount, 1);
  // A non-owner with direct INSERT still cannot bypass the per-world policy.
  const role = 'lab_' + randomUUID().replaceAll('-', '');
  await a.query('BEGIN');
  try {
    await a.query(`CREATE ROLE ${role} NOLOGIN`);
    await a.query(
      `GRANT SELECT ON npc_policy_proposal,npc_proposal_reviewer,npc_proposal_archive TO ${role}`,
    );
    await a.query(`GRANT INSERT ON npc_proposal_archive TO ${role}`);
    await a.query(`SET LOCAL SESSION AUTHORIZATION ${role}`);
    await assert.rejects(
      a.query(
        "INSERT INTO npc_proposal_archive(world_id,decision_id,reason) VALUES ('w',$1,'sin permiso')",
        [decision],
      ),
      { code: '42501' },
    );
  } finally {
    await a.query('ROLLBACK');
  }
  // Un revisor autorizado solo añade un recibo: no puede reescribir o purgar la cadena.
  await a.query('BEGIN');
  try {
    await a.query(`CREATE ROLE ${role} NOLOGIN`);
    await a.query(
      `GRANT SELECT ON npc_policy_proposal,npc_proposal_reviewer,npc_proposal_archive TO ${role}`,
    );
    await a.query(`GRANT INSERT ON npc_proposal_archive TO ${role}`);
    await a.query(`INSERT INTO npc_proposal_reviewer VALUES ('w',$1,'food_subsidy')`, [role]);
    await a.query(`SET LOCAL SESSION AUTHORIZATION ${role}`);
    const input = { world: 'w', decision, reason: 'Revisión sin ejecución' };
    assert.equal(await archive(a, input), 'archived');
    assert.equal(await archive(a, input), 'replayed');
    for (const sql of [
      'DELETE FROM npc_proposal_archive',
      "UPDATE npc_proposal_archive SET reason='otro'",
      'DELETE FROM npc_policy_proposal',
      'DELETE FROM npc_decision_log',
      'DELETE FROM npc_agent',
    ]) {
      await a.query('SAVEPOINT attempted_purge');
      await assert.rejects(a.query(sql), { code: '42501' });
      await a.query('ROLLBACK TO attempted_purge');
    }
    assert.equal(
      (await a.query('SELECT 1 FROM npc_proposal_archive WHERE reviewer=session_user')).rowCount,
      1,
    );
  } finally {
    await a.query('ROLLBACK');
  }
  const request = { world: 'w', decision, reason: 'Sin ejecución' };
  await assert.rejects(archive(a, request), /autorización/);
  await a.query(
    "INSERT INTO npc_proposal_reviewer VALUES ('z',session_user,'food_subsidy'),('w',session_user,'public_works')",
  );
  await assert.rejects(archive(a, request), /autorización/);
  await a.query("INSERT INTO npc_proposal_reviewer VALUES ('w',session_user,'food_subsidy')");
  assert.deepEqual((await Promise.all([archive(a, request), archive(b, request)])).sort(), [
    'archived',
    'replayed',
  ]);
  await assert.rejects(archive(a, { ...request, reason: 'otro' }), /incompatible/);
  await a.query('DELETE FROM npc_proposal_reviewer');
  await assert.rejects(archive(b, request), /autorización/);
  await a.query("UPDATE npc_agent SET active=false WHERE npc_id='n' AND world_id='w'");
  assert.equal(await propose(b, input), 'replayed');
  await assert.rejects(propose(b, { ...input, decision: randomUUID() }), /inactivo/);
  await assert.rejects(
    a.query('DELETE FROM npc_policy_proposal WHERE decision_id=$1', [decision]),
    { code: /^(23503|23001)$/, constraint: 'npc_proposal_archive_world_id_decision_id_fkey' },
  );
  assert.equal(
    (
      await a.query(
        "SELECT 1 FROM npc_proposal_archive WHERE reviewer=session_user AND reason='Sin ejecución'",
      )
    ).rowCount,
    1,
  );
  console.log(
    'OK: aislamiento, origen, operación rechazada, rollback, carrera, conflicto, reconexión y conservación',
  );
} finally {
  await Promise.allSettled(clients.map((c) => c.end()));
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${database}`);
  } finally {
    await admin.end();
  }
}
