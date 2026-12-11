import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import {
  NPC_POLICY_V1,
  applyAction,
  assertActionAllowed,
  decide,
  type NpcAction,
  type NpcDecision,
  type NpcPerception,
  type NpcState,
} from '@nemesis/npc';

export interface NpcPublicView {
  readonly npcId: string;
  readonly displayName: string;
  readonly locationId: string;
  readonly positionX: number;
  readonly positionY: number;
  readonly activityKind: string;
  readonly activityLabel: string;
  readonly activityStartedMs: number | null;
  readonly activityEndsMs: number | null;
  readonly routineId: string | null;
  readonly routineVersion: number | null;
  readonly simulationLevel: string;
  readonly visible: boolean;
  readonly updatedAtMs: number;
}

export interface NpcAgentView {
  readonly worldId: string;
  readonly npcId: string;
  readonly displayName: string;
  readonly locationId: string;
  readonly state: NpcState;
  readonly policyVersion: string;
  readonly active: boolean;
  readonly version: number;
  readonly updatedAtMs: number;
  readonly positionX?: number;
  readonly positionY?: number;
  readonly activityKind?: string;
  readonly activityLabel?: string;
  readonly activityStartedMs?: number | null;
  readonly activityEndsMs?: number | null;
  readonly routineId?: string | null;
  readonly routineVersion?: number | null;
  readonly lastSimulatedTick?: number;
  readonly simulationLevel?: string;
  readonly visible?: boolean;
}

export interface NpcUpsertInput {
  readonly worldId: string;
  readonly npcId: string;
  readonly displayName: string;
  readonly state: NpcState;
  readonly policyVersion?: string;
  readonly active?: boolean;
}

export interface NpcDecisionView {
  readonly decision: NpcDecision;
  readonly agent: NpcAgentView;
}

export interface NpcDecisionLog {
  readonly id: string;
  readonly npcId: string;
  readonly decision: NpcDecision;
  readonly perception: NpcPerception;
  readonly policyVersion: string;
  readonly createdAt: string;
}

interface NpcDbRow {
  world_id: string;
  npc_id: string;
  display_name: string;
  location_id: string;
  state: NpcState;
  policy_version: string;
  active: boolean;
  version: string;
  updated_at: Date;
  position_x: number;
  position_y: number;
  activity_kind: string;
  activity_label: string;
  activity_started_ms: string | null;
  activity_ends_ms: string | null;
  routine_id: string | null;
  routine_version: number | null;
  last_simulated_tick: string;
  simulation_level: string;
  visible: boolean;
}

interface DecisionDbRow {
  id: string;
  npc_id: string;
  decision: NpcDecision;
  perception: NpcPerception;
  policy_version: string;
  created_at: Date;
}

function assertNpcState(value: unknown): asserts value is NpcState {
  if (typeof value !== 'object' || value === null) throw new Error('state debe ser un objeto');
  const state = value as Record<string, unknown>;
  if (typeof state['npcId'] !== 'string' || state['npcId'].length === 0) {
    throw new Error('state.npcId es obligatorio');
  }
  if (typeof state['locationId'] !== 'string' || state['locationId'].length === 0) {
    throw new Error('state.locationId es obligatorio');
  }
  if (!Array.isArray(state['needs']) || !Array.isArray(state['goals'])) {
    throw new Error('state.needs y state.goals deben ser listas');
  }
  if (!Array.isArray(state['memory'])) throw new Error('state.memory debe ser una lista');
  if (typeof state['mood'] !== 'number') throw new Error('state.mood debe ser numérico');
  if (typeof state['cooldownUntilMs'] !== 'object' || state['cooldownUntilMs'] === null) {
    throw new Error('state.cooldownUntilMs debe ser un objeto');
  }
}

