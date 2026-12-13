import {
  DurableWorker,
  PostgresRuntimeStore,
  WORLD_EPOCH_MS,
  createPgPool,
  sqlClientFrom,
} from '@nemesis/runtime';
import { metabolismConnectionString, parseWorkerEnv } from './env.js';
import { createHandlers } from './handlers.js';
import {
  dailyPeriod,
  economyCatchUpLimit,
  verifyDailyMessage,
  createEconomyOutboxPublisher,
  scheduleEconomyCycleJobs,
} from './economy.js';
import { runWorkerLoop } from './loop.js';
import { EconomyStore } from '@nemesis/economy-store';
import { assertWorldEconomyAllowed, EconomyWorldStore } from '@nemesis/economy-world';
import { NotificationDispatcher, NotificationStore } from '@nemesis/notifications';
import { LifeStore, NpcAutonomyStore, NpcEconomyStore } from '@nemesis/game-store';
import { ECONOMY_RULE_SET_V0, resolveEconomyRuleSet } from '@nemesis/economy';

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
  const policy = {
    nodeEnv: env.nodeEnv,
    allowTestOnly: env.economyRuleSetAllowTestOnly,
  };
  economyRuleSet = resolveEconomyRuleSet(ECONOMY_RULE_SET_V0, policy);
  assertWorldEconomyAllowed(policy);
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

// El metabolismo usa su propio pool para no competir por las dos conexiones
// del motor de mundo, la economía y los NPC. Así un lote lento no bloquea el
// resto del trabajador.
const metabolismDeadlineMs = Math.min(5000, shutdownTimeoutMs);
const metabolismPool = createPgPool({
  connectionString: metabolismConnectionString(env.databaseUrl, metabolismDeadlineMs),
  maxConnections: 2,
  connectionTimeoutMs: metabolismDeadlineMs,
  applicationName: 'nemesis-worker-metabolism',
});

for (const [label, workerPool] of [
  ['runtime', pool],
  ['metabolism', metabolismPool],
] as const) {
  workerPool.on('error', () => log.error({ event: 'worker.pool_idle_error', pool: label }));
}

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
const lifeStore = new LifeStore({ pool: metabolismPool, tickMs: env.tickMs });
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
let lastMetabolismMs = 0;
let lastMetabolismSeedMs = 0;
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
  const state = await worker.persistedState();
  if (state === null) throw new Error('No se recuperó el calendario del mundo inicializado');
  // Refuse an ambiguous handoff before any economic effects or claims.
  const inherited = await client.query<{
    key: string;
    payload: unknown;
    origin: string | null;
    cycle: number | null;
    status: string | null;
  }>(
    `
    SELECT o.dedupe_key AS key,o.payload,j.id AS origin,j.payload->'cycle' AS cycle,j.status
    FROM runtime_outbox o LEFT JOIN runtime_jobs j ON j.world_id=o.world_id AND j.handler=o.topic AND o.dedupe_key=j.dedupe_key||':apply'
    WHERE o.world_id=$1 AND o.topic='economy.world.daily' AND o.published_at_ms IS NULL`,
    [env.worldId],
  );
  for (const row of inherited.rows) {
    const period = verifyDailyMessage(state.clock, row.key, row.payload);
    if (
      row.status !== 'done' ||
      row.cycle !== period.cycle ||
      row.origin !== `economy-world-daily-${period.cycle}`
    )
      throw new Error('Conciliar trabajo diario de origen antes del relevo');
  }
  const pending = await client.query<{
    id: string;
    cycle: number;
    tick: string;
    attempts: number;
    key: string;
  }>(
    `SELECT id,payload->'cycle' AS cycle,run_at_tick AS tick,attempts,dedupe_key AS key FROM runtime_jobs WHERE world_id=$1 AND handler='economy.world.daily' AND status<>'done'`,
    [env.worldId],
  );
  for (const row of pending.rows) {
    const period = dailyPeriod(state.clock, row.cycle);
    if (
      row.id !== `economy-world-daily-${period.cycle}` ||
      row.key !== `economy.world.daily:${period.cycle}` ||
      (row.attempts === 0 && Number(row.tick) !== period.tick)
    )
      throw new Error('Conciliar calendario de trabajos diarios antes del relevo');
  }
  await economyStore.bootstrap(env.worldId);
  await economyWorldStore.bootstrap(env.worldId);
  await npcAutonomy.ensureFirstNeighborhood(env.worldId);
  log.info({
    event: 'worker.started',
    worldId: env.worldId,
    owner: env.owner,
    tick: state.clock.tick,
  });

  // Ciclos económicos de esta ventana de ticks (idempotente por dedupe_key).
  await scheduleEconomyCycleJobs(worker, env.worldId, state.clock.tick, state.clock);

  const report = await runWorkerLoop({
    worker,
    publish: createEconomyOutboxPublisher({
      store: economyStore,
      world: economyWorldStore,
      worldEpochMs: state.clock.epochMs,
      tickMs: state.clock.tickMs,
      worldId: env.worldId,
      write: (line) => process.stdout.write(line),
    }),
    signal: controller.signal,
    pollMs: env.pollMs,
    heartbeatEveryMs: env.heartbeatEveryMs,
    maxMessages: env.maxMessages,
    maxCatchUpTicks: economyCatchUpLimit(env.maxCatchUpTicks, state.clock),
    maxJobsPerIteration: env.maxJobsPerIteration,
    onTick: async (tick) => {
      await scheduleEconomyCycleJobs(worker, env.worldId, tick, state.clock);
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
    onMetabolismTick: async () => {
      if (!env.metabolismEnabled) return;
      const nowMs = Date.now();
      if (nowMs - lastMetabolismSeedMs >= env.metabolismSeedIntervalMs) {
        lastMetabolismSeedMs = nowMs;
        try {
          const seeded = await lifeStore.seedMetabolism(env.worldId, nowMs, {
            signal: controller.signal,
            statementTimeoutMs: metabolismDeadlineMs,
          });
          if (seeded > 0) log.info({ event: 'metabolism.life_rows_seeded', seeded });
        } catch {
          // Retry seeding at its own cadence; existing rows must still advance.
          if (!controller.signal.aborted) log.error({ event: 'metabolism.seed_failed' });
        }
        if (controller.signal.aborted) return;
      }
      if (nowMs - lastMetabolismMs >= env.metabolismIntervalMs) {
        lastMetabolismMs = nowMs;
        const metabolism = await lifeStore.processMetabolism(env.worldId, nowMs, {
          signal: controller.signal,
          statementTimeoutMs: metabolismDeadlineMs,
          batchSize: env.metabolismBatch,
          minAgeMs: env.metabolismMinAgeMs,
          rates: {
            energyDecayPerHour: env.metabolismEnergyDecayPerHour,
            satietyDecayPerHour: env.metabolismSatietyDecayPerHour,
          },
        });
        if (metabolism.scanned > 0 || metabolism.errors > 0) {
          log.info({ event: 'metabolism.batch', ...metabolism });
        }
      }
    },
    log,
  });

  log.info({ event: 'worker.stopped', ...report });
  if (forceExit !== null) clearTimeout(forceExit);
  client.release();
  await metabolismPool.end().catch(() => undefined);
  await pool.end();
  process.exit(0);
} catch (error) {
  log.error({ event: 'worker.fatal', error: String(error) });
  if (forceExit !== null) clearTimeout(forceExit);
  client.release();
  await metabolismPool.end().catch(() => undefined);
  await pool.end().catch(() => undefined);
  process.exit(1);
}
