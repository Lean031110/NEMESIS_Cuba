import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';

export interface AdminResolver {
  resolve(request: FastifyRequest): Promise<string | null>;
}

export class DenyAllAdminResolver implements AdminResolver {
  async resolve(): Promise<string | null> {
    return null;
  }
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/**
 * Administración por token de despliegue. El token nunca se registra; se
 * compara en tiempo constante contra un hash en memoria. Sin `ADMIN_TOKEN`
 * configurado, la API no tiene administradores.
 */
export class BearerTokenAdminResolver implements AdminResolver {
  readonly #expected: Buffer;
  readonly #actor: string;

  constructor(token: string, actor = 'admin') {
    if (token.length < 32 || token.length > 256) {
      throw new Error('ADMIN_TOKEN debe tener entre 32 y 256 caracteres');
    }
    this.#expected = digest(token);
    this.#actor = actor;
  }

  async resolve(request: FastifyRequest): Promise<string | null> {
    const header = request.headers.authorization;
    if (typeof header !== 'string') return null;
    const match = /^Bearer ([^\s]+)$/.exec(header.trim());
    const token = match?.[1];
    if (token === undefined) return null;
    const actual = digest(token);
    return actual.length === this.#expected.length && timingSafeEqual(actual, this.#expected)
      ? this.#actor
      : null;
  }
}

/** Solo pruebas: tokens estáticos explícitos, nunca desde el entorno. */
export class StaticAdminResolver implements AdminResolver {
  readonly #admins: ReadonlyMap<string, string>;

  constructor(entries: Readonly<Record<string, string>>) {
    this.#admins = new Map(Object.entries(entries));
  }

  async resolve(request: FastifyRequest): Promise<string | null> {
    const header = request.headers.authorization;
    if (typeof header !== 'string') return null;
    const match = /^Bearer ([^\s]+)$/.exec(header.trim());
    const token = match?.[1];
    return token === undefined ? null : (this.#admins.get(token) ?? null);
  }
}
