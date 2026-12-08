/**
 * Saneado de contenido para la bandeja.
 *
 * El cliente React escapa por defecto, pero la base no debe almacenar HTML ni
 * caracteres de control: una notificación puede acabar en un correo, un log o
 * una exportación. Se normaliza aquí, en el servidor, no en el navegador.
 */
// eslint-disable-next-line no-control-regex -- se eliminan controles a propósito
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const HTML_LIKE = /<[^>]*>/g;

export function sanitizeText(value: string, maxLength: number): string {
  return value
    .normalize('NFC')
    .replace(CONTROL_CHARACTERS, '')
    .replace(HTML_LIKE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function sanitizePreview(value: string, maxLength = 140): string {
  const clean = sanitizeText(value, maxLength + 1);
  return clean.length > maxLength ? `${clean.slice(0, Math.max(0, maxLength - 1))}…` : clean;
}

/**
 * Solo rutas internas relativas. Nunca `//host`, `javascript:` ni esquemas
 * absolutos: una notificación no puede convertirse en un redirect abierto.
 */
export function safeActionUrl(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (trimmed.length > 300) return null;
  // eslint-disable-next-line no-control-regex -- se rechazan controles a propósito
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  return trimmed;
}

export function formatCupMinor(amountMinor: number): string {
  const safe = Number.isSafeInteger(amountMinor) ? amountMinor : 0;
  const sign = safe < 0 ? '-' : '';
  const absolute = Math.abs(safe);
  const whole = Math.floor(absolute / 100);
  const cents = String(absolute % 100).padStart(2, '0');
  return `${sign}${whole.toLocaleString('es-CU')},${cents}`;
}

export function truncateError(error: unknown, maxLength = 500): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, maxLength);
}
