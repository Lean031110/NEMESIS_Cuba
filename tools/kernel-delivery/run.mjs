import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import {
  DurableWorker,
  createJob,
  EventLog,
  PostgresRuntimeStore,
  loadMigrations,
  parseMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import {
  createProjectionConsumer,
  DurableDelivery,
  RoutedRuntimeStore,
} from '../../packages/kernel/dist/index.js';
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
  const dead = {
    ...second,
    fence: (await a.query("SELECT fence::text FROM runtime_event_deliveries WHERE consumer_id='b'"))
      .rows[0].fence,
  };
  await assert.rejects(x.recoverDeadLetter(dead, ' '), /Motivo/);
  assert.deepEqual(
    (
      await Promise.all([
        x.recoverDeadLetter(dead, 'incidente lab'),
        y.recoverDeadLetter(dead, 'incidente lab'),
      ])
    ).sort(),
    [false, true],
  );
  assert.equal((await a.query('SELECT * FROM runtime_delivery_recovery')).rowCount, 1);
  const interrupted = await connect();
  interrupted.on('error', () => {});
  const lost = new DurableDelivery(sqlClientFrom(interrupted));
  const ticket = await lost.claim(second, 1000);
  assert.ok(ticket);
  const pid = (await interrupted.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
  await assert.rejects(
    lost.settle(ticket, async (tx) => {
      await tx.query("INSERT INTO effects VALUES('second')");
      await a.query('SELECT pg_terminate_backend($1, 2000)', [pid]);
    }),
  );
  assert.equal((await a.query("SELECT 1 FROM effects WHERE id='second'")).rowCount, 0);
  await a.query('SELECT pg_sleep(1.01)');
  const recovery = new DurableDelivery(sqlClientFrom(await connect()));
  const retry = await recovery.claim(second, 5000);
  assert.ok(retry);
  assert.equal(await x.fail(ticket), false);
  await recovery.settle(retry, async (tx) => {
    await tx.query("INSERT INTO effects VALUES('second')");
  });
  assert.equal(await x.claim(second, 5000), null);
  assert.equal(await x.recoverDeadLetter(dead, 'repetido'), false);
  assert.equal((await a.query('SELECT * FROM effects')).rowCount, 2);
  const catalog = [
    { type: 'supply', version: 1, consumer: 'region' },
    { type: 'supply', version: 2, consumer: 'national' },
  ];
  const routed = new RoutedRuntimeStore(db, catalog);
  await assert.rejects(routed.appendEvents('worker', [record]), /transacción/);
  const worker = new DurableWorker({
    store: routed,
    worldId: 'worker',
    owner: 'kernel',
    leaseMs: 10000,
    handlers: {
      publish(job, ctx) {
        const payload = { causationId: job.id, correlationId: 'day-2' };
        ctx.emit({ type: 'supply', version: 2, payload, key: 'first' });
        ctx.emit({
          type: 'supply',
          version: job.attempts === 1 ? 3 : 1,
          payload: job.attempts === 2 ? {} : payload,
          key: 'second',
        });
        ctx.publish({ topic: 'notice', payload, key: 'notice' });
      },
    },
  });
  await worker.ensureWorld('seed', 0, 60000);
  await worker.scheduleJob(
    createJob({
      id: 'job',
      subsystem: 'test',
      handler: 'publish',
      runAtTick: 0,
      payload: {},
      dedupeKey: 'once',
      maxAttempts: 4,
    }),
  );
  for (const tick of [0, 1]) {
    await worker.advanceWorldToNow(tick * 60000, { maxCatchUpTicks: 10 });
    assert.equal(await worker.runOnce(tick * 60000), 'failed');
    for (const table of ['runtime_events', 'runtime_event_deliveries', 'runtime_outbox'])
      assert.equal((await a.query(`SELECT 1 FROM ${table} WHERE world_id='worker'`)).rowCount, 0);
  }
  await worker.advanceWorldToNow(180000, { maxCatchUpTicks: 10 });
  assert.equal(await worker.runOnce(180000), 'executed');
  assert.equal(await worker.runOnce(180000), 'idle');
  assert.deepEqual(
    (
      await a.query(
        `SELECT e.version,d.consumer_id FROM runtime_events e JOIN runtime_event_deliveries d ON e.world_id=d.world_id AND e.id=d.event_id WHERE e.world_id='worker' ORDER BY e.version`,
      )
    ).rows,
    [
      { version: 1, consumer_id: 'region' },
      { version: 2, consumer_id: 'national' },
    ],
  );
  assert.equal((await a.query("SELECT 1 FROM runtime_outbox WHERE world_id='worker'")).rowCount, 1);
  const projection = (client, route) =>
    createProjectionConsumer(sqlClientFrom(client), route, async (tx, event) => {
      await tx.query('INSERT INTO effects VALUES($1)', [`supply:${event.version}`]);
    });
  assert.equal(await projection(a, catalog[0])('z', 5000), false);
  assert.equal(await projection(a, { ...catalog[0], version: 2 })('worker', 5000), false);
  for (const route of catalog) {
    const race = await Promise.all([
      projection(a, route)('worker', 5000),
      projection(b, route)('worker', 5000),
    ]);
    assert.deepEqual(race.sort(), [false, true]);
    assert.equal(await projection(await connect(), route)('worker', 5000), false);
  }
  assert.equal((await a.query("SELECT * FROM effects WHERE id LIKE 'supply:%'")).rowCount, 2);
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
