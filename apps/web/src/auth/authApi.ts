import type { OriginTerritoryId } from '@nemesis/domain';

/**
 * Cliente HTTP de identidad.
 *
 * La sesión viaja en una cookie `__Host-` HttpOnly: JavaScript nunca ve el
 * token. El token CSRF vive en una cookie legible del mismo origen y se envía
 * en `x-csrf-token` en cada mutación.
 */
export const CSRF_COOKIE = '__Host-nemesis_csrf';

export interface AccountSummary {
  readonly accountId: string;
  readonly username: string;
  readonly email: string;
  readonly emailVerified: boolean;
}

export interface PrivateProfile {
  readonly username: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly fullName: string | null;
  readonly phone: string | null;
}

export interface CharacterSummary {
  readonly characterId: string;
  readonly name: string;
  readonly worldId: string;
  /** Id del catálogo de primer nivel, o null si aún no se eligió. */
  readonly originTerritoryId?: OriginTerritoryId | null;
}

export interface AuthSession {
  readonly account: AccountSummary;
  readonly character: CharacterSummary;
  readonly expiresAt: string;
}

export type AuthError =
  | 'invalid_credentials'
  | 'email_not_verified'
  | 'email_unavailable'
  | 'username_taken'
  | 'email_taken'
  | 'invalid_token'
  | 'invalid_csrf'
  | 'forbidden_origin'
  | 'origin_already_set'
  | 'rate_limited'
  | 'invalid_request'
  | 'unauthenticated'
  | 'transport';

export interface DevMailboxMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

export type AuthResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly status: number; readonly error: AuthError };

function baseUrl(): string {
  return (import.meta.env['VITE_API_URL'] ?? '').replace(/\/$/, '');
}

export function readCsrfToken(): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  for (const part of document.cookie.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === CSRF_COOKIE) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return null;
}

async function call<T>(path: string, init: RequestInit = {}): Promise<AuthResult<T>> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  const csrf = readCsrfToken();
  if (csrf !== null && init.method !== undefined && init.method !== 'GET') {
    headers['x-csrf-token'] = csrf;
  }
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      ...init,
      headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
      credentials: 'same-origin',
    });
  } catch {
    return { ok: false, status: 0, error: 'transport' };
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
    return { ok: true, data: body as T };
  }
  const error = (body as { error?: string } | null)?.error;
  return {
    ok: false,
    status: response.status,
    error: (error ?? 'transport') as AuthError,
  };
}

export function getSession(): Promise<AuthResult<AuthSession>> {
  return call<AuthSession>('/auth/session');
}

export function login(identifier: string, password: string): Promise<AuthResult<AuthSession>> {
  return call<AuthSession>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password }),
  });
}

export function register(input: {
  username: string;
  email: string;
  password: string;
}): Promise<AuthResult<{ verification: { required: true } }>> {
  return call('/auth/register', { method: 'POST', body: JSON.stringify(input) });
}

export interface CharacterOrigin {
  readonly characterId: string;
  readonly originTerritoryId: OriginTerritoryId | null;
}

export function getCharacterOrigin(): Promise<AuthResult<CharacterOrigin>> {
  return call<CharacterOrigin>('/auth/character/origin');
}

export function updateCharacterOrigin(
  originTerritoryId: OriginTerritoryId,
): Promise<AuthResult<CharacterOrigin>> {
  return call<CharacterOrigin>('/auth/character/origin', {
    method: 'PUT',
    body: JSON.stringify({ originTerritoryId }),
  });
}

export function getPrivateProfile(): Promise<AuthResult<PrivateProfile>> {
  return call<PrivateProfile>('/auth/account/private');
}

export function updatePrivateProfile(input: {
  fullName: string | null;
  phone: string | null;
}): Promise<AuthResult<PrivateProfile>> {
  return call<PrivateProfile>('/auth/account/private', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function verifyEmail(token: string): Promise<AuthResult<{ verified: true }>> {
  return call('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) });
}

export function resendVerification(email: string): Promise<AuthResult<{ status: string }>> {
  return call('/auth/resend-verification', { method: 'POST', body: JSON.stringify({ email }) });
}

export function forgotPassword(email: string): Promise<AuthResult<{ status: string }>> {
  return call('/auth/password/forgot', { method: 'POST', body: JSON.stringify({ email }) });
}

export function resetPassword(
  token: string,
  password: string,
): Promise<AuthResult<{ reset: true }>> {
  return call('/auth/password/reset', {
    method: 'POST',
    body: JSON.stringify({ token, password }),
  });
}

export function fetchDevMailbox(): Promise<AuthResult<{ messages: DevMailboxMessage[] }>> {
  return call<{ messages: DevMailboxMessage[] }>('/auth/test/mailbox');
}

export function logout(): Promise<AuthResult<void>> {
  return call<void>('/auth/logout', { method: 'POST' });
}

export function errorMessage(error: AuthError): string {
  switch (error) {
    case 'invalid_credentials':
      return 'Usuario o contraseña incorrectos.';
    case 'email_not_verified':
      return 'Verifica tu correo antes de entrar.';
    case 'email_unavailable':
      return 'El envío de correo no está configurado en este entorno.';
    case 'username_taken':
      return 'Ese nombre de usuario ya existe.';
    case 'email_taken':
      return 'Ese correo ya está registrado.';
    case 'invalid_token':
      return 'El enlace no es válido o ha caducado.';
    case 'invalid_csrf':
    case 'forbidden_origin':
      return 'La petición no se pudo verificar. Recarga la página.';
    case 'origin_already_set':
      return 'Tu territorio de origen ya está establecido y no se puede cambiar.';
    case 'rate_limited':
      return 'Demasiados intentos. Espera unos minutos.';
    case 'invalid_request':
      return 'Revisa los datos: usuario 3-32 caracteres, correo válido y contraseña de al menos 12.';
    case 'unauthenticated':
      return 'Tu sesión ha caducado. Entra de nuevo.';
    case 'transport':
      return 'No se pudo contactar con el servidor.';
  }
}
