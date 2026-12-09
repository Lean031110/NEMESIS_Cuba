import type { FastifyRequest } from 'fastify';
import type { PlayerPrincipalResolver } from './identity.js';

/** Mismo contrato que el mundo persistente: minúsculas, dígitos y guiones. */
export const WORLD_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

export type PlayerAuth =
  | { readonly ok: true; readonly playerId: string }
  | { readonly ok: false; readonly status: 401 | 403 };

/**
 * Deriva el personaje del principal autenticado. Nunca lee un `characterId`
 * del cuerpo, la ruta o la consulta.
 */
export async function authorizePlayer(
  request: FastifyRequest,
  principals: PlayerPrincipalResolver,
  worldId: string,
): Promise<PlayerAuth> {
  const principal = await principals.resolve(request);
  if (principal === null) return { ok: false, status: 401 };
  if (principal.worldIds !== undefined && !principal.worldIds.includes(worldId)) {
    return { ok: false, status: 403 };
  }
  return { ok: true, playerId: principal.playerId };
}
