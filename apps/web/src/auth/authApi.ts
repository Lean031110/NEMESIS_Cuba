import type { OriginTerritoryId } from '@nemesis/domain';

/**
 * Cliente HTTP de identidad.
 *
 * La sesión viaja en una cookie `__Host-` HttpOnly: JavaScript nunca ve el
 * token. El token CSRF vive en una cookie legible del mismo origen y se envía
 * en `x-csrf-token` en cada mutación (lo hace `ApiClient`).
 */
import { apiClient } from '../api/defaultClient';
import type { ApiRequestOptions } from '../api/client';
import { asRecord, readBoolean, readString, ResponseShapeError } from '../api/validation';

export { CSRF_COOKIE, readCsrfToken } from '../api/csrf';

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
  | 'verification_not_required'
  | 'username_taken'
  | 'email_taken'
  | 'invalid_token'
  | 'invalid_csrf'
  | 'forbidden_origin'
  | 'origin_already_set'
  | 'rate_limited'
  | 'invalid_request'
  | 'unauthenticated'
  | 'invalid_response'
  | 'timeout'
  | 'cancelled'
  | 'transport';

export interface DevMailboxMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

export type AuthResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly status: number; readonly error: AuthError };

const AUTH_ERRORS: ReadonlySet<string> = new Set<AuthError>([
  'invalid_credentials',
  'email_not_verified',
  'email_unavailable',
  'verification_not_required',
  'username_taken',
  'email_taken',
  'invalid_token',
  'invalid_csrf',
  'forbidden_origin',
  'rate_limited',
  'invalid_request',
  'unauthenticated',
  'invalid_response',
  'timeout',
  'cancelled',
  'transport',
]);

function parseSession(body: unknown): AuthSession {
  const source = asRecord(body, 'session');
  const account = asRecord(source['account'], 'session.account');
  const character = asRecord(source['character'], 'session.character');
  return {
    account: {
      accountId: readString(account, 'accountId', 'session.account'),
      username: readString(account, 'username', 'session.account'),
      email: readString(account, 'email', 'session.account'),
      emailVerified: readBoolean(account, 'emailVerified', 'session.account'),
    },
    character: {
      characterId: readString(character, 'characterId', 'session.character'),
      name: readString(character, 'name', 'session.character'),
      worldId: readString(character, 'worldId', 'session.character'),
      originTerritoryId:
        typeof character['originTerritoryId'] === 'string'
          ? (character['originTerritoryId'] as OriginTerritoryId)
          : null,
    },
    expiresAt: readString(source, 'expiresAt', 'session'),
  };
}

export type RegisterOutcome =
  | {
      readonly verification: { readonly required: true };
      readonly account: { readonly username: string };
    }
  | { readonly verification: { readonly required: false }; readonly session: AuthSession };

function parseRegister(body: unknown): RegisterOutcome {
  const source = asRecord(body, 'register');
  const verification = asRecord(source['verification'], 'register.verification');
  const required = readBoolean(verification, 'required', 'register.verification');
  if (required) {
    const account = asRecord(source['account'], 'register.account');
    return {
      verification: { required: true },
      account: { username: readString(account, 'username', 'register.account') },
    };
  }
  return { verification: { required: false }, session: parseSession(body) };
}

function parseVerified(body: unknown): { verified: true } {
  const source = asRecord(body, 'verify');
  if (!readBoolean(source, 'verified', 'verify')) {
    throw new ResponseShapeError('verify.verified');
  }
  return { verified: true };
}

function parseStatus(body: unknown): { status: string } {
  const source = asRecord(body, 'status');
  return { status: readString(source, 'status', 'status') };
}

function parseReset(body: unknown): { reset: true } {
  const source = asRecord(body, 'reset');
  if (!readBoolean(source, 'reset', 'reset')) {
    throw new ResponseShapeError('reset.reset');
  }
  return { reset: true };
}

async function call<T>(path: string, options: ApiRequestOptions = {}): Promise<AuthResult<T>> {
  const result = await apiClient.request<T>(path, options);
  if (result.ok) {
    return { ok: true, data: result.data };
  }
  const error: AuthError = AUTH_ERRORS.has(result.error)
    ? (result.error as AuthError)
    : 'transport';
  return { ok: false, status: result.status, error };
}

export function getSession(): Promise<AuthResult<AuthSession>> {
  return call<AuthSession>('/auth/session', { parse: parseSession });
}

export function login(identifier: string, password: string): Promise<AuthResult<AuthSession>> {
  return call<AuthSession>('/auth/login', {
    method: 'POST',
    body: { identifier, password },
    parse: parseSession,
  });
}

export function register(input: {
  username: string;
  email: string;
  password: string;
}): Promise<AuthResult<RegisterOutcome>> {
  return call('/auth/register', { method: 'POST', body: input, parse: parseRegister });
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
  return call('/auth/verify-email', { method: 'POST', body: { token }, parse: parseVerified });
}

export function resendVerification(email: string): Promise<AuthResult<{ status: string }>> {
  return call('/auth/resend-verification', { method: 'POST', body: { email }, parse: parseStatus });
}

export function forgotPassword(email: string): Promise<AuthResult<{ status: string }>> {
  return call('/auth/password/forgot', { method: 'POST', body: { email }, parse: parseStatus });
}

export function resetPassword(
  token: string,
  password: string,
): Promise<AuthResult<{ reset: true }>> {
  return call('/auth/password/reset', {
    method: 'POST',
    body: { token, password },
    parse: parseReset,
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
    case 'verification_not_required':
      return 'Este entorno no exige verificación por correo.';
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
    case 'invalid_response':
      return 'El servidor devolvió una respuesta inesperada.';
    case 'timeout':
      return 'El servidor tardó demasiado en responder. Inténtalo de nuevo.';
    case 'cancelled':
      return 'La petición se canceló.';
    case 'transport':
      return 'No se pudo contactar con el servidor.';
  }
}

export interface AuthPanelApi {
  readonly login: typeof login;
  readonly register: typeof register;
  readonly verifyEmail: typeof verifyEmail;
  readonly resendVerification: typeof resendVerification;
  readonly forgotPassword: typeof forgotPassword;
  readonly resetPassword: typeof resetPassword;
}

export const authPanelApi: AuthPanelApi = {
  login,
  register,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
};
