/**
 * Laboratorio ECON: núcleo económico contra PostgreSQL **real**.
 *
 * Cada grupo usa una base desechable. Sin datos reales ni credenciales de
 * ningún entorno. Cubre: bootstrap, doble partida e idempotencia, CADECA,
 * mercado estatal, Revolico con escrow, impuesto de transmisión, concurrencia
 * y doble gasto, ciclos del worker, administración/auditoría, persistencia
 * tras reinicio y exploits deliberados.
 *
 * Ejecutar (desde la raíz, tras `npm run build`):
 *   node tools/economy-core/run.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import { createSuite } from '../runtime-hardening-pg17/lib/harness.mjs';
import {
  createPgPool,
  loadMigrations,
  migrationIdentities,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { buildApp } from '../../services/api/dist/app.js';
import { createStaticTokenPrincipalResolver } from '../../services/api/dist/identity.js';
import { StaticAdminResolver } from '../../services/api/dist/economy.js';
import { EconomyStore } from '../../packages/economy-store/dist/index.js';
import { ECONOMY_RULE_SET_V0 } from '../../packages/economy/dist/index.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const WORLD = 'economy-lab';

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

async function main() {
  const files = loadMigrations(MIGRATIONS_DIR);
  const migrations = files.map((file) => file.version);
  assert.ok(
    migrations.some((v) => v.startsWith('0005')),
    `falta la migración del núcleo económico (tenemos ${migrations.join(', ')})`,
  );

  const server = await startPostgres({ database: `econ_admin_${RUN_ID}` });
  console.log(`PostgreSQL: ${server.version} (${server.source})`);
  console.log(`Migraciones: ${migrations.join(', ')}`);

  const created = [];
  let passed = 0;
  let failed = 0;
  const only = (process.env['ECON_LAB_ONLY'] ?? '').trim().toLowerCase();

  async function group(name, fn) {
    if (only !== '' && !name.toLowerCase().includes(only)) {
      return;
    }
    const suite = createSuite(name);
    console.log(`\n▶ ${name}`);
    try {
      await fn(suite);
    } catch (error) {
      console.log(`  ✗ el grupo lanzó fuera de una prueba: ${error.message}`);
      suite.results.push({ title: 'grupo', status: 'fail', ms: 0, error: error.message });
    }
    passed += suite.results.filter((r) => r.status === 'pass').length;
    failed += suite.results.filter((r) => r.status === 'fail').length;
  }

  const PRINCIPALS = createStaticTokenPrincipalResolver({
    'token-ana': { playerId: 'ana', worldIds: [WORLD] },
    'token-beto': { playerId: 'beto', worldIds: [WORLD] },
    'token-carla': { playerId: 'carla', worldIds: [WORLD] },
    'token-dani': { playerId: 'dani', worldIds: [WORLD] },
    'token-eva': { playerId: 'eva', worldIds: [WORLD] },
  });

  const ADMINS = new StaticAdminResolver({ 'admin-token': 'admin-lab' });

  async function freshDb(suffix) {
    const name = `econ_${suffix}_${RUN_ID}`;
    const adminPool = createPgPool({
      connectionString: connectionString(server, 'postgres'),
      maxConnections: 1,
      applicationName: 'econ-admin',
    });
    try {
      await adminPool.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await adminPool.query(`CREATE DATABASE ${name}`);
    } finally {
      await adminPool.end();
    }
    const pool = createPgPool({
      connectionString: connectionString(server, name),
      maxConnections: 12,
      applicationName: 'econ-test',
    });
    const client = await pool.connect();
    try {
      await runMigrations(sqlClientFrom(client), files);
    } finally {
      client.release();
    }
    return pool;
  }

  function buildTestApp(pool, now = () => 1_000_000) {
    return buildApp({
      pool,
      nodeEnv: 'test',
      logger: false,
      expectedMigrations: migrationIdentities(files),
      economy: {
        service: new EconomyStore({ pool }),
        principals: PRINCIPALS,
        admins: ADMINS,
        now,
      },
    });
  }

  let keyCounter = 0;
  const key = (label) => `${label}-${String((keyCounter += 1)).padStart(8, '0')}`;

  function stripReplayed(obj) {
    const { replayed: _replayed, ...rest } = obj;
    return rest;
  }

  const authHeaders = (token, idemKey) => ({
    authorization: `Bearer ${token}`,
    ...(idemKey === undefined ? {} : { 'idempotency-key': idemKey }),
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('bootstrap, carteras y beca de bienvenida', async (suite) => {
    const pool = await freshDb('bootstrap');
    created.push('bootstrap');
    const app = buildTestApp(pool);
    const store = new EconomyStore({ pool });

    await suite.test('el bootstrap crea instituciones, libros y cuentas de sistema', async () => {
      await store.bootstrap(WORLD);
      const { rows } = await pool.query(
        `SELECT code, institution_type FROM economy_institution WHERE world_id = $1 ORDER BY code`,
        [WORLD],
      );
      assert.deepEqual(
        rows.map((r) => r.code),
        ['BCN', 'NEMESIS_BANK', 'TREASURY'],
      );
      const books = await pool.query(
        `SELECT count(*)::int AS n FROM economy_ledger_book WHERE world_id = $1`,
        [WORLD],
      );
      assert.equal(books.rows[0].n, 5);
      const issuance = await pool.query(
        `SELECT code, balance_minor FROM economy_account WHERE world_id = $1 AND kind = 'issuance'`,
        [WORLD],
      );
      assert.equal(issuance.rows.length, 3);
      const cup = issuance.rows.find((r) => r.code === 'SYSTEM_CUP_ISSUER');
      assert.equal(
        Number(cup.balance_minor),
        -(
          ECONOMY_RULE_SET_V0.bootstrap.treasuryInitialMinor +
          ECONOMY_RULE_SET_V0.bootstrap.stateMarketFloatMinor
        ),
      );
    });

    await suite.test(
      'la primera consulta crea carteras y aplica la beca una sola vez',
      async () => {
        const first = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/economy/me`,
          headers: authHeaders('token-ana'),
        });
        assert.equal(first.statusCode, 200);
        assert.equal(first.json().balances.CUP, ECONOMY_RULE_SET_V0.welcome.cupMinor);
        const again = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/economy/me`,
          headers: authHeaders('token-ana'),
        });
        assert.equal(again.json().balances.CUP, ECONOMY_RULE_SET_V0.welcome.cupMinor);
        const grants = await pool.query(
          `SELECT count(*)::int AS n FROM economy_journal WHERE world_id = $1 AND operation = 'economy.welcome_grant'`,
          [WORLD],
        );
        assert.equal(grants.rows[0].n, 1);
      },
    );

    await suite.test('la regla versionada queda registrada como TEST_ONLY', async () => {
      const { rows } = await pool.query(`SELECT rule_set, version, status FROM economy_rule_set`);
      assert.equal(rows[0].rule_set, 'economy-v0');
      assert.equal(rows[0].status, 'TEST_ONLY');
    });

    await suite.test(
      'un diario de otro actor no suprime el asiento inicial del bootstrap',
      async () => {
        const poisonPool = await freshDb('bootstrap_poison');
        created.push('bootstrap_poison');
        const poisonClient = await poisonPool.connect();
        try {
          await poisonClient.query('BEGIN');
          await poisonClient.query(
            `INSERT INTO economy_institution
               (world_id, code, institution_type, display_name)
             VALUES ($1, 'BCN', 'central_bank', 'BCN de prueba')`,
            [WORLD],
          );
          await poisonClient.query(
            `INSERT INTO economy_ledger_book (world_id, book_code, institution_code, currency)
             VALUES ($1, 'BCN_CUP_CLEARING', 'BCN', 'CUP')`,
            [WORLD],
          );
          await poisonClient.query(
            `INSERT INTO economy_account
               (world_id, id, book_code, code, kind, owner_kind, owner_id, currency, allow_negative)
             VALUES
               ($1, gen_random_uuid(), 'BCN_CUP_CLEARING', 'SYSTEM_CUP_ISSUER',
                'issuance', 'system', 'issuer', 'CUP', true),
               ($1, gen_random_uuid(), 'BCN_CUP_CLEARING', 'ROGUE_COUNTERPARTY',
                'system', 'system', 'intruder', 'CUP', false)`,
            [WORLD],
          );
          const rogue = await poisonClient.query(
            `INSERT INTO economy_journal
               (world_id, id, idempotency_key, operation, rule_set, actor_id, memo)
             VALUES ($1, gen_random_uuid(), 'bootstrap:treasury:initial',
                     'economy.bootstrap', 'economy-v0', 'intruder', 'prueba de actor')
             RETURNING id`,
            [WORLD],
          );
          const rogueId = rogue.rows[0].id;
          await poisonClient.query(
            `INSERT INTO economy_posting
               (world_id, journal_id, line_no, account_id, currency, amount_minor)
             SELECT $1, $2::uuid, 1, id, 'CUP', -100
               FROM economy_account
              WHERE world_id = $1 AND book_code = 'BCN_CUP_CLEARING'
                AND code = 'SYSTEM_CUP_ISSUER'
             UNION ALL
             SELECT $1, $2::uuid, 2, id, 'CUP', 100
               FROM economy_account
              WHERE world_id = $1 AND book_code = 'BCN_CUP_CLEARING'
                AND code = 'ROGUE_COUNTERPARTY'`,
            [WORLD, rogueId],
          );
          await poisonClient.query(
            `UPDATE economy_account SET balance_minor = -100
              WHERE world_id = $1 AND book_code = 'BCN_CUP_CLEARING'
                AND code = 'SYSTEM_CUP_ISSUER'`,
            [WORLD],
          );
          await poisonClient.query(
            `UPDATE economy_account SET balance_minor = 100
              WHERE world_id = $1 AND book_code = 'BCN_CUP_CLEARING'
                AND code = 'ROGUE_COUNTERPARTY'`,
            [WORLD],
          );
          await poisonClient.query('COMMIT');
        } finally {
          poisonClient.release();
        }
        const poisonStore = new EconomyStore({ pool: poisonPool });
        await poisonStore.bootstrap(WORLD);
        const journals = await poisonPool.query(
          `SELECT actor_id, idempotency_key FROM economy_journal
            WHERE world_id = $1 AND idempotency_key LIKE 'bootstrap:%'
            ORDER BY actor_id, idempotency_key`,
          [WORLD],
        );
        assert.deepEqual(
          journals.rows.map((row) => row.actor_id),
          ['intruder', 'system-bootstrap', 'system-bootstrap'],
        );
        assert.equal(
          journals.rows.filter((row) => row.actor_id === 'system-bootstrap').length,
          2,
          'los dos asientos iniciales usan la identidad de bootstrap',
        );
        await poisonPool.end();
      },
    );

    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('transferencias P2P e idempotencia', async (suite) => {
    const pool = await freshDb('transfer');
    created.push('transfer');
    const app = buildTestApp(pool);
    const store = new EconomyStore({ pool });
    await store.adminAdjust({
      worldId: WORLD,
      adminActor: 'admin-lab',
      targetCharacterId: 'ana',
      currency: 'CUP',
      deltaMinor: 1_000_000,
      reason: 'dotación del laboratorio',
      category: 'lab-funding',
      idempotencyKey: key('fund'),
    });

    await suite.test('transfiere y devuelve el recibo con saldos', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/transfers`,
        headers: authHeaders('token-ana', key('t1')),
        payload: { toCharacterId: 'beto', amountMinor: 50_000 },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.amountMinor, 50_000);
      assert.equal(body.balances.CUP, 950_000 + ECONOMY_RULE_SET_V0.welcome.cupMinor);
      assert.equal(body.replayed, false);
    });

    await suite.test(
      'la misma clave con el mismo contenido repite el recibo sin duplicar',
      async () => {
        const res = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/transfers`,
          headers: authHeaders('token-ana', 'reused-key-0001'),
          payload: { toCharacterId: 'beto', amountMinor: 1_000 },
        });
        assert.equal(res.statusCode, 200);
        const replay = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/transfers`,
          headers: authHeaders('token-ana', 'reused-key-0001'),
          payload: { toCharacterId: 'beto', amountMinor: 1_000 },
        });
        assert.equal(replay.statusCode, 200);
        assert.equal(replay.json().replayed, true);
        assert.equal(replay.json().journalId, res.json().journalId);
        const journals = await pool.query(
          `SELECT count(*)::int AS n FROM economy_journal WHERE world_id = $1 AND idempotency_key LIKE '%reused-key-0001%'`,
          [WORLD],
        );
        assert.equal(journals.rows[0].n, 1);
      },
    );

    await suite.test('la misma clave usada por dos actores no colisiona', async () => {
      const sharedKey = 'actor-shared-key-0001';
      const ana = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/transfers`,
        headers: authHeaders('token-ana', sharedKey),
        payload: { toCharacterId: 'beto', amountMinor: 500 },
      });
      const beto = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/transfers`,
        headers: authHeaders('token-beto', sharedKey),
        payload: { toCharacterId: 'carla', amountMinor: 500 },
      });
      assert.equal(ana.statusCode, 200);
      assert.equal(beto.statusCode, 200);
      assert.notEqual(ana.json().journalId, beto.json().journalId);
      assert.equal(ana.json().replayed, false);
      assert.equal(beto.json().replayed, false);
      const rows = await pool.query(
        `SELECT actor_id, count(*)::int AS total FROM economy_journal
          WHERE world_id = $1 AND idempotency_key LIKE '%actor-shared-key-0001%'
          GROUP BY actor_id ORDER BY actor_id`,
        [WORLD],
      );
      assert.deepEqual(rows.rows, [
        { actor_id: 'ana', total: 1 },
        { actor_id: 'beto', total: 1 },
      ]);
    });

    await suite.test('la misma clave con otro contenido es conflicto 409', async () => {
      await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/transfers`,
        headers: authHeaders('token-ana', 'conflict-key-01'),
        payload: { toCharacterId: 'beto', amountMinor: 2_000 },
      });
      const res = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/transfers`,
        headers: authHeaders('token-ana', 'conflict-key-01'),
        payload: { toCharacterId: 'beto', amountMinor: 3_000 },
      });
      assert.equal(res.statusCode, 409);
      assert.equal(res.json().error, 'idempotency_conflict');
    });

    await suite.test(
      'rechaza auto-transferencia, importe fuera de rango y fondos insuficientes',
      async () => {
        const self = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/transfers`,
          headers: authHeaders('token-ana', key('self')),
          payload: { toCharacterId: 'ana', amountMinor: 500 },
        });
        assert.equal(self.statusCode, 422);
        const tooMuch = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/transfers`,
          headers: authHeaders('token-ana', key('much')),
          payload: { toCharacterId: 'beto', amountMinor: 99_999_999 },
        });
        assert.equal(tooMuch.statusCode, 422);
        assert.equal(tooMuch.json().error, 'transfer_amount_out_of_range');
        const broke = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/transfers`,
          headers: authHeaders('token-beto', key('broke')),
          payload: { toCharacterId: 'ana', amountMinor: 4_000_000 },
        });
        assert.equal(broke.statusCode, 422);
        assert.equal(broke.json().error, 'insufficient_funds');
      },
    );

    await suite.test('sin Idempotency-Key la petición es 400', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/transfers`,
        headers: authHeaders('token-ana'),
        payload: { toCharacterId: 'beto', amountMinor: 100 },
      });
      assert.equal(res.statusCode, 400);
    });

    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('conservación contable global', async (suite) => {
    const pool = await freshDb('conservation');
    created.push('conservation');
    const app = buildTestApp(pool);
    const store = new EconomyStore({ pool });
    for (const player of ['ana', 'beto', 'carla']) {
      await store.adminAdjust({
        worldId: WORLD,
        adminActor: 'admin-lab',
        targetCharacterId: player,
        currency: 'CUP',
        deltaMinor: 250_000,
        reason: 'dotación del laboratorio',
        category: 'lab-funding',
        idempotencyKey: key('fund'),
      });
    }
    for (let i = 0; i < 6; i += 1) {
      await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/transfers`,
        headers: authHeaders(i % 2 ? 'token-beto' : 'token-ana', key('mix')),
        payload: { toCharacterId: i % 2 ? 'ana' : 'beto', amountMinor: 1_000 + i * 100 },
      });
    }

    await suite.test('saldo proyectado == suma de asientos en cada cuenta', async () => {
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM economy_ledger_reconciliation WHERE world_id = $1 AND drift_minor <> 0`,
        [WORLD],
      );
      assert.equal(rows[0].n, 0);
    });

    await suite.test('la suma de todos los saldos por divisa es exactamente cero', async () => {
      const { rows } = await pool.query(
        `SELECT currency, sum(balance_minor)::bigint AS total FROM economy_account WHERE world_id = $1 GROUP BY currency`,
        [WORLD],
      );
      for (const row of rows) {
        assert.equal(Number(row.total), 0, `la divisa ${row.currency} no cuadra`);
      }
    });

    await suite.test('cada diario suma cero por divisa (invariante del trigger)', async () => {
      const { rows } = await pool.query(
        `SELECT count(*)::int AS n FROM (
           SELECT j.id FROM economy_journal j
           JOIN economy_posting p ON p.world_id = j.world_id AND p.journal_id = j.id
           WHERE j.world_id = $1 GROUP BY j.id, p.currency HAVING sum(p.amount_minor) <> 0
         ) t`,
        [WORLD],
      );
      assert.equal(rows[0].n, 0);
    });

    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('CADECA: conversión NEM→CUP-R sin tocar CUP', async (suite) => {
    const pool = await freshDb('cadeca');
    created.push('cadeca');
    const app = buildTestApp(pool);
    const store = new EconomyStore({ pool });
    await store.adminAdjust({
      worldId: WORLD,
      adminActor: 'admin-lab',
      targetCharacterId: 'ana',
      currency: 'NEM',
      deltaMinor: 500,
      reason: 'dotación NEM del laboratorio',
      category: 'lab-funding',
      idempotencyKey: key('nem'),
    });

    await suite.test('publica la tasa activa y cotiza con TTL', async () => {
      const rate = await app.inject({ method: 'GET', url: `/worlds/${WORLD}/economy/cadeca/rate` });
      assert.equal(rate.statusCode, 200);
      assert.equal(rate.json().rateVersion, 1);
      assert.equal(rate.json().rateMinor, ECONOMY_RULE_SET_V0.cadeca.rateMinor);
      const quote = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/cadeca/quotes`,
        payload: { nem: 10 },
      });
      assert.equal(quote.statusCode, 200);
      const q = quote.json();
      assert.equal(q.grossCuprMinor, 10 * ECONOMY_RULE_SET_V0.cadeca.rateMinor);
      assert.equal(
        q.feeCuprMinor,
        Math.floor((q.grossCuprMinor * ECONOMY_RULE_SET_V0.cadeca.spreadBp) / 10_000),
      );
    });

    await suite.test('convierte: NEM baja, CUP-R sube, CUP intacto y spread retenido', async () => {
      const before = (
        await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/economy/me`,
          headers: authHeaders('token-ana'),
        })
      ).json().balances;
      const res = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/cadeca/conversions`,
        headers: authHeaders('token-ana', key('conv')),
        payload: { nem: 10 },
      });
      assert.equal(res.statusCode, 200);
      const after = (
        await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/economy/me`,
          headers: authHeaders('token-ana'),
        })
      ).json().balances;
      assert.equal(after.NEM, before.NEM - 10);
      assert.equal(after['CUP-R'], before['CUP-R'] + res.json().netCuprMinor);
      assert.equal(after.CUP, before.CUP);
      const supply = await pool.query(
        `SELECT -sum(balance_minor)::bigint AS s FROM economy_account WHERE world_id = $1 AND currency = 'CUP-R' AND kind = 'issuance'`,
        [WORLD],
      );
      assert.equal(Number(supply.rows[0].s), after['CUP-R']);
    });

    await suite.test('respeta mínimos, máximos y el tope diario', async () => {
      const tiny = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/cadeca/conversions`,
        headers: authHeaders('token-ana', key('tiny')),
        payload: { nem: 0 },
      });
      assert.equal(tiny.statusCode, 422);
      const huge = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/cadeca/conversions`,
        headers: authHeaders('token-ana', key('huge')),
        payload: { nem: 101 },
      });
      assert.equal(huge.statusCode, 422);
      assert.equal(huge.json().error, 'cadeca_amount_out_of_range');
      for (let i = 0; i < 2; i += 1) {
        await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/cadeca/conversions`,
          headers: authHeaders('token-ana', key(`day${i}`)),
          payload: { nem: 95 },
        });
      }
      const cap = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/cadeca/conversions`,
        headers: authHeaders('token-ana', key('cap')),
        payload: { nem: 1 },
      });
      assert.equal(cap.statusCode, 422);
      assert.equal(cap.json().error, 'cadeca_daily_cap_exceeded');
    });

    await suite.test('la repetición con la misma clave no convierte dos veces', async () => {
      await store.adminAdjust({
        worldId: WORLD,
        adminActor: 'admin-lab',
        targetCharacterId: 'carla',
        currency: 'NEM',
        deltaMinor: 20,
        reason: 'dotación NEM del laboratorio',
        category: 'lab-funding',
        idempotencyKey: key('nemcarla'),
      });
      const res = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/cadeca/conversions`,
        headers: authHeaders('token-carla', 'conv-replay-01'),
        payload: { nem: 5 },
      });
      assert.equal(res.statusCode, 200);
      const replay = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/cadeca/conversions`,
        headers: authHeaders('token-carla', 'conv-replay-01'),
        payload: { nem: 5 },
      });
      assert.equal(replay.statusCode, 200);
      assert.equal(replay.json().replayed, true);
      const conversions = await pool.query(
        `SELECT count(*)::int AS n FROM economy_cadeca_conversion WHERE world_id = $1`,
        [WORLD],
      );
      assert.equal(conversions.rows[0].n, 4, 'solo las 4 conversiones reales: 10+95+95+5');
    });

    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('mercado estatal', async (suite) => {
    const pool = await freshDb('market');
    created.push('market');
    const app = buildTestApp(pool);
    const store = new EconomyStore({ pool });
    await store.adminAdjust({
      worldId: WORLD,
      adminActor: 'admin-lab',
      targetCharacterId: 'ana',
      currency: 'CUP',
      deltaMinor: 200_000,
      reason: 'dotación del laboratorio',
      category: 'lab-funding',
      idempotencyKey: key('fund'),
    });

    await suite.test('lista productos administrados con stock', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/economy/state-market/products`,
      });
      assert.equal(res.statusCode, 200);
      const products = res.json();
      assert.ok(products.length >= 6);
      const arroz = products.find((p) => p.productId === 'arroz');
      assert.equal(arroz.priceMinor, 4_800);
    });

    await suite.test(
      'compra descuenta stock, acredita inventario, paga impuesto a la Tesorería',
      async () => {
        const res = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/state-market/purchases`,
          headers: authHeaders('token-ana', key('buy')),
          payload: { productId: 'arroz', units: 3 },
        });
        assert.equal(res.statusCode, 200);
        const plan = ECONOMY_RULE_SET_V0.stateMarket;
        const product = plan.products.find((p) => p.productId === 'arroz');
        const gross = product.priceMinor * 3;
        const tax = Math.floor((gross * plan.salesTaxBp) / 10_000);
        assert.equal(res.json().totalMinor, gross + tax);
        assert.equal(res.json().taxMinor, tax);
        const stock = await pool.query(
          `SELECT stock_units FROM economy_state_product WHERE world_id = $1 AND product_id = 'arroz'`,
          [WORLD],
        );
        assert.equal(Number(stock.rows[0].stock_units), product.stockUnits - 3);
        const inventory = await pool.query(
          `SELECT units FROM economy_inventory WHERE world_id = $1 AND owner_kind = 'character' AND owner_id = 'ana' AND product_id = 'arroz'`,
          [WORLD],
        );
        assert.equal(Number(inventory.rows[0].units), 3);
        const treasury = await pool.query(
          `SELECT balance_minor FROM economy_account WHERE world_id = $1 AND code = 'TREASURY_TAXES_INCOME'`,
          [WORLD],
        );
        assert.equal(Number(treasury.rows[0].balance_minor), tax);
      },
    );

    await suite.test('respeta stock, máximo por comprador y fondos', async () => {
      const tooMany = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/state-market/purchases`,
        headers: authHeaders('token-ana', key('many')),
        payload: { productId: 'arroz', units: 99 },
      });
      assert.equal(tooMany.statusCode, 422);
      const notFound = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/state-market/purchases`,
        headers: authHeaders('token-ana', key('nf')),
        payload: { productId: 'caviar', units: 1 },
      });
      assert.equal(notFound.statusCode, 422);
      const broke = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/state-market/purchases`,
        headers: authHeaders('token-beto', key('broke')),
        payload: { productId: 'arroz', units: 1 },
      });
      assert.equal(broke.statusCode, 422);
      assert.equal(broke.json().error, 'insufficient_funds');
    });

    await suite.test('la repetición no descuenta stock dos veces', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/state-market/purchases`,
        headers: authHeaders('token-ana', 'buy-replay-01'),
        payload: { productId: 'jabon', units: 2 },
      });
      assert.equal(res.statusCode, 200);
      const replay = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/state-market/purchases`,
        headers: authHeaders('token-ana', 'buy-replay-01'),
        payload: { productId: 'jabon', units: 2 },
      });
      assert.equal(replay.statusCode, 200);
      assert.equal(replay.json().replayed, true);
      const stock = await pool.query(
        `SELECT stock_units FROM economy_state_product WHERE world_id = $1 AND product_id = 'jabon'`,
        [WORLD],
      );
      const seed = ECONOMY_RULE_SET_V0.stateMarket.products.find((p) => p.productId === 'jabon');
      assert.equal(Number(stock.rows[0].stock_units), seed.stockUnits - 2);
    });

    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('Revolico: escrow, comisión y manipulación', async (suite) => {
    const pool = await freshDb('revolico');
    created.push('revolico');
    const app = buildTestApp(pool);
    const store = new EconomyStore({ pool });
    await store.adminAdjust({
      worldId: WORLD,
      adminActor: 'admin-lab',
      targetCharacterId: 'ana',
      currency: 'CUP',
      deltaMinor: 100_000,
      reason: 'dotación del laboratorio',
      category: 'lab-funding',
      idempotencyKey: key('fund'),
    });
    await app.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/economy/state-market/purchases`,
      headers: authHeaders('token-ana', key('seed')),
      payload: { productId: 'arroz', units: 4 },
    });

    let listingId = '';

    await suite.test('publicar exige existencias reales y reserva el escrow', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/revolico/listings`,
        headers: authHeaders('token-ana', key('list')),
        payload: { productId: 'arroz', units: 3, unitPriceMinor: 6_000 },
      });
      assert.equal(res.statusCode, 200);
      listingId = res.json().listingId;
      const escrow = await pool.query(
        `SELECT units FROM economy_inventory WHERE world_id = $1 AND owner_kind = 'listing' AND owner_id = $2 AND product_id = 'arroz'`,
        [WORLD, listingId],
      );
      assert.equal(Number(escrow.rows[0].units), 3);
      const seller = await pool.query(
        `SELECT units FROM economy_inventory WHERE world_id = $1 AND owner_kind = 'character' AND owner_id = 'ana' AND product_id = 'arroz'`,
        [WORLD],
      );
      assert.equal(Number(seller.rows[0].units), 1);
    });

    await suite.test('rechaza precios fuera de banda y existencias que no tiene', async () => {
      const tooCheap = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/revolico/listings`,
        headers: authHeaders('token-ana', key('cheap')),
        payload: { productId: 'arroz', units: 1, unitPriceMinor: 10 },
      });
      assert.equal(tooCheap.statusCode, 422);
      assert.equal(tooCheap.json().error, 'listing_price_out_of_band');
      const tooMany = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/revolico/listings`,
        headers: authHeaders('token-ana', key('many')),
        payload: { productId: 'arroz', units: 99, unitPriceMinor: 6_000 },
      });
      assert.equal(tooMany.statusCode, 422);
      assert.equal(tooMany.json().error, 'inventory_insufficient');
    });

    await suite.test(
      'compra parcial: escrow al comprador, comisión y neto al vendedor',
      async () => {
        await store.adminAdjust({
          worldId: WORLD,
          adminActor: 'admin-lab',
          targetCharacterId: 'beto',
          currency: 'CUP',
          deltaMinor: 50_000,
          reason: 'dotación del laboratorio',
          category: 'lab-funding',
          idempotencyKey: key('fund2'),
        });
        const res = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/revolico/listings/${listingId}/purchases`,
          headers: authHeaders('token-beto', key('buyrev')),
          payload: { units: 2 },
        });
        assert.equal(res.statusCode, 200);
        const rules = ECONOMY_RULE_SET_V0.revolico;
        const gross = 2 * 6_000;
        const commission = Math.floor((gross * rules.commissionBp) / 10_000);
        assert.equal(res.json().grossMinor, gross);
        assert.equal(res.json().commissionMinor, commission);
        const remaining = await pool.query(
          `SELECT units, status FROM economy_revolico_listing WHERE id = $1`,
          [listingId],
        );
        assert.equal(Number(remaining.rows[0].units), 1);
        assert.equal(remaining.rows[0].status, 'active');
        const buyerInv = await pool.query(
          `SELECT units FROM economy_inventory WHERE world_id = $1 AND owner_kind = 'character' AND owner_id = 'beto' AND product_id = 'arroz'`,
          [WORLD],
        );
        assert.equal(Number(buyerInv.rows[0].units), 2);
      },
    );

    await suite.test('no puede comprar su propio anuncio ni más de lo reservado', async () => {
      const own = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/revolico/listings/${listingId}/purchases`,
        headers: authHeaders('token-ana', key('own')),
        payload: { units: 1 },
      });
      assert.equal(own.statusCode, 422);
      assert.equal(own.json().error, 'transfer_to_self');
      const excess = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/revolico/listings/${listingId}/purchases`,
        headers: authHeaders('token-beto', key('excess')),
        payload: { units: 5 },
      });
      assert.equal(excess.statusCode, 422);
      assert.equal(excess.json().error, 'invalid_units');
    });

    await suite.test('cancelar devuelve el escrow y cierra el anuncio', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/revolico/listings/${listingId}/cancellation`,
        headers: authHeaders('token-ana', key('cancel')),
      });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().status, 'cancelled');
      const seller = await pool.query(
        `SELECT units FROM economy_inventory WHERE world_id = $1 AND owner_kind = 'character' AND owner_id = 'ana' AND product_id = 'arroz'`,
        [WORLD],
      );
      assert.equal(Number(seller.rows[0].units), 2);
      const foreign = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/revolico/listings/${listingId}/cancellation`,
        headers: authHeaders('token-beto', key('foreign')),
      });
      assert.equal(foreign.statusCode, 403);
    });

    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('transmisiones de vivienda con impuesto', async (suite) => {
    const pool = await freshDb('housing');
    created.push('housing');
    const app = buildTestApp(pool);
    const store = new EconomyStore({ pool });
    await store.adminAdjust({
      worldId: WORLD,
      adminActor: 'admin-lab',
      targetCharacterId: 'ana',
      currency: 'CUP',
      deltaMinor: 1_100_000,
      reason: 'dotación del laboratorio',
      category: 'lab-funding',
      idempotencyKey: key('fund'),
    });

    await suite.test(
      'el comprador paga precio+impuesto; la Tesorería cobra exactamente una vez',
      async () => {
        const price = 1_000_000;
        const res = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/housing/transfers`,
          headers: authHeaders('token-ana', 'house-replay-0001'),
          payload: { propertyRef: 'casa-malecon-12', sellerCharacterId: 'beto', priceMinor: price },
        });
        assert.equal(res.statusCode, 200);
        const tax = Math.floor((price * ECONOMY_RULE_SET_V0.housing.transferTaxBp) / 10_000);
        assert.equal(res.json().taxMinor, tax);
        assert.equal(res.json().buyerPaidMinor, price + tax);
        const treasury = await pool.query(
          `SELECT balance_minor FROM economy_account WHERE world_id = $1 AND code = 'TREASURY_TAXES_INCOME'`,
          [WORLD],
        );
        assert.equal(Number(treasury.rows[0].balance_minor), tax);
        const replay = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/housing/transfers`,
          headers: authHeaders('token-ana', 'house-replay-0001'),
          payload: { propertyRef: 'casa-malecon-12', sellerCharacterId: 'beto', priceMinor: price },
        });
        assert.equal(replay.statusCode, 200);
        assert.equal(replay.json().replayed, true);
        const treasuryAfter = await pool.query(
          `SELECT balance_minor FROM economy_account WHERE world_id = $1 AND code = 'TREASURY_TAXES_INCOME'`,
          [WORLD],
        );
        assert.equal(Number(treasuryAfter.rows[0].balance_minor), tax);
      },
    );

    await suite.test(
      'rechaza auto-compra, precio cero y fondos insuficientes sin cobrar',
      async () => {
        const treasuryBefore = Number(
          (
            await pool.query(
              `SELECT balance_minor FROM economy_account WHERE world_id = $1 AND code = 'TREASURY_TAXES_INCOME'`,
              [WORLD],
            )
          ).rows[0].balance_minor,
        );
        const self = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/housing/transfers`,
          headers: authHeaders('token-ana', key('self')),
          payload: { propertyRef: 'casa-1', sellerCharacterId: 'ana', priceMinor: 500 },
        });
        assert.equal(self.statusCode, 422);
        const zero = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/housing/transfers`,
          headers: authHeaders('token-ana', key('zero')),
          payload: { propertyRef: 'casa-2', sellerCharacterId: 'beto', priceMinor: 0 },
        });
        assert.equal(zero.statusCode, 422);
        const broke = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/housing/transfers`,
          headers: authHeaders('token-carla', key('broke')),
          payload: { propertyRef: 'casa-3', sellerCharacterId: 'ana', priceMinor: 900_000 },
        });
        assert.equal(broke.statusCode, 422);
        assert.equal(broke.json().error, 'insufficient_funds');
        const treasuryAfter = Number(
          (
            await pool.query(
              `SELECT balance_minor FROM economy_account WHERE world_id = $1 AND code = 'TREASURY_TAXES_INCOME'`,
              [WORLD],
            )
          ).rows[0].balance_minor,
        );
        assert.equal(treasuryAfter, treasuryBefore, 'una venta fallida no recauda');
      },
    );

    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('concurrencia, doble gasto y carreras', async (suite) => {
    const pool = await freshDb('concurrency');
    created.push('concurrency');
    const app = buildTestApp(pool);
    const store = new EconomyStore({ pool });
    await store.adminAdjust({
      worldId: WORLD,
      adminActor: 'admin-lab',
      targetCharacterId: 'ana',
      currency: 'CUP',
      deltaMinor: 100_000,
      reason: 'dotación del laboratorio',
      category: 'lab-funding',
      idempotencyKey: key('fund'),
    });

    await suite.test('las transferencias paralelas no crean ni destruyen CUP', async () => {
      const requests = Array.from({ length: 20 }, (_, i) =>
        app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/transfers`,
          headers: authHeaders('token-ana', `race-${String(i).padStart(2, '0')}-0000001`),
          payload: { toCharacterId: 'beto', amountMinor: 10_000 },
        }),
      );
      const responses = await Promise.all(requests);
      const ok = responses.filter((r) => r.statusCode === 200);
      assert.equal(ok.length, 10, 'solo caben 10 transferencias de 100 CUP en 1.000');
      const final = (
        await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/economy/me`,
          headers: authHeaders('token-ana'),
        })
      ).json().balances;
      assert.equal(final.CUP, ECONOMY_RULE_SET_V0.welcome.cupMinor);
      const reconciliation = await pool.query(
        `SELECT count(*)::int AS n FROM economy_ledger_reconciliation WHERE world_id = $1 AND drift_minor <> 0`,
        [WORLD],
      );
      assert.equal(reconciliation.rows[0].n, 0);
    });

    await suite.test('peticiones paralelas con la misma clave aplican una sola vez', async () => {
      const requests = Array.from({ length: 8 }, () =>
        app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/transfers`,
          headers: authHeaders('token-ana', 'same-key-0000001'),
          payload: { toCharacterId: 'carla', amountMinor: 1_000 },
        }),
      );
      const responses = await Promise.all(requests);
      for (const res of responses) {
        assert.equal(res.statusCode, 200);
      }
      const journals = await pool.query(
        `SELECT count(*)::int AS n FROM economy_journal WHERE world_id = $1 AND idempotency_key LIKE '%same-key-0000001%'`,
        [WORLD],
      );
      assert.equal(journals.rows[0].n, 1);
    });

    await suite.test('la última unidad de un anuncio solo se vende a un comprador', async () => {
      await store.adminAdjust({
        worldId: WORLD,
        adminActor: 'admin-lab',
        targetCharacterId: 'dani',
        currency: 'CUP',
        deltaMinor: 20_000,
        reason: 'dotación del laboratorio',
        category: 'lab-funding',
        idempotencyKey: key('fund3'),
      });
      await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/state-market/purchases`,
        headers: authHeaders('token-dani', key('seed2')),
        payload: { productId: 'jabon', units: 1 },
      });
      const listing = (
        await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/revolico/listings`,
          headers: authHeaders('token-dani', key('list2')),
          payload: { productId: 'jabon', units: 1, unitPriceMinor: 3_000 },
        })
      ).json();
      await store.adminAdjust({
        worldId: WORLD,
        adminActor: 'admin-lab',
        targetCharacterId: 'eva',
        currency: 'CUP',
        deltaMinor: 20_000,
        reason: 'dotación del laboratorio',
        category: 'lab-funding',
        idempotencyKey: key('fund4'),
      });
      await store.adminAdjust({
        worldId: WORLD,
        adminActor: 'admin-lab',
        targetCharacterId: 'carla',
        currency: 'CUP',
        deltaMinor: 20_000,
        reason: 'dotación del laboratorio',
        category: 'lab-funding',
        idempotencyKey: key('fund5'),
      });
      const buys = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/revolico/listings/${listing.listingId}/purchases`,
          headers: authHeaders('token-eva', key('eva1')),
          payload: { units: 1 },
        }),
        app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/revolico/listings/${listing.listingId}/purchases`,
          headers: authHeaders('token-carla', key('carla1')),
          payload: { units: 1 },
        }),
      ]);
      const success = buys.filter((r) => r.statusCode === 200);
      assert.equal(success.length, 1, `exactamente un comprador gana (hubo ${success.length})`);
      const status = await pool.query(
        `SELECT status, units FROM economy_revolico_listing WHERE id = $1`,
        [listing.listingId],
      );
      assert.equal(status.rows[0].status, 'sold');
      assert.equal(Number(status.rows[0].units), 0);
      const reconciliation = await pool.query(
        `SELECT count(*)::int AS n FROM economy_ledger_reconciliation WHERE world_id = $1 AND drift_minor <> 0`,
        [WORLD],
      );
      assert.equal(reconciliation.rows[0].n, 0);
    });

    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('ciclos del worker: reposición, tasa y período', async (suite) => {
    const pool = await freshDb('cycles');
    created.push('cycles');
    const store = new EconomyStore({ pool });

    await suite.test('la reposición está acotada y es idempotente', async () => {
      await store.bootstrap(WORLD);
      await pool.query(
        `UPDATE economy_state_product SET stock_units = 10 WHERE world_id = $1 AND product_id = 'arroz'`,
        [WORLD],
      );
      const first = await store.applyStateMarketRestock(WORLD, {
        restocks: [{ productId: 'arroz', units: 100 }],
        idempotencyKey: 'cycle-restock-0001',
        decidedBy: 'lab',
      });
      const seed = ECONOMY_RULE_SET_V0.stateMarket.products.find((p) => p.productId === 'arroz');
      assert.equal(first.applied[0].units, Math.min(seed.restockUnits, seed.stockUnits - 10));
      const replay = await store.applyStateMarketRestock(WORLD, {
        restocks: [{ productId: 'arroz', units: 100 }],
        idempotencyKey: 'cycle-restock-0001',
        decidedBy: 'lab',
      });
      assert.deepEqual(stripReplayed(replay), first);
      const after = await pool.query(
        `SELECT stock_units FROM economy_state_product WHERE world_id = $1 AND product_id = 'arroz'`,
        [WORLD],
      );
      assert.equal(Number(after.rows[0].stock_units), 10 + first.applied[0].units);
      const restocks = await pool.query(
        `SELECT count(*)::int AS n FROM economy_journal WHERE world_id = $1 AND operation = 'economy.state_market.restock'`,
        [WORLD],
      );
      assert.equal(restocks.rows[0].n, 1);
    });

    await suite.test(
      'la reposición no supera el stock de referencia (no es un grifo)',
      async () => {
        await pool.query(
          `UPDATE economy_state_product SET stock_units = 300 WHERE world_id = $1 AND product_id = 'arroz'`,
          [WORLD],
        );
        const res = await store.applyStateMarketRestock(WORLD, {
          restocks: [{ productId: 'arroz', units: 100 }],
          idempotencyKey: 'cycle-restock-0002',
          decidedBy: 'lab',
        });
        assert.equal(res.applied.length, 0, 'el stock ya está en el nivel de referencia');
      },
    );

    await suite.test('la revisión de tasa respeta la banda y retira la anterior', async () => {
      const within = await store.applyCadecaRate(WORLD, {
        rateMinor: Math.round(ECONOMY_RULE_SET_V0.cadeca.rateMinor * 1.03),
        decidedBy: 'lab',
        idempotencyKey: 'cycle-rate-0001',
      });
      assert.equal(within.rateVersion, 2);
      const replay = await store.applyCadecaRate(WORLD, {
        rateMinor: Math.round(ECONOMY_RULE_SET_V0.cadeca.rateMinor * 1.03),
        decidedBy: 'lab',
        idempotencyKey: 'cycle-rate-0001',
      });
      assert.deepEqual(stripReplayed(replay), within);
      await assert.rejects(
        () =>
          store.applyCadecaRate(WORLD, {
            rateMinor: ECONOMY_RULE_SET_V0.cadeca.rateMinor * 2,
            decidedBy: 'lab',
            idempotencyKey: 'cycle-rate-0002',
          }),
        /banda/,
      );
      const active = await pool.query(
        `SELECT rate_version FROM economy_cadeca_rate WHERE world_id = $1 AND status = 'active'`,
        [WORLD],
      );
      assert.equal(active.rows.length, 1);
      assert.equal(active.rows[0].rate_version, 2);
    });

    await suite.test('el cierre de período agrega la recauda de la Tesorería', async () => {
      const store2 = new EconomyStore({ pool });
      await store2.adminAdjust({
        worldId: WORLD,
        adminActor: 'admin-lab',
        targetCharacterId: 'ana',
        currency: 'CUP',
        deltaMinor: 50_000,
        reason: 'dotación del laboratorio',
        category: 'lab-funding',
        idempotencyKey: 'cycle-fund-0001',
      });
      await store2.buyStateProduct({
        worldId: WORLD,
        characterId: 'ana',
        productId: 'frijol',
        units: 2,
        idempotencyKey: 'cycle-buy-0001',
      });
      const period = new Date().toISOString().slice(0, 7);
      const res = await store.applyTreasuryPeriod(WORLD, {
        period,
        idempotencyKey: 'cycle-period-01',
      });
      assert.equal(res.period, period);
      assert.ok(res.revenueMinor > 0, 'la recauda del período debe ser positiva');
      assert.ok(res.closingMinor > 0);
      const replay = await store.applyTreasuryPeriod(WORLD, {
        period,
        idempotencyKey: 'cycle-period-01',
      });
      assert.deepEqual(stripReplayed(replay), res);
    });

    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('administración, auditoría y observabilidad', async (suite) => {
    const pool = await freshDb('admin');
    created.push('admin');
    const app = buildTestApp(pool);
    const store = new EconomyStore({ pool });

    await suite.test('sin token de admin la vista general es 403', async () => {
      const player = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/economy/admin/overview`,
        headers: authHeaders('token-ana'),
      });
      assert.equal(player.statusCode, 403);
      const none = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/economy/admin/overview`,
      });
      assert.equal(none.statusCode, 403);
    });

    await suite.test('la vista general expone masa monetaria, Tesorería y derivas', async () => {
      await store.adminAdjust({
        worldId: WORLD,
        adminActor: 'admin-lab',
        targetCharacterId: 'ana',
        currency: 'CUP',
        deltaMinor: 25_000,
        reason: 'dotación del laboratorio',
        category: 'lab-funding',
        idempotencyKey: key('fund'),
      });
      const res = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/economy/admin/overview`,
        headers: { authorization: 'Bearer admin-token' },
      });
      assert.equal(res.statusCode, 200);
      const overview = res.json();
      assert.equal(overview.journals.driftAccounts, 0);
      assert.equal(
        overview.moneySupply.CUP,
        ECONOMY_RULE_SET_V0.bootstrap.treasuryInitialMinor +
          ECONOMY_RULE_SET_V0.bootstrap.stateMarketFloatMinor +
          25_000 +
          ECONOMY_RULE_SET_V0.welcome.cupMinor,
      );
      assert.ok(
        overview.suspicious.length >= 1,
        'el ajuste de 250 CUP aparece como operación grande',
      );
    });

    await suite.test('el ajuste administrativo exige motivo y queda auditado', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/admin/adjustments`,
        headers: { authorization: 'Bearer admin-token', 'idempotency-key': key('adj') },
        payload: {
          targetCharacterId: 'ana',
          currency: 'CUP',
          deltaMinor: 5_000,
          reason: 'corrección de laboratorio',
          category: 'lab-refund',
        },
      });
      assert.equal(res.statusCode, 200);
      const traceRes = await app.inject({
        method: 'GET',
        url: `/worlds/${WORLD}/economy/admin/journals/${res.json().journalId}`,
        headers: { authorization: 'Bearer admin-token' },
      });
      assert.equal(traceRes.statusCode, 200);
      const trace = traceRes.json();
      assert.equal(trace.operation, 'economy.admin.adjust');
      const total = trace.lines.reduce((sum, line) => sum + line.amountMinor, 0);
      assert.equal(total, 0, 'el diario reconstruido cuadra');
      const adjustment = await pool.query(
        `SELECT admin_actor, reason FROM economy_admin_adjustment WHERE world_id = $1`,
        [WORLD],
      );
      assert.equal(adjustment.rows[0].admin_actor, 'admin-lab');
      assert.ok(adjustment.rows[0].reason.length >= 8);
      const noReason = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/admin/adjustments`,
        headers: { authorization: 'Bearer admin-token', 'idempotency-key': key('noreason') },
        payload: {
          targetCharacterId: 'ana',
          currency: 'CUP',
          deltaMinor: 5_000,
          reason: 'corto',
          category: 'lab-refund',
        },
      });
      assert.equal(noReason.statusCode, 400);
    });

    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('persistencia tras reinicio', async (suite) => {
    const pool = await freshDb('restart');
    created.push('restart');
    const app1 = buildTestApp(pool);
    const store1 = new EconomyStore({ pool });
    await store1.adminAdjust({
      worldId: WORLD,
      adminActor: 'admin-lab',
      targetCharacterId: 'ana',
      currency: 'CUP',
      deltaMinor: 80_000,
      reason: 'dotación del laboratorio',
      category: 'lab-funding',
      idempotencyKey: key('fund'),
    });
    const transfer = await app1.inject({
      method: 'POST',
      url: `/worlds/${WORLD}/economy/transfers`,
      headers: authHeaders('token-ana', key('t')),
      payload: { toCharacterId: 'beto', amountMinor: 30_000 },
    });
    assert.equal(transfer.statusCode, 200);

    await suite.test('un reinicio conserva saldos, diario y respuestas idempotentes', async () => {
      const app2 = buildTestApp(pool);
      const wallets = (
        await app2.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/economy/me`,
          headers: authHeaders('token-ana'),
        })
      ).json();
      assert.equal(wallets.balances.CUP, 50_000 + ECONOMY_RULE_SET_V0.welcome.cupMinor);
      const beto = (
        await app2.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/economy/me`,
          headers: authHeaders('token-beto'),
        })
      ).json();
      assert.equal(beto.balances.CUP, 30_000 + ECONOMY_RULE_SET_V0.welcome.cupMinor);
      const replay = await app2.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/transfers`,
        headers: authHeaders('token-ana', 'restart-key-00001'),
        payload: { toCharacterId: 'beto', amountMinor: 10_000 },
      });
      assert.equal(replay.statusCode, 200);
      const reconciliation = await pool.query(
        `SELECT count(*)::int AS n FROM economy_ledger_reconciliation WHERE world_id = $1 AND drift_minor <> 0`,
        [WORLD],
      );
      assert.equal(reconciliation.rows[0].n, 0);
    });
    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group(
    'migraciones 0005-0006: upgrade sobre base P2, reejecución, checksum y rollback',
    async (suite) => {
      const p2Files = files.filter((file) => file.version < '0005');
      assert.equal(p2Files.length, 4, 'se esperaban exactamente las migraciones P1/P2 (0001-0004)');
      const v5 = files.find((file) => file.version === '0005');
      assert.ok(v5, 'falta la migración del núcleo económico');

      async function makeDb(suffix) {
        const name = `econ_${suffix}_${RUN_ID}`;
        const adminPool = createPgPool({
          connectionString: connectionString(server, 'postgres'),
          maxConnections: 1,
          applicationName: 'econ-admin',
        });
        try {
          await adminPool.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
          await adminPool.query(`CREATE DATABASE ${name}`);
        } finally {
          await adminPool.end();
        }
        created.push(suffix);
        const pool = createPgPool({
          connectionString: connectionString(server, name),
          maxConnections: 2,
          applicationName: 'econ-test',
        });
        return pool;
      }

      const pool = await makeDb('upgrade');
      const client = await pool.connect();
      try {
        await suite.test('una base P2 (0001-0004) no contiene economía', async () => {
          const p2 = await runMigrations(sqlClientFrom(client), p2Files);
          assert.deepEqual(
            p2.applied,
            p2Files.map((file) => file.name),
          );
          const economy = await client.query(
            `SELECT to_regclass('public.economy_journal') AS journal,
                  to_regclass('public.economy_institutions') AS institutions`,
          );
          assert.equal(economy.rows[0].journal, null);
          assert.equal(economy.rows[0].institutions, null);
        });

        await suite.test('el upgrade aplica 0005-0006 sobre la base P2', async () => {
          const up = await runMigrations(sqlClientFrom(client), files);
          assert.deepEqual(
            up.applied,
            files.filter((file) => file.version >= '0005').map((file) => file.name),
          );
          assert.equal(up.alreadyApplied.length, 4);
          const journal = await client.query(
            `SELECT to_regclass('public.economy_journal') AS journal`,
          );
          assert.notEqual(journal.rows[0].journal, null);
        });

        await suite.test(
          'la reejecución es un no-op y el checksum es el del SQL exacto',
          async () => {
            const again = await runMigrations(sqlClientFrom(client), files);
            assert.deepEqual(again.applied, []);
            assert.equal(again.alreadyApplied.length, files.length);
            const history = await client.query(
              `SELECT checksum FROM schema_migrations WHERE version = '0005'`,
            );
            assert.equal(history.rows.length, 1);
            assert.equal(history.rows[0].checksum, v5.checksum);
          },
        );
      } finally {
        client.release();
      }
      await pool.end();

      await suite.test(
        'un fallo dentro de 0005 hace rollback completo sin dejar rastro',
        async () => {
          const badPool = await makeDb('rollback');
          const badClient = await badPool.connect();
          try {
            await runMigrations(sqlClientFrom(badClient), p2Files);
            const badV5 = {
              ...v5,
              sql: `${v5.sql}\nCREATE TABLE economy_rollback_probe (id integer PRIMARY KEY);\nSELECT 1/0;`,
            };
            await assert.rejects(
              runMigrations(sqlClientFrom(badClient), [...p2Files, badV5]),
              (error) => {
                assert.ok(error instanceof Error);
                assert.match(error.message, /falló la migración 0005/);
                return true;
              },
            );
            const probe = await badClient.query(
              `SELECT to_regclass('public.economy_journal') AS journal,
                  to_regclass('public.economy_rollback_probe') AS probe`,
            );
            assert.equal(
              probe.rows[0].journal,
              null,
              'el DDL de 0005 no debe sobrevivir al rollback',
            );
            assert.equal(probe.rows[0].probe, null, 'la sonda del rollback no debe sobrevivir');
            const history = await badClient.query(
              `SELECT count(*)::int AS n FROM schema_migrations WHERE version = '0005'`,
            );
            assert.equal(history.rows[0].n, 0, 'el historial no debe registrar 0005 fallida');
          } finally {
            badClient.release();
          }
          await badPool.end();
        },
      );
    },
  );

  // ────────────────────────────────────────────────────────────────────────

  await group('exploits deliberados', async (suite) => {
    const pool = await freshDb('exploits');
    created.push('exploits');
    const app = buildTestApp(pool);
    const store = new EconomyStore({ pool });
    await store.adminAdjust({
      worldId: WORLD,
      adminActor: 'admin-lab',
      targetCharacterId: 'ana',
      currency: 'CUP',
      deltaMinor: 500_000,
      reason: 'dotación del laboratorio',
      category: 'lab-funding',
      idempotencyKey: key('fund'),
    });
    await store.adminAdjust({
      worldId: WORLD,
      adminActor: 'admin-lab',
      targetCharacterId: 'ana',
      currency: 'NEM',
      deltaMinor: 100,
      reason: 'dotación NEM del laboratorio',
      category: 'lab-funding',
      idempotencyKey: key('nem'),
    });

    await suite.test('importes flotantes o negativos nunca se aceptan', async () => {
      const float = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/transfers`,
        headers: authHeaders('token-ana', key('float')),
        payload: { toCharacterId: 'beto', amountMinor: 10.5 },
      });
      assert.equal(float.statusCode, 400);
      const negative = await app.inject({
        method: 'POST',
        url: `/worlds/${WORLD}/economy/transfers`,
        headers: authHeaders('token-ana', key('neg')),
        payload: { toCharacterId: 'beto', amountMinor: -100 },
      });
      assert.equal(negative.statusCode, 422);
    });

    await suite.test(
      'una cadena de conversiones CADECA nunca produce CUP ni invierte el spread',
      async () => {
        const before = (
          await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/economy/me`,
            headers: authHeaders('token-ana'),
          })
        ).json().balances;
        for (let i = 0; i < 5; i += 1) {
          const res = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/economy/cadeca/conversions`,
            headers: authHeaders('token-ana', key(`arb${i}`)),
            payload: { nem: 5 },
          });
          assert.equal(res.statusCode, 200);
        }
        const after = (
          await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/economy/me`,
            headers: authHeaders('token-ana'),
          })
        ).json().balances;
        assert.equal(after.CUP, before.CUP, 'el CUP nunca cambia por CADECA');
        assert.equal(after.NEM, before.NEM - 25);
        const netPerOp = Math.floor((5 * ECONOMY_RULE_SET_V0.cadeca.rateMinor * 9_700) / 10_000);
        assert.equal(after['CUP-R'], before['CUP-R'] + 5 * netPerOp);
      },
    );

    await suite.test(
      'comprar en el estatal y revender en Revolico no imprime dinero gratis',
      async () => {
        await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/state-market/purchases`,
          headers: authHeaders('token-ana', key('seed')),
          payload: { productId: 'arroz', units: 4 },
        });
        const listing = (
          await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/economy/revolico/listings`,
            headers: authHeaders('token-ana', key('list')),
            payload: { productId: 'arroz', units: 4, unitPriceMinor: 6_000 },
          })
        ).json();
        await store.adminAdjust({
          worldId: WORLD,
          adminActor: 'admin-lab',
          targetCharacterId: 'beto',
          currency: 'CUP',
          deltaMinor: 30_000,
          reason: 'dotación del laboratorio',
          category: 'lab-funding',
          idempotencyKey: key('fund2'),
        });
        const sale = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/revolico/listings/${listing.listingId}/purchases`,
          headers: authHeaders('token-beto', key('buyrev')),
          payload: { units: 4 },
        });
        assert.equal(sale.statusCode, 200);
        const { rows } = await pool.query(
          `SELECT currency, sum(balance_minor)::bigint AS total FROM economy_account WHERE world_id = $1 GROUP BY currency`,
          [WORLD],
        );
        for (const row of rows) {
          assert.equal(Number(row.total), 0, `conservación rota en ${row.currency}`);
        }
      },
    );

    await suite.test(
      'un payload mutado bajo la misma clave es rechazado (anti-replay)',
      async () => {
        await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/transfers`,
          headers: authHeaders('token-ana', 'mutated-key-0001'),
          payload: { toCharacterId: 'beto', amountMinor: 1_000 },
        });
        const mutated = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/economy/transfers`,
          headers: authHeaders('token-ana', 'mutated-key-0001'),
          payload: { toCharacterId: 'carla', amountMinor: 1_000 },
        });
        assert.equal(mutated.statusCode, 409);
      },
    );

    await pool.end();
  });

  // ────────────────────────────────────────────────────────────────────────

  await group('mundos y autenticación', async (suite) => {
    const pool = await freshDb('auth');
    created.push('auth');
    const app = buildTestApp(pool);

    await suite.test('mundos con formato inválido son 404 y sin token es 401', async () => {
      const badWorld = await app.inject({
        method: 'GET',
        url: `/worlds/NO_VALIDO/economy/me`,
        headers: authHeaders('token-ana'),
      });
      assert.equal(badWorld.statusCode, 404);
      const noAuth = await app.inject({ method: 'GET', url: `/worlds/${WORLD}/economy/me` });
      assert.equal(noAuth.statusCode, 401);
      const otherWorld = await app.inject({
        method: 'GET',
        url: `/worlds/otro/economy/me`,
        headers: authHeaders('token-ana'),
      });
      assert.equal(otherWorld.statusCode, 403);
    });
    await pool.end();
  });

  console.log(
    `\n${passed} pasaron, ${failed} fallaron de ${passed + failed} (PostgreSQL ${server.version})`,
  );
  await server.stop();
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
