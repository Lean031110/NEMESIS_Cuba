import type { Pool } from 'pg';
import {
  WORLD_SAFETY_POLICY_V1,
  evaluateWorldSafety,
  type WorldSafetyPolicy,
  type WorldSafetyReport,
  type WorldSafetySnapshot,
} from '@nemesis/safety';
import type { NarrativeStore } from './narrative-store.js';
import type { NpcAutonomyStore } from './npc-autonomy.js';

export interface WorldSafetyStoreOptions {
  readonly pool: Pool;
  readonly autonomy: NpcAutonomyStore;
  readonly narrative: NarrativeStore;
  readonly policy?: WorldSafetyPolicy;
}

interface ClockRow {
  epoch_ms: string;
  last_real_ms: string;
  tick_ms: string;
}

interface HeartbeatRow {
  last_worker_ms: string;
  last_tick: string;
}

interface AgentSnapshotRow {
  active: number;
  max_last_simulated_tick: string | null;
  min_last_simulated_tick: string | null;
}

/**
 * Reúne señales autoritativas del mundo y las evalúa con reglas explicables.
 *
 * Solo lee. No cambia saldos, permisos, cola ni estado narrativo. Las alertas
 * quedan disponibles para revisión humana; ninguna sanción es automática.
 */
export class WorldSafetyStore {
  readonly #pool: Pool;
  readonly #autonomy: NpcAutonomyStore;
  readonly #narrative: NarrativeStore;
  readonly #policy: WorldSafetyPolicy;

  constructor(options: WorldSafetyStoreOptions) {
    this.#pool = options.pool;
    this.#autonomy = options.autonomy;
    this.#narrative = options.narrative;
    this.#policy = options.policy ?? WORLD_SAFETY_POLICY_V1;
  }

  /** Registra que el worker completó un ciclo. Es el latido, no el reloj. */
  async recordHeartbeat(worldId: string, tick: number, nowMs = Date.now()): Promise<void> {
    if (!Number.isSafeInteger(tick) || tick < 0) throw new Error('tick inválido');
    if (!Number.isFinite(nowMs) || nowMs < 0) throw new Error('nowMs inválido');
    await this.#pool.query(
      `INSERT INTO world_safety_heartbeat (world_id, last_worker_ms, last_tick)
       VALUES ($1, $2, $3)
       ON CONFLICT (world_id) DO UPDATE
         SET last_worker_ms = EXCLUDED.last_worker_ms,
             last_tick = EXCLUDED.last_tick,
             updated_at = now()`,
      [worldId, nowMs, tick],
    );
  }

  async evaluate(worldId: string, nowMs = Date.now()): Promise<WorldSafetyReport> {
    const clockResult = await this.#pool.query<ClockRow>(
      `SELECT epoch_ms, last_real_ms, tick_ms
         FROM game_world_clock WHERE world_id = $1`,
      [worldId],
    );
    const clock = clockResult.rows[0];
    const heartbeatResult = await this.#pool.query<HeartbeatRow>(
      `SELECT last_worker_ms, last_tick FROM world_safety_heartbeat WHERE world_id = $1`,
      [worldId],
    );
    const heartbeat = heartbeatResult.rows[0];
    const queue = await this.#autonomy.queueStats(worldId);
    const agentsResult = await this.#pool.query<AgentSnapshotRow>(
      `SELECT COUNT(*) FILTER (WHERE active)::int AS active,
              MAX(last_simulated_tick) FILTER (WHERE active) AS max_last_simulated_tick,
              MIN(last_simulated_tick) FILTER (WHERE active) AS min_last_simulated_tick
         FROM npc_agent WHERE world_id = $1`,
      [worldId],
    );
    const agents = agentsResult.rows[0];
    const beats = await this.#narrative.latest(worldId, 1);

    const tick =
      clock === undefined
        ? 0
        : Math.floor(
            (Number(clock.epoch_ms) + Math.max(0, nowMs - Number(clock.last_real_ms))) /
              Number(clock.tick_ms),
          );
    const snapshot: WorldSafetySnapshot = {
      nowTicks: tick,
      nowMs,
      clock:
        clock === undefined
          ? null
          : {
              epochMs: Number(clock.epoch_ms),
              lastRealMs: Number(clock.last_real_ms),
              tickMs: Number(clock.tick_ms),
            },
      queue: {
        pending: queue.pending,
        processing: queue.processing,
        failed: queue.failed,
        dead: queue.dead,
        oldestPendingMs: queue.oldestPendingMs,
        cycleMs: this.#autonomy.cycleMs,
      },
      agents: {
        active: agents?.active ?? 0,
        maxLastSimulatedTick: Number(agents?.max_last_simulated_tick ?? 0),
        minLastSimulatedTick: Number(agents?.min_last_simulated_tick ?? 0),
      },
      narrative: {
        lastBeatAtMs: beats[0] === undefined ? null : Date.parse(beats[0].occurredAt),
      },
      worker: {
        lastHeartbeatAtMs: heartbeat === undefined ? null : Number(heartbeat.last_worker_ms),
        lastTick: heartbeat === undefined ? null : Number(heartbeat.last_tick),
      },
    };
    return evaluateWorldSafety(snapshot, this.#policy);
  }
}
