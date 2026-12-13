export interface WorkerEnv {
  nodeEnv: 'development' | 'test' | 'staging' | 'production';
  databaseUrl: string;
  worldId: string;
  owner: string;
  seed: string;
  tickMs: number;
  pollMs: number;
  leaseMs: number;
  maxMessages: number;
  shutdownTimeoutMs: number;
  heartbeatEveryMs: number;
  /** Ticks máximos de recuperación por iteración (bloques acotados). */
  maxCatchUpTicks: number;
  /** Trabajos ejecutados como máximo por iteración. */
  maxJobsPerIteration: number;
  /** Staging: autorización explícita para reglas TEST_ONLY. Producción: false. */
  economyRuleSetAllowTestOnly: boolean;
  /** Despacho de notificaciones (NC-022). */
  notificationsEnabled: boolean;
  notificationBatch: number;
  notificationLeaseMs: number;
  notificationMaxPerMinute: number;
  notificationDoneRetentionDays: number;
  notificationDeadRetentionDays: number;
  notificationArchiveIntervalMs: number;
  /** Simulación autónoma de NPC. */
  npcSimulationEnabled: boolean;
  npcSimulationCycleMs: number;
  npcSimulationBatch: number;
  npcSimulationLeaseMs: number;
  /** Metabolismo por lotes de personajes conectados y desconectados. */
  metabolismEnabled: boolean;
  metabolismBatch: number;
  metabolismIntervalMs: number;
  metabolismMinAgeMs: number;
  metabolismSeedIntervalMs: number;
  /** Energía perdida por hora activa; acotada a 0–20. */
  metabolismEnergyDecayPerHour: number;
  /** Saciedad perdida por hora activa; acotada a 0–20. */
  metabolismSatietyDecayPerHour: number;
}

export interface WorkerEnvIssue {
  field: string;
  message: string;
}

export interface WorkerEnvResult {
  env: WorkerEnv | null;
  issues: WorkerEnvIssue[];
}

const NODE_ENVS = new Set(['development', 'test', 'staging', 'production']);

function integer(
  source: Record<string, string | undefined>,
  field: string,
  fallback: number,
  min: number,
  max: number,
  issues: WorkerEnvIssue[],
): number {
  const raw = source[field];
  if (raw === undefined || raw === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max || String(value) !== raw.trim()) {
    issues.push({
      field,
      message: `se esperaba un entero entre ${min} y ${max}, recibido: ${raw}`,
    });
    return fallback;
  }
  return value;
}

/**
 * Valida la configuración del worker. Sin base de datos o sin mundo no hay
 * simulación posible, así que el proceso no arranca «en vacío».
 */
