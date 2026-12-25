import type { Pool, PoolClient } from 'pg';
import {
  BARRIO_STORYLETS,
  NARRATIVE_POLICY_V1,
  initialNarrativeState,
  selectNarrativeBeat,
  type NarrativeState,
  type Storylet,
} from '@nemesis/narrative';
import { eventIdFor, type JsonValue } from '@nemesis/runtime';

export interface NarrativeStoreOptions {
  readonly pool: Pool;
  readonly storylets?: readonly Storylet[];
}

export interface NarrativeBeatView {
  readonly beatKey: string;
  readonly turn: number;
  readonly storyletId: string;
  readonly title: string;
  readonly summary: string;
  readonly placeId: string;
  readonly actorIds: readonly string[];
  readonly tags: readonly string[];
  readonly tensionBefore: number;
  readonly tensionAfter: number;
  readonly reason: string;
  readonly occurredAt: string;
}

export interface NarrativeStateView {
  readonly worldId: string;
  readonly turn: number;
  readonly tension: number;
  readonly lastStoryletId: string | null;
  readonly recentStoryletIds: readonly string[];
  readonly counters: Readonly<Record<string, number>>;
  readonly flags: Readonly<Record<string, boolean>>;
  readonly arcs: Readonly<Record<string, number>>;
  readonly contentVersion: string;
}

interface StateRow {
  state: NarrativeState;
  content_version: string;
}

interface BeatRow {
  beat_key: string;
  turn: number;
  storylet_id: string;
  title: string;
  summary: string;
  place_id: string;
  actor_ids: string[];
  tags: string[];
  tension_before: string;
  tension_after: string;
  reason: string;
  occurred_at: Date;
}

interface ContextRow {
  location_id: string;
  actor_ids: string[];
}

function beatView(row: BeatRow): NarrativeBeatView {
  return {
    beatKey: row.beat_key,
    turn: row.turn,
    storyletId: row.storylet_id,
    title: row.title,
    summary: row.summary,
    placeId: row.place_id,
    actorIds: row.actor_ids,
    tags: row.tags,
    tensionBefore: Number(row.tension_before),
    tensionAfter: Number(row.tension_after),
    reason: row.reason,
    occurredAt: row.occurred_at.toISOString(),
  };
}

/**
 * Estado narrativo durable y avance autónomo del mundo.
 *
 * Cada ventana (`beatKey`) se intenta una sola vez. El lock por mundo y la
 * clave primaria hacen que dos workers nunca cuenten el mismo latido dos veces.
 * El director solo elige storylets escritos del catálogo; no redacta.
 */
export class NarrativeStore {
  readonly #pool: Pool;
  readonly #storylets: readonly Storylet[];

  constructor(options: NarrativeStoreOptions) {
    this.#pool = options.pool;
    this.#storylets = options.storylets ?? BARRIO_STORYLETS;
  }

