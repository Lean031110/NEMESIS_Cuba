import type { Pool, PoolClient } from 'pg';
import type { NotificationEventPort } from '@nemesis/notifications';
import {
  assertMissionWindow,
  missionAvailability,
  type MissionAvailability,
} from '@nemesis/domain';

export type MissionCondition =
  | { readonly type: 'purchase_count'; readonly min: number }
  | { readonly type: 'siesta_count'; readonly min: number }
  | { readonly type: 'visit_count'; readonly min: number }
  | { readonly type: 'movement_count'; readonly min: number }
  | { readonly type: 'inventory_units'; readonly productId: string; readonly min: number }
  | { readonly type: 'food_consumption_count'; readonly min: number };

export interface MissionDefinition {
  readonly worldId: string;
  readonly missionId: string;
  readonly title: string;
  readonly description: string;
  readonly condition: MissionCondition;
  readonly rewardCupMinor: number;
  readonly active: boolean;
  readonly version: number;
  readonly startsAtMs: number | null;
  readonly expiresAtMs: number | null;
}

export interface MissionProgressView extends MissionDefinition {
  readonly current: number;
  readonly target: number;
  readonly completed: boolean;
  readonly availability: MissionAvailability;
  readonly available: boolean;
  readonly claimStatus: 'none' | 'pending' | 'paid';
  readonly journalId: string | null;
}

export interface MissionClaimView {
  readonly missionId: string;
  readonly status: 'paid';
  readonly rewardCupMinor: number;
  readonly journalId: string | null;
  readonly balances: { CUP: number; NEM: number; 'CUP-R': number } | null;
  readonly replayed: boolean;
}

export interface MissionRewardPort {
  grantReward(request: {
    worldId: string;
    characterId: string;
    amountMinor: number;
    idempotencyKey: string;
    reason: string;
  }): Promise<{
    journalId: string;
    amountMinor: number;
    balances: { CUP: number; NEM: number; 'CUP-R': number };
    replayed: boolean;
  }>;
}

export interface MissionUpsertInput {
  readonly worldId: string;
  readonly missionId: string;
  readonly title: string;
  readonly description?: string;
  readonly condition: MissionCondition;
  readonly rewardCupMinor?: number;
  readonly active?: boolean;
  readonly startsAtMs?: number | null;
  readonly expiresAtMs?: number | null;
}

/**
 * Objetivos tutoriales continuos. No pagan CUP para no crear una fuente sin
 * presupuesto; su función es orientar al jugador y demostrar el progreso real.
 */
export const TUTORIAL_MISSION_CATALOG: readonly Omit<MissionUpsertInput, 'worldId'>[] = [
  {
    missionId: 'primer-paseo',
    title: 'Primer paseo',
    description: 'Muévete una vez por el barrio.',
    condition: { type: 'movement_count', min: 1 },
    rewardCupMinor: 0,
  },
  {
    missionId: 'primera-interaccion',
    title: 'Primera interacción',
    description: 'Visita el perfil de otro vecino.',
    condition: { type: 'visit_count', min: 1 },
    rewardCupMinor: 0,
  },
  {
    missionId: 'primera-siesta',
    title: 'Un respiro',
    description: 'Inicia una siesta de 30 segundos.',
    condition: { type: 'siesta_count', min: 1 },
    rewardCupMinor: 0,
  },
  {
    missionId: 'primera-compra',
    title: 'La bodega',
    description: 'Compra al menos un producto.',
    condition: { type: 'purchase_count', min: 1 },
    rewardCupMinor: 0,
  },
  {
    missionId: 'primera-comida',
    title: 'Algo al estómago',
    description: 'Consume un alimento de tu inventario.',
    condition: { type: 'food_consumption_count', min: 1 },
    rewardCupMinor: 0,
  },
];

interface MissionRow {
  world_id: string;
  mission_id: string;
  title: string;
  description: string;
  condition: MissionCondition;
  reward_cup_minor: string;
  active: boolean;
  version: string;
  starts_at_ms: string | null;
  expires_at_ms: string | null;
}

interface ClaimRow {
  status: 'pending' | 'paid';
  reward_cup_minor: string;
  journal_id: string | null;
}

export class MissionError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'MissionError';
    this.code = code;
  }
}

