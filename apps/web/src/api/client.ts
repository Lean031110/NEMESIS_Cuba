/**
 * Cliente HTTP único del frontend.
 *
 * Responsabilidades: URL base, cabeceras, CSRF, credenciales, cancelación y
 * traducción uniforme de errores. No conoce reglas de negocio: cada dominio
 * valida la forma de sus respuestas.
 */
import { readCsrfToken } from './csrf';

export interface ApiSuccess<T> {
  readonly ok: true;
  readonly data: T;
}

export interface ApiFailure {
  readonly ok: false;
  /** 0 significa que la petición no llegó al servidor. */
  readonly status: number;
  readonly error: string;
  readonly reason?: string;
}

export type ApiResult<T> = ApiSuccess<T> | ApiFailure;

export interface ApiRequestOptions {
  readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
  readonly signal?: AbortSignal;
  readonly headers?: Readonly<Record<string, string>>;
  readonly idempotencyKey?: string;
  readonly ifMatch?: string;
  /** Valida la forma de la respuesta antes de entregarla al dominio. */
  readonly parse?: (body: unknown) => unknown;
  /** Sobrescribe el timeout del cliente. `<= 0` lo desactiva. */
  readonly timeoutMs?: number;
}

export interface ApiClientOptions {
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  /** Punto de inyección para pruebas; por defecto lee la cookie CSRF. */
  readonly csrfToken?: () => string | null;
  /** Tiempo máximo por petición. `<= 0` lo desactiva. */
  readonly timeoutMs?: number;
}

/** Suficiente para una API local o una red móvil lenta; evita cargas infinitas. */
export const DEFAULT_TIMEOUT_MS = 15_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export class ApiClient {
  readonly #baseUrl: string;
  readonly #fetch: typeof fetch;
  readonly #csrfToken: () => string | null;
  readonly #timeoutMs: number;

  constructor(options: ApiClientOptions = {}) {
    this.#baseUrl = (options.baseUrl ?? '').replace(/\/$/, '');
    // `fetch` debe invocarse como función global; guardarlo y llamarlo como
    // método lanza «Illegal invocation» en algunos navegadores.
    this.#fetch = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.#csrfToken = options.csrfToken ?? readCsrfToken;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async request<T>(path: string, options: ApiRequestOptions = {}): Promise<ApiResult<T>> {
    const method = options.method ?? 'GET';
    const headers: Record<string, string> = {
      accept: 'application/json',
      ...(options.headers ?? {}),
    };
    if (options.body !== undefined) {
      headers['content-type'] = 'application/json';
    }
    if (method !== 'GET' && method !== 'DELETE') {
      const csrf = this.#csrfToken();
      if (csrf !== null) {
        headers['x-csrf-token'] = csrf;
      }
    }
    if (options.idempotencyKey !== undefined) {
      headers['idempotency-key'] = options.idempotencyKey;
    }
    if (options.ifMatch !== undefined) {
      headers['if-match'] = options.ifMatch;
    }

    const controller = new AbortController();
    const callerSignal = options.signal;
    let timedOut = false;
    const forwardAbort = (): void => controller.abort();
    if (callerSignal?.aborted === true) {
      controller.abort();
    } else {
      callerSignal?.addEventListener('abort', forwardAbort, { once: true });
    }
    const timeoutMs = options.timeoutMs ?? this.#timeoutMs;
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : null;

    let response: Response;
    try {
      response = await this.#fetch(`${this.#baseUrl}${path}`, {
        method,
        headers,
        credentials: 'same-origin',
        signal: controller.signal,
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      });
    } catch {
      if (timedOut) {
        return { ok: false, status: 0, error: 'timeout' };
      }
      if (callerSignal?.aborted === true || controller.signal.aborted) {
        return { ok: false, status: 0, error: 'cancelled' };
      }
      return { ok: false, status: 0, error: 'transport' };
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
      callerSignal?.removeEventListener('abort', forwardAbort);
    }

    if (response.status === 204) {
      return { ok: true, data: undefined as T };
    }

    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    if (response.ok) {
      if (body === null) {
        return { ok: false, status: response.status, error: 'invalid_response' };
      }
      if (options.parse === undefined) {
        return { ok: true, data: body as T };
      }
      try {
        return { ok: true, data: options.parse(body) as T };
      } catch {
        return { ok: false, status: response.status, error: 'invalid_response' };
      }
    }

    const error = isRecord(body) && typeof body['error'] === 'string' ? body['error'] : null;
    const reason = isRecord(body) && typeof body['reason'] === 'string' ? body['reason'] : null;
    return {
      ok: false,
      status: response.status,
      error: error ?? `http_${response.status}`,
      ...(reason === null ? {} : { reason }),
    };
  }
}
