import { assert, makeClient, asSqlClient, readMigrationSql } from '../lib/harness-imports.mjs';

export async function run(suite, env) {
  const migration = readMigrationSql();

  await suite.test('el servidor es PostgreSQL 17/18 real (nunca PGlite)', async () => {
    const client = makeClient(env.server, env.database);
    await client.connect();
    const row = await client.query('SELECT version(), current_setting($1) AS fsync', ['fsync']);
    await client.end();
    const version = String(row.rows[0].version);
    assert.match(version, /PostgreSQL 1[78]\./);
    assert.ok(!/pglite/i.test(version), 'no debe ser PGlite');
    // La matriz de CI fija la versión esperada para que un servicio equivocado
    // no pase desapercibido.
    const expectedMajor = process.env.NEMESIS_PG_MAJOR;
    if (expectedMajor) {
      assert.match(
        version,
        new RegExp(`PostgreSQL ${expectedMajor}\\.`),
        `se esperaba PostgreSQL ${expectedMajor}`,
      );
    }
  });

  await suite.test('aplica la migración 0001 en una base limpia', async () => {
    const client = makeClient(env.server, env.database);
    await client.connect();
    await asSqlClient(client).exec(migration);
    const tables = await client.query(
      `SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' ORDER BY table_name`,
    );
    await client.end();
    const names = tables.rows.map((r) => r.table_name);
    for (const t of [
      'runtime_world',
      'runtime_events',
      'runtime_jobs',
      'runtime_outbox',
      'runtime_inbox',
    ]) {
      assert.ok(names.includes(t), `falta la tabla ${t}`);
    }
  });

  await suite.test('la migración es idempotente (se reaplica sin error)', async () => {
    const client = makeClient(env.server, env.database);
    await client.connect();
    await asSqlClient(client).exec(migration);
    await asSqlClient(client).exec(migration);
    await client.end();
  });

  await suite.test('índices y claves foráneas esperados existen', async () => {
    const client = makeClient(env.server, env.database);
    await client.connect();
    const idx = await client.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'runtime_jobs'`,
    );
    const names = idx.rows.map((r) => r.indexname);
    assert.ok(names.includes('runtime_jobs_live_dedupe_idx'), 'falta índice vivo de dedupe');
    assert.ok(names.includes('runtime_jobs_due_idx'), 'falta índice due');
    const fks = await client.query(
      `SELECT conname FROM pg_constraint WHERE contype = 'f'
         AND conrelid IN ('runtime_events'::regclass, 'runtime_jobs'::regclass,
                          'runtime_outbox'::regclass, 'runtime_inbox'::regclass)`,
    );
    await client.end();
    assert.ok(fks.rows.length >= 4, 'deben existir FKs hacia runtime_world');
  });

  await suite.test('constraint CHECK attempts <= max_attempts se aplica', async () => {
    const client = makeClient(env.server, env.database);
    await client.connect();
    const sql = asSqlClient(client);
    await client.query(
      `INSERT INTO runtime_world (id, version, tick, epoch_ms, tick_ms, seed, state_hash, state)
       VALUES ('inst-check', 1, 0, 0, 60000, 's', repeat('0', 64), '{}'::jsonb)
       ON CONFLICT (id) DO NOTHING`,
    );
    let failed = false;
    try {
      await client.query(
        `INSERT INTO runtime_jobs
           (world_id, id, subsystem, handler, run_at_tick, priority, payload, dedupe_key,
            status, attempts, max_attempts)
         VALUES ('inst-check','bad','s','h',0,0,'{}'::jsonb,'bad','pending',5,3)`,
      );
    } catch (error) {
      failed = /check/i.test(String(error.message));
    }
    await client.end();
    assert.ok(failed, 'un attempts > max_attempts debe violar el CHECK');
    void sql;
  });

  await suite.test('FK impide eventos de un mundo inexistente', async () => {
    const client = makeClient(env.server, env.database);
    await client.connect();
    let failed = false;
    try {
      await client.query(
        `INSERT INTO runtime_events
           (world_id, sequence, id, type, version, producer, tick, payload,
            idempotency_key, previous_hash, hash)
         VALUES ('no-existe', 1, 'e', 't', 1, 'p', 0, '{}'::jsonb, 'k', repeat('0',64), repeat('0',64))`,
      );
    } catch (error) {
      failed = /foreign key|violates/i.test(String(error.message));
    }
    await client.end();
    assert.ok(failed, 'debe fallar la FK a runtime_world');
  });
}
