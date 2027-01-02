/**
 * Adaptador HTTP del contrato de movimiento.
 *
 * Nunca envía una posición: solo dirección, secuencia, versión esperada y
 * clave de idempotencia. La base de la API se configura con `VITE_API_URL`
 * (por defecto, mismo origen).
 */
import { DEFAULT_TIMEOUT_MS } from '../api/client';
import { readCsrfToken } from '../api/csrf';
import { reportTransportOutcome } from '../api/transportEvents';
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
}

async function parseState(response: Response): Promise<AuthoritativeState | MoveApiResult> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    reportTransportOutcome({ kind: 'invalid_response', status: response.status });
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

  constructor(options: HttpMovementApiOptions) {
    this.#baseUrl = (options.baseUrl ?? '').replace(/\/$/, '');
    this.#worldId = options.worldId;
    // `fetch` debe invocarse como función global: guardarlo y llamarlo como
    // método lanza «Illegal invocation» en el navegador.
    this.#fetch = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  #url(path: string): string {
    return `${this.#baseUrl}/worlds/${encodeURIComponent(this.#worldId)}${path}`;
  }

  #headers(): Record<string, string> {
    const headers: Record<string, string> = { accept: 'application/json' };
    // La sesión es una cookie HttpOnly; el CSRF va en cabecera.
    const csrf = readCsrfToken();
    if (csrf !== null) {
      headers['x-csrf-token'] = csrf;
    }
    return headers;
  }

  async getState(): Promise<AuthoritativeState | MoveApiResult> {
    try {
      const response = await this.#fetch(this.#url('/players/me/position'), {
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
        headers: this.#headers(),
        credentials: 'same-origin',
      });
      reportTransportOutcome({ kind: 'response', status: response.status });
      return await parseState(response);
    } catch (error) {
      reportTransportOutcome({ kind: 'transport' });
      return { kind: 'transport', message: String(error) };
    }
  }

  async #post(
    path: string,
    input: {
      readonly body: unknown;
      readonly sequence: number;
      readonly expectedVersion: number;
      readonly idempotencyKey: string;
      readonly signal?: AbortSignal;
    },
  ): Promise<MoveApiResult> {
    try {
      const response = await this.#fetch(this.#url(path), {
        method: 'POST',
        headers: {
          ...this.#headers(),
          'content-type': 'application/json',
          'if-match': `"${input.expectedVersion}"`,
          'idempotency-key': input.idempotencyKey,
        },
        credentials: 'same-origin',
        signal: input.signal
          ? AbortSignal.any([input.signal, AbortSignal.timeout(DEFAULT_TIMEOUT_MS)])
          : AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
        body: JSON.stringify(input.body),
      });
      reportTransportOutcome({ kind: 'response', status: response.status });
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
      reportTransportOutcome(
        input.signal?.aborted === true ? { kind: 'cancelled' } : { kind: 'transport' },
      );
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
    return this.#post('/players/me/movement', {
      body: { direction: input.direction, sequence: input.sequence },
      sequence: input.sequence,
      expectedVersion: input.expectedVersion,
      idempotencyKey: input.idempotencyKey,
      signal: input.signal,
    });
  }

  async setDestination(input: {
    readonly destination: { readonly x: number; readonly y: number };
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal: AbortSignal;
  }): Promise<MoveApiResult> {
    return this.#post('/players/me/movement/destination', {
      body: { destination: input.destination, sequence: input.sequence },
      sequence: input.sequence,
      expectedVersion: input.expectedVersion,
      idempotencyKey: input.idempotencyKey,
      signal: input.signal,
    });
  }

  async travel(input: {
    readonly destination: string;
    readonly mode: string;
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal: AbortSignal;
  }): Promise<MoveApiResult> {
    return this.#post('/players/me/travel', {
      body: { destination: input.destination, mode: input.mode, sequence: input.sequence },
      sequence: input.sequence,
      expectedVersion: input.expectedVersion,
      idempotencyKey: input.idempotencyKey,
      signal: input.signal,
    });
  }
  async enterInterior(input: {
    readonly buildingId: string;
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal: AbortSignal;
  }): Promise<MoveApiResult> {
    return this.#post('/players/me/interiors/enter', {
      body: { buildingId: input.buildingId, sequence: input.sequence },
      sequence: input.sequence,
      expectedVersion: input.expectedVersion,
      idempotencyKey: input.idempotencyKey,
      signal: input.signal,
    });
  }

  async exitInterior(input: {
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal: AbortSignal;
  }): Promise<MoveApiResult> {
    return this.#post('/players/me/interiors/exit', {
      body: { sequence: input.sequence },
      sequence: input.sequence,
      expectedVersion: input.expectedVersion,
      idempotencyKey: input.idempotencyKey,
      signal: input.signal,
    });
  }

  async cancelDestination(input: {
    readonly sequence: number;
    readonly expectedVersion: number;
    readonly idempotencyKey: string;
    readonly signal?: AbortSignal;
  }): Promise<MoveApiResult> {
    return this.#post('/players/me/movement/destination/cancel', {
      body: { sequence: input.sequence },
      sequence: input.sequence,
      expectedVersion: input.expectedVersion,
      idempotencyKey: input.idempotencyKey,
      signal: input.signal,
    });
  }
}
