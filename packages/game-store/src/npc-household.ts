import type { Pool } from 'pg';

export interface NpcHouseholdMemberView {
  readonly npcId: string;
  readonly displayName: string;
  readonly role: string;
}

export interface NpcHouseholdView {
  readonly worldId: string;
  readonly householdId: string;
  readonly displayName: string;
  readonly homePlaceId: string;
  readonly members: readonly NpcHouseholdMemberView[];
}

export interface NpcHouseholdSeed {
  readonly householdId: string;
  readonly displayName: string;
  readonly homePlaceId: string;
  readonly members: readonly { readonly npcId: string; readonly role: string }[];
}

/**
 * Hogares del primer barrio. Son unidades domésticas persistidas, no una
 * cohorte agregada: cada miembro conserva su propio NPC, cartera y rutina.
 */
export const FIRST_NEIGHBORHOOD_HOUSEHOLDS: readonly NpcHouseholdSeed[] = Object.freeze([
  Object.freeze({
    householdId: 'hogar-marta',
    displayName: 'Hogar de Marta',
    homePlaceId: 'casa-de-barrio',
    members: Object.freeze([
      { npcId: 'npc-marta-bodega', role: 'jefe_de_hogar' },
      { npcId: 'npc-ernesto-escuela', role: 'adulto' },
      { npcId: 'npc-lucia-estudiante', role: 'estudiante' },
    ]),
  }),
  Object.freeze({
    householdId: 'hogar-nena',
    displayName: 'Hogar de Nena',
    homePlaceId: 'casa-de-barrio',
    members: Object.freeze([
      { npcId: 'npc-nena-parque', role: 'jefa_de_hogar' },
      { npcId: 'npc-yolanda-consultorio', role: 'adulta' },
      { npcId: 'npc-pablo-musico', role: 'adulto' },
    ]),
  }),
]);

export async function seedFirstNeighborhoodHouseholds(pool: Pool, worldId: string): Promise<void> {
  for (const household of FIRST_NEIGHBORHOOD_HOUSEHOLDS) {
    await pool.query(
      `INSERT INTO npc_household (world_id, household_id, display_name, home_place_id, metadata)
       VALUES ($1, $2, $3, $4, '{"testOnly":true}'::jsonb)
       ON CONFLICT (world_id, household_id) DO NOTHING`,
      [worldId, household.householdId, household.displayName, household.homePlaceId],
    );
    for (const member of household.members) {
      await pool.query(
        `INSERT INTO npc_household_member (world_id, household_id, npc_id, role)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (world_id, npc_id) DO NOTHING`,
        [worldId, household.householdId, member.npcId, member.role],
      );
    }
  }
}

export class NpcHouseholdStore {
  readonly #pool: Pool;

  constructor(options: { readonly pool: Pool }) {
    this.#pool = options.pool;
  }

  async listHouseholds(worldId: string): Promise<NpcHouseholdView[]> {
    const result = await this.#pool.query<{
      household_id: string;
      display_name: string;
      home_place_id: string;
      npc_id: string | null;
      member_name: string | null;
      role: string | null;
    }>(
      `SELECT household.household_id, household.display_name, household.home_place_id,
              member.npc_id, agent.display_name AS member_name, member.role
         FROM npc_household household
         LEFT JOIN npc_household_member member
           ON member.world_id = household.world_id
          AND member.household_id = household.household_id
         LEFT JOIN npc_agent agent
           ON agent.world_id = member.world_id AND agent.npc_id = member.npc_id
        WHERE household.world_id = $1
        ORDER BY household.household_id, member.role, member.npc_id`,
      [worldId],
    );
    const byId = new Map<string, NpcHouseholdView & { members: NpcHouseholdMemberView[] }>();
    for (const row of result.rows) {
      let view = byId.get(row.household_id);
      if (view === undefined) {
        view = {
          worldId,
          householdId: row.household_id,
          displayName: row.display_name,
          homePlaceId: row.home_place_id,
          members: [],
        };
        byId.set(row.household_id, view);
      }
      if (row.npc_id !== null && row.member_name !== null && row.role !== null) {
        view.members.push({ npcId: row.npc_id, displayName: row.member_name, role: row.role });
      }
    }
    return [...byId.values()];
  }

  async householdForNpc(worldId: string, npcId: string): Promise<NpcHouseholdView | null> {
    const result = await this.#pool.query<{ household_id: string }>(
      `SELECT household_id FROM npc_household_member
        WHERE world_id = $1 AND npc_id = $2`,
      [worldId, npcId],
    );
    const householdId = result.rows[0]?.household_id;
    if (householdId === undefined) return null;
    const households = await this.listHouseholds(worldId);
    return households.find((household) => household.householdId === householdId) ?? null;
  }
}
