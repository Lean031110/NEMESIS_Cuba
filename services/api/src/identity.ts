/**
 * Frontera de identidad del jugador (P2).
 *
 * La ruta de movimiento **nunca** acepta un `player_id` del cliente: lo deriva
 * del principal autenticado. Mientras no exista el proveedor de autenticación
 * real, la implementación de producción es `DenyAllPrincipalResolver`, que
 * rechaza toda petición.
 *
 * `StaticTokenPrincipalResolver` existe **solo para pruebas**: no se construye
 * desde variables de entorno, no se activa por `NODE_ENV` y no debe usarse en
 * staging ni producción. Así no hay una puerta trasera de desarrollo que
 * pueda habilitarse por accidente en un despliegue.
 */
import type { FastifyRequest } from 'fastify';

export interface PlayerPrincipal {
  readonly playerId: string;
  /**
   * Mundos en los que el principal puede actuar. Si se omite, la política del
   * proveedor es «solo el mundo solicitado»; el servidor no lo deduce del body.
   */
  readonly worldIds?: readonly string[];
}

export interface PlayerPrincipalResolver {
  resolve(request: FastifyRequest): Promise<PlayerPrincipal | null>;
}

/** Producción: sin proveedor seguro, ninguna petición está autenticada. */
export class DenyAllPrincipalResolver implements PlayerPrincipalResolver {
  async resolve(): Promise<PlayerPrincipal | null> {
    return null;
  }
}

export function createDenyAllPrincipalResolver(): PlayerPrincipalResolver {
  return new DenyAllPrincipalResolver();
}

/**
 * Proveedor determinista para pruebas. El token se compara con las entradas
 * dadas explícitamente al construirlo; no hay tokens por defecto ni lectura
 * del entorno.
 */
export class StaticTokenPrincipalResolver implements PlayerPrincipalResolver {
  readonly #tokens: ReadonlyMap<string, PlayerPrincipal>;

  constructor(entries: Readonly<Record<string, PlayerPrincipal>>) {
    const tokens = new Map<string, PlayerPrincipal>();
    for (const [token, principal] of Object.entries(entries)) {
      if (token.trim().length === 0) {
        throw new Error('el token de prueba no puede estar vacío');
      }
      if (principal.playerId.trim().length === 0) {
        throw new Error('el playerId del principal no puede estar vacío');
      }
      tokens.set(token, principal);
    }
    this.#tokens = tokens;
  }

  async resolve(request: FastifyRequest): Promise<PlayerPrincipal | null> {
    const header = request.headers.authorization;
    if (typeof header !== 'string') {
      return null;
    }
    const match = /^Bearer ([^\s]+)$/.exec(header.trim());
    if (match === null) {
      return null;
    }
    const token = match[1];
    return token === undefined ? null : (this.#tokens.get(token) ?? null);
  }
}

export function createStaticTokenPrincipalResolver(
  entries: Readonly<Record<string, PlayerPrincipal>>,
): PlayerPrincipalResolver {
  return new StaticTokenPrincipalResolver(entries);
}
