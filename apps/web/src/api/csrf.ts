/**
 * Utilidad única de lectura de cookies CSRF.
 *
 * El token CSRF vive en una cookie legible del mismo origen. La sesión, en
 * cambio, es HttpOnly: JavaScript nunca ve el token de sesión. Jugador y
 * administración usan cookies distintas con el mismo formato y las mismas
 * reglas de lectura.
 *
 * Reglas deterministas:
 * - Sin cabecera `cookie` o sin la cookie pedida: `null`.
 * - Un par sin `=` o con nombre vacío se ignora.
 * - Si el nombre aparece varias veces gana la primera aparición, esté bien o
 *   mal formada (no se salta a una copia posterior).
 * - Un valor vacío, con codificación `%` inválida o con caracteres de control
 *   se rechaza como `null`.
 * - Los valores codificados se decodifican una sola vez; un `=` dentro del
 *   valor se conserva.
 */
export const CSRF_COOKIE = '__Host-nemesis_csrf';
export const ADMIN_CSRF_COOKIE = '__Host-nemesis_admin_csrf';

/** Caracteres de control C0, DEL y C1: nunca forman parte de un token válido. */
function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

export function readCsrfCookieFrom(
  cookieHeader: string | null | undefined,
  name: string,
): string | null {
  if (typeof cookieHeader !== 'string' || cookieHeader.length === 0 || name.length === 0) {
    return null;
  }
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    if (part.slice(0, separator).trim() !== name) {
      continue;
    }
    const raw = part.slice(separator + 1).trim();
    if (raw.length === 0) {
      return null;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      return null;
    }
    if (decoded.length === 0 || hasControlCharacter(decoded)) {
      return null;
    }
    return decoded;
  }
  return null;
}

function readBrowserCookie(name: string): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  return readCsrfCookieFrom(document.cookie, name);
}

/** Token CSRF del jugador, o `null` si no existe o está mal formado. */
export function readCsrfToken(): string | null {
  return readBrowserCookie(CSRF_COOKIE);
}

/** Token CSRF de administración, o `null` si no existe o está mal formado. */
export function readAdminCsrfToken(): string | null {
  return readBrowserCookie(ADMIN_CSRF_COOKIE);
}
