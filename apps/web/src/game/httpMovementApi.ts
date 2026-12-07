/**
 * Adaptador HTTP del contrato de movimiento.
 *
 * Nunca envía una posición: solo dirección, secuencia, versión esperada y
 * clave de idempotencia. La base de la API se configura con `VITE_API_URL`
 * (por defecto, mismo origen).
 */
import type {
  AuthoritativeState,
  MoveApiResult,
  MovementApi,
  MovementDirection,
} from './movementClient';

export interface HttpMovementApiOptions {
  readonly baseUrl?: string;
  readonly worldId: string;
  readonly fetchImpl?: typeof fetch;
  /** Cabecera Authorization ya emitida por el proveedor de identidad real. */
  readonly authorization?: () => string | null;
}

async function parseState(response: Response): Promise<AuthoritativeState | MoveApiResult> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { kind: 'transport', message: `respuesta no JSON (${response.status})` };
  }

  if (response.ok) {
    return body as AuthoritativeState;
  }
  if (response.status === 401) {
    return { kind: 'unauthenticated' };
  }
  if (response.status === 403) {
    return { kind: 'forbidden' };
  }
  if (response.status === 409 || response.status === 412) {
    const record = body as { error?: string; current?: AuthoritativeState };
    if (record.error === 'idempotency_conflict') {
      return { kind: 'idempotency_conflict' };
    }
    const current = record.current;
    if (current !== undefined) {
      return {
        kind: 'conflict',
        reason: record.error === 'sequence_conflict' ? 'sequence' : 'version',
        state: current,
      };
    }
    return { kind: 'transport', message: 'conflicto sin estado confirmado' };
  }
  if (response.status === 422) {
    const record = body as { reason?: string };
    return { kind: 'invalid', reason: record.reason ?? 'invalid_move' };
  }
  return { kind: 'transport', message: `error HTTP ${response.status}` };
}

export class HttpMovementApi implements MovementApi {
  readonly #baseUrl: string;
  readonly #worldId: string;
  readonly #fetch: typeof fetch;
  readonly #authorization?: () => string | null;

  constructor(options: HttpMovementApiOptions) {
    this.#baseUrl = (options.baseUrl ?? '').replace(/\/$/, '');
    this.#worldId = options.worldId;
    this.#fetch = options.fetchImpl ?? fetch;
    this.#authorization = options.authorization;
  }

  #url(path: string): string {
    return `${this.#baseUrl}/worlds/${encodeURIComponent(this.#worldId)}${path}`;
  }

  #headers(): Record<string, string> {
    const headers: Record<string, string> = { accept: 'application/json' };
    const bearer = this.#authorization?.() ?? null;
    if (bearer !== null && bearer.trim() !== '') {
      headers.authorization = bearer.startsWith('Bearer ') ? bearer : `Bearer ${bearer}`;
    }
    return headers;
  }

  async getState(): Promise<AuthoritativeState | MoveApiResult> {
    try {
      const response = await this.#fetch(this.#url('/players/me/position'), {
        headers: this.#headers(),
        credentials: 'same-origin',
      });
      return await parseState(response);
    } catch (error) {
      return { kind: 'transport', message: String(error) };
    }
  }

  async move(input: {
    readonly direction: MovementDirection;
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal: AbortSignal;
  }): Promise<MoveApiResult> {
    try {
      const response = await this.#fetch(this.#url('/players/me/movement'), {
        method: 'POST',
        headers: {
          ...this.#headers(),
          'content-type': 'application/json',
          'if-match': `"${input.expectedVersion}"`,
          'idempotency-key': input.idempotencyKey,
        },
        credentials: 'same-origin',
        signal: input.signal,
        body: JSON.stringify({ direction: input.direction, sequence: input.sequence }),
      });
      const parsed = await parseState(response);
      if ('playerId' in parsed) {
        return {
          kind: 'ok',
          state: parsed,
          replayed: response.headers.get('idempotency-replayed') === 'true',
        };
      }
      return parsed;
    } catch (error) {
      return { kind: 'transport', message: String(error) };
    }
  }
}
