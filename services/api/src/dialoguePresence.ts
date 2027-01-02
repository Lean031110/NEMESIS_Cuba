import type { Pool } from 'pg';
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';
import type { DialoguePresencePort } from './dialoguePorts.js';

interface PositionRow {
  x_milli: string | number;
  y_milli: string | number;
}

/**
 * Presencia autoritativa para dialogue: el jugador debe tener una presencia
 * online y estar dentro del radio de la plaza donde está el NPC. La posición
 * sale de `world_player_state`, no del cliente.
 */
export class DialoguePresenceStore implements DialoguePresencePort {
  readonly #pool: Pool;
  readonly #places: ReadonlyMap<string, { x: number; y: number; radius: number }>;

  constructor(options: { readonly pool: Pool }) {
    this.#pool = options.pool;
    this.#places = new Map(
      FIRST_NEIGHBORHOOD.places.map((place) => [
        place.id,
        { x: place.x, y: place.y, radius: place.radius },
      ]),
    );
  }

  async isPlayerAtPlace(worldId: string, playerId: string, placeId: string): Promise<boolean> {
    const place = this.#places.get(placeId);
    if (place === undefined) return false;
    const result = await this.#pool.query<PositionRow>(
      `SELECT state.x_milli, state.y_milli
         FROM world_player_state state
         JOIN character persona
           ON persona.character_id::text = state.player_id
          AND persona.world_id = state.world_id
         JOIN player_presence presence
           ON presence.character_id = persona.character_id
        WHERE state.world_id = $1 AND state.player_id = $2
          AND presence.expires_at > now()
          AND presence.disconnected_at IS NULL
        ORDER BY presence.last_heartbeat_at DESC
        LIMIT 1`,
      [worldId, playerId],
    );
    const position = result.rows[0];
    if (position === undefined) return false;
    const x = Number(position.x_milli);
    const y = Number(position.y_milli);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    return Math.hypot(x - place.x, y - place.y) <= place.radius;
  }
}