function toView(row: NpcDbRow): NpcAgentView {
  return {
    worldId: row.world_id,
    npcId: row.npc_id,
    displayName: row.display_name,
    locationId: row.location_id,
    state: row.state,
    policyVersion: row.policy_version,
    active: row.active,
    version: Number(row.version),
    updatedAtMs: row.updated_at.getTime(),
    positionX: row.position_x,
    positionY: row.position_y,
    activityKind: row.activity_kind,
    activityLabel: row.activity_label,
    activityStartedMs: row.activity_started_ms === null ? null : Number(row.activity_started_ms),
    activityEndsMs: row.activity_ends_ms === null ? null : Number(row.activity_ends_ms),
    routineId: row.routine_id,
    routineVersion: row.routine_version,
    lastSimulatedTick: Number(row.last_simulated_tick),
    simulationLevel: row.simulation_level,
    visible: row.visible,
  };
}

function toPublicView(row: NpcDbRow): NpcPublicView {
  return {
    npcId: row.npc_id,
    displayName: row.display_name,
    locationId: row.location_id,
    positionX: row.position_x,
    positionY: row.position_y,
    activityKind: row.activity_kind,
    activityLabel: row.activity_label,
    activityStartedMs: row.activity_started_ms === null ? null : Number(row.activity_started_ms),
    activityEndsMs: row.activity_ends_ms === null ? null : Number(row.activity_ends_ms),
    routineId: row.routine_id,
    routineVersion: row.routine_version,
    simulationLevel: row.simulation_level,
    visible: row.visible,
    updatedAtMs: row.updated_at.getTime(),
  };
}

function toLog(row: DecisionDbRow): NpcDecisionLog {
  return {
    id: row.id,
    npcId: row.npc_id,
    decision: row.decision,
    perception: row.perception,
    policyVersion: row.policy_version,
    createdAt: row.created_at.toISOString(),
  };
}

const SELECT_AGENT = `SELECT world_id, npc_id, display_name, location_id, state,
                             policy_version, active, version, updated_at,
                             position_x, position_y, activity_kind, activity_label,
                             activity_started_ms, activity_ends_ms, routine_id,
                             routine_version, last_simulated_tick, simulation_level, visible
                      FROM npc_agent WHERE world_id = $1 AND npc_id = $2`;

export class NpcStore {
  readonly #pool: Pool;

  constructor(options: { pool: Pool }) {
    this.#pool = options.pool;
  }

