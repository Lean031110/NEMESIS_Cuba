import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  FIRST_NEIGHBORHOOD,
  findPath,
  type MovementZone,
  type NeighborhoodPlace,
} from '@nemesis/domain';
import {
  FIRST_NEIGHBORHOOD_NPCS,
  activityKindFor,
  applyAction,
  buildNpcPerception,
  decayNeeds,
  decide,
  evaluateRoutine,
  remember,
  type NpcAction,
  type NpcRoutine,
  type NpcState,
  type RoutineSelection,
} from '@nemesis/npc';
import { eventIdFor, type JsonValue } from '@nemesis/runtime';
import {
  SIMULATION_BUDGET_V1,
  planSimulation,
  type SimulationBudgetPolicy,
  type SimulationCandidate,
} from '@nemesis/simulation-budget';
import { seedFirstNeighborhoodHouseholds } from './npc-household.js';
import { recordSocialConversation } from './npc-social.js';
import { tickAt, worldTimeAt, type ClockRow } from './clock.js';
import type { NpcEconomyStore } from './npc-economy.js';

export interface NpcAutonomyOptions {
  readonly pool: Pool;
  readonly owner: string;
  readonly leaseMs: number;
  readonly batchSize: number;
  readonly cycleMs: number;
  readonly tickMs?: number;
  readonly now?: () => number;
  /** Presupuesto de simulación; por defecto usa la política versionada v1. */
  readonly budget?: Partial<SimulationBudgetPolicy>;
  /** Cartera y salario NPC. Si falta, la simulación funciona sin economía. */
  readonly economy?: NpcEconomyStore;
  /** Punto de extensión para instrumentar o pausar antes de ejecutar un run. */
  readonly hooks?: {
    readonly beforeExecute?: (run: {
      readonly runId: string;
      readonly npcId: string;
    }) => void | Promise<void>;
  };
}

export interface NpcSimulationRunView {
  readonly runId: string;
  readonly npcId: string;
  readonly cycleKey: string;
  readonly status: string;
  readonly attempts: number;
  readonly scheduledForMs: number;
  readonly routineId: string | null;
  readonly routineVersion: number | null;
  readonly activity: string | null;
  readonly action: unknown;
  readonly result: unknown;
  readonly error: string | null;
  readonly correlationId: string | null;
  readonly finishedAt: string | null;
}

export interface NpcQueueStats {
  readonly pending: number;
  readonly processing: number;
  readonly done: number;
  readonly failed: number;
  readonly dead: number;
  readonly oldestPendingMs: number | null;
  readonly lastRunAt: string | null;
}

export interface NpcSimulationReport {
  readonly scheduled: number;
  readonly claimed: number;
  readonly completed: number;
  readonly failed: number;
  readonly dead: number;
  readonly recovered: number;
  /** Trabajos perdidos porque otro worker ya los reclamó (lease cercado). */
  readonly fenced: number;
}

export interface NpcWorldOverview {
  readonly worldId: string;
  readonly agents: {
    readonly total: number;
    readonly active: number;
    readonly visible: number;
    readonly detailed: number;
    readonly batch: number;
    readonly aggregate: number;
  };
  readonly employed: number;
  readonly households: number;
  readonly workShifts: number;
  readonly queue: NpcQueueStats;
  readonly recentActivities: readonly {
    readonly npcId: string;
    readonly cycleKey: string;
    readonly activity: string | null;
    readonly occurredAt: string;
  }[];
}

export interface InstitutionMemberView {
  readonly npcId: string;
  readonly displayName: string;
  readonly role: string;
  readonly active: boolean;
}

export interface InstitutionView {
  readonly worldId: string;
  readonly institutionId: string;
  readonly placeId: string;
  readonly name: string;
  readonly kind: string;
  readonly description: string;
  readonly active: boolean;
  readonly memberCount: number;
  readonly members?: readonly InstitutionMemberView[];
}

interface AgentRow {
  npc_id: string;
  display_name: string;
  location_id: string;
  state: NpcState;
  version: string;
  position_x: number;
  position_y: number;
  routine_id: string | null;
  routine_version: number | null;
  last_simulated_tick: string;
  needs_updated_at_ms: string;
}

interface ScheduleAgentRow {
  npc_id: string;
  simulation_level: string;
  last_simulated_tick: string;
  visible: boolean;
  state: NpcState;
  position_x: number;
  position_y: number;
  needs_updated_at_ms: string;
}

interface PlayerPositionRow {
  x_milli: string;
  y_milli: string;
}

interface RunRow {
  run_id: string;
  npc_id: string;
  cycle_key: string;
  status: string;
  attempts: number;
  max_attempts: number;
  correlation_id: string | null;
  lease_token: string | null;
}

interface ClockDbRow {
  epoch_ms: string;
  last_real_ms: string;
  tick_ms: string;
  version: string;
}

const AGENT_COLUMNS = `npc_id, display_name, location_id, state, version,
                       position_x, position_y, routine_id, routine_version,
                       last_simulated_tick, needs_updated_at_ms`;

function placeFor(id: string): NeighborhoodPlace | null {
  return FIRST_NEIGHBORHOOD.places.find((place) => place.id === id) ?? null;
}

const PROVISION_PRICES: Readonly<Record<string, number>> = Object.freeze({
  pan: 1_200,
  arroz: 1_800,
  frijol: 1_600,
  frijoles: 1_600,
  leche: 2_200,
  cafe: 900,
  café: 900,
});

const INSTITUTION_ROLES: Readonly<Record<string, string>> = Object.freeze({
  'npc-marta-bodega': 'dependienta',
  'npc-ernesto-escuela': 'maestro',
  'npc-yolanda-consultorio': 'medica',
  'npc-nena-parque': 'vecina',
  'npc-pablo-musico': 'musico',
  'npc-lucia-estudiante': 'estudiante',
});

function havanaDayKey(worldTimeMs: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Havana',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(worldTimeMs));
}

function toClockRow(row: ClockDbRow): ClockRow {
  return {
    worldId: '',
    epochMs: Number(row.epoch_ms),
    lastRealMs: Number(row.last_real_ms),
    tickMs: Number(row.tick_ms),
    version: Number(row.version),
  };
}

function safeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500);
}

