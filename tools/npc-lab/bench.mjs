/**
 * Benchmark reproducible de autonomía NPC.
 *
 * Uso:
 *   npm run build
 *   NPC_BENCH_COUNT=50 node tools/npc-lab/bench.mjs
 *   NPC_BENCH_CYCLES=3 NPC_BENCH_COUNT=100 node tools/npc-lab/bench.mjs
 *
 * Mide la ruta real: programación, decisión, transacción PostgreSQL y outbox.
 * No es una garantía de producción: es una referencia del contenedor de CI.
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

const COUNT = Math.max(6, Number(process.env['NPC_BENCH_COUNT'] ?? 50));
const CYCLES = Math.max(1, Number(process.env['NPC_BENCH_CYCLES'] ?? 1));
const NOW = Date.parse('2026-12-08T17:00:00.000Z');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const WORLD = 'npc-bench';

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

async function main() {
  const files = loadMigrations(path.join(REPO_ROOT, 'db', 'migrations'));
  const server = await startPostgres({ database: `npc_bench_${RUN_ID}` });
  const pool = createPgPool({
    connectionString: connectionString(server, `npc_bench_${RUN_ID}`),
    maxConnections: 18,
    applicationName: 'npc-bench',
  });
  const client = await pool.connect();
  try {
    await runMigrations(sqlClientFrom(client), files);
  } finally {
    client.release();
  }
  await pool.query(
    `INSERT INTO runtime_world (id, tick, epoch_ms, tick_ms, seed, state_hash, state)
     VALUES ($1, 0, $2, 60000, 'npc-bench', $3, '{}'::jsonb)`,
    [WORLD, NOW, '0'.repeat(64)],
  );
  await pool.query(
    `INSERT INTO game_world_clock (world_id, epoch_ms, last_real_ms, tick_ms)
     VALUES ($1, $2, $2, 60000)`,
    [WORLD, NOW],
  );
  const store = new NpcAutonomyStore({
    pool,
    owner: 'bench',
    leaseMs: 30_000,
    batchSize: Math.max(20, COUNT),
    cycleMs: 60_000,
  });
  await store.ensureFirstNeighborhood(WORLD);
  const base = FIRST_NEIGHBORHOOD_NPCS[0];
  for (let index = 6; index < COUNT; index += 1) {
    const npcId = `npc-bench-${String(index).padStart(3, '0')}`;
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
       VALUES ($1, $2, $3, $4, $5::jsonb, 'npc-v1', 2000, 2000, 'idle',
               'En lote', $6, 1, 'batch', false, '{}'::jsonb)`,
      [
        WORLD,
        npcId,
        `Bench ${index}`,
        base.initialPlaceId,
        JSON.stringify(state),
        base.routine.routineId,
      ],
    );
    await pool.query(
      `INSERT INTO npc_routine (world_id, npc_id, routine_id, version, definition)
       VALUES ($1, $2, $3, 1, $4::jsonb)`,
      [WORLD, npcId, base.routine.routineId, JSON.stringify(base.routine)],
    );
  }

  const memoryBefore = process.memoryUsage();
  const started = performance.now();
  let scheduled = 0;
  let claimed = 0;
  let completed = 0;
  let failed = 0;
  let dead = 0;
  for (let cycle = 0; cycle < CYCLES; cycle += 1) {
    scheduled += await store.scheduleDue(WORLD, NOW + cycle * 60_000);
    for (;;) {
      const report = await store.processDue(WORLD, NOW + cycle * 60_000 + 1_000);
      claimed += report.claimed;
      completed += report.completed;
      failed += report.failed;
      dead += report.dead;
      if (report.claimed === 0) break;
    }
  }
  const elapsedMs = performance.now() - started;
  assert.equal(scheduled, COUNT * CYCLES);
  assert.equal(claimed, COUNT * CYCLES);
  assert.equal(completed, COUNT * CYCLES);
  assert.equal(failed, 0);
  assert.equal(dead, 0);
  const memoryAfter = process.memoryUsage();
  const stats = await store.queueStats(WORLD);
  console.log(
    JSON.stringify(
      {
        event: 'npc.bench',
        npcs: COUNT,
        cycles: CYCLES,
        scheduled,
        claimed,
        completed,
        failed,
        dead,
        elapsedMs: Math.round(elapsedMs),
        avgDecisionMs: Number((elapsedMs / claimed).toFixed(2)),
        rssMbBefore: Math.round(memoryBefore.rss / 1024 / 1024),
        rssMbAfter: Math.round(memoryAfter.rss / 1024 / 1024),
        heapUsedMbAfter: Math.round(memoryAfter.heapUsed / 1024 / 1024),
        queue: stats,
      },
      null,
      2,
    ),
  );
  await pool.end();
  await server.stop();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
