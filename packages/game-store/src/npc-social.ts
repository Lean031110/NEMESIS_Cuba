import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  applySocialEvent,
  bondLevel,
  createBond,
  type BondLevel,
  type SocialBond,
} from '@nemesis/npc';

export interface SocialConversationInput {
  readonly worldId: string;
  readonly fromNpcId: string;
  readonly toNpcId: string;
  readonly cycleKey: string;
  readonly placeId: string;
  readonly nowMs: number;
}

export interface SocialConversationResult {
  readonly partnerId: string;
  readonly level: BondLevel;
  readonly familiarity: number;
  readonly trust: number;
  readonly affinity: number;
  readonly conflict: number;
  readonly meetings: number;
  readonly eventId: string;
}

export interface SocialBondView extends SocialConversationResult {
  readonly direction: 'outgoing' | 'incoming';
  readonly lastEventAtMs: number;
  readonly dayKey: string;
}

interface BondRow {
  from_npc_id: string;
  to_npc_id: string;
  familiarity: string;
  trust: string;
  affinity: string;
  conflict: string;
  meetings: number;
  last_event_at_ms: string;
  day_key: string;
  daily_positive_gain: string;
  seen_event_ids: string[];
}

function toBond(row: BondRow): SocialBond {
  return {
    fromId: row.from_npc_id,
    toId: row.to_npc_id,
    familiarity: Number(row.familiarity),
    trust: Number(row.trust),
    affinity: Number(row.affinity),
    conflict: Number(row.conflict),
    meetings: row.meetings,
    lastEventAtMs: Number(row.last_event_at_ms),
    dayKey: row.day_key,
    dailyPositiveGain: Number(row.daily_positive_gain),
    seenEventIds: row.seen_event_ids,
  };
}

async function lockPair(
  client: PoolClient,
  worldId: string,
  left: string,
  right: string,
): Promise<void> {
  const [first, second] = left < right ? [left, right] : [right, left];
  await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
    `${worldId}:social:${first}:${second}`,
  ]);
}

async function loadBond(
  client: PoolClient,
  worldId: string,
  fromNpcId: string,
  toNpcId: string,
): Promise<SocialBond | null> {
  const result = await client.query<BondRow>(
    `SELECT from_npc_id, to_npc_id, familiarity, trust, affinity, conflict,
            meetings, last_event_at_ms, day_key, daily_positive_gain, seen_event_ids
       FROM npc_social_bond
      WHERE world_id = $1 AND from_npc_id = $2 AND to_npc_id = $3
      FOR UPDATE`,
    [worldId, fromNpcId, toNpcId],
  );
  const row = result.rows[0];
  return row === undefined ? null : toBond(row);
}

async function saveBond(client: PoolClient, worldId: string, bond: SocialBond): Promise<void> {
  await client.query(
    `INSERT INTO npc_social_bond
       (world_id, from_npc_id, to_npc_id, familiarity, trust, affinity, conflict,
        meetings, last_event_at_ms, day_key, daily_positive_gain, seen_event_ids,
        version, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, 1, now())
     ON CONFLICT (world_id, from_npc_id, to_npc_id) DO UPDATE
       SET familiarity = EXCLUDED.familiarity,
           trust = EXCLUDED.trust,
           affinity = EXCLUDED.affinity,
           conflict = EXCLUDED.conflict,
           meetings = EXCLUDED.meetings,
           last_event_at_ms = EXCLUDED.last_event_at_ms,
           day_key = EXCLUDED.day_key,
           daily_positive_gain = EXCLUDED.daily_positive_gain,
           seen_event_ids = EXCLUDED.seen_event_ids,
           version = npc_social_bond.version + 1,
           updated_at = now()`,
    [
      worldId,
      bond.fromId,
      bond.toId,
      bond.familiarity,
      bond.trust,
      bond.affinity,
      bond.conflict,
      bond.meetings,
      bond.lastEventAtMs,
      bond.dayKey,
      bond.dailyPositiveGain,
      JSON.stringify(bond.seenEventIds),
    ],
  );
}

/**
 * Registra una conversación verificada en ambos sentidos.
 *
 * Debe ejecutarse con el mismo `PoolClient` que la acción del NPC: si la
 * transacción falla, el vínculo y la auditoría se revierten juntos. El lock por
 * pareja evita que dos NPC co-locados se pisen el presupuesto diario.
 */
