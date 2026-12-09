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
  decide,
  evaluateRoutine,
  remember,
  type NpcAction,
  type NpcRoutine,
  type NpcState,
  type RoutineSelection,
} from '@nemesis/npc';
import { eventIdFor, type JsonValue } from '@nemesis/runtime';
import { tickAt, worldTimeAt, type ClockRow } from './clock.js';

export interface NpcAutonomyOptions {
  readonly pool: Pool;
  readonly owner: string;
  readonly leaseMs: number;
  readonly batchSize: number;
  readonly cycleMs: number;
  readonly tickMs?: number;
  readonly now?: () => number;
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
  paused_at_ms: string | null;
  pause_reason: string | null;
  version: string;
}

const AGENT_COLUMNS = `npc_id, display_name, location_id, state, version,
                       position_x, position_y, routine_id, routine_version,
                       last_simulated_tick`;

function placeFor(id: string): NeighborhoodPlace | null {
  return FIRST_NEIGHBORHOOD.places.find((place) => place.id === id) ?? null;
}

function toClockRow(row: ClockDbRow): ClockRow {
  return {
    worldId: '',
    epochMs: Number(row.epoch_ms),
    lastRealMs: Number(row.last_real_ms),
    tickMs: Number(row.tick_ms),
    pausedAtMs: row.paused_at_ms === null ? null : Number(row.paused_at_ms),
    pauseReason: row.pause_reason,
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

export class NpcAutonomyStore {
  readonly #pool: Pool;
  readonly #owner: string;
  readonly #leaseMs: number;
  readonly #batchSize: number;
  readonly #cycleMs: number;
  readonly #tickMs: number;
  readonly #now: () => number;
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
    this.#hooks = options.hooks;
  }

  /** Idempotente: crea perfiles, rutinas y provisiones TEST_ONLY una sola vez. */
  async ensureFirstNeighborhood(worldId: string): Promise<void> {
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
            routine_version, simulation_level, visible, metadata)
         VALUES ($1, $2, $3, $4, $5::jsonb, 'npc-v1', $6, $7, 'idle', $8, $9, $10, $11, $12, $13::jsonb)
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
          `INSERT INTO npc_provision (world_id, npc_id, product_id, units)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (world_id, npc_id, product_id) DO NOTHING`,
          [worldId, seed.npcId, provision.productId, provision.units],
        );
      }
    }
  }

  /** Programa un ciclo por NPC activo. La clave única evita duplicados. */
  async scheduleDue(worldId: string, nowMs = this.#now()): Promise<number> {
    const clock = await this.#clock(worldId, nowMs);
    const worldTimeMs = worldTimeAt(clock, nowMs);
    const bucket = Math.floor(worldTimeMs / this.#cycleMs);
    const cycleKey = `sim:${bucket}`;
    const agents = await this.#pool.query<{ npc_id: string }>(
      `SELECT npc_id FROM npc_agent
        WHERE world_id = $1 AND active
        ORDER BY npc_id`,
      [worldId],
    );
    let inserted = 0;
    for (const agent of agents.rows) {
      const result = await this.#pool.query(
        `INSERT INTO npc_simulation_run
           (world_id, run_id, npc_id, cycle_key, scheduled_for_ms, status, correlation_id)
         VALUES ($1, $2, $3, $4, $5, 'pending', $6)
         ON CONFLICT (world_id, npc_id, cycle_key) DO NOTHING`,
        [worldId, randomUUID(), agent.npc_id, cycleKey, bucket * this.#cycleMs, randomUUID()],
      );
      inserted += result.rowCount ?? 0;
    }
    return inserted;
  }

  async processDue(worldId: string, nowMs = this.#now()): Promise<NpcSimulationReport> {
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

  async #clock(worldId: string, nowMs: number): Promise<ClockRow> {
    await this.#pool.query(
      `INSERT INTO game_world_clock (world_id, epoch_ms, last_real_ms, tick_ms)
       VALUES ($1, $2, $2, $3)
       ON CONFLICT (world_id) DO NOTHING`,
      [worldId, nowMs, this.#tickMs],
    );
    const result = await this.#pool.query<ClockDbRow>(
      `SELECT epoch_ms, last_real_ms, tick_ms, paused_at_ms, pause_reason, version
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
      const position = { x: agent.position_x, y: agent.position_y };
      const place = placeFor(agent.location_id);
      const food = await client.query<{ units: string }>(
        `SELECT COALESCE(SUM(units), 0) AS units FROM npc_provision
          WHERE world_id = $1 AND npc_id = $2`,
        [worldId, agent.npc_id],
      );
      const foodUnits = Number(food.rows[0]?.units ?? 0);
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
        needs: agent.state.needs,
        foodAtCurrentPlace: foodUnits > 0,
        nearbyNpcCount: nearby.rows.length,
      });
      if (selected === null) {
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
        state: agent.state,
        selected,
        nearbyNpcIds: nearby.rows.map((row) => row.npc_id),
        foodUnits,
        recentEventIds: recentEvents.rows.map((row) => row.id),
        moneyMinor: null,
      });
      const decision = decide(agent.state, built.perception);
      const action = built.perception.availableActions.find(
        (candidate) => candidate.id === decision.actionId,
      );
      if (action === undefined) {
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
      `SELECT epoch_ms, last_real_ms, tick_ms, paused_at_ms, pause_reason, version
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
      pausedAtMs: null,
      pauseReason: null,
      version: 1,
    };
  }

  async #applyAction(
    client: PoolClient,
    worldId: string,
    agent: AgentRow,
    action: NpcAction,
    selected: RoutineSelection,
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
    if (action.kind === 'socialize') {
      const nearby = await client.query<{ npc_id: string }>(
        `SELECT npc_id FROM npc_agent WHERE world_id = $1 AND active
          AND npc_id <> $2 AND location_id = $3 ORDER BY npc_id LIMIT 3`,
        [worldId, agent.npc_id, state.locationId],
      );
      for (const person of nearby.rows) {
        state = {
          ...state,
          memory: remember(
            state.memory,
            {
              id: `npc:${person.npc_id}`,
              kind: 'person',
              subjectId: person.npc_id,
              salience: 0.6,
              createdAtMs: nowMs,
              lastSeenMs: nowMs,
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

    const activity =
      action.targetLocationId !== undefined
        ? 'commuting'
        : action.kind === 'eat'
          ? 'eating'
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
              version = version + 1, updated_at = now()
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
