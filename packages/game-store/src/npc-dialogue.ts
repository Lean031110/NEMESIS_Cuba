/**
 * Persistencia del diálogo NPC.
 *
 * La tabla guarda memoria estructurada y una auditoría de IDs, nunca texto.
 * La escritura comprueba el `turn_index` esperado para detectar dos pestañas o
 * reintentos concurrentes en lugar de pisar la conversación.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  decodeMemoryState,
  type DialogueMemoryState,
  type DialogueTurnSource,
} from '@nemesis/dialogue';

export interface DialogueSessionView {
  readonly worldId: string;
  readonly playerId: string;
  readonly npcId: string;
  readonly contentVersion: string;
  readonly turnIndex: number;
  readonly memory: DialogueMemoryState;
}

export interface DialogueTurnLog {
  readonly source: DialogueTurnSource;
  readonly intentId: string | null;
  readonly nodeId: string | null;
  readonly variantId: string | null;
}

export interface SaveDialogueTurnInput {
  readonly worldId: string;
  readonly playerId: string;
  readonly npcId: string;
  readonly expectedTurnIndex: number;
  readonly memory: DialogueMemoryState;
  readonly contentVersion: string;
  readonly turn: DialogueTurnLog;
  readonly nowMs: number;
}

export class DialogueConflictError extends Error {
  override readonly name = 'DialogueConflictError';
}

export interface NpcDialogueFacts {
  readonly npcId: string;
  readonly displayName: string;
  readonly active: boolean;
  readonly placeId: string;
  readonly state: unknown;
  readonly routineDefinition: unknown | null;
  readonly provisions: readonly {
    readonly productId: string;
    readonly units: number;
    readonly updatedAtMs: number;
  }[];
  readonly products: readonly {
    readonly productId: string;
    readonly displayName: string;
    readonly priceMinor: number;
    readonly stockUnits: number;
    readonly updatedAtMs: number;
  }[];
  readonly playerDisplayName: string | null;
  readonly relationshipKind: 'friend' | 'neighbor' | 'blocked' | null;
  /** Vacantes reales del mundo; null si el catálogo laboral no está disponible. */
  readonly work?: {
    readonly vacancies: number;
    readonly professions: readonly string[];
    readonly wageMinor: number | null;
  } | null;
}

interface SessionRow {
  content_version: string;
  memory: unknown;
  turn_index: number;
}

interface NpcRow {
  display_name: string;
  location_id: string;
  state: unknown;
  active: boolean;
  routine_definition: unknown | null;
}

interface ProvisionRow {
  product_id: string;
  units: number | string;
  updated_at: Date | string;
}

interface ProductRow {
  product_id: string;
  display_name: string;
  price_minor: string | number;
  stock_units: string | number;
  updated_at: Date | string;
}

function asInt(value: string | number, label: string): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(parsed)) throw new Error(`${label} no es un entero seguro`);
  return parsed;
}

