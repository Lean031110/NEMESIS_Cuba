import {
  DurableWorker,
  PostgresRuntimeStore,
  WORLD_EPOCH_MS,
  createPgPool,
  sqlClientFrom,
} from '@nemesis/runtime';
import { parseWorkerEnv } from './env.js';
import { createHandlers } from './handlers.js';
import { createEconomyOutboxPublisher, scheduleEconomyCycleJobs } from './economy.js';
import { runWorkerLoop } from './loop.js';
import { EconomyStore } from '@nemesis/economy-store';
import { EconomyWorldStore } from '@nemesis/economy-world';
import { NotificationDispatcher, NotificationStore } from '@nemesis/notifications';
import {
  NarrativeStore,
  NpcAutonomyStore,
  NpcEconomyStore,
  NpcMarketIntelligenceStore,
  StateIntelligenceStore,
  WorldSafetyStore,
} from '@nemesis/game-store';
import { ECONOMY_RULE_SET_V0, resolveEconomyRuleSet } from '@nemesis/economy';
import { narrativeBeatKey, narrativeTags } from './narrative.js';

const { env, issues } = parseWorkerEnv(process.env);
if (!env) {
  for (const issue of issues) {
    console.error(`Variable de entorno inválida — ${issue.field}: ${issue.message}`);
  }
  process.exit(1);
}

const shutdownTimeoutMs = env.shutdownTimeoutMs;

let economyRuleSet;
try {
  economyRuleSet = resolveEconomyRuleSet(ECONOMY_RULE_SET_V0, {
    nodeEnv: env.nodeEnv,
    allowTestOnly: env.economyRuleSetAllowTestOnly,
  });
} catch (error) {
  console.error(`Política económica inválida: ${String(error)}`);
  process.exit(1);
}

const log = {
  info: (fields: Record<string, unknown>) => console.log(JSON.stringify(fields)),
  warn: (fields: Record<string, unknown>) => console.warn(JSON.stringify(fields)),
  error: (fields: Record<string, unknown>) => console.error(JSON.stringify(fields)),
};

const pool = createPgPool({
  connectionString: env.databaseUrl,
  maxConnections: 2,
  applicationName: 'nemesis-worker',
});

// El worker necesita una conexión dedicada: sus operaciones abren transacción
// y el handler se ejecuta dentro de ella.
const notificationStore = new NotificationStore({ pool });
const notificationDispatcher = new NotificationDispatcher({
  pool,
  owner: env.owner,
  leaseMs: env.notificationLeaseMs,
  batchSize: env.notificationBatch,
  maxNotificationsPerMinute: env.notificationMaxPerMinute,
  logger: log,
});
const narrative = new NarrativeStore({ pool });
const npcEconomy = new NpcEconomyStore({ pool });
const npcAutonomy = new NpcAutonomyStore({
  pool,
  owner: env.owner,
  leaseMs: env.npcSimulationLeaseMs,
  batchSize: env.npcSimulationBatch,
  cycleMs: env.npcSimulationCycleMs,
  tickMs: env.tickMs,
  economy: npcEconomy,
});
const npcMarket = new NpcMarketIntelligenceStore({ pool });
const stateIntelligence = new StateIntelligenceStore({ pool });
const worldSafety = new WorldSafetyStore({
  pool,
  autonomy: npcAutonomy,
  narrative,
});
const economyStore = new EconomyStore({
  pool,
  ruleSet: economyRuleSet,
  nodeEnv: env.nodeEnv,
  allowTestOnly: env.economyRuleSetAllowTestOnly,
});
const economyWorldStore = new EconomyWorldStore({ pool, ledger: economyStore });
const client = await pool.connect();
const store = new PostgresRuntimeStore(sqlClientFrom(client));
const worker = new DurableWorker({
  store,
  worldId: env.worldId,
  owner: env.owner,
  handlers: createHandlers(),
  leaseMs: env.leaseMs,
});

const controller = new AbortController();
let finishing = false;
let lastNotificationPurgeMs = 0;
let lastNotificationArchiveMs = 0;
let lastNarrativeTick = -1;
let forceExit: NodeJS.Timeout | null = null;

async function stop(signal: string): Promise<void> {
  if (finishing) {
    return;
  }
  finishing = true;
  log.info({ event: 'worker.shutdown', signal });
  // El límite de apagado solo se arma al recibir la señal; si se armara al
  // arrancar, el worker se mataría a sí mismo durante operación normal.
  forceExit = setTimeout(() => {
    log.error({ event: 'worker.shutdown_timeout' });
    process.exit(1);
  }, shutdownTimeoutMs + 5_000);
  forceExit.unref();
  controller.abort();
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    void stop(signal);
  });
}

