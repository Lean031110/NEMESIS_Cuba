import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import {
  EventLog,
  PostgresRuntimeStore,
  loadMigrations,
  parseMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { DurableDelivery } from '../../packages/kernel/dist/index.js';
const url = new URL(process.env.NEMESIS_TEST_PG_URL);
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.pathname, '/postgres');
const database = 'delivery_' + randomUUID().replaceAll('-', '');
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
      name: `${version}_kernel_delivery.sql`,
      sql: readFileSync(new URL('./delivery.sql', import.meta.url), 'utf8'),
    },
  ]);
  await runMigrations(db, plan);
  await runMigrations(db, plan);
  await a.query(
    `INSERT INTO runtime_world(id,tick,epoch_ms,tick_ms,seed,state_hash,state) SELECT id,0,0,60000,'seed',repeat('0',64),'{}' FROM unnest('{w,z}'::text[]) id;CREATE TABLE effects(id text PRIMARY KEY)`,
  );
  const runtime = new PostgresRuntimeStore(db),
    x = new DurableDelivery(db),
    y = new DurableDelivery(sqlClientFrom(b));
  const record = new EventLog('w').append({
    type: 'supply',
    version: 1,
    producer: 'omega',
    tick: 1,
    idempotencyKey: 'period',
    payload: { causationId: 'job-1', correlationId: 'day-1' },
  }).record;
  const publish = (consumers) =>
    runtime.transaction(async () => {
      await runtime.appendEvents('w', [record]);
      await x.enqueueInRuntimeTransaction('w', record, consumers);
    });
  await assert.rejects(publish(['']));
  assert.equal((await runtime.loadEvents('w')).length, 0);
  await publish(['a', 'b']);
  await publish(['a', 'b']);
  assert.equal((await runtime.loadEvents('w')).length, 1);
  const key = { world: 'w', event: record.id, consumer: 'a' };
  assert.equal(await y.claim({ ...key, world: 'z' }, 5000), null);
  const leases = (await Promise.all([x.claim(key, 5000), y.claim(key, 5000)])).filter(Boolean);
  assert.equal(leases.length, 1);
  const old = leases[0];
  const insert = async (tx, event) => {
    assert.equal(event.payload.causationId, 'job-1');
    await tx.query('INSERT INTO effects VALUES($1)', [event.id]);
  };
  await assert.rejects(
    x.settle(old, async (tx, event) => {
      await insert(tx, event);
      throw new Error('partial');
    }),
    /partial/,
  );
  assert.equal((await a.query('SELECT * FROM effects')).rowCount, 0);
  await a.query("UPDATE runtime_event_deliveries SET lease_until=now() WHERE consumer_id='a'");
  await assert.rejects(y.settle(old, insert), /perdida/);
  const restarted = new DurableDelivery(sqlClientFrom(await connect()));
  const current = await restarted.claim(key, 5000);
  assert.notEqual(old.fence, current.fence);
  assert.equal(await x.fail(old), false);
  await restarted.settle(current, insert);
  await assert.rejects(x.settle(current, insert), /perdida/);
  assert.equal((await a.query('SELECT * FROM effects')).rowCount, 1);
  const second = { ...key, consumer: 'b' };
  for (let i = 0; i < 5; i++) {
    const lease = await y.claim(second, 5000);
    assert.ok(lease);
    assert.ok(await y.fail(lease));
    assert.equal(await x.claim(second, 5000), null);
    await a.query("UPDATE runtime_event_deliveries SET available_at=now() WHERE consumer_id='b'");
  }
  assert.equal(
    (await a.query("SELECT state FROM runtime_event_deliveries WHERE consumer_id='b'")).rows[0]
      .state,
    'DEAD_LETTER',
  );
  console.log(
    'OK: migrador repetido, rollback, reintento, dos consumidores, contención, mundos, reinicio, caducidad, fencing, efecto único y dead-letter',
  );
} finally {
  await Promise.allSettled(clients.map((c) => c.end()));
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${database}`);
  } finally {
    await admin.end();
  }
}