/**
 * Cola durable de simulación NPC.
 *
 * Usa PostgreSQL y el mismo proceso worker, sin broker ni microservicio. El
 * lock `FOR UPDATE SKIP LOCKED` y el lease permiten varios workers. La fila
 * única (mundo, NPC, ciclo) es la clave de idempotencia.
 */
function spawnNear(
  place: { readonly x: number; readonly y: number },
  index: number,
  total: number,
): { x: number; y: number } {
  const angle = (index / Math.max(1, total)) * Math.PI * 2;
  for (const radius of [900, 1_600, 2_400]) {
    const candidate = {
      x: Math.round(place.x + Math.cos(angle) * radius),
      y: Math.round(place.y + Math.sin(angle) * radius),
    };
    if (findPath(FIRST_NEIGHBORHOOD, place, candidate) !== null) return candidate;
  }
  return { x: place.x, y: place.y };
}

function needUrgency(state: NpcState): number {
  let weighted = 0;
  let total = 0;
  for (const need of state.needs) {
    const weight = Math.max(0, Math.min(10, need.weight));
    weighted += ((100 - Math.max(0, Math.min(100, need.value))) / 100) * weight;
    total += weight;
  }
  return total === 0 ? 0 : Math.round((weighted / total) * 1_000) / 1_000;
}

export class NpcAutonomyStore {
  readonly #pool: Pool;
  readonly #owner: string;
  readonly #leaseMs: number;
  readonly #batchSize: number;
  readonly #cycleMs: number;
  readonly #tickMs: number;
  readonly #now: () => number;
  readonly #budgetPolicy: SimulationBudgetPolicy;
  readonly #economy: NpcEconomyStore | undefined;
  readonly #hooks: NpcAutonomyOptions['hooks'];

  constructor(options: NpcAutonomyOptions) {
    if (!Number.isSafeInteger(options.leaseMs) || options.leaseMs < 1_000) {
      throw new Error('leaseMs inválido para NPC');
    }
    if (!Number.isSafeInteger(options.batchSize) || options.batchSize < 1) {
      throw new Error('batchSize inválido para NPC');
    }
    if (!Number.isSafeInteger(options.cycleMs) || options.cycleMs < 1_000) {
      throw new Error('cycleMs inválido para NPC');
    }
    this.#pool = options.pool;
    this.#owner = options.owner;
    this.#leaseMs = options.leaseMs;
    this.#batchSize = options.batchSize;
    this.#cycleMs = options.cycleMs;
    this.#tickMs = options.tickMs ?? 60_000;
    this.#now = options.now ?? (() => Date.now());
    this.#budgetPolicy = { ...SIMULATION_BUDGET_V1, ...options.budget };
    this.#economy = options.economy;
    this.#hooks = options.hooks;
  }

  get cycleMs(): number {
    return this.#cycleMs;
  }

