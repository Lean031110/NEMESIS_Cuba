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
import { NpcAutonomyStore } from '../../packages/game-store/dist/index.js';
import { FIRST_NEIGHBORHOOD_NPCS } from '../../packages/npc/dist/index.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const DATABASE = `npc_${RUN_ID}`;
const WORLD = 'npc-lab';
const OTHER_WORLD = 'npc-lab-other';
const NOW = Date.parse('2026-12-08T17:00:00.000Z');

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

  const workerA = new NpcAutonomyStore({
    pool,
    owner: 'worker-a',
    leaseMs: 5_000,
    batchSize: 20,
    cycleMs: 60_000,
  });
  const workerB = new NpcAutonomyStore({
    pool,
    owner: 'worker-b',
    leaseMs: 5_000,
    batchSize: 20,
    cycleMs: 60_000,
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
    });

    await test('programa una sola vez el mismo ciclo por NPC', async () => {
      const first = await workerA.scheduleDue(WORLD, NOW);
      const second = await workerA.scheduleDue(WORLD, NOW + 1_000);
      assert.equal(first, 6);
      assert.equal(second, 0);
      const runs = await pool.query(
        'SELECT COUNT(*)::int AS count FROM npc_simulation_run WHERE world_id = $1',
        [WORLD],
      );
      assert.equal(runs.rows[0].count, 6);
    });

    await test('ejecuta decisiones autónomas y deja traza, evento y outbox', async () => {
      const report = await workerA.processDue(WORLD, NOW + 2_000);
      assert.equal(report.claimed, 6);
      assert.equal(report.completed, 6);
      assert.equal(report.dead, 0);
      const runs = await pool.query(
        `SELECT status, COUNT(*)::int AS count FROM npc_simulation_run
          WHERE world_id = $1 GROUP BY status`,
        [WORLD],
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
      assert.equal(decisions.rows[0].count, 6);
      const events = await pool.query(
        `SELECT COUNT(*)::int AS count FROM npc_activity_event
          WHERE world_id = $1 AND event_type = 'npc.activity.executed'`,
        [WORLD],
      );
      assert.equal(events.rows[0].count, 6);
      const outbox = await pool.query(
        `SELECT COUNT(*)::int AS count FROM runtime_outbox
          WHERE world_id = $1 AND topic = 'npc.activity'`,
        [WORLD],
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

    await test('la simulación no toca saldos, ledger ni inventario económico', async () => {
      const before = await pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM economy_journal WHERE world_id = $1) AS journals,
           (SELECT COUNT(*)::int FROM economy_account WHERE world_id = $1) AS accounts,
           (SELECT COUNT(*)::int FROM economy_inventory WHERE world_id = $1) AS inventory`,
        [WORLD],
      );
      await workerA.scheduleDue(WORLD, NOW + 300_000);
      await workerA.processDue(WORLD, NOW + 301_000);
      const after = await pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM economy_journal WHERE world_id = $1) AS journals,
           (SELECT COUNT(*)::int FROM economy_account WHERE world_id = $1) AS accounts,
           (SELECT COUNT(*)::int FROM economy_inventory WHERE world_id = $1) AS inventory`,
        [WORLD],
      );
      assert.deepEqual(after.rows[0], before.rows[0]);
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
              routine_version, simulation_level, visible, metadata)
           VALUES ($1, $2, $3, $4, $5::jsonb, 'npc-v1', 2000, 2000, 'idle', 'En lote', $6, 1, 'batch', false, '{}'::jsonb)
           ON CONFLICT (world_id, npc_id) DO NOTHING`,
          [
            WORLD,
            npcId,
            `Lote ${index}`,
            base.initialPlaceId,
            JSON.stringify(state),
            base.routine.routineId,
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
              routine_version, simulation_level, visible, metadata)
           VALUES ($1, $2, $3, $4, $5::jsonb, 'npc-v1', 2000, 2000, 'idle', 'En lote', $6, 1, 'batch', false, '{}'::jsonb)
           ON CONFLICT (world_id, npc_id) DO NOTHING`,
          [
            WORLD,
            npcId,
            `Estrés ${index}`,
            base.initialPlaceId,
            JSON.stringify(state),
            base.routine.routineId,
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
