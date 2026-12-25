/**
 * Laboratorio del mundo autónomo sin jugadores sobre PostgreSQL 17 real.
 *
 * Comprueba que el reloj, los NPC, sus vínculos y la narrativa avanzan con la
 * cola durable y sin ninguna fila de jugador. No usa mocks ni red.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  DurableWorker,
  PostgresRuntimeStore,
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import {
  NarrativeStore,
  NpcAutonomyStore,
  NpcSocialStore,
  recordSocialConversation,
} from '../../packages/game-store/dist/index.js';

const WORLD = 'world-lab';
const SOCIAL_WORLD = 'world-lab-social';
const NOW = Date.UTC(2026, 11, 25, 16, 0, 0);
const TICK_MS = 60_000;

const server = await startPostgres({ database: 'world_lab' });
const pool = createPgPool({
  connectionString: `postgres://${encodeURIComponent(server.user)}@${server.host}:${server.port}/world_lab`,
  maxConnections: 6,
  applicationName: 'world-lab',
});
pool.on('error', (error) => {
  if (error.code !== '57P01') console.error(`pool: ${error.message}`);
});

try {
  const client = await pool.connect();
  try {
    const files = loadMigrations(path.join(REPO_ROOT, 'db', 'migrations'));
    await runMigrations(sqlClientFrom(client), files);

    const store = new PostgresRuntimeStore(sqlClientFrom(client));
    const worker = new DurableWorker({
      store,
      worldId: WORLD,
      owner: 'world-lab',
      handlers: {},
      leaseMs: 30_000,
    });
    await worker.ensureWorld('world-lab-seed', NOW - 4 * TICK_MS, TICK_MS);

    let fakeNow = NOW - 4 * TICK_MS;
    const autonomy = new NpcAutonomyStore({
      pool,
      owner: 'world-lab',
      leaseMs: 30_000,
      batchSize: 20,
      cycleMs: TICK_MS,
      tickMs: TICK_MS,
      now: () => fakeNow,
    });
    await autonomy.ensureFirstNeighborhood(WORLD);

    const players = await client.query(
      `SELECT count(*)::int AS total FROM character WHERE world_id = $1`,
      [WORLD],
    );
    assert.equal(players.rows[0].total, 0, 'el laboratorio no tiene jugadores');

    for (let cycle = 0; cycle < 4; cycle += 1) {
      fakeNow += TICK_MS;
      const sync = await worker.advanceWorldToNow(fakeNow, { maxCatchUpTicks: 10 });
      assert.ok(sync.tick >= cycle + 1, 'el reloj avanza sin peticiones de jugador');
      const scheduled = await autonomy.scheduleDue(WORLD, fakeNow);
      assert.ok(scheduled >= 6, 'se programan todos los NPC activos');
      const report = await autonomy.processDue(WORLD, fakeNow);
      assert.equal(report.failed, 0, 'ninguna simulación falla');
      assert.equal(report.dead, 0, 'ninguna simulación muere');
      assert.ok(report.claimed >= 6, 'se procesan todos los NPC del barrio');
    }

    const state = await worker.persistedState();
    assert.ok(state !== null);
    assert.ok(state.clock.tick >= 4, 'el tick persistido sobrevive');

    const agents = await client.query(
      `SELECT npc_id, last_simulated_tick, activity_kind, state
         FROM npc_agent WHERE world_id = $1 ORDER BY npc_id`,
      [WORLD],
    );
    assert.equal(agents.rows.length, 6);
    for (const agent of agents.rows) {
      assert.ok(Number(agent.last_simulated_tick) > 0, `${agent.npc_id} fue simulado`);
      assert.ok(typeof agent.activity_kind === 'string' && agent.activity_kind.length > 0);
    }
    const runs = await client.query(
      `SELECT count(*)::int AS total FROM npc_simulation_run
        WHERE world_id = $1 AND status = 'done'`,
      [WORLD],
    );
    assert.ok(runs.rows[0].total >= 24, 'la cola durable conserva la traza de cada ciclo');
    const autoSocial = await client.query(
      `SELECT count(*)::int AS total FROM npc_social_encounter WHERE world_id = $1`,
      [WORLD],
    );
    assert.ok(autoSocial.rows[0].total >= 1, 'la rutina autónoma produjo encuentros sociales');

    // Reanudación tras reinicio: se programa sin procesar y otro worker lo toma.
    fakeNow += TICK_MS;
    await autonomy.scheduleDue(WORLD, fakeNow);
    const restarted = new NpcAutonomyStore({
      pool,
      owner: 'world-lab-restarted',
      leaseMs: 30_000,
      batchSize: 20,
      cycleMs: TICK_MS,
      tickMs: TICK_MS,
      now: () => fakeNow,
    });
    const resumed = await restarted.processDue(WORLD, fakeNow);
    assert.ok(resumed.completed >= 6, 'un reinicio reanuda la cola pendiente');

    // Vínculos NPC-NPC persistentes, idempotentes por ciclo. Se usan dos NPC
    // aislados para no depender de si la rutina autónoma ya los relacionó.
    await client.query(
      `INSERT INTO npc_agent (world_id, npc_id, display_name, location_id, state)
       VALUES ($1, 'social-a', 'A', 'bodega-la-esquina', '{"needs":[]}'::jsonb),
              ($1, 'social-b', 'B', 'bodega-la-esquina', '{"needs":[]}'::jsonb)`,
      [SOCIAL_WORLD],
    );
    const socialClient = await pool.connect();
    try {
      await socialClient.query('BEGIN');
      const first = await recordSocialConversation(socialClient, {
        worldId: SOCIAL_WORLD,
        fromNpcId: 'social-a',
        toNpcId: 'social-b',
        cycleKey: 'sim:social-1',
        placeId: 'bodega-la-esquina',
        nowMs: fakeNow,
      });
      await socialClient.query('COMMIT');
      assert.equal(first.level, 'de_vista');
      assert.equal(first.meetings, 1);

      await socialClient.query('BEGIN');
      await recordSocialConversation(socialClient, {
        worldId: SOCIAL_WORLD,
        fromNpcId: 'social-a',
        toNpcId: 'social-b',
        cycleKey: 'sim:social-1',
        placeId: 'bodega-la-esquina',
        nowMs: fakeNow,
      });
      await socialClient.query('COMMIT');

      await socialClient.query('BEGIN');
      const second = await recordSocialConversation(socialClient, {
        worldId: SOCIAL_WORLD,
        fromNpcId: 'social-a',
        toNpcId: 'social-b',
        cycleKey: 'sim:social-2',
        placeId: 'bodega-la-esquina',
        nowMs: fakeNow + 1_000,
      });
      await socialClient.query('COMMIT');
      assert.equal(second.meetings, 2, 'un ciclo nuevo sí cuenta otro encuentro');
    } finally {
      socialClient.release();
    }
    const social = new NpcSocialStore({ pool });
    const bonds = await social.listBonds(SOCIAL_WORLD, 'social-a');
    assert.equal(bonds.length, 2, 'se guardan las dos direcciones del vínculo');
    const outgoingBond = bonds.find((bond) => bond.direction === 'outgoing');
    assert.equal(outgoingBond?.partnerId, 'social-b');
    assert.equal(outgoingBond?.meetings, 2);
    const encounters = await social.recentEncounters(SOCIAL_WORLD);
    assert.equal(encounters.length, 2, 'la auditoría deduplica el ciclo repetido');

    // Narrativa durable e idempotente.
    const narrative = new NarrativeStore({ pool });
    const beat = await narrative.advanceIfDue(WORLD, 'narrative:0', fakeNow, ['noche', 'rain']);
    assert.ok(beat !== null, 'el mundo produce un latido narrativo sin jugadores');
    assert.ok(beat.summary.length > 10);
    assert.equal(
      await narrative.advanceIfDue(WORLD, 'narrative:0', fakeNow, ['noche', 'rain']),
      null,
      'repetir la ventana no duplica el latido',
    );
    const narrativeState = await narrative.state(WORLD);
    assert.ok(narrativeState.turn >= 1);
    assert.equal(narrativeState.lastStoryletId, beat.storyletId);
    const latest = await narrative.latest(WORLD);
    assert.equal(latest.length, 1);
    const outbox = await client.query(
      `SELECT topic, payload FROM runtime_outbox
        WHERE world_id = $1 AND topic = 'narrative.storylet'`,
      [WORLD],
    );
    assert.equal(outbox.rows.length, 1, 'el latido se publica por el outbox existente');
    assert.equal(outbox.rows[0].payload.storyletId, beat.storyletId);

    const stillNoPlayers = await client.query(
      `SELECT count(*)::int AS total FROM character WHERE world_id = $1`,
      [WORLD],
    );
    assert.equal(stillNoPlayers.rows[0].total, 0, 'todo ocurrió sin jugadores');
    console.log(
      'RESULTADO: MUNDO AUTÓNOMO OK — reloj, 6 NPC, reanudación durable, vínculos y narrativa sin jugadores',
    );
  } finally {
    client.release();
  }
} finally {
  await pool.end();
  await server.stop();
}