try {
  await worker.ensureWorld(env.seed, WORLD_EPOCH_MS, env.tickMs);
  await economyStore.bootstrap(env.worldId);
  await economyWorldStore.bootstrap(env.worldId);
  await npcAutonomy.ensureFirstNeighborhood(env.worldId);
  const state = await worker.persistedState();
  log.info({
    event: 'worker.started',
    worldId: env.worldId,
    owner: env.owner,
    tick: state?.clock.tick ?? 0,
  });

  // Ciclos económicos de esta ventana de ticks (idempotente por dedupe_key).
  const state0 = await worker.persistedState();
  if (state0 !== null) {
    await scheduleEconomyCycleJobs(worker, env.worldId, state0.clock.tick);
  }

  const report = await runWorkerLoop({
    worker,
    publish: createEconomyOutboxPublisher({
      store: economyStore,
      world: economyWorldStore,
      worldId: env.worldId,
      write: (line) => process.stdout.write(line),
    }),
    signal: controller.signal,
    pollMs: env.pollMs,
    heartbeatEveryMs: env.heartbeatEveryMs,
    maxMessages: env.maxMessages,
    maxCatchUpTicks: env.maxCatchUpTicks,
    maxJobsPerIteration: env.maxJobsPerIteration,
    onTick: async (tick) => {
      await scheduleEconomyCycleJobs(worker, env.worldId, tick);
      try {
        await worldSafety.recordHeartbeat(env.worldId, tick, Date.now());
      } catch (error) {
        log.error({ event: 'world.heartbeat_failed', error: String(error) });
      }
      if (tick % env.marketRepriceEveryTicks === 0) {
        try {
          const quotes = await npcMarket.reprice(env.worldId, Date.now());
          if (quotes.length > 0) {
            log.info({
              event: 'npc.market.repriced',
              products: quotes.length,
              changed: quotes.filter((quote) => quote.deltaBp !== 0).length,
            });
          }
        } catch (error) {
          log.error({ event: 'npc.market.failed', error: String(error) });
        }
      }
      if (env.npcSimulationEnabled) {
        try {
          await npcAutonomy.scheduleDue(env.worldId, Date.now());
          const report = await npcAutonomy.processDue(env.worldId, Date.now());
          if (report.claimed > 0 || report.recovered > 0) {
            log.info({ event: 'npc.simulation', ...report });
          }
        } catch (error) {
          log.error({ event: 'npc.simulation_failed', error: String(error) });
        }
      }
      if (env.narrativeEnabled && tick !== lastNarrativeTick) {
        try {
          const nowMs = Date.now();
          const beat = await narrative.advanceIfDue(
            env.worldId,
            narrativeBeatKey(tick, env.narrativeCycleTicks),
            nowMs,
            narrativeTags(env.worldId, nowMs),
          );
          if (beat !== null) {
            log.info({
              event: 'narrative.beat',
              storyletId: beat.storyletId,
              turn: beat.turn,
              placeId: beat.placeId,
              tension: beat.tensionAfter,
            });
          }
          lastNarrativeTick = tick;
        } catch (error) {
          log.error({ event: 'narrative.failed', error: String(error) });
        }
      }
      if (tick % env.stateIntelligenceEveryTicks === 0) {
        try {
          const nowMs = Date.now();
          const policy = await stateIntelligence.runPolicyCycle(
            env.worldId,
            `state:${tick}`,
            nowMs,
          );
          const queue = await stateIntelligence.processQueue(env.worldId, nowMs);
          const legitimacy = await stateIntelligence.measureLegitimacy(env.worldId, nowMs);
          log.info({
            event: 'state.cycle',
            cycleKey: policy.cycleKey,
            funded: policy.plan.funded.length,
            served: queue.served.length,
            waiting: queue.waiting.length,
            legitimacy: legitimacy.score,
            band: legitimacy.band,
          });
        } catch (error) {
          log.error({ event: 'state.failed', error: String(error) });
        }
      }
      if (env.safetyEnabled && tick % env.safetyEveryTicks === 0) {
        try {
          const safety = await worldSafety.evaluate(env.worldId, Date.now());
          if (safety.status !== 'ok') {
            log.warn({
              event: 'world.safety',
              status: safety.status,
              alerts: safety.alerts,
            });
          }
        } catch (error) {
          log.error({ event: 'world.safety_failed', error: String(error) });
        }
      }
      if (env.notificationsEnabled) {
        try {
          const report = await notificationDispatcher.dispatchOnce();
          if (report.claimed > 0) {
            log.info({ event: 'notification.dispatch', ...report });
          }
          const nowMs = Date.now();
          if (nowMs - lastNotificationPurgeMs >= 60_000) {
            lastNotificationPurgeMs = nowMs;
            const purged = await notificationStore.purgeExpired();
            if (purged > 0) log.info({ event: 'notification.purged', purged });
          }
          if (nowMs - lastNotificationArchiveMs >= env.notificationArchiveIntervalMs) {
            lastNotificationArchiveMs = nowMs;
            const archived = await notificationStore.archiveProcessed(env.worldId, {
              doneRetentionDays: env.notificationDoneRetentionDays,
              deadRetentionDays: env.notificationDeadRetentionDays,
            });
            if (archived.archivedDone > 0 || archived.archivedDead > 0) {
              log.info({ event: 'notification.events_archived', ...archived });
            }
          }
        } catch (error) {
          log.error({ event: 'notification.dispatch_failed', error: String(error) });
        }
      }
    },
    log,
  });

  log.info({ event: 'worker.stopped', ...report });
  if (forceExit !== null) clearTimeout(forceExit);
  client.release();
  await pool.end();
  process.exit(0);
} catch (error) {
  log.error({ event: 'worker.fatal', error: String(error) });
  if (forceExit !== null) clearTimeout(forceExit);
  client.release();
  await pool.end().catch(() => undefined);
  process.exit(1);
}