export async function recordSocialConversation(
  client: PoolClient,
  input: SocialConversationInput,
): Promise<SocialConversationResult> {
  if (input.fromNpcId === input.toNpcId) {
    throw new Error('una conversación necesita dos NPC distintos');
  }
  await lockPair(client, input.worldId, input.fromNpcId, input.toNpcId);

  const outgoing = await loadBond(client, input.worldId, input.fromNpcId, input.toNpcId);
  const incoming = await loadBond(client, input.worldId, input.toNpcId, input.fromNpcId);
  const outgoingEventId = `social:${input.worldId}:${input.cycleKey}:${input.fromNpcId}:${input.toNpcId}`;
  const incomingEventId = `social:${input.worldId}:${input.cycleKey}:${input.toNpcId}:${input.fromNpcId}`;

  const encounterBase = outgoing ?? createBond(input.fromNpcId, input.toNpcId, input.nowMs);
  const nextOutgoing = applySocialEvent(
    applySocialEvent(encounterBase, {
      eventId: `${outgoingEventId}:meeting`,
      kind: 'meeting',
      occurredAtMs: input.nowMs,
      verified: true,
    }),
    {
      eventId: outgoingEventId,
      kind: 'conversation',
      occurredAtMs: input.nowMs,
      verified: true,
    },
  );
  const reverseBase = incoming ?? createBond(input.toNpcId, input.fromNpcId, input.nowMs);
  const nextIncoming = applySocialEvent(
    applySocialEvent(reverseBase, {
      eventId: `${incomingEventId}:meeting`,
      kind: 'meeting',
      occurredAtMs: input.nowMs,
      verified: true,
    }),
    {
      eventId: incomingEventId,
      kind: 'conversation',
      occurredAtMs: input.nowMs,
      verified: true,
    },
  );
  if (nextOutgoing !== outgoing) await saveBond(client, input.worldId, nextOutgoing);
  if (nextIncoming !== incoming) await saveBond(client, input.worldId, nextIncoming);

  const level = bondLevel(nextOutgoing);
  const [npcA, npcB] =
    input.fromNpcId < input.toNpcId
      ? [input.fromNpcId, input.toNpcId]
      : [input.toNpcId, input.fromNpcId];
  await client.query(
    `INSERT INTO npc_social_encounter
       (world_id, encounter_id, cycle_key, npc_a_id, npc_b_id, place_id, outcome,
        bond_level, event_id, payload)
     VALUES ($1, $2, $3, $4, $5, $6, 'conversation', $7, $8, $9::jsonb)
     ON CONFLICT (world_id, cycle_key, npc_a_id, npc_b_id) DO NOTHING`,
    [
      input.worldId,
      randomUUID(),
      input.cycleKey,
      npcA,
      npcB,
      input.placeId,
      level,
      outgoingEventId,
      JSON.stringify({
        familiarity: nextOutgoing.familiarity,
        trust: nextOutgoing.trust,
        affinity: nextOutgoing.affinity,
        conflict: nextOutgoing.conflict,
      }),
    ],
  );

  return {
    partnerId: input.toNpcId,
    level,
    familiarity: nextOutgoing.familiarity,
    trust: nextOutgoing.trust,
    affinity: nextOutgoing.affinity,
    conflict: nextOutgoing.conflict,
    meetings: nextOutgoing.meetings,
    eventId: outgoingEventId,
  };
}

export class NpcSocialStore {
  readonly #pool: Pool;

  constructor(options: { readonly pool: Pool }) {
    this.#pool = options.pool;
  }

  async listBonds(worldId: string, npcId: string, limit = 20): Promise<SocialBondView[]> {
    const result = await this.#pool.query<BondRow>(
      `SELECT from_npc_id, to_npc_id, familiarity, trust, affinity, conflict,
              meetings, last_event_at_ms, day_key, daily_positive_gain, seen_event_ids
         FROM npc_social_bond
        WHERE world_id = $1 AND (from_npc_id = $2 OR to_npc_id = $2)
        ORDER BY familiarity DESC, trust DESC, from_npc_id, to_npc_id
        LIMIT $3`,
      [worldId, npcId, Math.min(100, Math.max(1, limit))],
    );
    return result.rows.map((row) => {
      const bond = toBond(row);
      const outgoing = bond.fromId === npcId;
      const partnerId = outgoing ? bond.toId : bond.fromId;
      return {
        partnerId,
        direction: outgoing ? 'outgoing' : 'incoming',
        level: bondLevel(bond),
        familiarity: bond.familiarity,
        trust: bond.trust,
        affinity: bond.affinity,
        conflict: bond.conflict,
        meetings: bond.meetings,
        eventId: bond.seenEventIds[0] ?? '',
        lastEventAtMs: bond.lastEventAtMs,
        dayKey: bond.dayKey,
      };
    });
  }

  async recentEncounters(
    worldId: string,
    limit = 20,
  ): Promise<
    {
      encounterId: string;
      cycleKey: string;
      npcAId: string;
      npcBId: string;
      placeId: string;
      level: string;
      occurredAt: string;
    }[]
  > {
    const result = await this.#pool.query<{
      encounter_id: string;
      cycle_key: string;
      npc_a_id: string;
      npc_b_id: string;
      place_id: string;
      bond_level: string;
      occurred_at: Date;
    }>(
      `SELECT encounter_id, cycle_key, npc_a_id, npc_b_id, place_id, bond_level, occurred_at
         FROM npc_social_encounter
        WHERE world_id = $1
        ORDER BY occurred_at DESC
        LIMIT $2`,
      [worldId, Math.min(100, Math.max(1, limit))],
    );
    return result.rows.map((row) => ({
      encounterId: row.encounter_id,
      cycleKey: row.cycle_key,
      npcAId: row.npc_a_id,
      npcBId: row.npc_b_id,
      placeId: row.place_id,
      level: row.bond_level,
      occurredAt: row.occurred_at.toISOString(),
    }));
  }
}