  async advanceIfDue(
    worldId: string,
    beatKey: string,
    nowMs: number,
    tags: readonly string[] = [],
  ): Promise<NarrativeBeatView | null> {
    if (beatKey.length === 0 || beatKey.length > 160) {
      throw new Error('beatKey inválido para narrativa');
    }
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`narrative:${worldId}`]);
      const existing = await client.query(
        `SELECT 1 FROM world_storylet_log WHERE world_id = $1 AND beat_key = $2`,
        [worldId, beatKey],
      );
      if (existing.rowCount !== 0) {
        await client.query('ROLLBACK');
        return null;
      }

      const current = await this.#loadState(client, worldId, nowMs);
      const context = await this.#context(client, worldId, tags);
      const selection = selectNarrativeBeat({
        storylets: this.#storylets,
        state: { ...current, nowMs },
        context,
      });
      await this.#saveState(client, worldId, selection.nextState, selection.contentVersion);
      const storylet = selection.storylet;
      if (storylet === null) {
        await client.query('COMMIT');
        return null;
      }

      const inserted = await client.query<BeatRow>(
        `INSERT INTO world_storylet_log
           (world_id, beat_key, turn, storylet_id, title, summary, place_id, actor_ids,
            tags, tension_before, tension_after, reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12)
         RETURNING beat_key, turn, storylet_id, title, summary, place_id, actor_ids,
                   tags, tension_before, tension_after, reason, occurred_at`,
        [
          worldId,
          beatKey,
          selection.nextState.turn,
          storylet.storyletId,
          storylet.title,
          storylet.summary,
          context.placeId,
          JSON.stringify(context.actorIds),
          JSON.stringify(context.tags),
          current.tension,
          selection.nextState.tension,
          selection.reason,
        ],
      );
      const row = inserted.rows[0];
      if (row === undefined) throw new Error('no se guardó el latido narrativo');

      const payload = {
        worldId,
        beatKey,
        turn: row.turn,
        storyletId: storylet.storyletId,
        title: storylet.title,
        summary: storylet.summary,
        placeId: context.placeId,
        actorIds: context.actorIds,
        tags: context.tags,
        tension: selection.nextState.tension,
      } as unknown as JsonValue;
      await client.query(
        `INSERT INTO runtime_outbox (world_id, id, topic, payload, dedupe_key, created_at_ms)
         VALUES ($1, $2, 'narrative.storylet', $3::jsonb, $4, $5)
         ON CONFLICT (world_id, dedupe_key) DO NOTHING`,
        [
          worldId,
          eventIdFor(`narrative-outbox:${worldId}:${beatKey}`, worldId),
          JSON.stringify(payload),
          `narrative:${beatKey}`,
          nowMs,
        ],
      );
      await client.query('COMMIT');
      return beatView(row);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async latest(worldId: string, limit = 20): Promise<NarrativeBeatView[]> {
    const result = await this.#pool.query<BeatRow>(
      `SELECT beat_key, turn, storylet_id, title, summary, place_id, actor_ids, tags,
              tension_before, tension_after, reason, occurred_at
         FROM world_storylet_log
        WHERE world_id = $1
        ORDER BY turn DESC
        LIMIT $2`,
      [worldId, Math.min(100, Math.max(1, limit))],
    );
    return result.rows.map(beatView);
  }

  async state(worldId: string): Promise<NarrativeStateView> {
    const row = await this.#pool.query<StateRow>(
      `SELECT state, content_version FROM world_narrative_state WHERE world_id = $1`,
      [worldId],
    );
    const stored = row.rows[0]?.state ?? initialNarrativeState(worldId, 0);
    return {
      worldId,
      turn: stored.turn,
      tension: stored.tension,
      lastStoryletId: stored.lastStoryletId,
      recentStoryletIds: stored.recentStoryletIds,
      counters: stored.counters,
      flags: stored.flags,
      arcs: stored.arcs,
      contentVersion: row.rows[0]?.content_version ?? 'sin-estado',
    };
  }

  async #loadState(client: PoolClient, worldId: string, nowMs: number): Promise<NarrativeState> {
    const result = await client.query<StateRow>(
      `SELECT state, content_version FROM world_narrative_state
        WHERE world_id = $1 FOR UPDATE`,
      [worldId],
    );
    return result.rows[0]?.state ?? initialNarrativeState(worldId, nowMs);
  }

  async #saveState(
    client: PoolClient,
    worldId: string,
    state: NarrativeState,
    contentVersion: string,
  ): Promise<void> {
    await client.query(
      `INSERT INTO world_narrative_state
         (world_id, turn, tension, state, content_version, policy_version, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, now())
       ON CONFLICT (world_id) DO UPDATE
         SET turn = EXCLUDED.turn,
             tension = EXCLUDED.tension,
             state = EXCLUDED.state,
             content_version = EXCLUDED.content_version,
             policy_version = EXCLUDED.policy_version,
             updated_at = now()`,
      [
        worldId,
        state.turn,
        state.tension,
        JSON.stringify(state),
        contentVersion,
        NARRATIVE_POLICY_V1.version,
      ],
    );
  }

  async #context(
    client: PoolClient,
    worldId: string,
    tags: readonly string[],
  ): Promise<{ placeId: string; actorIds: readonly string[]; tags: readonly string[] }> {
    const result = await client.query<ContextRow>(
      `WITH sampled AS (
         SELECT npc_id, location_id
           FROM npc_agent
          WHERE world_id = $1 AND active AND visible
          ORDER BY last_simulated_tick DESC, npc_id
          LIMIT 12
       )
       SELECT location_id, array_agg(npc_id ORDER BY npc_id) AS actor_ids
         FROM sampled
        GROUP BY location_id
        ORDER BY count(*) DESC, location_id
        LIMIT 1`,
      [worldId],
    );
    const row = result.rows[0];
    return {
      placeId: row?.location_id ?? 'barrio',
      actorIds: (row?.actor_ids ?? []).slice(0, 4),
      tags: [...new Set(['barrio', ...tags])],
    };
  }
}
