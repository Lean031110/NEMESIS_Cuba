/**
 * Laboratorio de integridad del ledger (P0-01 / P1-02) contra PostgreSQL real.
 *
 * Demuestra que la base —no solo TypeScript— rechaza diarios vacíos, de una
 * línea, desbalanceados o con monedas mezcladas; que asientos y diarios son
 * inmutables; que el saldo proyectado no se puede manipular; y que la
 * idempotencia de diarios incluye al actor.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import { createSuite } from '../runtime-hardening-pg17/lib/harness.mjs';
import {
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { EconomyStore } from '../../packages/economy-store/dist/index.js';
import { ECONOMY_RULE_SET_V0, ruleSetChecksum } from '../../packages/economy/dist/index.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const WORLD = 'ledger-lab';

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

async function main() {
  const files = loadMigrations(MIGRATIONS_DIR);
  assert.ok(
    files.some((file) => file.version.startsWith('0006')),
    'falta 0006',
  );
  const server = await startPostgres({ database: `ledger_admin_${RUN_ID}` });
  console.log(`PostgreSQL: ${server.version} (${server.source})`);

  const adminPool = createPgPool({
    connectionString: connectionString(server, 'postgres'),
    maxConnections: 1,
    applicationName: 'ledger-admin',
  });
  const dbName = `ledger_${RUN_ID}`;
  try {
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
    await adminPool.query(`CREATE DATABASE ${dbName}`);
  } finally {
    await adminPool.end();
  }

  const pool = createPgPool({
    connectionString: connectionString(server, dbName),
    maxConnections: 8,
    applicationName: 'ledger-test',
  });
  const migrationClient = await pool.connect();
  try {
    await runMigrations(sqlClientFrom(migrationClient), files);
  } finally {
    migrationClient.release();
  }

  const store = new EconomyStore({ pool });
  await store.bootstrap(WORLD);

  const accounts = await pool.query(
    `SELECT code, id, currency FROM economy_account
     WHERE world_id = $1 AND code IN
       ('TREASURY_MAIN','STATE_MARKET_MAIN','SYSTEM_CUP_ISSUER','SYSTEM_NEM_ISSUER')`,
    [WORLD],
  );
  const byCode = new Map(accounts.rows.map((row) => [row.code, row]));
  const treasury = byCode.get('TREASURY_MAIN');
  const market = byCode.get('STATE_MARKET_MAIN');
  const nemIssuer = byCode.get('SYSTEM_NEM_ISSUER');
  assert.ok(treasury && market && nemIssuer, 'faltan cuentas del bootstrap');

  const suite = createSuite('ledger hardening');
  let keyCounter = 0;
  const key = (label) => `${label}-${String((keyCounter += 1)).padStart(6, '0')}`;

  async function withTx(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } finally {
      client.release();
    }
  }

  async function expectCommitFailure(fn, pattern) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await fn(client);
      await assert.rejects(client.query('COMMIT'), pattern);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
    }
  }

  async function insertJournal(
    client,
    { lines, actor = 'tester', idem = key('j'), id = randomUUID() },
  ) {
    await client.query(
      `INSERT INTO economy_journal
         (world_id, id, idempotency_key, operation, rule_set, actor_id, memo)
       VALUES ($1, $2, $3, 'lab.journal', 'economy-v0', $4, '')`,
      [WORLD, id, idem, actor],
    );
    let lineNo = 0;
    const deltas = new Map();
    for (const line of lines) {
      lineNo += 1;
      await client.query(
        `INSERT INTO economy_posting
           (world_id, journal_id, line_no, account_id, currency, amount_minor, memo)
         VALUES ($1, $2, $3, $4, $5, $6, '')`,
        [WORLD, id, lineNo, line.accountId, line.currency, line.amountMinor],
      );
      deltas.set(line.accountId, (deltas.get(line.accountId) ?? 0) + line.amountMinor);
    }
    for (const [accountId, delta] of deltas) {
      if (delta === 0) continue;
      await client.query(
        `UPDATE economy_account
         SET balance_minor = balance_minor + $3, version = version + 1, updated_at = now()
         WHERE world_id = $1 AND id = $2`,
        [WORLD, accountId, delta],
      );
    }
    return id;
  }

  const validLines = [
    { accountId: treasury.id, currency: 'CUP', amountMinor: -1_000 },
    { accountId: market.id, currency: 'CUP', amountMinor: 1_000 },
  ];

  async function runGroup(name, fn) {
    console.log(`\n▶ ${name}`);
    try {
      await fn();
    } catch (error) {
      console.log(`  ✗ el grupo lanzó fuera de una prueba: ${error.message}`);
      suite.results.push({ title: name, status: 'fail', ms: 0, error: error.message });
    }
  }

  await runGroup('diarios inválidos', async () => {
    await suite.test('un diario vacío no se confirma', async () => {
      await expectCommitFailure(async (client) => {
        await insertJournal(client, { lines: [] });
      }, /al menos 2 líneas/);
    });
    await suite.test('un diario de una sola línea no se confirma', async () => {
      await expectCommitFailure(async (client) => {
        await insertJournal(client, {
          lines: [{ accountId: treasury.id, currency: 'CUP', amountMinor: -100 }],
        });
      }, /al menos 2 líneas/);
    });
    await suite.test('un diario desbalanceado no se confirma', async () => {
      await expectCommitFailure(async (client) => {
        await insertJournal(client, {
          lines: [
            { accountId: treasury.id, currency: 'CUP', amountMinor: -100 },
            { accountId: market.id, currency: 'CUP', amountMinor: 50 },
          ],
        });
      }, /no cuadrado/);
    });
    await suite.test('un diario con monedas mezcladas no se confirma', async () => {
      await expectCommitFailure(async (client) => {
        await insertJournal(client, {
          lines: [
            { accountId: treasury.id, currency: 'CUP', amountMinor: -100 },
            { accountId: market.id, currency: 'CUP', amountMinor: 100 },
            { accountId: nemIssuer.id, currency: 'NEM', amountMinor: -10 },
            { accountId: nemIssuer.id, currency: 'NEM', amountMinor: 10 },
          ],
        });
      }, /mezcla monedas/);
    });
  });

  let sealedJournalId;
  await runGroup('inmutabilidad', async () => {
    await suite.test('un diario válido se confirma y queda sellado', async () => {
      sealedJournalId = await withTx((client) =>
        insertJournal(client, { lines: validLines, idem: key('seal') }),
      );
      const row = await pool.query(
        `SELECT sealed FROM economy_journal WHERE world_id = $1 AND id = $2`,
        [WORLD, sealedJournalId],
      );
      assert.equal(row.rows[0].sealed, true);
    });
    await suite.test('modificar un asiento confirmado falla', async () => {
      await assert.rejects(
        pool.query(
          `UPDATE economy_posting SET amount_minor = amount_minor + 1
           WHERE world_id = $1 AND journal_id = $2`,
          [WORLD, sealedJournalId],
        ),
        /inmutable/,
      );
    });
    await suite.test('eliminar un asiento confirmado falla', async () => {
      await assert.rejects(
        pool.query(`DELETE FROM economy_posting WHERE world_id = $1 AND journal_id = $2`, [
          WORLD,
          sealedJournalId,
        ]),
        /inmutable/,
      );
    });
    await suite.test('eliminar un diario confirmado falla', async () => {
      await assert.rejects(
        pool.query(`DELETE FROM economy_journal WHERE world_id = $1 AND id = $2`, [
          WORLD,
          sealedJournalId,
        ]),
        /inmutable/,
      );
    });
    await suite.test('añadir un asiento a un diario sellado falla', async () => {
      await assert.rejects(
        pool.query(
          `INSERT INTO economy_posting
             (world_id, journal_id, line_no, account_id, currency, amount_minor, memo)
           VALUES ($1, $2, 99, $3, 'CUP', 1, '')`,
          [WORLD, sealedJournalId, treasury.id],
        ),
        /sellado/,
      );
    });
  });

  await runGroup('saldos y conservación', async () => {
    await suite.test('manipular directamente el saldo proyectado falla', async () => {
      await expectCommitFailure(async (client) => {
        await client.query(
          `UPDATE economy_account SET balance_minor = balance_minor + 1
           WHERE world_id = $1 AND id = $2`,
          [WORLD, treasury.id],
        );
      }, /no concilia/);
    });
    await suite.test('un diario compensatorio válido se acepta', async () => {
      await withTx((client) =>
        insertJournal(client, {
          lines: [
            { accountId: market.id, currency: 'CUP', amountMinor: -500 },
            { accountId: treasury.id, currency: 'CUP', amountMinor: 500 },
          ],
          idem: key('comp'),
        }),
      );
      const total = await pool.query(
        `SELECT COALESCE(sum(balance_minor), 0)::bigint AS total
         FROM economy_account WHERE world_id = $1 AND currency = 'CUP'`,
        [WORLD],
      );
      assert.equal(Number(total.rows[0].total), 0);
    });
    await suite.test('la suma de asientos coincide con el saldo de cada cuenta', async () => {
      const drift = await pool.query(
        `SELECT count(*)::int AS n FROM (
           SELECT a.id, a.balance_minor,
                  COALESCE(sum(p.amount_minor), 0) AS postings
           FROM economy_account a
           LEFT JOIN economy_posting p
             ON p.world_id = a.world_id AND p.account_id = a.id
           WHERE a.world_id = $1
           GROUP BY a.id, a.balance_minor
           HAVING a.balance_minor <> COALESCE(sum(p.amount_minor), 0)
         ) drift`,
        [WORLD],
      );
      if (drift.rows[0].n !== 0) {
        const detail = await pool.query(
          `SELECT a.code, a.currency, a.balance_minor,
                  COALESCE(sum(p.amount_minor), 0) AS postings
           FROM economy_account a
           LEFT JOIN economy_posting p
             ON p.world_id = a.world_id AND p.account_id = a.id
           WHERE a.world_id = $1
           GROUP BY a.id, a.code, a.currency, a.balance_minor
           HAVING a.balance_minor <> COALESCE(sum(p.amount_minor), 0)`,
          [WORLD],
        );
        console.log(detail.rows);
      }
      assert.equal(drift.rows[0].n, 0);
    });
  });

  await runGroup('idempotencia por actor', async () => {
    await suite.test('dos actores pueden usar la misma clave sin colisionar', async () => {
      const shared = key('shared');
      await withTx((client) =>
        insertJournal(client, { lines: validLines, actor: 'actor-a', idem: shared }),
      );
      await withTx((client) =>
        insertJournal(client, { lines: validLines, actor: 'actor-b', idem: shared }),
      );
      const rows = await pool.query(
        `SELECT count(*)::int AS n FROM economy_journal
         WHERE world_id = $1 AND idempotency_key = $2`,
        [WORLD, shared],
      );
      assert.equal(rows.rows[0].n, 2);
    });
  });

  await runGroup('bootstrap atómico y lecturas sin efectos', async () => {
    await suite.test('las lecturas no inicializan un mundo desconocido', async () => {
      const unknown = 'never-bootstrapped';
      for (const call of [
        () => store.getCadecaRate(unknown),
        () => store.quoteCadeca(unknown, 10, Date.now()),
        () => store.listStateProducts(unknown),
        () => store.listRevolico(unknown),
        () => store.adminOverview(unknown),
      ]) {
        await assert.rejects(call, (error) => error.code === 'world_not_bootstrapped');
      }
      const rows = await pool.query(
        `SELECT
           (SELECT count(*)::int FROM economy_institution WHERE world_id = $1) AS institutions,
           (SELECT count(*)::int FROM economy_journal WHERE world_id = $1) AS journals,
           (SELECT count(*)::int FROM economy_world_bootstrap WHERE world_id = $1) AS marker`,
        [unknown],
      );
      assert.deepEqual(rows.rows[0], { institutions: 0, journals: 0, marker: 0 });
    });

    await suite.test('un bootstrap concurrente crea un solo mundo completo', async () => {
      const world = 'race-bootstrap';
      await Promise.all(Array.from({ length: 5 }, () => store.bootstrap(world)));
      const rows = await pool.query(
        `SELECT
           (SELECT count(*)::int FROM economy_institution WHERE world_id = $1) AS institutions,
           (SELECT count(*)::int FROM economy_journal WHERE world_id = $1) AS journals,
           (SELECT count(*)::int FROM economy_world_bootstrap WHERE world_id = $1) AS marker`,
        [world],
      );
      assert.deepEqual(rows.rows[0], { institutions: 3, journals: 2, marker: 1 });
    });

    await suite.test('una marca sin datos se detecta como bootstrap corrupto', async () => {
      const world = 'corrupt-marker';
      await pool.query(
        `INSERT INTO economy_world_bootstrap (world_id, rule_set, rule_version, checksum)
         VALUES ($1, $2, $3, $4)`,
        [
          world,
          ECONOMY_RULE_SET_V0.ruleSet,
          ECONOMY_RULE_SET_V0.version,
          ruleSetChecksum(ECONOMY_RULE_SET_V0),
        ],
      );
      await assert.rejects(store.bootstrap(world), (error) => error.code === 'bootstrap_corrupt');
    });

    await suite.test('repetir el bootstrap no duplica diarios ni cuentas', async () => {
      const before = await pool.query(
        `SELECT
           (SELECT count(*)::int FROM economy_journal WHERE world_id = $1) AS journals,
           (SELECT count(*)::int FROM economy_account WHERE world_id = $1) AS accounts`,
        [WORLD],
      );
      await store.bootstrap(WORLD);
      await store.bootstrap(WORLD);
      const after = await pool.query(
        `SELECT
           (SELECT count(*)::int FROM economy_journal WHERE world_id = $1) AS journals,
           (SELECT count(*)::int FROM economy_account WHERE world_id = $1) AS accounts`,
        [WORLD],
      );
      assert.deepEqual(after.rows[0], before.rows[0]);
    });
  });

  const passed = suite.results.filter((result) => result.status === 'pass').length;
  const failed = suite.results.filter((result) => result.status === 'fail').length;
  console.log('\n' + '═'.repeat(60));
  console.log(`RESULTADO: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  console.log('═'.repeat(60));
  await pool.end();
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
