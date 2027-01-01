/**
 * Saneado de contenido para la bandeja.
 *
 * El cliente React escapa por defecto, pero la base no debe almacenar HTML ni
 * caracteres de control: una notificación puede acabar en un correo, un log o
 * una exportación. Se normaliza aquí, en el servidor, no en el navegador.
 */
// eslint-disable-next-line no-control-regex -- se eliminan controles a propósito
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const TAG_START = /[A-Za-z!/?]/;

/**
 * Recorrido de un solo pase, sin `replace` sobre coincidencias de varios
 * caracteres: ese borrado puede recomponer una etiqueta con el texto restante
 * (`<<script>script>` → `script>`) y deja aperturas sin cerrar que se cerrarían
 * con un `>` posterior al incrustar el texto en un correo o una exportación.
 *
 * Una `<` seguida de letra, `/`, `!` o `?` abre una etiqueta que se descarta
 * hasta su `>`; si nunca se cierra se descarta el resto de la cadena, porque no
 * hay forma de saber dónde termina el marcado. Cualquier otra `<` se descarta
 * sola y el texto continúa. Coste lineal.
 */
function stripTags(value: string): string {
  let clean = '';
  let index = 0;
  while (index < value.length) {
    const char = value[index] as string;
    if (char === '<') {
      const next = value[index + 1];
      if (next !== undefined && TAG_START.test(next)) {
        const close = value.indexOf('>', index + 1);
        if (close === -1) break;
        index = close + 1;
        continue;
      }
      index += 1;
      continue;
    }
    clean += char;
    index += 1;
  }
  return clean;
}

export function sanitizeText(value: string, maxLength: number): string {
  return stripTags(value.normalize('NFC'))
    .replace(CONTROL_CHARACTERS, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function sanitizePreview(value: string, maxLength = 140): string {
  const clean = sanitizeText(value, maxLength + 1);
  return clean.length > maxLength ? `${clean.slice(0, Math.max(0, maxLength - 1))}…` : clean;
}

const UUID_VALUE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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
