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
    if (method !== 'GET') {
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
    let body: unknown = null;
    try {
      response = await this.#fetch(`${this.#baseUrl}${path}`, {
        method,
        headers,
        credentials: 'same-origin',
        signal: controller.signal,
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      });
      if (response.status === 204) return { ok: true, data: undefined as T };
      try {
        body = await response.json();
      } catch (error) {
        if (controller.signal.aborted) throw error;
      }
    } catch {
      if (timedOut) return { ok: false, status: 0, error: 'timeout' };
      if (controller.signal.aborted) return { ok: false, status: 0, error: 'cancelled' };
      return { ok: false, status: 0, error: 'transport' };
    } finally {
      if (timer !== null) clearTimeout(timer);
      callerSignal?.removeEventListener('abort', forwardAbort);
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

/**
 * Fachada heredada del runtime del juego (#39/#43).
 *
 * Usa el mismo `ApiClient` y por tanto la misma URL base, cookies, CSRF y
 * timeout. Se mantiene porque el teléfono y el territorio ya consumen este
 * contrato basado en excepciones.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const compatClient = new ApiClient();

export function newIdempotencyKey(): string {
  return `web-${crypto.randomUUID()}`;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  idempotencyKey?: string,
): Promise<T> {
  const method = (init.method ?? 'GET') as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  let body: unknown;
  if (typeof init.body === 'string') {
    body = JSON.parse(init.body) as unknown;
  } else if (init.body !== undefined && init.body !== null) {
    body = init.body;
  }
  const result = await compatClient.request<T>(path, {
    ...(init.signal ? { signal: init.signal } : {}),
    method,
    ...(body === undefined ? {} : { body }),
    ...(idempotencyKey === undefined ? {} : { idempotencyKey }),
  });
  if (!result.ok) throw new ApiError(result.status, result.error);
  return result.data;
}

export function errorLabel(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'unauthenticated':
        return 'La sesión caducó. Entra de nuevo.';
      case 'forbidden':
        return 'No tienes permiso para esa acción.';
      case 'cadeca_rate_expired':
        return 'La cotización venció o cambió. Solicita otra antes de confirmar.';
      case 'rate_limited':
        return 'Demasiadas acciones seguidas. Espera un momento.';
      case 'friendship_required':
        return 'Primero deben aceptarse como amigos.';
      case 'chat_blocked':
        return 'Hay un bloqueo entre ustedes.';
      case 'conversation_read_only':
        return 'Este canal es de solo lectura.';
      case 'idempotency_conflict':
        return 'La operación ya se envió con otro contenido.';
      case 'origin_already_set':
        return 'Tu territorio de origen ya está establecido y no se puede cambiar.';
      case 'not_member':
        return 'No perteneces a esa institución.';
      case 'institution_archived':
        return 'La institución está archivada.';
      case 'invitation_expired':
        return 'La invitación venció.';
      case 'invitation_not_pending':
        return 'La invitación ya fue respondida.';
      case 'owner_cannot_leave':
        return 'El fundador no puede salir; puede archivar la institución.';
      case 'owner_immutable':
        return 'El rol del fundador no se puede cambiar.';
      case 'member_limit':
        return 'La institución alcanzó su límite de miembros.';
      case 'membership_role_conflict':
        return 'Ya eres miembro con otro rol. El cambio debe hacerse desde el padrón.';
      case 'membership_changed':
        return 'La membresía cambió. Vuelve a abrir el padrón antes de reintentar.';
      case 'membership_limit':
        return 'Ya perteneces al máximo de instituciones.';
      case 'slug_taken':
        return 'Ese nombre ya está en uso; prueba otro.';
      case 'invalid_idempotency_key':
        return 'La operación no tiene una clave válida; reintenta.';
      case 'inventory_insufficient':
        return 'No tienes suficientes unidades de ese alimento.';
      case 'product_not_edible':
        return 'Ese producto no tiene propiedades alimenticias.';
      case 'product_inactive':
        return 'Ese producto ya no está disponible.';
      case 'consumption_in_progress':
        return 'Ese consumo se está procesando; espera un momento.';
      case 'invalid_units':
        return 'La cantidad de alimento no es válida.';
      case 'transport':
        return 'No se pudo contactar con el servidor.';
      default:
        return error.code.replaceAll('_', ' ');
    }
  }
  return error instanceof Error ? error.message : 'Error inesperado';
}
