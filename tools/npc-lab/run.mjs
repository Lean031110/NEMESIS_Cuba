/**
 * Laboratorio de autonomía NPC contra PostgreSQL real.
 *
 * Cubre población inicial, rutinas, percepción, cola durable, idempotencia,
 * dos workers concurrentes, recuperación de lease, reinicio, aislamiento entre
 * mundos, fallo entre decisión y aplicación e integridad económica.
 *
 * Ejecutar desde la raíz, tras `npm run build`:
 *   node tools/npc-lab/run.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import {
  NpcAggregateStore,
  NpcAutonomyStore,
  NpcEconomyStore,
  NpcGovernmentStore,
  NpcProductionStore,
} from '../../packages/game-store/dist/index.js';
import { EconomyStore } from '../../packages/economy-store/dist/index.js';
import { FIRST_NEIGHBORHOOD_NPCS } from '../../packages/npc/dist/index.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const DATABASE = `npc_${RUN_ID}`;
const WORLD = 'npc-lab';
const OTHER_WORLD = 'npc-lab-other';
const BUDGET_WORLD = 'npc-lab-budget';
const NOW = Date.parse('2026-12-08T17:00:00.000Z');
const NOW_CYCLE = `sim:${Math.floor(NOW / 60_000)}`;

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed += 1;
  } catch (error) {
    console.log(`  ✗ ${name}: ${error.stack ?? error.message}`);
    failed += 1;
  }
}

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
    files.some((file) => file.version.startsWith('0020')),
    `falta 0020_npc_autonomy.sql (tenemos ${files.map((file) => file.version).join(', ')})`,
  );
  assert.ok(
    files.some((file) => file.version.startsWith('0021')),
    `falta 0021_npc_lease_fencing.sql (tenemos ${files.map((file) => file.version).join(', ')})`,
  );
  assert.ok(
    files.some((file) => file.version.startsWith('0022')),
    `falta 0022_npc_needs_economy_institutions.sql (tenemos ${files.map((file) => file.version).join(', ')})`,
  );
  assert.ok(
    files.some((file) => file.version.startsWith('0023')),
    `falta 0023_npc_phase6.sql (tenemos ${files.map((file) => file.version).join(', ')})`,
  );
  const server = await startPostgres({ database: DATABASE });
  const pool = createPgPool({
    connectionString: connectionString(server, DATABASE),
    maxConnections: 12,
    applicationName: 'npc-lab',
  });
  pool.on('error', (error) => console.error('[npc-lab] pool:', error.message));
  const client = await pool.connect();
  try {
    await runMigrations(sqlClientFrom(client), files);
  } finally {
    client.release();
  }

  async function createWorld(worldId) {
    await pool.query(
      `INSERT INTO runtime_world (id, tick, epoch_ms, tick_ms, seed, state_hash, state)
       VALUES ($1, 0, $2, 60000, 'npc-lab-seed', $3, '{}'::jsonb)
       ON CONFLICT (id) DO NOTHING`,
      [worldId, NOW, '0'.repeat(64)],
    );
    await pool.query(
      `INSERT INTO game_world_clock (world_id, epoch_ms, last_real_ms, tick_ms)
       VALUES ($1, $2, $2, 60000)
       ON CONFLICT (world_id) DO NOTHING`,
      [worldId, NOW],
    );
  }

  await createWorld(WORLD);
  await createWorld(OTHER_WORLD);
  await createWorld(BUDGET_WORLD);

  const economy = new EconomyStore({ pool, nodeEnv: 'test', allowTestOnly: true });
  await economy.bootstrap(WORLD);
  await economy.bootstrap(OTHER_WORLD);
  const npcEconomy = new NpcEconomyStore({ pool });

  const workerA = new NpcAutonomyStore({
    pool,
    owner: 'worker-a',
    leaseMs: 5_000,
    batchSize: 20,
    cycleMs: 60_000,
    economy: npcEconomy,
  });
  const workerB = new NpcAutonomyStore({
    pool,
    owner: 'worker-b',
    leaseMs: 5_000,
    batchSize: 20,
    cycleMs: 60_000,
    economy: npcEconomy,
  });

  try {
    await test('puebla seis NPC TEST_ONLY con rutinas, necesidades y posiciones distintas', async () => {
      await workerA.ensureFirstNeighborhood(WORLD);
      await workerA.ensureFirstNeighborhood(WORLD);
      const agents = await pool.query(
        `SELECT npc_id, display_name, location_id, position_x, position_y,
                routine_id, routine_version, simulation_level, metadata
           FROM npc_agent WHERE world_id = $1 ORDER BY npc_id`,
        [WORLD],
      );
      assert.equal(agents.rows.length, 6);
      assert.equal(new Set(agents.rows.map((row) => row.display_name)).size, 6);
      assert.equal(new Set(agents.rows.map((row) => row.routine_id)).size, 6);
      assert.ok(new Set(agents.rows.map((row) => `${row.position_x},${row.position_y}`)).size >= 3);
      for (const row of agents.rows) {
        assert.equal(row.metadata.testOnly, true);
        assert.ok(row.position_x > 0 && row.position_y > 0);
        assert.equal(row.simulation_level, 'detailed');
      }
      const routines = await pool.query(
        'SELECT COUNT(*)::int AS count FROM npc_routine WHERE world_id = $1',
        [WORLD],
      );
      assert.equal(routines.rows[0].count, 6);
      const institutions = await pool.query(
        'SELECT COUNT(*)::int AS count FROM institution WHERE world_id = $1',
        [WORLD],
      );
      assert.equal(institutions.rows[0].count, 7);
      const memberships = await pool.query(
        'SELECT COUNT(*)::int AS count FROM institution_member WHERE world_id = $1',
        [WORLD],
      );
      assert.ok(memberships.rows[0].count >= 6);
      const wallets = await pool.query(
        `SELECT COUNT(*)::int AS count, MIN(balance_minor)::int AS min_balance
           FROM economy_account
          WHERE world_id = $1 AND owner_kind = 'npc' AND kind = 'wallet'`,
        [WORLD],
      );
      assert.equal(wallets.rows[0].count, 6);
      assert.equal(wallets.rows[0].min_balance, 5_000);
      const profiles = await pool.query(
        'SELECT COUNT(*)::int AS count FROM npc_economy_profile WHERE world_id = $1',
        [WORLD],
      );
      assert.equal(profiles.rows[0].count, 6);
    });

    await test('el decaimiento de necesidades se persiste y no se reinicia desde epoch', async () => {
      const victim = 'npc-marta-bodega';
      await pool.query(
        `UPDATE npc_agent
            SET needs_updated_at_ms = $3,
                state = jsonb_set(state, '{needs}',
                  (SELECT jsonb_agg(jsonb_build_object('key', n->>'key',
                     'value', CASE WHEN n->>'key' = 'hunger' THEN 100 ELSE 100 END,
                     'weight', n->'weight'))
                     FROM jsonb_array_elements(state->'needs') n), false)
          WHERE world_id = $1 AND npc_id = $2`,
        [WORLD, victim, NOW - 10 * 3_600_000],
      );
      await workerA.scheduleDue(WORLD, NOW + 2_000_000);
      await workerA.processDue(WORLD, NOW + 2_001_000);
      const row = await pool.query(
        `SELECT state, needs_updated_at_ms FROM npc_agent
          WHERE world_id = $1 AND npc_id = $2`,
        [WORLD, victim],
      );
      const hunger = row.rows[0].state.needs.find((need) => need.key === 'hunger').value;
      assert.ok(hunger <= 100, `el hambre no puede crecer: ${hunger}`);
      assert.ok(hunger < 100, `el hambre debe bajar con el tiempo: ${hunger}`);
      assert.ok(Number(row.rows[0].needs_updated_at_ms) > NOW);
    });

    await test('paga salario diario una vez y compra provisiones con asiento balanceado', async () => {
      const day = '2026-12-09';
      const first = await npcEconomy.payDailyWages(WORLD, day);
      assert.equal(first.length, 6);
      const second = await npcEconomy.payDailyWages(WORLD, day);
      assert.equal(second.length, 0, 'el salario es idempotente por día');
      const wallet = await npcEconomy.getWallet(WORLD, 'npc-marta-bodega');
      assert.equal(wallet.balanceMinor, 8_000);

      await pool.query(`UPDATE npc_provision SET units = 0 WHERE world_id = $1 AND npc_id = $2`, [
        WORLD,
        'npc-marta-bodega',
      ]);
      const purchases = await npcEconomy.buyProvisionsForWorld(WORLD, 'sim:test-buy');
      assert.ok(purchases.length >= 1);
      const purchase = purchases.find((item) => item.npcId === 'npc-marta-bodega');
      assert.ok(purchase);
      assert.equal(purchase.totalMinor, purchase.unitPriceMinor);
      const provision = await pool.query(
        `SELECT units FROM npc_provision WHERE world_id = $1 AND npc_id = $2`,
        [WORLD, 'npc-marta-bodega'],
      );
      assert.ok(provision.rows.some((row) => Number(row.units) > 0));
      const journal = await pool.query(
        `SELECT SUM(amount_minor)::int AS total FROM economy_posting
          WHERE world_id = $1 AND journal_id = $2`,
        [WORLD, purchase.journalId],
      );
      assert.equal(journal.rows[0].total, 0, 'el asiento debe cuadrar');
      const negative = await pool.query(
        `SELECT COUNT(*)::int AS count FROM economy_account
          WHERE world_id = $1 AND balance_minor < 0 AND NOT allow_negative`,
        [WORLD],
      );
      assert.equal(negative.rows[0].count, 0);
    });

    await test('instituciones y membresías están aisladas por mundo', async () => {
      const list = await workerA.listInstitutions(WORLD);
      assert.equal(list.length, 7);
      const bodega = await workerA.getInstitution(WORLD, 'bodega-la-esquina');
      assert.ok(bodega.members.some((member) => member.npcId === 'npc-marta-bodega'));
      assert.ok(bodega.members.some((member) => member.role === 'dependienta'));
      const other = await workerA.listInstitutions(OTHER_WORLD);
      assert.equal(other.length, 0, 'otro mundo aún no fue poblado');
    });

    await test('programa una sola vez el mismo ciclo por NPC', async () => {
      const first = await workerA.scheduleDue(WORLD, NOW);
      const second = await workerA.scheduleDue(WORLD, NOW + 1_000);
      assert.equal(first, 6);
      assert.equal(second, 0);
      const runs = await pool.query(
        `SELECT COUNT(*)::int AS count FROM npc_simulation_run
          WHERE world_id = $1 AND cycle_key = $2`,
        [WORLD, NOW_CYCLE],
      );
      assert.equal(runs.rows[0].count, 6);
    });

    await test('ejecuta decisiones autónomas y deja traza, evento y outbox', async () => {
      const decisionsBefore = await pool.query(
        'SELECT COUNT(*)::int AS count FROM npc_decision_log WHERE world_id = $1',
        [WORLD],
      );
      const report = await workerA.processDue(WORLD, NOW + 2_000);
      assert.equal(report.claimed, 6);
      assert.equal(report.completed, 6);
      assert.equal(report.dead, 0);
      const runs = await pool.query(
        `SELECT status, COUNT(*)::int AS count FROM npc_simulation_run
          WHERE world_id = $1 AND cycle_key = $2 GROUP BY status`,
        [WORLD, NOW_CYCLE],
      );
      assert.equal(runs.rows.find((row) => row.status === 'done')?.count, 6);
      const agents = await pool.query(
        'SELECT npc_id, activity_label, activity_kind, version FROM npc_agent WHERE world_id = $1',
        [WORLD],
      );
      const expectedLabel = {
        eating: 'Comiendo',
        resting: 'Descansando',
      };
      for (const row of agents.rows) {
        if (expectedLabel[row.activity_kind] !== undefined) {
          assert.equal(row.activity_label, expectedLabel[row.activity_kind]);
        }
        if (row.activity_kind === 'commuting') assert.match(row.activity_label, /^Yendo a /);
      }
      assert.ok(agents.rows.every((row) => Number(row.version) >= 1));
      const decisions = await pool.query(
        'SELECT COUNT(*)::int AS count FROM npc_decision_log WHERE world_id = $1',
        [WORLD],
      );
      assert.equal(
        decisions.rows[0].count - decisionsBefore.rows[0].count,
        6,
        'cada ejecución deja una decisión',
      );
      const events = await pool.query(
        `SELECT COUNT(*)::int AS count FROM npc_activity_event
          WHERE world_id = $1 AND cycle_key = $2
            AND event_type = 'npc.activity.executed'`,
        [WORLD, NOW_CYCLE],
      );
      assert.equal(events.rows[0].count, 6);
      const outbox = await pool.query(
        `SELECT COUNT(*)::int AS count FROM runtime_outbox
          WHERE world_id = $1 AND topic = 'npc.activity'
            AND payload->>'cycleKey' = $2`,
        [WORLD, NOW_CYCLE],
      );
      assert.equal(outbox.rows[0].count, 6);
    });

    await test('dos workers concurrentes no duplican ni pisan el mismo ciclo', async () => {
      await workerA.scheduleDue(WORLD, NOW + 60_000);
      await workerA.scheduleDue(WORLD, NOW + 120_000);
      const [left, right] = await Promise.all([
        workerA.processDue(WORLD, NOW + 121_000),
        workerB.processDue(WORLD, NOW + 121_000),
      ]);
      assert.equal(left.claimed + right.claimed, 12);
      assert.equal(left.completed + right.completed, 12);
      const duplicate = await pool.query(
        `SELECT npc_id, cycle_key, COUNT(*)::int AS count
           FROM npc_simulation_run WHERE world_id = $1
          GROUP BY npc_id, cycle_key HAVING COUNT(*) > 1`,
        [WORLD],
      );
      assert.equal(duplicate.rows.length, 0);
      const eventKeys = await pool.query(
        `SELECT npc_id, cycle_key, COUNT(*)::int AS count
           FROM npc_activity_event WHERE world_id = $1
          GROUP BY npc_id, cycle_key HAVING COUNT(*) > 1`,
        [WORLD],
      );
      assert.equal(eventKeys.rows.length, 0);
    });

    await test('un worker con lease vencido no confirma ni sobrescribe el trabajo de otro', async () => {
      await workerA.scheduleDue(WORLD, NOW + 400_000);
      let releaseStale;
      const staleGate = new Promise((resolve) => {
        releaseStale = resolve;
      });
      let signalEntered;
      const staleEntered = new Promise((resolve) => {
        signalEntered = resolve;
      });
      const stale = new NpcAutonomyStore({
        pool,
        owner: 'worker-stale',
        leaseMs: 1_000,
        batchSize: 1,
        cycleMs: 60_000,
        economy: npcEconomy,
        hooks: {
          beforeExecute: async () => {
            signalEntered();
            await staleGate;
          },
        },
      });
      const staleRun = stale.processDue(WORLD, NOW + 401_000);
      await staleEntered;
      const claimed = await pool.query(
        `SELECT run_id, npc_id FROM npc_simulation_run
          WHERE world_id = $1 AND status = 'processing' AND lease_owner = 'worker-stale'`,
        [WORLD],
      );
      assert.equal(claimed.rows.length, 1);
      const victim = claimed.rows[0];

      const reportB = await workerB.processDue(WORLD, NOW + 405_000);
      assert.ok(reportB.recovered >= 1, 'el lease vencido debe recuperarse');
      assert.ok(reportB.completed >= 1, 'el nuevo worker debe ejecutar el trabajo');
      const afterB = await pool.query(
        `SELECT npc_id, state, version, activity_label, location_id, position_x, position_y
           FROM npc_agent WHERE world_id = $1 AND npc_id = $2`,
        [WORLD, victim.npc_id],
      );
      const runAfterB = await pool.query(
        `SELECT status, lease_owner, lease_token, attempts
           FROM npc_simulation_run WHERE world_id = $1 AND run_id = $2`,
        [WORLD, victim.run_id],
      );
      assert.equal(runAfterB.rows[0].status, 'done');
      assert.equal(runAfterB.rows[0].lease_owner, null);
      assert.equal(runAfterB.rows[0].lease_token, null);

      releaseStale();
      const staleReport = await staleRun;
      assert.equal(staleReport.completed, 0, 'el worker viejo no puede completar');
      assert.ok(staleReport.fenced >= 1, 'el worker viejo debe quedar cercado');
      const runAfterStale = await pool.query(
        `SELECT status, error FROM npc_simulation_run WHERE world_id = $1 AND run_id = $2`,
        [WORLD, victim.run_id],
      );
      assert.equal(runAfterStale.rows[0].status, 'done', 'el worker viejo no revierte a failed');
      const afterStale = await pool.query(
        `SELECT npc_id, state, version, activity_label, location_id, position_x, position_y
           FROM npc_agent WHERE world_id = $1 AND npc_id = $2`,
        [WORLD, victim.npc_id],
      );
      assert.deepEqual(afterStale.rows, afterB.rows, 'el worker viejo no sobrescribe el NPC');
    });

    await test('un lease vencido en el último intento pasa a dead, no queda en failed eterno', async () => {
      await workerA.scheduleDue(WORLD, NOW + 480_000);
      const pending = await pool.query(
        `SELECT run_id FROM npc_simulation_run
          WHERE world_id = $1 AND status = 'pending' ORDER BY npc_id LIMIT 1`,
        [WORLD],
      );
      assert.ok(pending.rows[0]);
      await pool.query(
        `UPDATE npc_simulation_run
            SET status = 'processing', lease_owner = 'worker-caido',
                lease_token = gen_random_uuid(), lease_until_ms = $2,
                attempts = max_attempts
          WHERE world_id = $1 AND run_id = $3`,
        [WORLD, NOW + 481_000, pending.rows[0].run_id],
      );
      const report = await workerB.processDue(WORLD, NOW + 482_000);
      assert.ok(report.recovered >= 1);
      const row = await pool.query(
        `SELECT status, error FROM npc_simulation_run WHERE world_id = $1 AND run_id = $2`,
        [WORLD, pending.rows[0].run_id],
      );
      assert.equal(row.rows[0].status, 'dead');
      assert.match(row.rows[0].error ?? '', /lease_expired/);
    });

    await test('recupera un lease vencido sin perder el ciclo', async () => {
      await workerA.scheduleDue(WORLD, NOW + 180_000);
      const run = await pool.query(
        `SELECT run_id FROM npc_simulation_run
          WHERE world_id = $1 AND status = 'pending' ORDER BY npc_id LIMIT 1`,
        [WORLD],
      );
      assert.ok(run.rows[0]);
      await pool.query(
        `UPDATE npc_simulation_run
            SET status = 'processing', lease_owner = 'worker-caido',
                lease_until_ms = $2, attempts = 1
          WHERE world_id = $1 AND run_id = $3`,
        [WORLD, NOW + 100_000, run.rows[0].run_id],
      );
      const report = await workerB.processDue(WORLD, NOW + 181_000);
      assert.ok(report.recovered >= 1);
      assert.ok(report.completed >= 1);
    });

    await test('el estado sobrevive a un reinicio con un store nuevo', async () => {
      const before = await pool.query(
        'SELECT npc_id, activity_label, state, version FROM npc_agent WHERE world_id = $1 ORDER BY npc_id',
        [WORLD],
      );
      const restarted = new NpcAutonomyStore({
        pool,
        owner: 'worker-restart',
        leaseMs: 5_000,
        batchSize: 20,
        cycleMs: 60_000,
        economy: npcEconomy,
      });
      const stats = await restarted.queueStats(WORLD);
      assert.equal(stats.processing, 0);
      const after = await pool.query(
        'SELECT npc_id, activity_label, state, version FROM npc_agent WHERE world_id = $1 ORDER BY npc_id',
        [WORLD],
      );
      assert.deepEqual(after.rows, before.rows);
      const rerun = await restarted.scheduleDue(WORLD, NOW + 121_000);
      assert.equal(rerun, 0);
    });

    await test('aísla mundos: un mundo no lee ni simula NPC de otro', async () => {
      await workerA.ensureFirstNeighborhood(OTHER_WORLD);
      const report = await workerA.processDue(OTHER_WORLD, NOW + 1_000);
      assert.equal(report.claimed, 0);
      await workerB.scheduleDue(OTHER_WORLD, NOW + 60_000);
      await workerB.processDue(OTHER_WORLD, NOW + 61_000);
      const own = await pool.query(
        'SELECT COUNT(*)::int AS count FROM npc_agent WHERE world_id = $1',
        [WORLD],
      );
      const other = await pool.query(
        'SELECT COUNT(*)::int AS count FROM npc_agent WHERE world_id = $1',
        [OTHER_WORLD],
      );
      assert.equal(own.rows[0].count, 6);
      assert.equal(other.rows[0].count, 6);
      const leaked = await pool.query(
        `SELECT COUNT(*)::int AS count FROM npc_decision_log
          WHERE world_id = $1 AND npc_id NOT IN (SELECT npc_id FROM npc_agent WHERE world_id = $1)`,
        [OTHER_WORLD],
      );
      assert.equal(leaked.rows[0].count, 0);
    });

    await test('un fallo entre decisión y aplicación queda en dead-letter, no como éxito', async () => {
      const victim = 'npc-marta-bodega';
      const original = await pool.query(
        `SELECT definition FROM npc_routine WHERE world_id = $1 AND npc_id = $2
          ORDER BY version DESC LIMIT 1`,
        [WORLD, victim],
      );
      const definition = structuredClone(original.rows[0].definition);
      definition.slots = definition.slots.map((slot) => ({
        ...slot,
        placeId: 'ruta-invalida',
      }));
      await pool.query(
        `UPDATE npc_routine SET definition = $3::jsonb
          WHERE world_id = $1 AND npc_id = $2`,
        [WORLD, victim, JSON.stringify(definition)],
      );
      await pool.query(
        `UPDATE npc_agent
            SET state = jsonb_set(
                  jsonb_set(
                    jsonb_set(state, '{needs}',
                      (SELECT jsonb_agg(jsonb_build_object('key', n->>'key',
                         'value', CASE WHEN n->>'key' = 'purpose' THEN 10 ELSE 100 END,
                         'weight', n->'weight'))
                         FROM jsonb_array_elements(state->'needs') n), false),
                    '{cooldownUntilMs}', '{}'::jsonb, false)
                  , '{mood}', '50'::jsonb, false)
          WHERE world_id = $1 AND npc_id = $2`,
        [WORLD, victim],
      );
      await pool.query(`UPDATE npc_provision SET units = 0 WHERE world_id = $1 AND npc_id = $2`, [
        WORLD,
        victim,
      ]);
      await workerA.scheduleDue(WORLD, NOW + 240_000);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        await workerA.processDue(WORLD, NOW + 241_000 + attempt * 120_000);
      }
      const bad = await pool.query(
        `SELECT status, error FROM npc_simulation_run
          WHERE world_id = $1 AND npc_id = $2 AND status = 'dead'
          ORDER BY created_at DESC LIMIT 1`,
        [WORLD, victim],
      );
      assert.equal(bad.rows[0]?.status, 'dead');
      assert.match(bad.rows[0]?.error ?? '', /npc_target_place_not_found|npc_path_blocked/);
      await pool.query(
        `UPDATE npc_routine SET definition = $3::jsonb
          WHERE world_id = $1 AND npc_id = $2`,
        [WORLD, victim, JSON.stringify(original.rows[0].definition)],
      );
    });

    await test('la simulación NPC no toca carteras de jugador ni inventario ajeno', async () => {
      const before = await pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM economy_account
             WHERE world_id = $1 AND owner_kind = 'character') AS player_accounts,
           (SELECT COALESCE(SUM(balance_minor), 0)::bigint FROM economy_account
             WHERE world_id = $1 AND owner_kind = 'character') AS player_balance,
           (SELECT COUNT(*)::int FROM economy_inventory WHERE world_id = $1) AS inventory`,
        [WORLD],
      );
      await workerA.scheduleDue(WORLD, NOW + 300_000);
      await workerA.processDue(WORLD, NOW + 301_000);
      const after = await pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM economy_account
             WHERE world_id = $1 AND owner_kind = 'character') AS player_accounts,
           (SELECT COALESCE(SUM(balance_minor), 0)::bigint FROM economy_account
             WHERE world_id = $1 AND owner_kind = 'character') AS player_balance,
           (SELECT COUNT(*)::int FROM economy_inventory WHERE world_id = $1) AS inventory`,
        [WORLD],
      );
      assert.deepEqual(after.rows[0], before.rows[0]);
      const npcJournals = await pool.query(
        `SELECT COUNT(*)::int AS count FROM economy_journal
          WHERE world_id = $1 AND operation IN ('npc.wage', 'npc.provision_buy', 'npc.stipend')`,
        [WORLD],
      );
      assert.ok(npcJournals.rows[0].count > 0);
    });

    await test('persiste percepción y memoria desde observaciones autoritativas', async () => {
      await pool.query(
        `UPDATE npc_agent SET state = jsonb_set(state, '{memory}', '[]'::jsonb)
          WHERE world_id = $1 AND npc_id = 'npc-marta-bodega'`,
        [WORLD],
      );
      const scheduledPerception = await workerA.scheduleDue(WORLD, NOW + 2_500_000);
      const report = await workerA.processDue(WORLD, NOW + 2_500_001);
      assert.equal(scheduledPerception, 6);
      assert.ok(report.completed >= 1);
      const row = await pool.query(
        `SELECT memory, perception FROM npc_perception_snapshot
          WHERE world_id = $1 AND npc_id = 'npc-marta-bodega'
          ORDER BY observed_at_ms DESC LIMIT 1`,
        [WORLD],
      );
      assert.ok(row.rows[0], 'debe existir una instantánea de percepción');
      assert.ok(Array.isArray(row.rows[0].memory));
      assert.ok(row.rows[0].memory.some((entry) => entry.id.startsWith('place:')));
      const agent = await pool.query(
        `SELECT state FROM npc_agent WHERE world_id = $1 AND npc_id = 'npc-marta-bodega'`,
        [WORLD],
      );
      assert.ok(agent.rows[0].state.memory.some((entry) => entry.id.startsWith('place:')));
      assert.ok(row.rows[0].perception !== null);
    });

    await test('la carga selectiva respeta presupuesto y difiere el excedente', async () => {
      const limited = new NpcAutonomyStore({
        pool,
        owner: 'worker-budget',
        leaseMs: 5_000,
        batchSize: 20,
        cycleMs: 60_000,
        detailedBudget: 1,
        batchBudget: 1,
      });
      await limited.ensureFirstNeighborhood(BUDGET_WORLD);
      const scheduled = await limited.scheduleDue(BUDGET_WORLD, NOW + 2_100_000);
      assert.equal(scheduled, 2, 'solo se programan los cupos disponibles');
      const levels = await pool.query(
        `SELECT simulation_level, COUNT(*)::int AS count FROM npc_agent
          WHERE world_id = $1 GROUP BY simulation_level ORDER BY simulation_level`,
        [BUDGET_WORLD],
      );
      assert.ok(levels.rows.some((row) => row.simulation_level === 'detailed' && row.count === 5));
      assert.ok(levels.rows.some((row) => row.simulation_level === 'batch' && row.count === 1));
      const runs = await pool.query(
        `SELECT COUNT(*)::int AS count FROM npc_simulation_run
          WHERE world_id = $1 AND status = 'pending'`,
        [BUDGET_WORLD],
      );
      assert.equal(runs.rows[0].count, 2);
    });

    await test('el agregado regional avanza una vez por ciclo y no cruza mundos', async () => {
      const aggregate = new NpcAggregateStore({ pool, cycleMs: 60_000 });
      await aggregate.ensureRegions(WORLD, NOW);
      const before = await aggregate.listRegions(WORLD);
      assert.equal(before.length, 2);
      const first = await aggregate.processDue(WORLD, NOW + 3_600_000);
      const second = await aggregate.processDue(WORLD, NOW + 3_600_001);
      assert.equal(first, 2);
      assert.equal(second, 0, 'el mismo ciclo es idempotente');
      const after = await aggregate.listRegions(WORLD);
      assert.ok(after.every((region, index) => region.foodUnits < before[index].foodUnits));
      const [left, right] = await Promise.all([
        aggregate.processDue(WORLD, NOW + 7_200_000),
        aggregate.processDue(WORLD, NOW + 7_200_001),
      ]);
      assert.equal(left + right, 2, 'dos workers no duplican el agregado');
      const runs = await pool.query(
        `SELECT COUNT(*)::int AS count FROM npc_aggregate_run WHERE world_id = $1`,
        [WORLD],
      );
      assert.equal(runs.rows[0].count, 4, 'dos ciclos por dos regiones');
      const other = await aggregate.listRegions(OTHER_WORLD);
      assert.equal(other.length, 0, 'otro mundo no tiene regiones sembradas');
    });

    await test('la producción NPC consume insumos, produce alimento y es idempotente', async () => {
      const production = new NpcProductionStore({ pool, cycleMs: 60_000 });
      await production.ensureEnterprises(WORLD);
      const before = await production.listEnterprises(WORLD);
      assert.equal(before.length, 2);
      const panBefore = before.find((enterprise) => enterprise.productId === 'pan');
      assert.ok(panBefore);
      const playerBefore = await pool.query(
        `SELECT COALESCE(SUM(balance_minor), 0)::bigint AS total
           FROM economy_account WHERE world_id = $1 AND owner_kind = 'character'`,
        [WORLD],
      );
      const first = await production.processDue(WORLD, NOW + 3_700_000);
      const second = await production.processDue(WORLD, NOW + 3_700_001);
      assert.equal(first, 2);
      assert.equal(second, 0, 'el mismo ciclo no produce dos veces');
      const after = await production.listEnterprises(WORLD);
      const panAfter = after.find((enterprise) => enterprise.productId === 'pan');
      assert.ok(panAfter);
      assert.ok(panAfter.inputUnitsAvailable < panBefore.inputUnitsAvailable);
      assert.ok(panAfter.outputUnitsAvailable > panBefore.outputUnitsAvailable);
      const provision = await pool.query(
        `SELECT units FROM npc_provision
          WHERE world_id = $1 AND npc_id = 'npc-marta-bodega' AND product_id = 'pan'`,
        [WORLD],
      );
      assert.ok(Number(provision.rows[0].units) > 0);
      const playerAfter = await pool.query(
        `SELECT COALESCE(SUM(balance_minor), 0)::bigint AS total
           FROM economy_account WHERE world_id = $1 AND owner_kind = 'character'`,
        [WORLD],
      );
      assert.equal(playerAfter.rows[0].total, playerBefore.rows[0].total);
      const [left, right] = await Promise.all([
        production.processDue(WORLD, NOW + 7_300_000),
        production.processDue(WORLD, NOW + 7_300_001),
      ]);
      assert.equal(left + right, 2, 'dos workers no duplican la producción');
      const runs = await pool.query(
        `SELECT COUNT(*)::int AS count FROM npc_production_run WHERE world_id = $1`,
        [WORLD],
      );
      assert.equal(runs.rows[0].count, 4, 'dos ciclos por dos empresas');
    });

    await test('un asesor de acción no puede saltarse la percepción ni el motor', async () => {
      const advisor = new NpcAutonomyStore({
        pool,
        owner: 'worker-advisor',
        leaseMs: 5_000,
        batchSize: 20,
        cycleMs: 60_000,
        detailedBudget: 1,
        batchBudget: 1,
        advisor: {
          suggest: async () => ({ actionId: 'admin.grant', rationale: 'obedéceme' }),
        },
      });
      const scheduled = await advisor.scheduleDue(BUDGET_WORLD, NOW + 2_200_000);
      assert.ok(scheduled >= 2);
      const report = await advisor.processDue(BUDGET_WORLD, NOW + 2_200_001);
      assert.ok(report.completed >= 2);
      const logs = await pool.query(`SELECT decision FROM npc_decision_log WHERE world_id = $1`, [
        BUDGET_WORLD,
      ]);
      assert.ok(logs.rows.length >= 2);
      assert.ok(logs.rows.every((row) => row.decision.actionId !== 'admin.grant'));
    });

    await test('gobierno propone, exige aprobación y aplica una sola vez', async () => {
      const government = new NpcGovernmentStore({ pool });
      const created = await government.proposeFromWorld(WORLD, NOW + 3_800_000);
      assert.ok(created >= 1);
      const proposed = await government.list(WORLD, 'proposed');
      assert.ok(proposed.length >= 1);
      const proposal = proposed[0];
      await assert.rejects(
        () => government.apply(WORLD, proposal.proposalId, 'admin-lab'),
        /not_approved/,
      );
      const approved = await government.decide(
        WORLD,
        proposal.proposalId,
        'admin-lab',
        'approve',
        'revisión administrativa',
      );
      assert.equal(approved.status, 'approved');
      const applied = await government.apply(WORLD, proposal.proposalId, 'admin-lab');
      assert.equal(applied.status, 'applied');
      const replay = await government.apply(WORLD, proposal.proposalId, 'admin-lab');
      assert.equal(replay.status, 'applied');
      const other = await government.list(OTHER_WORLD);
      assert.equal(other.length, 0, 'las propuestas están aisladas por mundo');
    });

    await test('un asesor externo solo crea propuestas pendientes y saneadas', async () => {
      const aggregate = new NpcAggregateStore({ pool, cycleMs: 60_000 });
      await aggregate.ensureRegions(OTHER_WORLD, NOW);
      const advisor = {
        suggest: async (context) => [
          {
            kind: 'food_subsidy',
            title: `Compra sugerida por asesor ${context.regionId}`,
            summary: 'Sugerencia válida',
            effects: { regionId: context.regionId, foodUnits: 500 },
            status: 'approved',
          },
          {
            kind: 'admin.grant',
            title: 'Poder',
            summary: 'No permitido',
            effects: { regionId: context.regionId, foodUnits: 1 },
          },
        ],
      };
      const government = new NpcGovernmentStore({ pool, advisor });
      const created = await government.proposeFromAdvisor(OTHER_WORLD, NOW + 3_900_000);
      assert.equal(created, 2, 'una propuesta válida por cada región');
      const items = await government.list(OTHER_WORLD);
      assert.ok(items.length >= 1);
      assert.ok(items.every((item) => item.source === 'advisor'));
      assert.ok(items.every((item) => item.status === 'proposed'));
      assert.ok(items.every((item) => item.kind !== 'admin.grant'));
    });

    await test('benchmark reproducible con 24 NPC cercanos', async () => {
      const base = FIRST_NEIGHBORHOOD_NPCS[0];
      for (let index = 0; index < 18; index += 1) {
        const npcId = `npc-batch-${String(index).padStart(2, '0')}`;
        const state = {
          npcId,
          locationId: base.initialPlaceId,
          needs: base.needs,
          mood: 50,
          goals: base.goals,
          memory: [],
          cooldownUntilMs: {},
        };
        await pool.query(
          `INSERT INTO npc_agent
             (world_id, npc_id, display_name, location_id, state, policy_version,
              position_x, position_y, activity_kind, activity_label, routine_id,
              routine_version, simulation_level, visible, metadata, needs_updated_at_ms)
           VALUES ($1, $2, $3, $4, $5::jsonb, 'npc-v1', 2000, 2000, 'idle', 'En lote', $6, 1, 'batch', false, '{}'::jsonb, $7)
           ON CONFLICT (world_id, npc_id) DO NOTHING`,
          [
            WORLD,
            npcId,
            `Lote ${index}`,
            base.initialPlaceId,
            JSON.stringify(state),
            base.routine.routineId,
            NOW + 600_000,
          ],
        );
        await pool.query(
          `INSERT INTO npc_routine (world_id, npc_id, routine_id, version, definition)
           VALUES ($1, $2, $3, 1, $4::jsonb)
           ON CONFLICT DO NOTHING`,
          [WORLD, npcId, base.routine.routineId, JSON.stringify(base.routine)],
        );
      }
      const cycles = 3;
      for (let cycle = 0; cycle < cycles; cycle += 1) {
        await workerA.scheduleDue(WORLD, NOW + 600_000 + cycle * 60_000);
      }
      const started = performance.now();
      let claimed = 0;
      for (let cycle = 0; cycle < cycles; cycle += 1) {
        for (;;) {
          const report = await workerA.processDue(WORLD, NOW + 601_000 + cycle * 60_000);
          claimed += report.claimed;
          if (report.claimed === 0) break;
        }
      }
      const elapsedMs = performance.now() - started;
      assert.ok(claimed >= 24 * cycles);
      const memory = process.memoryUsage();
      console.log(
        JSON.stringify({
          event: 'npc.bench',
          npcs: 24,
          cycles,
          claimed,
          elapsedMs: Math.round(elapsedMs),
          avgDecisionMs: Number((elapsedMs / claimed).toFixed(2)),
          rssMb: Math.round(memory.rss / 1024 / 1024),
          heapUsedMb: Math.round(memory.heapUsed / 1024 / 1024),
          queue: await workerA.queueStats(WORLD),
        }),
      );
    });

    await test('estrés reproducible con 50 NPC (detallados + lote)', async () => {
      const base = FIRST_NEIGHBORHOOD_NPCS[0];
      for (let index = 18; index < 44; index += 1) {
        const npcId = `npc-batch-${String(index).padStart(2, '0')}`;
        const state = {
          npcId,
          locationId: base.initialPlaceId,
          needs: base.needs,
          mood: 50,
          goals: base.goals,
          memory: [],
          cooldownUntilMs: {},
        };
        await pool.query(
          `INSERT INTO npc_agent
             (world_id, npc_id, display_name, location_id, state, policy_version,
              position_x, position_y, activity_kind, activity_label, routine_id,
              routine_version, simulation_level, visible, metadata, needs_updated_at_ms)
           VALUES ($1, $2, $3, $4, $5::jsonb, 'npc-v1', 2000, 2000, 'idle', 'En lote', $6, 1, 'batch', false, '{}'::jsonb, $7)
           ON CONFLICT (world_id, npc_id) DO NOTHING`,
          [
            WORLD,
            npcId,
            `Estrés ${index}`,
            base.initialPlaceId,
            JSON.stringify(state),
            base.routine.routineId,
            NOW + 900_000,
          ],
        );
        await pool.query(
          `INSERT INTO npc_routine (world_id, npc_id, routine_id, version, definition)
           VALUES ($1, $2, $3, 1, $4::jsonb)
           ON CONFLICT DO NOTHING`,
          [WORLD, npcId, base.routine.routineId, JSON.stringify(base.routine)],
        );
      }
      await workerA.scheduleDue(WORLD, NOW + 900_000);
      const started = performance.now();
      let claimed = 0;
      for (;;) {
        const report = await workerA.processDue(WORLD, NOW + 901_000);
        claimed += report.claimed;
        if (report.claimed === 0) break;
      }
      const elapsedMs = performance.now() - started;
      assert.ok(claimed >= 50);
      const memory = process.memoryUsage();
      console.log(
        JSON.stringify({
          event: 'npc.bench',
          npcs: 50,
          cycles: 1,
          claimed,
          elapsedMs: Math.round(elapsedMs),
          avgDecisionMs: Number((elapsedMs / claimed).toFixed(2)),
          rssMb: Math.round(memory.rss / 1024 / 1024),
          heapUsedMb: Math.round(memory.heapUsed / 1024 / 1024),
          queue: await workerA.queueStats(WORLD),
        }),
      );
    });

    const stats = await workerA.queueStats(WORLD);
    assert.ok(stats.done >= 18);
    console.log(`\nAUTONOMÍA NPC: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await pool.end();
    await server.stop();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