  async upsert(input: NpcUpsertInput): Promise<NpcAgentView> {
    assertNpcState(input.state);
    if (input.state.npcId !== input.npcId) {
      throw new Error('state.npcId debe coincidir con npcId');
    }
    if (input.state.locationId.length === 0) throw new Error('state.locationId es obligatorio');
    const result = await this.#pool.query<NpcDbRow>(
      `INSERT INTO npc_agent
         (world_id, npc_id, display_name, location_id, state, policy_version, active)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
       ON CONFLICT (world_id, npc_id) DO UPDATE
         SET display_name = EXCLUDED.display_name,
             location_id = EXCLUDED.location_id,
             state = EXCLUDED.state,
             policy_version = EXCLUDED.policy_version,
             active = EXCLUDED.active,
             version = npc_agent.version + 1,
             updated_at = now()
       RETURNING world_id, npc_id, display_name, location_id, state,
                 policy_version, active, version, updated_at,
                 position_x, position_y, activity_kind, activity_label,
                 activity_started_ms, activity_ends_ms, routine_id,
                 routine_version, last_simulated_tick, simulation_level, visible`,
      [
        input.worldId,
        input.npcId,
        input.displayName,
        input.state.locationId,
        JSON.stringify(input.state),
        input.policyVersion ?? NPC_POLICY_V1.version,
        input.active ?? true,
      ],
    );
    const row = result.rows[0];
    if (row === undefined) throw new Error('no se pudo guardar el NPC');
    return toView(row);
  }

  async list(worldId: string): Promise<NpcAgentView[]> {
    const result = await this.#pool.query<NpcDbRow>(
      `SELECT world_id, npc_id, display_name, location_id, state,
              policy_version, active, version, updated_at,
              position_x, position_y, activity_kind, activity_label,
              activity_started_ms, activity_ends_ms, routine_id,
              routine_version, last_simulated_tick, simulation_level, visible
         FROM npc_agent
        WHERE world_id = $1 AND active AND visible
        ORDER BY npc_id`,
      [worldId],
    );
    return result.rows.map(toView);
  }

  async listPublic(worldId: string): Promise<NpcPublicView[]> {
    const result = await this.#pool.query<NpcDbRow>(
      `SELECT npc_id, display_name, location_id, state,
              policy_version, active, version, updated_at,
              position_x, position_y, activity_kind, activity_label,
              activity_started_ms, activity_ends_ms, routine_id,
              routine_version, last_simulated_tick, simulation_level, visible
         FROM npc_agent
        WHERE world_id = $1 AND active AND visible
        ORDER BY npc_id`,
      [worldId],
    );
    return result.rows.map(toPublicView);
  }

  async getPublic(worldId: string, npcId: string): Promise<NpcPublicView> {
    const result = await this.#pool.query<NpcDbRow>(`${SELECT_AGENT} AND active AND visible`, [
      worldId,
      npcId,
    ]);
    const row = result.rows[0];
    if (row === undefined) throw new Error('npc_not_found');
    return toPublicView(row);
  }

  async get(worldId: string, npcId: string): Promise<NpcAgentView> {
    const result = await this.#pool.query<NpcDbRow>(SELECT_AGENT, [worldId, npcId]);
    const row = result.rows[0];
    if (row === undefined) throw new Error('npc_not_found');
    return toView(row);
  }

  /** Decide sin ejecutar la acción. La decisión queda registrada. */
  async decide(
    worldId: string,
    npcId: string,
    perception: NpcPerception,
  ): Promise<NpcDecisionView> {
    const agent = await this.get(worldId, npcId);
    const normalized: NpcPerception = {
      ...perception,
      locationId: perception.locationId || agent.locationId,
    };
    const decision = decide(agent.state, normalized, NPC_POLICY_V1);
    await this.#pool.query(
      `INSERT INTO npc_decision_log
         (world_id, id, npc_id, decision, perception, policy_version)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6)`,
      [
        worldId,
        randomUUID(),
        npcId,
        JSON.stringify(decision),
        JSON.stringify(normalized),
        decision.policyVersion,
      ],
    );
    return { decision, agent };
  }

  /** Aplica una acción ya validada; nunca acepta acciones privilegiadas. */
  async apply(
    worldId: string,
    npcId: string,
    action: NpcAction,
    nowMs: number,
  ): Promise<NpcAgentView> {
    assertActionAllowed(action);
    const agent = await this.get(worldId, npcId);
    const next = applyAction(agent.state, action, nowMs);
    const result = await this.#pool.query<NpcDbRow>(
      `UPDATE npc_agent
          SET state = $3::jsonb, location_id = $4, version = version + 1, updated_at = now()
        WHERE world_id = $1 AND npc_id = $2 AND version = $5
        RETURNING world_id, npc_id, display_name, location_id, state,
                  policy_version, active, version, updated_at`,
      [worldId, npcId, JSON.stringify(next), next.locationId, agent.version],
    );
    const row = result.rows[0];
    if (row === undefined) throw new Error('npc_version_conflict');
    return toView(row);
  }

  async decisions(worldId: string, npcId: string, limit = 20): Promise<NpcDecisionLog[]> {
    const result = await this.#pool.query<DecisionDbRow>(
      `SELECT id, npc_id, decision, perception, policy_version, created_at
         FROM npc_decision_log
        WHERE world_id = $1 AND npc_id = $2
        ORDER BY created_at DESC
        LIMIT $3`,
      [worldId, npcId, limit],
    );
    return result.rows.map(toLog);
  }
}
