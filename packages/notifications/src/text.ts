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

const UUID_VALUE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OPAQUE_ID = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,119}$/;

/** Rutas internas permitidas y parámetros que cada una puede transportar. */
const ACTION_ROUTES: Readonly<
  Record<string, Readonly<Record<string, 'uuid' | 'opaque' | readonly string[]>>>
> = Object.freeze({
  '/phone': {},
  '/phone/home': {},
  '/phone/social': { tab: ['requests', 'friends', 'blocked'], request: 'uuid' },
  '/phone/chat': { conversation: 'uuid', message: 'uuid' },
  '/phone/world': { place: 'opaque' },
  '/phone/economy': { journal: 'opaque' },
  '/phone/inventory': {},
  '/phone/missions': { mission: 'opaque' },
  '/phone/profile': {},
  '/phone/notifications': {},
  '/phone/preferences': {},
});

/**
 * Solo rutas internas de la lista permitida. Nunca `//host`, `javascript:` ni
 * esquemas absolutos, ni parámetros arbitrarios: una notificación no puede
 * convertirse en un redirect abierto ni ejecutar HTML/JavaScript.
 */
export function safeActionUrl(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (trimmed.length > 300) return null;
  // eslint-disable-next-line no-control-regex -- se rechazan controles a propósito
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (trimmed.includes('#') || trimmed.includes('\\')) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed, 'https://nemesis.invalid');
  } catch {
    return null;
  }
  if (
    parsed.origin !== 'https://nemesis.invalid' ||
    parsed.username !== '' ||
    parsed.password !== ''
  ) {
    return null;
  }
  const rule = ACTION_ROUTES[parsed.pathname];
  if (rule === undefined) return null;

  const allowedKeys = new Set(Object.keys(rule));
  for (const key of parsed.searchParams.keys()) {
    if (!allowedKeys.has(key)) return null;
  }
  for (const [key, expected] of Object.entries(rule)) {
    const values = parsed.searchParams.getAll(key);
    if (values.length === 0) continue;
    if (values.length > 1) return null;
    const candidate = values[0] ?? '';
    if (Array.isArray(expected)) {
      if (!expected.includes(candidate)) return null;
    } else if (expected === 'uuid') {
      if (!UUID_VALUE.test(candidate)) return null;
    } else if (!OPAQUE_ID.test(candidate)) {
      return null;
    }
  }
  const search = parsed.searchParams.toString();
  return search === '' ? parsed.pathname : `${parsed.pathname}?${search}`;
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