  /** Idempotente: crea perfiles, rutinas y provisiones TEST_ONLY una sola vez. */
  async ensureFirstNeighborhood(worldId: string): Promise<void> {
    const nowMs = this.#now();
    const clock = await this.#clock(worldId, nowMs);
    const worldTimeMs = worldTimeAt(clock, nowMs);
    for (const [index, seed] of FIRST_NEIGHBORHOOD_NPCS.entries()) {
      const initial = placeFor(seed.initialPlaceId) ?? FIRST_NEIGHBORHOOD.places[0];
      if (initial === undefined) throw new Error('el barrio no tiene lugares');
      const spawn = spawnNear(initial, index, FIRST_NEIGHBORHOOD_NPCS.length);
      const state: NpcState = {
        npcId: seed.npcId,
        locationId: initial.id,
        needs: seed.needs,
        mood: 55,
        goals: seed.goals,
        memory: [],
        cooldownUntilMs: {},
      };
      const first = seed.routine.slots[0];
      await this.#pool.query(
        `INSERT INTO npc_agent
           (world_id, npc_id, display_name, location_id, state, policy_version,
            position_x, position_y, activity_kind, activity_label, routine_id,
            routine_version, simulation_level, visible, metadata, needs_updated_at_ms)
         VALUES ($1, $2, $3, $4, $5::jsonb, 'npc-v1', $6, $7, 'idle', $8, $9, $10, $11, $12, $13::jsonb, $14)
         ON CONFLICT (world_id, npc_id) DO NOTHING`,
        [
          worldId,
          seed.npcId,
          seed.displayName,
          initial.id,
          JSON.stringify(state),
          spawn.x,
          spawn.y,
          first?.label ?? 'Sin actividad',
          seed.routine.routineId,
          seed.routine.version,
          seed.simulationLevel,
          seed.visible,
          JSON.stringify({ testOnly: true, neighborhoodId: FIRST_NEIGHBORHOOD.id }),
          worldTimeMs,
        ],
      );
      await this.#pool.query(
        `INSERT INTO npc_routine
           (world_id, npc_id, routine_id, version, definition, active)
         VALUES ($1, $2, $3, $4, $5::jsonb, true)
         ON CONFLICT (world_id, npc_id, routine_id, version) DO NOTHING`,
        [
          worldId,
          seed.npcId,
          seed.routine.routineId,
          seed.routine.version,
          JSON.stringify(seed.routine),
        ],
      );
      for (const provision of seed.provisions) {
        await this.#pool.query(
          `INSERT INTO npc_provision (world_id, npc_id, product_id, units, unit_price_minor)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (world_id, npc_id, product_id) DO NOTHING`,
          [
            worldId,
            seed.npcId,
            provision.productId,
            provision.units,
            PROVISION_PRICES[provision.productId] ?? 1_500,
          ],
        );
      }
    }
    await this.#seedInstitutions(worldId);
    await this.#seedMemberships(worldId);
    await seedFirstNeighborhoodHouseholds(this.#pool, worldId);
    await this.#economy?.ensureWorld(worldId);
  }

  /**
   * Programa un ciclo por NPC activo. La clave única evita duplicados.
   *
   * El presupuesto decide qué NPC recibe el ciclo completo, cuál se procesa
   * cada pocos ciclos y cuál solo actualiza sus necesidades. Los agregados no
   * pierden el tiempo: su decadencia se aplica con el tiempo transcurrido.
   */
  async scheduleDue(worldId: string, nowMs = this.#now()): Promise<number> {
    const clock = await this.#clock(worldId, nowMs);
    const worldTimeMs = worldTimeAt(clock, nowMs);
    const tick = tickAt(worldTimeMs, clock.tickMs);
    const bucket = Math.floor(worldTimeMs / this.#cycleMs);
    const cycleKey = `sim:${bucket}`;
    const agents = await this.#pool.query<ScheduleAgentRow>(
      `SELECT npc_id, simulation_level, last_simulated_tick, visible, state,
              position_x, position_y, needs_updated_at_ms
         FROM npc_agent
        WHERE world_id = $1 AND active
        ORDER BY npc_id`,
      [worldId],
    );
    if (agents.rows.length === 0) return 0;

    const players = await this.#pool.query<PlayerPositionRow>(
      `SELECT state.x_milli, state.y_milli
         FROM world_player_state state
        WHERE state.world_id = $1
          AND EXISTS (
            SELECT 1
              FROM player_presence presence
              JOIN character persona ON persona.character_id = presence.character_id
             WHERE presence.expires_at > now()
               AND presence.disconnected_at IS NULL
               AND persona.character_id::text = state.player_id
          )`,
      [worldId],
    );
    const positions = players.rows.map((row) => ({
      x: Number(row.x_milli) / 1_000,
      y: Number(row.y_milli) / 1_000,
    }));

    const candidates: SimulationCandidate[] = agents.rows.map((agent) => {
      let distance: number | null = null;
      for (const player of positions) {
        const current = Math.hypot(agent.position_x - player.x, agent.position_y - player.y);
        distance = distance === null ? current : Math.min(distance, current);
      }
      return {
        npcId: agent.npc_id,
        visible: agent.visible,
        playerNearby: distance !== null && distance <= this.#budgetPolicy.playerRadiusWorldUnits,
        distanceToPlayer: distance === null ? null : Math.round(distance),
        needUrgency: needUrgency(agent.state),
        lastSimulatedTick: Number(agent.last_simulated_tick),
      };
    });

    const plan = planSimulation({
      tick,
      candidates,
      policy: this.#budgetPolicy,
    });
    const byId = new Map(agents.rows.map((agent) => [agent.npc_id, agent]));

    const levelChanges = plan.plans.filter(
      (item) => byId.get(item.npcId)?.simulation_level !== item.level,
    );
    if (levelChanges.length > 0) {
      await this.#pool.query(
        `UPDATE npc_agent agent
            SET simulation_level = planned.level
           FROM (
             SELECT * FROM unnest($2::text[], $3::text[]) AS value(npc_id, level)
           ) planned
          WHERE agent.world_id = $1 AND agent.npc_id = planned.npc_id AND agent.active`,
        [worldId, levelChanges.map((item) => item.npcId), levelChanges.map((item) => item.level)],
      );
    }

    const aggregateUpdates = plan.aggregate
      .filter((item) => item.due)
      .map((item) => {
        const agent = byId.get(item.npcId);
        if (agent === undefined) return null;
        const elapsedMs = Math.max(0, worldTimeMs - Number(agent.needs_updated_at_ms));
        return JSON.stringify({
          npcId: item.npcId,
          needs: decayNeeds(agent.state.needs, elapsedMs),
        });
      })
      .filter((value): value is string => value !== null);
    if (aggregateUpdates.length > 0) {
      await this.#pool.query(
        `UPDATE npc_agent agent
            SET state = jsonb_set(agent.state, '{needs}', value.item->'needs'),
                needs_updated_at_ms = $2,
                last_simulated_tick = $3,
                simulation_level = 'aggregate'
           FROM jsonb_array_elements($4::jsonb) AS value(item)
          WHERE agent.world_id = $1 AND agent.npc_id = value.item->>'npcId' AND agent.active`,
        [worldId, worldTimeMs, tick, `[${aggregateUpdates.join(',')}]`],
      );
    }

    const runnable = [...plan.detailed, ...plan.batch].filter((item) => item.due);
    let inserted = 0;
    for (const item of runnable) {
      const result = await this.#pool.query(
        `INSERT INTO npc_simulation_run
           (world_id, run_id, npc_id, cycle_key, scheduled_for_ms, status, correlation_id)
         VALUES ($1, $2, $3, $4, $5, 'pending', $6)
         ON CONFLICT (world_id, npc_id, cycle_key) DO NOTHING`,
        [worldId, randomUUID(), item.npcId, cycleKey, bucket * this.#cycleMs, randomUUID()],
      );
      inserted += result.rowCount ?? 0;
    }
    return inserted;
  }

  async processDue(worldId: string, nowMs = this.#now()): Promise<NpcSimulationReport> {
    const clock = await this.#clock(worldId, nowMs);
    const worldTimeMs = worldTimeAt(clock, nowMs);
    if (this.#economy !== undefined) {
      await this.#economy.payDailyWages(worldId, havanaDayKey(worldTimeMs));
    }
    const recovered = await this.#recoverExpired(worldId, nowMs);
    const claimed = await this.#claim(worldId, nowMs);
    let completed = 0;
    let failed = 0;
    let dead = 0;
    let fenced = 0;
    for (const run of claimed) {
      try {
        await this.#execute(worldId, run, nowMs);
        completed += 1;
      } catch (error) {
        const outcome = await this.#markFailure(worldId, run, nowMs, error);
        if (outcome === 'dead') dead += 1;
        else if (outcome === 'fenced') fenced += 1;
        else failed += 1;
      }
    }
    return {
      scheduled: 0,
      claimed: claimed.length,
      completed,
      failed,
      dead,
      recovered,
      fenced,
    };
  }

  async queueStats(worldId: string): Promise<NpcQueueStats> {
    const result = await this.#pool.query<{
      pending: string;
      processing: string;
      done: string;
      failed: string;
      dead: string;
      oldest_pending_ms: string | null;
      last_run_at: Date | null;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'pending') AS pending,
         COUNT(*) FILTER (WHERE status = 'processing') AS processing,
         COUNT(*) FILTER (WHERE status = 'done') AS done,
         COUNT(*) FILTER (WHERE status = 'failed') AS failed,
         COUNT(*) FILTER (WHERE status = 'dead') AS dead,
         MIN(scheduled_for_ms) FILTER (WHERE status IN ('pending', 'failed')) AS oldest_pending_ms,
         MAX(finished_at) AS last_run_at
       FROM npc_simulation_run WHERE world_id = $1`,
      [worldId],
    );
    const row = result.rows[0];
    return {
      pending: Number(row?.pending ?? 0),
      processing: Number(row?.processing ?? 0),
      done: Number(row?.done ?? 0),
      failed: Number(row?.failed ?? 0),
      dead: Number(row?.dead ?? 0),
      oldestPendingMs:
        row?.oldest_pending_ms === null || row?.oldest_pending_ms === undefined
          ? null
          : Number(row.oldest_pending_ms),
      lastRunAt: row?.last_run_at?.toISOString() ?? null,
    };
  }

  async worldOverview(worldId: string): Promise<NpcWorldOverview> {
    const [agents, employed, households, shifts, queue, recent] = await Promise.all([
      this.#pool.query<{
        total: string;
        active: string;
        visible: string;
        detailed: string;
        batch: string;
        aggregate: string;
      }>(
        `SELECT COUNT(*) AS total,
                COUNT(*) FILTER (WHERE active) AS active,
                COUNT(*) FILTER (WHERE active AND visible) AS visible,
                COUNT(*) FILTER (WHERE active AND simulation_level = 'detailed') AS detailed,
                COUNT(*) FILTER (WHERE active AND simulation_level = 'batch') AS batch,
                COUNT(*) FILTER (WHERE active AND simulation_level = 'aggregate') AS aggregate
           FROM npc_agent WHERE world_id = $1`,
        [worldId],
      ),
      this.#pool.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM economy_employment
          WHERE world_id = $1 AND worker_kind = 'npc' AND status = 'active'`,
        [worldId],
      ),
      this.#pool.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM npc_household WHERE world_id = $1`,
        [worldId],
      ),
      this.#pool.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM npc_work_shift WHERE world_id = $1`,
        [worldId],
      ),
      this.queueStats(worldId),
      this.#pool.query<{
        npc_id: string;
        cycle_key: string;
        payload: { outcome?: { activity?: string } } | null;
        occurred_at: Date;
      }>(
        `SELECT npc_id, cycle_key, payload, occurred_at
           FROM npc_activity_event
          WHERE world_id = $1
          ORDER BY occurred_at DESC LIMIT 10`,
        [worldId],
      ),
    ]);
    const row = agents.rows[0];
    return {
      worldId,
      agents: {
        total: Number(row?.total ?? 0),
        active: Number(row?.active ?? 0),
        visible: Number(row?.visible ?? 0),
        detailed: Number(row?.detailed ?? 0),
        batch: Number(row?.batch ?? 0),
        aggregate: Number(row?.aggregate ?? 0),
      },
      employed: Number(employed.rows[0]?.total ?? 0),
      households: Number(households.rows[0]?.total ?? 0),
      workShifts: Number(shifts.rows[0]?.total ?? 0),
      queue,
      recentActivities: recent.rows.map((item) => ({
        npcId: item.npc_id,
        cycleKey: item.cycle_key,
        activity: item.payload?.outcome?.activity ?? null,
        occurredAt: item.occurred_at.toISOString(),
      })),
    };
  }

  async recentRuns(worldId: string, limit = 30): Promise<NpcSimulationRunView[]> {
    const result = await this.#pool.query<{
      run_id: string;
      npc_id: string;
      cycle_key: string;
      status: string;
      attempts: number;
      scheduled_for_ms: string;
      routine_id: string | null;
      routine_version: number | null;
      action: unknown;
      result: unknown;
      error: string | null;
      correlation_id: string | null;
      finished_at: Date | null;
    }>(
      `SELECT run_id, npc_id, cycle_key, status, attempts, scheduled_for_ms,
              routine_id, routine_version, action, result, error,
              correlation_id, finished_at
         FROM npc_simulation_run
        WHERE world_id = $1
        ORDER BY created_at DESC
        LIMIT $2`,
      [worldId, Math.max(1, Math.min(limit, 200))],
    );
    return result.rows.map((row) => ({
      runId: row.run_id,
      npcId: row.npc_id,
      cycleKey: row.cycle_key,
      status: row.status,
      attempts: row.attempts,
      scheduledForMs: Number(row.scheduled_for_ms),
      routineId: row.routine_id,
      routineVersion: row.routine_version,
      activity: (row.result as { activity?: string } | null)?.activity ?? null,
      action: row.action,
      result: row.result,
      error: row.error,
      correlationId: row.correlation_id,
      finishedAt: row.finished_at?.toISOString() ?? null,
    }));
  }

  async listInstitutions(worldId: string): Promise<InstitutionView[]> {
    const result = await this.#pool.query<{
      institution_id: string;
      place_id: string;
      name: string;
      kind: string;
      description: string;
      active: boolean;
      member_count: string;
    }>(
      `SELECT i.institution_id, i.place_id, i.name, i.kind, i.description, i.active,
              COUNT(m.npc_id) FILTER (WHERE m.active) AS member_count
         FROM institution i
         LEFT JOIN institution_member m
           ON m.world_id = i.world_id AND m.institution_id = i.institution_id
        WHERE i.world_id = $1 AND i.active
        GROUP BY i.world_id, i.institution_id
        ORDER BY i.institution_id`,
      [worldId],
    );
    return result.rows.map((row) => ({
      worldId,
      institutionId: row.institution_id,
      placeId: row.place_id,
      name: row.name,
      kind: row.kind,
      description: row.description,
      active: row.active,
      memberCount: Number(row.member_count),
    }));
  }

  async getInstitution(worldId: string, institutionId: string): Promise<InstitutionView> {
    const result = await this.#pool.query<{
      institution_id: string;
      place_id: string;
      name: string;
      kind: string;
      description: string;
      active: boolean;
    }>(
      `SELECT institution_id, place_id, name, kind, description, active
         FROM institution WHERE world_id = $1 AND institution_id = $2 AND active`,
      [worldId, institutionId],
    );
    const row = result.rows[0];
    if (row === undefined) throw new Error('institution_not_found');
    const members = await this.#pool.query<{
      npc_id: string;
      display_name: string;
      role: string;
      active: boolean;
    }>(
      `SELECT m.npc_id, a.display_name, m.role, m.active
         FROM institution_member m
         JOIN npc_agent a ON a.world_id = m.world_id AND a.npc_id = m.npc_id
        WHERE m.world_id = $1 AND m.institution_id = $2
        ORDER BY m.role, m.npc_id`,
      [worldId, institutionId],
    );
    return {
      worldId,
      institutionId: row.institution_id,
      placeId: row.place_id,
      name: row.name,
      kind: row.kind,
      description: row.description,
      active: row.active,
      memberCount: members.rows.filter((member) => member.active).length,
      members: members.rows.map((member) => ({
        npcId: member.npc_id,
        displayName: member.display_name,
        role: member.role,
        active: member.active,
      })),
    };
  }

  async #seedInstitutions(worldId: string): Promise<void> {
    for (const place of FIRST_NEIGHBORHOOD.places) {
      await this.#pool.query(
        `INSERT INTO institution
           (world_id, institution_id, place_id, name, kind, description, metadata)
         VALUES ($1, $2, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (world_id, institution_id) DO NOTHING`,
        [
          worldId,
          place.id,
          place.name,
          place.kind,
          place.description,
          JSON.stringify({ testOnly: true, app: place.app }),
        ],
      );
    }
  }

  async #seedMemberships(worldId: string): Promise<void> {
    for (const seed of FIRST_NEIGHBORHOOD_NPCS) {
      await this.#pool.query(
        `INSERT INTO institution_member (world_id, institution_id, npc_id, role)
         VALUES ($1, $2, $3, 'residente')
         ON CONFLICT (world_id, institution_id, npc_id) DO NOTHING`,
        [worldId, seed.homePlaceId, seed.npcId],
      );
      if (seed.workPlaceId !== seed.homePlaceId) {
        await this.#pool.query(
          `INSERT INTO institution_member (world_id, institution_id, npc_id, role)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (world_id, institution_id, npc_id) DO NOTHING`,
          [worldId, seed.workPlaceId, seed.npcId, INSTITUTION_ROLES[seed.npcId] ?? 'trabajador'],
        );
      }
    }
  }

  async #clock(worldId: string, nowMs: number): Promise<ClockRow> {
    await this.#pool.query(
      `INSERT INTO game_world_clock (world_id, epoch_ms, last_real_ms, tick_ms)
       VALUES ($1, $2, $2, $3)
       ON CONFLICT (world_id) DO NOTHING`,
      [worldId, nowMs, this.#tickMs],
    );
    const result = await this.#pool.query<ClockDbRow>(
      `SELECT epoch_ms, last_real_ms, tick_ms, version
         FROM game_world_clock WHERE world_id = $1`,
      [worldId],
    );
    const row = result.rows[0];
    if (row === undefined) throw new Error('reloj del mundo no disponible');
    return toClockRow(row);
  }

  async #recoverExpired(worldId: string, nowMs: number): Promise<number> {
    const result = await this.#pool.query(
      `UPDATE npc_simulation_run
          SET status = CASE WHEN attempts >= max_attempts THEN 'dead' ELSE 'failed' END,
              lease_owner = NULL, lease_token = NULL, lease_until_ms = NULL,
              scheduled_for_ms = $2, error = 'lease_expired',
              finished_at = CASE WHEN attempts >= max_attempts THEN now() ELSE NULL END
        WHERE world_id = $1 AND status = 'processing'
          AND lease_until_ms IS NOT NULL AND lease_until_ms <= $2`,
      [worldId, nowMs],
    );
    return result.rowCount ?? 0;
  }

  async #claim(worldId: string, nowMs: number): Promise<RunRow[]> {
    const result = await this.#pool.query<RunRow>(
      `WITH candidate AS (
         SELECT run_id
           FROM npc_simulation_run
          WHERE world_id = $1
            AND status IN ('pending', 'failed')
            AND scheduled_for_ms <= $2
            AND attempts < max_attempts
          ORDER BY scheduled_for_ms, npc_id
          LIMIT $3
          FOR UPDATE SKIP LOCKED
       )
       UPDATE npc_simulation_run run
          SET status = 'processing',
              attempts = run.attempts + 1,
              lease_owner = $4,
              lease_token = $7,
              lease_until_ms = $5,
              started_at = COALESCE(run.started_at, now()),
              correlation_id = COALESCE(run.correlation_id, $6),
              error = NULL,
              finished_at = NULL
         FROM candidate
        WHERE run.world_id = $1 AND run.run_id = candidate.run_id
        RETURNING run.run_id, run.npc_id, run.cycle_key, run.status,
                  run.attempts, run.max_attempts, run.correlation_id, run.lease_token`,
      [
        worldId,
        nowMs,
        this.#batchSize,
        this.#owner,
        nowMs + this.#leaseMs,
        randomUUID(),
        randomUUID(),
      ],
    );
    return result.rows;
  }

  /**
   * Bloquea la fila del run y exige que siga perteneciendo a este worker y a
   * este token. El bloqueo dura hasta el COMMIT, de modo que la recuperación de
   * un lease vencido no puede colarse a mitad de la ejecución.
   */
  async #assertLease(client: PoolClient, worldId: string, run: RunRow): Promise<void> {
    if (run.lease_token === null) throw new Error('npc_lease_lost');
    const result = await client.query(
      `SELECT 1 FROM npc_simulation_run
        WHERE world_id = $1 AND run_id = $2 AND status = 'processing'
          AND lease_owner = $3 AND lease_token = $4
        FOR UPDATE`,
      [worldId, run.run_id, this.#owner, run.lease_token],
    );
    if (result.rowCount !== 1) throw new Error('npc_lease_lost');
  }

  async #execute(worldId: string, run: RunRow, nowMs: number): Promise<void> {
    await this.#hooks?.beforeExecute?.({ runId: run.run_id, npcId: run.npc_id });
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`npc-events:${worldId}`]);
      await this.#assertLease(client, worldId, run);
      const agentResult = await client.query<AgentRow>(
        `SELECT ${AGENT_COLUMNS} FROM npc_agent
          WHERE world_id = $1 AND npc_id = $2 AND active
          FOR UPDATE`,
        [worldId, run.npc_id],
      );
      const agent = agentResult.rows[0];
      if (agent === undefined) {
        throw new Error('npc_not_found_or_inactive');
      }
      const routine = await this.#routine(client, worldId, agent);
      const clock = await this.#clockTx(client, worldId, nowMs);
      const worldTimeMs = worldTimeAt(clock, nowMs);
      const elapsedMs = Math.max(0, worldTimeMs - Number(agent.needs_updated_at_ms));
      const state: NpcState = {
        ...agent.state,
        needs: decayNeeds(agent.state.needs, elapsedMs),
      };
      agent.state = state;
      agent.needs_updated_at_ms = String(worldTimeMs);
      const position = { x: agent.position_x, y: agent.position_y };
      const place = placeFor(agent.location_id);
      const food = await client.query<{ units: string }>(
        `SELECT COALESCE(SUM(units), 0) AS units FROM npc_provision
          WHERE world_id = $1 AND npc_id = $2`,
        [worldId, agent.npc_id],
      );
      const foodUnits = Number(food.rows[0]?.units ?? 0);
      const provision = await client.query<{ product_id: string; unit_price_minor: string }>(
        `SELECT product_id, unit_price_minor FROM npc_provision
          WHERE world_id = $1 AND npc_id = $2
          ORDER BY units, product_id LIMIT 1`,
        [worldId, agent.npc_id],
      );
      const wallet = await client.query<{ balance_minor: string }>(
        `SELECT balance_minor FROM economy_account
          WHERE world_id = $1 AND owner_kind = 'npc' AND owner_id = $2
            AND kind = 'wallet' AND currency = 'CUP'
          LIMIT 1`,
        [worldId, agent.npc_id],
      );
      const moneyMinor = wallet.rows[0] === undefined ? null : Number(wallet.rows[0].balance_minor);
      const nearby = await client.query<{ npc_id: string }>(
        `SELECT npc_id FROM npc_agent
          WHERE world_id = $1 AND active AND npc_id <> $2 AND location_id = $3
          ORDER BY npc_id LIMIT 8`,
        [worldId, agent.npc_id, agent.location_id],
      );
      const recentEvents = await client.query<{ id: string }>(
        `SELECT id FROM runtime_events WHERE world_id = $1
          ORDER BY sequence DESC LIMIT 8`,
        [worldId],
      );
      const selected = evaluateRoutine(routine, {
        worldTimeMs,
        currentLocationId: agent.location_id,
        needs: state.needs,
        foodAtCurrentPlace: foodUnits > 0,
        nearbyNpcCount: nearby.rows.length,
      });
      if (selected === null) {
        await this.#saveIdleState(client, worldId, agent, worldTimeMs, nowMs);
        await this.#finishRun(client, worldId, run, {
          perception: { nowMs, worldTimeMs, locationId: agent.location_id },
          decision: null,
          action: null,
          result: { activity: 'idle', reason: 'sin ranura de rutina' },
        });
        await client.query('COMMIT');
        return;
      }
      const built = buildNpcPerception({
        nowMs,
        worldTimeMs,
        state,
        selected,
        nearbyNpcIds: nearby.rows.map((row) => row.npc_id),
        foodUnits,
        ...(provision.rows[0] === undefined
          ? {}
          : {
              foodProductId: provision.rows[0].product_id,
              foodPriceMinor: Number(provision.rows[0].unit_price_minor),
            }),
        canBuyHere: place?.kind === 'bodega' || place?.kind === 'mercado',
        recentEventIds: recentEvents.rows.map((row) => row.id),
        moneyMinor,
      });
      const decision = decide(state, built.perception);
      const action = built.perception.availableActions.find(
        (candidate) => candidate.id === decision.actionId,
      );
      if (action === undefined) {
        await this.#saveIdleState(client, worldId, agent, worldTimeMs, nowMs);
        await this.#finishRun(client, worldId, run, {
          perception: built.perception,
          decision,
          action: null,
          result: { activity: 'idle', reason: decision.reason },
        });
        await client.query('COMMIT');
        return;
      }
      const outcome = await this.#applyAction(
        client,
        worldId,
        agent,
        action,
        selected,
        run.cycle_key,
        worldTimeMs,
        nowMs,
        position,
        place,
      );
      await this.#finishRun(client, worldId, run, {
        perception: built.perception,
        decision,
        action,
        result: outcome,
        routineId: routine.routineId,
        routineVersion: routine.version,
      });
      await this.#appendEvent(client, worldId, {
        npcId: agent.npc_id,
        displayName: agent.display_name,
        routineId: routine.routineId,
        routineVersion: routine.version,
        cycleKey: run.cycle_key,
        correlationId: run.correlation_id,
        action,
        outcome,
      });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async #routine(client: PoolClient, worldId: string, agent: AgentRow): Promise<NpcRoutine> {
    const result = await client.query<{ definition: NpcRoutine }>(
      `SELECT definition FROM npc_routine
        WHERE world_id = $1 AND npc_id = $2 AND active
        ORDER BY version DESC LIMIT 1`,
      [worldId, agent.npc_id],
    );
    const row = result.rows[0];
    if (row === undefined) throw new Error('npc_routine_not_found');
    return row.definition;
  }

  async #clockTx(client: PoolClient, worldId: string, nowMs: number): Promise<ClockRow> {
    const result = await client.query<ClockDbRow>(
      `SELECT epoch_ms, last_real_ms, tick_ms, version
         FROM game_world_clock WHERE world_id = $1 FOR UPDATE`,
      [worldId],
    );
    const row = result.rows[0];
    if (row !== undefined) return toClockRow(row);
    await client.query(
      `INSERT INTO game_world_clock (world_id, epoch_ms, last_real_ms, tick_ms)
       VALUES ($1, $2, $2, $3)`,
      [worldId, nowMs, this.#tickMs],
    );
    return {
      worldId,
      epochMs: nowMs,
      lastRealMs: nowMs,
      tickMs: this.#tickMs,
      version: 1,
    };
  }

  async #saveIdleState(
    client: PoolClient,
    worldId: string,
    agent: AgentRow,
    worldTimeMs: number,
    nowMs: number,
  ): Promise<void> {
    const result = await client.query(
      `UPDATE npc_agent
          SET state = $3::jsonb, needs_updated_at_ms = $4,
              last_simulated_tick = $5, activity_kind = 'idle',
              activity_label = 'Sin actividad', activity_started_ms = $6,
              activity_ends_ms = NULL, version = version + 1, updated_at = now()
        WHERE world_id = $1 AND npc_id = $2 AND version = $7`,
      [
        worldId,
        agent.npc_id,
        JSON.stringify(agent.state),
        worldTimeMs,
        tickAt(worldTimeMs, this.#tickMs),
        nowMs,
        agent.version,
      ],
    );
    if (result.rowCount !== 1) throw new Error('npc_version_conflict');
  }

  async #applyAction(
    client: PoolClient,
    worldId: string,
    agent: AgentRow,
    action: NpcAction,
    selected: RoutineSelection,
    cycleKey: string,
    worldTimeMs: number,
    nowMs: number,
    position: { x: number; y: number },
    currentPlace: NeighborhoodPlace | null,
  ): Promise<Record<string, JsonValue>> {
    let nextPosition = position;
    if (action.targetLocationId !== undefined) {
      const target = placeFor(action.targetLocationId);
      if (target === null) throw new Error('npc_target_place_not_found');
      if (findPath(FIRST_NEIGHBORHOOD as MovementZone, position, target) === null) {
        throw new Error('npc_path_blocked');
      }
      nextPosition = { x: target.x, y: target.y };
    } else if (currentPlace === null) {
      throw new Error('npc_location_not_found');
    }

    let state = applyAction(agent.state, action, nowMs);
    if (action.targetLocationId !== undefined) {
      state = { ...state, locationId: action.targetLocationId };
    }
    if (action.kind === 'buy') {
      if (this.#economy === undefined) throw new Error('npc_economy_unavailable');
      const productId = action.id.startsWith('npc.buy:') ? action.id.slice('npc.buy:'.length) : '';
      if (productId.length === 0) throw new Error('npc_purchase_product_missing');
      const purchase = await this.#economy.buyProvisionsInTransaction(
        client,
        worldId,
        agent.npc_id,
        productId,
        cycleKey,
      );
      if (purchase === null) throw new Error('npc_purchase_unavailable');
    }
    if (action.kind === 'eat') {
      const food = await client.query<{ product_id: string; units: string }>(
        `SELECT product_id, units FROM npc_provision
          WHERE world_id = $1 AND npc_id = $2 AND units > 0
          ORDER BY product_id LIMIT 1 FOR UPDATE`,
        [worldId, agent.npc_id],
      );
      const item = food.rows[0];
      if (item === undefined) throw new Error('npc_food_unavailable');
      await client.query(
        `UPDATE npc_provision SET units = units - 1, updated_at = now()
          WHERE world_id = $1 AND npc_id = $2 AND product_id = $3`,
        [worldId, agent.npc_id, item.product_id],
      );
    }
    const encounters: Record<string, JsonValue>[] = [];
    if (action.kind === 'socialize') {
      const nearby = await client.query<{ npc_id: string }>(
        `SELECT npc_id FROM npc_agent WHERE world_id = $1 AND active
          AND npc_id <> $2 AND location_id = $3 ORDER BY npc_id LIMIT 3`,
        [worldId, agent.npc_id, state.locationId],
      );
      for (const person of nearby.rows) {
        const encounter = await recordSocialConversation(client, {
          worldId,
          fromNpcId: agent.npc_id,
          toNpcId: person.npc_id,
          cycleKey,
          placeId: state.locationId,
          nowMs,
        });
        encounters.push(encounter as unknown as Record<string, JsonValue>);
        state = {
          ...state,
          memory: remember(
            state.memory,
            {
              id: `npc:${person.npc_id}`,
              kind: 'person',
              subjectId: person.npc_id,
              salience: Math.min(0.95, 0.4 + encounter.familiarity / 200),
              createdAtMs: nowMs,
              lastSeenMs: nowMs,
              note: `vínculo:${encounter.level}`,
            },
            {
              version: 'npc-v1',
              maxMemoryEntries: 64,
              memoryHalfLifeMs: 7 * 24 * 3_600_000,
              riskWeight: 0.25,
              distanceWeight: 0.1,
              goalWeight: 0.2,
              moodWeight: 0.05,
            },
          ),
        };
      }
    }

    if (action.kind === 'work') {
      const employment = await client.query<{
        employment_id: string;
        job_id: string;
        company_id: string;
      }>(
        `SELECT employment.employment_id, employment.job_id, job.company_id
           FROM economy_employment employment
           JOIN economy_job job
             ON job.world_id = employment.world_id AND job.job_id = employment.job_id
          WHERE employment.world_id = $1 AND employment.worker_kind = 'npc'
            AND employment.worker_id = $2 AND employment.status = 'active'
          ORDER BY employment.employment_id LIMIT 1`,
        [worldId, agent.npc_id],
      );
      const link = employment.rows[0];
      await client.query(
        `INSERT INTO npc_work_shift
           (world_id, shift_id, npc_id, cycle_key, place_id, job_id, company_id,
            employment_id, minutes, output_units, occurred_at_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, $10)
         ON CONFLICT (world_id, npc_id, cycle_key) DO NOTHING`,
        [
          worldId,
          randomUUID(),
          agent.npc_id,
          cycleKey,
          state.locationId,
          link?.job_id ?? null,
          link?.company_id ?? null,
          link?.employment_id ?? null,
          Math.max(1, Math.round(action.durationMinutes)),
          worldTimeMs,
        ],
      );
    }

    const activity =
      action.targetLocationId !== undefined
        ? 'commuting'
        : action.kind === 'eat'
          ? 'eating'
          : action.kind === 'buy'
            ? 'buying'
            : action.kind === 'rest'
              ? 'resting'
              : action.kind === 'work'
                ? 'working'
                : action.kind === 'socialize'
                  ? 'socializing'
                  : activityKindFor(selected.slot.activity);
    const activityLabel =
      action.targetLocationId !== undefined
        ? `Yendo a ${placeFor(action.targetLocationId)?.name ?? 'otro lugar'}`
        : action.kind === 'eat'
          ? 'Comiendo'
          : action.kind === 'buy'
            ? 'Comprando alimentos'
            : action.kind === 'rest'
              ? 'Descansando'
              : action.kind === 'work'
                ? selected.slot.label
                : action.kind === 'socialize'
                  ? selected.slot.activity === 'visit'
                    ? selected.slot.label
                    : 'Conversando con vecinos'
                  : selected.slot.label;
    const activityEndsMs = nowMs + Math.max(1, action.durationMinutes) * 60_000;
    const result = await client.query(
      `UPDATE npc_agent
          SET state = $3::jsonb, location_id = $4, position_x = $5, position_y = $6,
              activity_kind = $7, activity_label = $8, activity_started_ms = $9,
              activity_ends_ms = $10, last_simulated_tick = $11,
              needs_updated_at_ms = $13, version = version + 1, updated_at = now()
        WHERE world_id = $1 AND npc_id = $2 AND version = $12`,
      [
        worldId,
        agent.npc_id,
        JSON.stringify(state),
        state.locationId,
        nextPosition.x,
        nextPosition.y,
        activity,
        activityLabel,
        nowMs,
        activityEndsMs,
        tickAt(worldTimeMs, this.#tickMs),
        agent.version,
        worldTimeMs,
      ],
    );
    if (result.rowCount !== 1) throw new Error('npc_version_conflict');
    await client.query(
      `INSERT INTO npc_decision_log
         (world_id, id, npc_id, decision, perception, policy_version)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, 'npc-v1')`,
      [
        worldId,
        randomUUID(),
        agent.npc_id,
        JSON.stringify({
          npcId: agent.npc_id,
          actionId: action.id,
          reason: selected.reason,
          policyVersion: 'npc-v1',
        }),
        JSON.stringify({
          worldTimeMs,
          locationId: state.locationId,
          activity,
          targetPlaceId: selected.slot.placeId,
        }),
      ],
    );
    return {
      activity,
      label: activityLabel,
      placeId: state.locationId,
      positionX: nextPosition.x,
      positionY: nextPosition.y,
      actionId: action.id,
      durationMinutes: action.durationMinutes,
      hunger: state.needs.find((need) => need.key === 'hunger')?.value ?? null,
      energy: state.needs.find((need) => need.key === 'energy')?.value ?? null,
      social: state.needs.find((need) => need.key === 'social')?.value ?? null,
      purpose: state.needs.find((need) => need.key === 'purpose')?.value ?? null,
      encounters,
    } as unknown as Record<string, JsonValue>;
  }

  async #finishRun(
    client: PoolClient,
    worldId: string,
    run: RunRow,
    values: {
      perception: unknown;
      decision: unknown;
      action: unknown;
      result: unknown;
      routineId?: string;
      routineVersion?: number;
    },
  ): Promise<void> {
    const result = await client.query(
      `UPDATE npc_simulation_run
          SET status = 'done', perception = $3::jsonb, decision = $4::jsonb,
              action = $5::jsonb, result = $6::jsonb,
              routine_id = COALESCE($7::text, routine_id),
              routine_version = COALESCE($8::integer, routine_version), error = NULL,
              lease_owner = NULL, lease_token = NULL, lease_until_ms = NULL,
              finished_at = now()
        WHERE world_id = $1 AND run_id = $2 AND status = 'processing'
          AND lease_owner = $9 AND lease_token = $10`,
      [
        worldId,
        run.run_id,
        JSON.stringify(values.perception ?? null),
        JSON.stringify(values.decision ?? null),
        JSON.stringify(values.action ?? null),
        JSON.stringify(values.result ?? null),
        values.routineId ?? null,
        values.routineVersion ?? null,
        this.#owner,
        run.lease_token,
      ],
    );
    if (result.rowCount !== 1) throw new Error('npc_lease_lost');
  }

  async #markFailure(
    worldId: string,
    run: RunRow,
    nowMs: number,
    error: unknown,
  ): Promise<'failed' | 'dead' | 'fenced'> {
    const dead = run.attempts >= run.max_attempts;
    const message = safeError(error);
    const result = await this.#pool.query(
      `UPDATE npc_simulation_run
          SET status = $3, error = $4, lease_owner = NULL, lease_token = NULL,
              lease_until_ms = NULL, scheduled_for_ms = $5,
              finished_at = CASE WHEN $3 = 'dead' THEN now() ELSE NULL END
        WHERE world_id = $1 AND run_id = $2 AND status = 'processing'
          AND lease_owner = $6 AND lease_token = $7`,
      [
        worldId,
        run.run_id,
        dead ? 'dead' : 'failed',
        message,
        nowMs + Math.min(60_000, 1_000 * 2 ** Math.min(run.attempts, 6)),
        this.#owner,
        run.lease_token,
      ],
    );
    if (result.rowCount !== 1) return 'fenced';
    return dead ? 'dead' : 'failed';
  }

  async #appendEvent(
    client: PoolClient,
    worldId: string,
    payload: {
      npcId: string;
      displayName: string;
      routineId: string;
      routineVersion: number;
      cycleKey: string;
      correlationId: string | null;
      action: NpcAction;
      outcome: Record<string, JsonValue>;
    },
  ): Promise<void> {
    const idempotencyKey = `npc.activity:${worldId}:${payload.npcId}:${payload.cycleKey}`;
    const body = {
      npcId: payload.npcId,
      displayName: payload.displayName,
      routineId: payload.routineId,
      routineVersion: payload.routineVersion,
      cycleKey: payload.cycleKey,
      correlationId: payload.correlationId,
      action: payload.action,
      outcome: payload.outcome,
      testOnly: true,
    } as unknown as JsonValue;
    const eventId = eventIdFor(idempotencyKey, worldId);
    await client.query(
      `INSERT INTO npc_activity_event
         (world_id, event_id, npc_id, cycle_key, event_type, payload, correlation_id)
       VALUES ($1, $2, $3, $4, 'npc.activity.executed', $5::jsonb, $6)
       ON CONFLICT (world_id, npc_id, cycle_key) DO NOTHING`,
      [
        worldId,
        eventId,
        payload.npcId,
        payload.cycleKey,
        JSON.stringify(body),
        payload.correlationId,
      ],
    );
    await client.query(
      `INSERT INTO runtime_outbox
         (world_id, id, topic, payload, dedupe_key, created_at_ms)
       VALUES ($1, $2, 'npc.activity', $3::jsonb, $4, $5)
       ON CONFLICT (world_id, dedupe_key) DO NOTHING`,
      [
        worldId,
        eventIdFor(`npc-outbox:${idempotencyKey}`, worldId),
        JSON.stringify(body),
        idempotencyKey,
        Date.now(),
      ],
    );
  }
}