function assertCondition(value: unknown): asserts value is MissionCondition {
  if (typeof value !== 'object' || value === null) {
    throw new MissionError('invalid_condition', 'la condición debe ser un objeto');
  }
  const condition = value as Record<string, unknown>;
  const type = condition['type'];
  if (
    type !== 'purchase_count' &&
    type !== 'siesta_count' &&
    type !== 'visit_count' &&
    type !== 'movement_count' &&
    type !== 'inventory_units' &&
    type !== 'food_consumption_count'
  ) {
    throw new MissionError('invalid_condition', 'tipo de condición no soportado');
  }
  const min = condition['min'];
  if (!Number.isSafeInteger(min) || (min as number) < 1) {
    throw new MissionError('invalid_condition', 'min debe ser un entero >= 1');
  }
  if (type === 'inventory_units') {
    const productId = condition['productId'];
    if (typeof productId !== 'string' || !/^[a-z0-9][a-z0-9_-]{1,63}$/.test(productId)) {
      throw new MissionError('invalid_condition', 'productId inválido');
    }
  }
}

function targetOf(condition: MissionCondition): number {
  return condition.min;
}

function toDefinition(row: MissionRow): MissionDefinition {
  return {
    worldId: row.world_id,
    missionId: row.mission_id,
    title: row.title,
    description: row.description,
    condition: row.condition,
    rewardCupMinor: Number(row.reward_cup_minor),
    active: row.active,
    version: Number(row.version),
    startsAtMs: row.starts_at_ms === null ? null : Number(row.starts_at_ms),
    expiresAtMs: row.expires_at_ms === null ? null : Number(row.expires_at_ms),
  };
}

const SELECT_MISSION = `SELECT world_id, mission_id, title, description, condition,
                               reward_cup_minor, active, version, starts_at_ms, expires_at_ms
                        FROM game_mission WHERE world_id = $1 AND mission_id = $2`;

export interface MissionStoreOptions {
  readonly pool: Pool;
  readonly rewards?: MissionRewardPort;
  /** Puerto durable de notificaciones; ausente en pruebas unitarias. */
  readonly notifications?: NotificationEventPort;
  /** Reloj autoritativo inyectable; por defecto Date.now(). */
  readonly now?: () => number;
}

export class MissionStore {
  readonly #pool: Pool;
  readonly #rewards: MissionRewardPort | undefined;
  readonly #notifications: NotificationEventPort | undefined;
  readonly #now: () => number;

  constructor(options: MissionStoreOptions) {
    this.#pool = options.pool;
    this.#rewards = options.rewards;
    this.#notifications = options.notifications;
    this.#now = options.now ?? (() => Date.now());
  }