function asMs(value: Date | string): number {
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(ms)) throw new Error('fecha inválida');
  return ms;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class NpcDialogueStore {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async load(
    worldId: string,
    playerId: string,
    npcId: string,
    nowMs: number,
  ): Promise<DialogueSessionView | null> {
    const result = await this.#pool.query<SessionRow>(
      `SELECT content_version, memory, turn_index
         FROM npc_dialogue_session
        WHERE world_id = $1 AND player_id = $2 AND npc_id = $3`,
      [worldId, playerId, npcId],
    );
    const row = result.rows[0];
    if (row === undefined) return null;
    return {
      worldId,
      playerId,
      npcId,
      contentVersion: row.content_version,
      turnIndex: row.turn_index,
      memory: decodeMemoryState(row.memory, nowMs),
    };
  }

  async save(input: SaveDialogueTurnInput): Promise<void> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await this.#write(client, input);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async #write(client: PoolClient, input: SaveDialogueTurnInput): Promise<void> {
    const nextTurn = input.expectedTurnIndex + 1;
    const updated = await client.query(
      `UPDATE npc_dialogue_session
          SET content_version = $4, memory = $5, turn_index = $6,
              last_turn_at = to_timestamp($7 / 1000.0), updated_at = now()
        WHERE world_id = $1 AND player_id = $2 AND npc_id = $3
          AND turn_index = $8`,
      [
        input.worldId,
        input.playerId,
        input.npcId,
        input.contentVersion,
        JSON.stringify(input.memory),
        nextTurn,
        input.nowMs,
        input.expectedTurnIndex,
      ],
    );
    if (updated.rowCount === 0) {
      if (input.expectedTurnIndex !== 0) throw new DialogueConflictError('turno desactualizado');
      try {
        await client.query(
          `INSERT INTO npc_dialogue_session
             (world_id, player_id, npc_id, content_version, memory, turn_index, last_turn_at)
           VALUES ($1, $2, $3, $4, $5, $6, to_timestamp($7 / 1000.0))`,
          [
            input.worldId,
            input.playerId,
            input.npcId,
            input.contentVersion,
            JSON.stringify(input.memory),
            nextTurn,
            input.nowMs,
          ],
        );
      } catch (error) {
        if (
          typeof error === 'object' &&
          error !== null &&
          (error as { code?: string }).code === '23505'
        ) {
          throw new DialogueConflictError('sesión creada por otra petición');
        }
        throw error;
      }
    }
    await client.query(
      `INSERT INTO npc_dialogue_turn
         (world_id, turn_id, player_id, npc_id, turn_index, source, intent_id, node_id,
          variant_id, content_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        input.worldId,
        randomUUID(),
        input.playerId,
        input.npcId,
        nextTurn,
        input.turn.source,
        input.turn.intentId,
        input.turn.nodeId,
        input.turn.variantId,
        input.contentVersion,
      ],
    );
  }

  async facts(worldId: string, playerId: string, npcId: string): Promise<NpcDialogueFacts | null> {
    const npcResult = await this.#pool.query<NpcRow>(
      `SELECT a.display_name, a.location_id, a.state, a.active, r.definition AS routine_definition
         FROM npc_agent a
         LEFT JOIN LATERAL (
           SELECT definition
             FROM npc_routine
            WHERE world_id = a.world_id AND npc_id = a.npc_id AND active
            ORDER BY version DESC
            LIMIT 1
         ) r ON true
        WHERE a.world_id = $1 AND a.npc_id = $2`,
      [worldId, npcId],
    );
    const npc = npcResult.rows[0];
    if (npc === undefined) return null;

    const [provisions, products, player, relationship, work] = await Promise.all([
      this.#pool.query<ProvisionRow>(
        `SELECT product_id, units, updated_at FROM npc_provision
          WHERE world_id = $1 AND npc_id = $2 ORDER BY product_id`,
        [worldId, npcId],
      ),
      this.#pool.query<ProductRow>(
        `SELECT product_id, display_name, price_minor, stock_units, updated_at
           FROM economy_state_product
          WHERE world_id = $1 AND active
          ORDER BY product_id`,
        [worldId],
      ),
      UUID_PATTERN.test(playerId)
        ? this.#pool.query<{ name: string }>(
            `SELECT name FROM character
              WHERE world_id = $1 AND character_id = $2::uuid`,
            [worldId, playerId],
          )
        : Promise.resolve({ rows: [] as { name: string }[] }),
      this.#pool.query<{ kind: 'friend' | 'neighbor' | 'blocked' }>(
        `SELECT kind FROM game_relationship
          WHERE world_id = $1 AND owner_id = $2 AND target_id = $3
          ORDER BY CASE kind WHEN 'blocked' THEN 0 WHEN 'friend' THEN 1 ELSE 2 END
          LIMIT 1`,
        [worldId, playerId, npcId],
      ),
      this.#pool.query<{
        vacancies: string | number;
        professions: string[] | null;
        wage_minor: string | number | null;
      }>(
        `SELECT COALESCE(SUM(GREATEST(positions - filled, 0)), 0)::int AS vacancies,
                array_agg(DISTINCT profession ORDER BY profession) AS professions,
                MIN(wage_minor)::text AS wage_minor
           FROM economy_job
          WHERE world_id = $1 AND status <> 'closed' AND positions > filled`,
        [worldId],
      ),
    ]);

    return {
      npcId,
      displayName: npc.display_name,
      active: npc.active,
      placeId: npc.location_id,
      state: npc.state,
      routineDefinition: npc.routine_definition,
      provisions: provisions.rows.map((row) => ({
        productId: row.product_id,
        units: asInt(row.units, 'provision.units'),
        updatedAtMs: asMs(row.updated_at),
      })),
      products: products.rows.map((row) => ({
        productId: row.product_id,
        displayName: row.display_name,
        priceMinor: asInt(row.price_minor, 'product.price_minor'),
        stockUnits: asInt(row.stock_units, 'product.stock_units'),
        updatedAtMs: asMs(row.updated_at),
      })),
      playerDisplayName: player.rows[0]?.name ?? null,
      relationshipKind: relationship.rows[0]?.kind ?? null,
      work: (() => {
        const row = work.rows[0];
        if (row === undefined) return null;
        const vacancies = asInt(row.vacancies, 'work.vacancies');
        if (vacancies === 0) return null;
        return {
          vacancies,
          professions: row.professions ?? [],
          wageMinor: row.wage_minor === null ? null : asInt(row.wage_minor, 'work.wage_minor'),
        };
      })(),
    };
  }
}
