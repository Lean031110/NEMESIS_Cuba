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
import { EconomyStore } from '../../packages/economy-store/dist/index.js';
import { ECONOMY_RULE_SET_V0, resolveEconomyRuleSet } from '../../packages/economy/dist/index.js';
import {
  NarrativeStore,
  NpcAutonomyStore,
  NpcMarketIntelligenceStore,
  NpcSocialStore,
  StateIntelligenceStore,
  WorldSafetyStore,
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
    const economy = new EconomyStore({
      pool,
      ruleSet: resolveEconomyRuleSet(ECONOMY_RULE_SET_V0, {
        nodeEnv: 'test',
        allowTestOnly: true,
      }),
      nodeEnv: 'test',
      allowTestOnly: true,
    });
    await economy.bootstrap(WORLD);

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

    // Presupuesto adaptativo: con una población mayor que el cupo, unos NPC
    // reciben el ciclo completo, otros por lotes y el resto solo decadencia.
    fakeNow += TICK_MS;
    const budgetStore = new NpcAutonomyStore({
      pool,
      owner: 'world-lab-budget',
      leaseMs: 30_000,
      batchSize: 20,
      cycleMs: TICK_MS,
      tickMs: TICK_MS,
      now: () => fakeNow,
      budget: {
        maxDetailed: 2,
        maxBatch: 1,
        batchCadenceCycles: 2,
        aggregateCadenceCycles: 2,
      },
    });
    const firstBudgetRun = await budgetStore.scheduleDue(WORLD, fakeNow);
    assert.equal(firstBudgetRun, 2, 'solo los detallados entran en el primer ciclo');
    const levels = await client.query(
      `SELECT simulation_level, count(*)::int AS total
         FROM npc_agent WHERE world_id = $1
        GROUP BY simulation_level ORDER BY simulation_level`,
      [WORLD],
    );
    assert.deepEqual(
      Object.fromEntries(levels.rows.map((row) => [row.simulation_level, row.total])),
      { aggregate: 3, batch: 1, detailed: 2 },
      'el presupuesto reparte detallados, lotes y agregados',
    );
    const firstBudgetReport = await budgetStore.processDue(WORLD, fakeNow);
    assert.ok(firstBudgetReport.completed >= 2, 'los detallados se ejecutan');

    const aggregateBefore = await client.query(
      `SELECT npc_id, needs_updated_at_ms
         FROM npc_agent
        WHERE world_id = $1 AND simulation_level = 'aggregate'
        ORDER BY npc_id LIMIT 1`,
      [WORLD],
    );
    fakeNow += 2 * TICK_MS;
    const secondBudgetRun = await budgetStore.scheduleDue(WORLD, fakeNow);
    assert.equal(secondBudgetRun, 3, 'lotes y agregados vencen por cadencia, no por presión');
    const aggregateAfter = await client.query(
      `SELECT needs_updated_at_ms FROM npc_agent
        WHERE world_id = $1 AND npc_id = $2`,
      [WORLD, aggregateBefore.rows[0].npc_id],
    );
    assert.ok(
      Number(aggregateAfter.rows[0].needs_updated_at_ms) >
        Number(aggregateBefore.rows[0].needs_updated_at_ms),
      'el agregado avanza sus necesidades con el tiempo transcurrido',
    );
    const secondBudgetReport = await budgetStore.processDue(WORLD, fakeNow);
    assert.ok(secondBudgetReport.completed >= 3, 'lotes y detallados se ejecutan al vencer');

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

    // Mercado NPC: cotización determinista, auditada y sin tocar el ledger.
    const market = new NpcMarketIntelligenceStore({ pool });
    const journalsBefore = await client.query(
      `SELECT count(*)::int AS total FROM economy_journal WHERE world_id = $1`,
      [WORLD],
    );
    const quotes = await market.reprice(WORLD, fakeNow);
    assert.ok(quotes.length >= 1, 'se cotizan los productos con provisiones NPC');
    const quote = quotes[0];
    assert.ok(quote.priceMinor >= 500 && quote.priceMinor <= 20_000);
    const latestQuotes = await market.latest(WORLD, 20);
    assert.equal(latestQuotes.length, quotes.length, 'cada cotización queda auditada');
    assert.equal(latestQuotes[0].policyVersion, 'npc-price-v1');
    const applied = await client.query(
      `SELECT DISTINCT unit_price_minor::int AS price FROM npc_provision
        WHERE world_id = $1 AND product_id = $2`,
      [WORLD, quote.productId],
    );
    assert.deepEqual(
      applied.rows.map((row) => row.price),
      [quote.priceMinor],
      'el precio aplicado coincide con la cotización',
    );
    const repeat = await market.reprice(WORLD, fakeNow + 1);
    assert.deepEqual(
      repeat.map((item) => [item.productId, item.priceMinor]),
      quotes.map((item) => [item.productId, item.priceMinor]),
      'la misma observación produce la misma cotización',
    );
    const journalsAfter = await client.query(
      `SELECT count(*)::int AS total FROM economy_journal WHERE world_id = $1`,
      [WORLD],
    );
    assert.equal(
      journalsAfter.rows[0].total,
      journalsBefore.rows[0].total,
      'cotizar no crea asientos ni dinero',
    );

    // Estado virtual: cartera determinista, cola reglada y legitimidad medida.
    const stateStore = new StateIntelligenceStore({ pool });
    const policy = await stateStore.runPolicyCycle(WORLD, 'state:test:1', fakeNow);
    assert.ok(policy.plan.budgetMinor > 0, 'la Tesorería financia una cartera');
    assert.ok(policy.plan.funded.length >= 1, 'la cartera financia al menos una política');
    const samePolicy = await stateStore.runPolicyCycle(WORLD, 'state:test:1', fakeNow + 1);
    assert.deepEqual(samePolicy.plan, policy.plan, 'repetir la ventana no cambia la cartera');

    const submitted = await stateStore.submitRequest(
      {
        worldId: WORLD,
        citizenId: 'vecino-1',
        serviceId: 'consulta-medica',
        submittedAtMs: fakeNow - 10 * TICK_MS,
        residencyDays: 30,
        urgency: 0.8,
        vulnerability: 0.5,
        documents: ['carnet-identidad'],
      },
      fakeNow,
    );
    assert.equal(submitted.assessment.decision, 'approved');
    const pending = await stateStore.submitRequest(
      {
        worldId: WORLD,
        citizenId: 'vecino-2',
        serviceId: 'licencia-trabajo',
        submittedAtMs: fakeNow - 2 * TICK_MS,
        residencyDays: 3,
        urgency: 0.4,
        vulnerability: 0.2,
        documents: ['carnet-identidad'],
      },
      fakeNow,
    );
    assert.equal(pending.assessment.decision, 'pending');
    const queue = await stateStore.processQueue(WORLD, fakeNow);
    assert.equal(queue.served.length, 1, 'la cola atiende una solicitud por ciclo');
    const requests = await stateStore.listRequests(WORLD, 10);
    assert.equal(
      requests.find((item) => item.requestId === submitted.request.requestId)?.status,
      'served',
    );
    assert.equal(
      requests.find((item) => item.requestId === pending.request.requestId)?.status,
      'pending',
    );
    const legitimacy = await stateStore.measureLegitimacy(WORLD, fakeNow);
    assert.ok(legitimacy.score >= 0 && legitimacy.score <= 100);
    assert.ok(['solida', 'estable', 'fragil', 'en_riesgo'].includes(legitimacy.band));
    const latestLegitimacy = await stateStore.latestLegitimacy(WORLD);
    assert.equal(latestLegitimacy?.snapshotId, legitimacy.snapshotId);
    const latestPolicy = await stateStore.latestPolicy(WORLD);
    assert.equal(latestPolicy?.cycleKey, 'state:test:1');

    // Seguridad operativa: el mundo sano no alerta; un worker detenido sí.
    await worker.advanceWorldToNow(fakeNow, { maxCatchUpTicks: 20 });
    const safety = new WorldSafetyStore({
      pool,
      autonomy: budgetStore,
      narrative,
    });
    const persisted = await worker.persistedState();
    await safety.recordHeartbeat(WORLD, persisted?.clock.tick ?? 0, fakeNow);
    const healthy = await safety.evaluate(WORLD, fakeNow);
    assert.equal(healthy.status, 'ok', 'un mundo sano no genera alertas');
    assert.equal(healthy.alerts.length, 0);
    const stalled = await safety.evaluate(WORLD, fakeNow + 10 * TICK_MS);
    assert.equal(stalled.status, 'critical', 'un worker detenido es crítico');
    assert.ok(
      stalled.alerts.some((alert) => alert.code === 'world.worker.stalled'),
      'la alerta explica que el reloj dejó de avanzar',
    );

    const stillNoPlayers = await client.query(
      `SELECT count(*)::int AS total FROM character WHERE world_id = $1`,
      [WORLD],
    );
    assert.equal(stillNoPlayers.rows[0].total, 0, 'todo ocurrió sin jugadores');
    console.log(
      'RESULTADO: MUNDO AUTÓNOMO OK — reloj, 6 NPC, presupuesto adaptativo, reanudación durable, vínculos, narrativa, mercado, Estado y seguridad sin jugadores',
    );
  } finally {
    client.release();
  }
} finally {
  await pool.end();
  await server.stop();
}