  async upsert(input: MissionUpsertInput): Promise<MissionDefinition> {
    assertCondition(input.condition);
    const reward = input.rewardCupMinor ?? 0;
    if (!Number.isSafeInteger(reward) || reward < 0) {
      throw new MissionError('invalid_reward', 'la recompensa debe ser un entero >= 0');
    }
    const startsAtMs = input.startsAtMs ?? null;
    const expiresAtMs = input.expiresAtMs ?? null;
    try {
      assertMissionWindow({ startsAtMs, expiresAtMs });
    } catch (error) {
      throw new MissionError(
        'invalid_window',
        error instanceof Error ? error.message : 'ventana de misión inválida',
      );
    }
    const result = await this.#pool.query<MissionRow>(
      `INSERT INTO game_mission
         (world_id, mission_id, title, description, condition, reward_cup_minor, active,
          starts_at_ms, expires_at_ms)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)
       ON CONFLICT (world_id, mission_id) DO UPDATE
         SET title = EXCLUDED.title,
             description = EXCLUDED.description,
             condition = EXCLUDED.condition,
             reward_cup_minor = EXCLUDED.reward_cup_minor,
             active = EXCLUDED.active,
             starts_at_ms = EXCLUDED.starts_at_ms,
             expires_at_ms = EXCLUDED.expires_at_ms,
             version = game_mission.version + 1,
             updated_at = now()
       RETURNING world_id, mission_id, title, description, condition,
                 reward_cup_minor, active, version, starts_at_ms, expires_at_ms`,
      [
        input.worldId,
        input.missionId,
        input.title,
        input.description ?? '',
        JSON.stringify(input.condition),
        reward,
        input.active ?? true,
        startsAtMs,
        expiresAtMs,
      ],
    );
    const row = result.rows[0];
    if (row === undefined) throw new MissionError('mission_not_saved', 'no se guardó la misión');
    return toDefinition(row);
  }

  async ensureTutorialMissions(worldId: string): Promise<MissionDefinition[]> {
    for (const mission of TUTORIAL_MISSION_CATALOG) {
      await this.#pool.query(
        `INSERT INTO game_mission
           (world_id, mission_id, title, description, condition, reward_cup_minor, active)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, true)
         ON CONFLICT (world_id, mission_id) DO NOTHING`,
        [
          worldId,
          mission.missionId,
          mission.title,
          mission.description ?? '',
          JSON.stringify(mission.condition),
          mission.rewardCupMinor ?? 0,
        ],
      );
    }
    return this.definitions(worldId);
  }

  async definitions(worldId: string): Promise<MissionDefinition[]> {
    const result = await this.#pool.query<MissionRow>(
      `SELECT world_id, mission_id, title, description, condition,
              reward_cup_minor, active, version, starts_at_ms, expires_at_ms
         FROM game_mission WHERE world_id = $1 ORDER BY mission_id`,
      [worldId],
    );
    return result.rows.map(toDefinition);
  }

  async list(worldId: string, characterId: string): Promise<MissionProgressView[]> {
    const definitions = await this.#pool.query<MissionRow>(
      `SELECT world_id, mission_id, title, description, condition,
              reward_cup_minor, active, version, starts_at_ms, expires_at_ms
         FROM game_mission WHERE world_id = $1 AND active ORDER BY mission_id`,
      [worldId],
    );
    const claims = await this.#pool.query<ClaimRow & { mission_id: string }>(
      `SELECT mission_id, status, reward_cup_minor, journal_id
         FROM game_mission_claim WHERE world_id = $1 AND character_id = $2`,
      [worldId, characterId],
    );
    const claimByMission = new Map(claims.rows.map((row) => [row.mission_id, row]));
    const nowMs = this.#now();
    const items: MissionProgressView[] = [];
    for (const row of definitions.rows) {
      const definition = toDefinition(row);
      const current = await this.#progress(this.#pool, worldId, characterId, definition.condition);
      const claim = claimByMission.get(definition.missionId);
      const availability = missionAvailability(definition, nowMs);
      items.push({
        ...definition,
        current,
        target: targetOf(definition.condition),
        completed: current >= targetOf(definition.condition),
        availability,
        available: availability === 'available',
        claimStatus: claim?.status ?? 'none',
        journalId: claim?.journal_id ?? null,
      });
    }
    return items;
  }

  async claim(worldId: string, characterId: string, missionId: string): Promise<MissionClaimView> {
    const prepared = await this.#prepareClaim(worldId, characterId, missionId);
    if (prepared.rewardCupMinor === 0) {
      await this.#markPaid(worldId, characterId, missionId, null, 0);
      return {
        missionId,
        status: 'paid',
        rewardCupMinor: 0,
        journalId: null,
        balances: null,
        replayed: prepared.replayed,
      };
    }
    if (this.#rewards === undefined) {
      throw new MissionError('reward_unavailable', 'no hay puerto económico configurado');
    }
    const reward = await this.#rewards.grantReward({
      worldId,
      characterId,
      amountMinor: prepared.rewardCupMinor,
      idempotencyKey: `mission:${worldId}:${characterId}:${missionId}`,
      reason: `misión ${missionId}`,
    });
    await this.#markPaid(
      worldId,
      characterId,
      missionId,
      reward.journalId,
      prepared.rewardCupMinor,
    );
    return {
      missionId,
      status: 'paid',
      rewardCupMinor: prepared.rewardCupMinor,
      journalId: reward.journalId,
      balances: reward.balances,
      replayed: prepared.replayed || reward.replayed,
    };
  }

  async claims(
    worldId: string,
    characterId: string,
  ): Promise<
    {
      missionId: string;
      status: string;
      rewardCupMinor: number;
      journalId: string | null;
      claimedAt: string;
    }[]
  > {
    const result = await this.#pool.query<ClaimRow & { mission_id: string; claimed_at: Date }>(
      `SELECT mission_id, status, reward_cup_minor, journal_id, claimed_at
         FROM game_mission_claim WHERE world_id = $1 AND character_id = $2
        ORDER BY claimed_at DESC`,
      [worldId, characterId],
    );
    return result.rows.map((row) => ({
      missionId: row.mission_id,
      status: row.status,
      rewardCupMinor: Number(row.reward_cup_minor),
      journalId: row.journal_id,
      claimedAt: row.claimed_at.toISOString(),
    }));
  }

  async #prepareClaim(
    worldId: string,
    characterId: string,
    missionId: string,
  ): Promise<{ rewardCupMinor: number; replayed: boolean }> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      // Serializa el primer reclamo por mundo + personaje + misión. Sin esto,
      // dos INSERT concurrentes sobre una fila inexistente chocan y una de las
      // respuestas pierde la idempotencia del premio.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))', [
        worldId,
        `${characterId}:${missionId}`,
      ]);
      const missionResult = await client.query<MissionRow>(SELECT_MISSION, [worldId, missionId]);
      const mission = missionResult.rows[0];
      if (mission === undefined || !mission.active) {
        throw new MissionError('mission_not_found', 'misión no encontrada o inactiva');
      }
      const existing = await client.query<ClaimRow>(
        `SELECT status, reward_cup_minor, journal_id
           FROM game_mission_claim
          WHERE world_id = $1 AND character_id = $2 AND mission_id = $3
          FOR UPDATE`,
        [worldId, characterId, missionId],
      );
      const claim = existing.rows[0];
      if (claim !== undefined) {
        await client.query('COMMIT');
        return { rewardCupMinor: Number(claim.reward_cup_minor), replayed: true };
      }
      const definition = toDefinition(mission);
      const availability = missionAvailability(definition, this.#now());
      if (availability === 'scheduled') {
        throw new MissionError('mission_not_available', 'la misión aún no está disponible');
      }
      if (availability === 'expired') {
        throw new MissionError('mission_expired', 'la misión ha caducado');
      }
      const current = await this.#progress(client, worldId, characterId, definition.condition);
      if (current < targetOf(definition.condition)) {
        throw new MissionError('mission_not_completed', 'la condición aún no se cumple');
      }
      await client.query(
        `INSERT INTO game_mission_claim
           (world_id, character_id, mission_id, status, reward_cup_minor)
         VALUES ($1, $2, $3, 'pending', $4)`,
        [worldId, characterId, missionId, definition.rewardCupMinor],
      );
      await client.query('COMMIT');
      return { rewardCupMinor: definition.rewardCupMinor, replayed: false };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async #markPaid(
    worldId: string,
    characterId: string,
    missionId: string,
    journalId: string | null,
    rewardCupMinor: number,
  ): Promise<void> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE game_mission_claim
            SET status = 'paid', journal_id = $4, paid_at = now(), version = version + 1
          WHERE world_id = $1 AND character_id = $2 AND mission_id = $3`,
        [worldId, characterId, missionId, journalId],
      );
      if (this.#notifications !== undefined) {
        const mission = await client.query<{ title: string }>(
          `SELECT title FROM game_mission WHERE world_id = $1 AND mission_id = $2`,
          [worldId, missionId],
        );
        await this.#notifications.publish(client, {
          worldId,
          eventType: 'mission.claimed',
          actorId: characterId,
          aggregateId: missionId,
          dedupeKey: `mission-claim:${worldId}:${characterId}:${missionId}`,
          payload: {
            missionId,
            characterId,
            missionTitle: mission.rows[0]?.title ?? 'Misión',
            rewardCupMinor,
            journalId,
          },
        });
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async #progress(
    client: Pool | PoolClient,
    worldId: string,
    characterId: string,
    condition: MissionCondition,
  ): Promise<number> {
    switch (condition.type) {
      case 'purchase_count': {
        const row = await client.query<{ n: string }>(
          `SELECT count(*)::text AS n FROM economy_state_purchase
            WHERE world_id = $1 AND character_id = $2`,
          [worldId, characterId],
        );
        return Number(row.rows[0]?.n ?? 0);
      }
      case 'siesta_count': {
        const row = await client.query<{ n: string }>(
          `SELECT count(*)::text AS n FROM game_audit_log
            WHERE world_id = $1 AND actor_id = $2 AND action = 'game.life.siesta.start'`,
          [worldId, characterId],
        );
        return Number(row.rows[0]?.n ?? 0);
      }
      case 'visit_count': {
        const row = await client.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM game_profile_visit WHERE world_id=$1 AND visitor_id=$2',
          [worldId, characterId],
        );
        return Number(row.rows[0]?.n ?? 0);
      }
      case 'movement_count': {
        const row = await client.query<{ n: string }>(
          `SELECT count(*)::text AS n FROM player_movement_event
            WHERE world_id = $1 AND player_id = $2 AND distance_milli > 0
           UNION ALL SELECT count(*)::text FROM player_movement_route
            WHERE world_id = $1 AND player_id = $2 AND travelled_milli > 0`,
          [worldId, characterId],
        );
        return row.rows.reduce((total, entry) => total + Number(entry.n), 0);
      }
      case 'inventory_units': {
        const row = await client.query<{ units: string }>(
          `SELECT units::text AS units FROM economy_inventory
            WHERE world_id = $1 AND owner_kind = 'character' AND owner_id = $2 AND product_id = $3`,
          [worldId, characterId, condition.productId],
        );
        return Number(row.rows[0]?.units ?? 0);
      }
      case 'food_consumption_count': {
        const row = await client.query<{ n: string }>(
          `SELECT count(*)::text AS n FROM game_food_consumption
            WHERE world_id = $1 AND character_id = $2 AND status = 'committed'`,
          [worldId, characterId],
        );
        return Number(row.rows[0]?.n ?? 0);
      }
    }
  }
}