export function parseWorkerEnv(source: Record<string, string | undefined>): WorkerEnvResult {
  const issues: WorkerEnvIssue[] = [];

  const nodeEnv = source['NODE_ENV'] ?? 'development';
  if (!NODE_ENVS.has(nodeEnv)) {
    issues.push({ field: 'NODE_ENV', message: `valor no reconocido: ${nodeEnv}` });
  }

  const rawAllowTestOnly = source['ECONOMY_RULE_SET_ALLOW_TEST_ONLY']?.trim().toLowerCase();
  const defaultAllowTestOnly = nodeEnv === 'development' || nodeEnv === 'test';
  let economyRuleSetAllowTestOnly = defaultAllowTestOnly;
  if (rawAllowTestOnly !== undefined && rawAllowTestOnly !== '') {
    if (rawAllowTestOnly !== 'true' && rawAllowTestOnly !== 'false') {
      issues.push({
        field: 'ECONOMY_RULE_SET_ALLOW_TEST_ONLY',
        message: `se esperaba true o false, recibido: ${rawAllowTestOnly}`,
      });
    } else {
      economyRuleSetAllowTestOnly = rawAllowTestOnly === 'true';
    }
  }
  if (nodeEnv === 'production' && economyRuleSetAllowTestOnly) {
    issues.push({
      field: 'ECONOMY_RULE_SET_ALLOW_TEST_ONLY',
      message: 'prohibido en producción: solo se aceptan reglas APPROVED',
    });
  }

  const databaseUrl = (source['DATABASE_URL'] ?? '').trim();
  if (databaseUrl === '') {
    issues.push({ field: 'DATABASE_URL', message: 'requerida y sin valor' });
  } else if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    issues.push({ field: 'DATABASE_URL', message: 'se esperaba postgres://' });
  }

  const worldId = (source['WORLD_ID'] ?? 'nemesis-cuba').trim();
  if (worldId === '') {
    issues.push({ field: 'WORLD_ID', message: 'no puede estar vacío' });
  }

  const owner = (source['WORKER_OWNER'] ?? `worker-${process.pid}`).trim();
  if (owner === '') {
    issues.push({ field: 'WORKER_OWNER', message: 'no puede estar vacío' });
  }

  const rawNotifications = source['NOTIFICATIONS_ENABLED']?.trim().toLowerCase();
  let notificationsEnabled = true;
  if (rawNotifications !== undefined && rawNotifications !== '') {
    if (rawNotifications !== 'true' && rawNotifications !== 'false') {
      issues.push({
        field: 'NOTIFICATIONS_ENABLED',
        message: `se esperaba true o false, recibido: ${rawNotifications}`,
      });
    } else {
      notificationsEnabled = rawNotifications === 'true';
    }
  }

  const rawNpcSimulation = source['NPC_SIMULATION_ENABLED']?.trim().toLowerCase();
  let npcSimulationEnabled = true;
  if (rawNpcSimulation !== undefined && rawNpcSimulation !== '') {
    if (rawNpcSimulation !== 'true' && rawNpcSimulation !== 'false') {
      issues.push({
        field: 'NPC_SIMULATION_ENABLED',
        message: `se esperaba true o false, recibido: ${rawNpcSimulation}`,
      });
    } else {
      npcSimulationEnabled = rawNpcSimulation === 'true';
    }
  }

  const rawMetabolism = source['METABOLISM_ENABLED']?.trim().toLowerCase();
  let metabolismEnabled = true;
  if (rawMetabolism !== undefined && rawMetabolism !== '') {
    if (rawMetabolism !== 'true' && rawMetabolism !== 'false') {
      issues.push({
        field: 'METABOLISM_ENABLED',
        message: `se esperaba true o false, recibido: ${rawMetabolism}`,
      });
    } else {
      metabolismEnabled = rawMetabolism === 'true';
    }
  }

  const seed = (source['WORLD_SEED'] ?? 'nemesis-cuba-dev').trim();
  if (seed === '') {
    issues.push({ field: 'WORLD_SEED', message: 'no puede estar vacío' });
  }

  const env: WorkerEnv = {
    nodeEnv: nodeEnv as WorkerEnv['nodeEnv'],
    databaseUrl,
    worldId,
    owner,
    seed,
    tickMs: integer(source, 'TICK_MS', 60_000, 1, 86_400_000, issues),
    pollMs: integer(source, 'WORKER_POLL_MS', 1_000, 10, 60_000, issues),
    leaseMs: integer(source, 'WORKER_LEASE_MS', 30_000, 1_000, 3_600_000, issues),
    maxMessages: integer(source, 'WORKER_MAX_MESSAGES', 20, 1, 1_000, issues),
    shutdownTimeoutMs: integer(source, 'SHUTDOWN_TIMEOUT_MS', 10_000, 100, 120_000, issues),
    heartbeatEveryMs: integer(source, 'WORKER_HEARTBEAT_MS', 30_000, 1_000, 3_600_000, issues),
    maxCatchUpTicks: integer(source, 'WORKER_MAX_CATCHUP_TICKS', 1_440, 1, 1_000_000, issues),
    maxJobsPerIteration: integer(source, 'WORKER_MAX_JOBS_PER_ITERATION', 20, 1, 1_000, issues),
    economyRuleSetAllowTestOnly,
    notificationsEnabled,
    notificationBatch: integer(source, 'NOTIFICATION_DISPATCH_BATCH', 20, 1, 200, issues),
    notificationLeaseMs: integer(source, 'NOTIFICATION_LEASE_MS', 30_000, 1_000, 600_000, issues),
    notificationMaxPerMinute: integer(source, 'NOTIFICATION_MAX_PER_MINUTE', 30, 1, 1_000, issues),
    notificationDoneRetentionDays: integer(
      source,
      'NOTIFICATION_DONE_RETENTION_DAYS',
      7,
      1,
      365,
      issues,
    ),
    notificationDeadRetentionDays: integer(
      source,
      'NOTIFICATION_DEAD_RETENTION_DAYS',
      90,
      7,
      3_650,
      issues,
    ),
    notificationArchiveIntervalMs: integer(
      source,
      'NOTIFICATION_ARCHIVE_INTERVAL_MS',
      21_600_000,
      60_000,
      86_400_000,
      issues,
    ),
    npcSimulationEnabled,
    npcSimulationCycleMs: integer(
      source,
      'NPC_SIMULATION_CYCLE_MS',
      60_000,
      1_000,
      86_400_000,
      issues,
    ),
    npcSimulationBatch: integer(source, 'NPC_SIMULATION_BATCH', 20, 1, 500, issues),
    npcSimulationLeaseMs: integer(
      source,
      'NPC_SIMULATION_LEASE_MS',
      30_000,
      1_000,
      600_000,
      issues,
    ),
    metabolismEnabled,
    metabolismBatch: integer(source, 'METABOLISM_BATCH', 100, 1, 1_000, issues),
    metabolismIntervalMs: integer(
      source,
      'METABOLISM_INTERVAL_MS',
      10_000,
      1_000,
      86_400_000,
      issues,
    ),
    metabolismMinAgeMs: integer(source, 'METABOLISM_MIN_AGE_MS', 60_000, 0, 86_400_000, issues),
    metabolismEnergyDecayPerHour: integer(
      source,
      'METABOLISM_ENERGY_DECAY_PER_HOUR',
      3,
      0,
      20,
      issues,
    ),
    metabolismSatietyDecayPerHour: integer(
      source,
      source['METABOLISM_SATIETY_DECAY_PER_HOUR'] === undefined &&
        source['METABOLISM_HUNGER_GAIN_PER_HOUR'] !== undefined
        ? 'METABOLISM_HUNGER_GAIN_PER_HOUR'
        : 'METABOLISM_SATIETY_DECAY_PER_HOUR',
      4,
      0,
      20,
      issues,
    ),
    metabolismSeedIntervalMs: integer(
      source,
      'METABOLISM_SEED_INTERVAL_MS',
      300_000,
      60_000,
      86_400_000,
      issues,
    ),
  };

  return { env: issues.length === 0 ? env : null, issues };
}

/** Bound seeding as well as the batch: pg gives URL parameters priority over pool settings. */
export function metabolismConnectionString(raw: string, deadlineMs: number): string {
  const socket = /^(postgres(?:ql)?:\/\/[^/?#]*@)\//i;
  let url: URL;
  try {
    url = new URL(raw.replace(socket, '$1localhost/'));
  } catch {
    throw new Error('DATABASE_URL inválida');
  }
  // Let PostgreSQL supply role/database defaults. Transaction-local limits also cover zero.
  for (const key of ['query_timeout', 'statement_timeout']) {
    const configured = url.searchParams.getAll(key).at(-1) ?? null;
    if (key === 'statement_timeout' && (configured === null || !/^\d+$/.test(configured))) continue;
    const limit = Number(configured);
    url.searchParams.set(
      key,
      String(Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, deadlineMs) : deadlineMs),
    );
  }
  return socket.test(raw) ? url.href.replace('@localhost/', '@/') : url.href;
}
