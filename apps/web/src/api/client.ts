import { readCsrfToken } from '../auth/authApi';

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

function baseUrl(): string {
  return (import.meta.env['VITE_API_URL'] ?? '').replace(/\/$/, '');
}

export function newIdempotencyKey(): string {
  return `web-${crypto.randomUUID()}`;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  idempotencyKey?: string,
): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.method !== undefined && init.method !== 'GET') {
    const csrf = readCsrfToken();
    if (csrf !== null) headers['x-csrf-token'] = csrf;
  }
  if (idempotencyKey !== undefined) headers['idempotency-key'] = idempotencyKey;
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      ...init,
      headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'transport');
  }
  if (response.status === 204) return undefined as T;
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (response.ok) return body as T;
  const code =
    (body as { error?: string } | null)?.error ??
    (response.status === 401 ? 'unauthenticated' : 'transport');
  throw new ApiError(response.status, code);
}

export function errorLabel(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'unauthenticated':
        return 'La sesión caducó. Entra de nuevo.';
      case 'forbidden':
        return 'No tienes permiso para esa acción.';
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
      case 'transport':
        return 'No se pudo contactar con el servidor.';
      default:
        return error.code.replaceAll('_', ' ');
    }
  }
  return error instanceof Error ? error.message : 'Error inesperado';
}
