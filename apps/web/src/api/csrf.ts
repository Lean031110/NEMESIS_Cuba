/**
 * El token CSRF vive en una cookie legible del mismo origen. La sesión, en
 * cambio, es HttpOnly: JavaScript nunca ve el token de sesión.
 */
export const CSRF_COOKIE = '__Host-nemesis_csrf';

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
