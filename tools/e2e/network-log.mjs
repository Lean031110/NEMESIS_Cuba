/**
 * Registro saneado de red para los smokes E2E de navegador.
 *
 * Un fallo de consola del tipo «Failed to load resource: 503 ()» no dice qué
 * recurso falló. Este módulo convierte eventos de Playwright en entradas
 * mínimas —método, ruta, estado y tipo de recurso— para poder identificar el
 * recurso sin filtrar datos personales.
 *
 * Nunca se guarda la query ni el fragmento (pueden llevar identificadores de
 * sesión o correo), ni cabeceras, cookies, cuerpos de respuesta o credenciales.
 */

const UNPARSEABLE_URL = '[url-no-analizable]';
const REDACTED_SEGMENT = '[segmento-redactado]';
const MAX_SEGMENT_LENGTH = 32;
const DEFAULT_LIMIT = 40;

export function sanitizePath(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl === '') return UNPARSEABLE_URL;
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return UNPARSEABLE_URL;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return `[esquema:${url.protocol}]`;
  return url.pathname
    .split('/')
    .map((segment) =>
      segment.length > MAX_SEGMENT_LENGTH && !segment.includes('.') ? REDACTED_SEGMENT : segment,
    )
    .join('/');
}

export function describeRequest(request) {
  const method = typeof request?.method === 'function' ? request.method() : 'GET';
  const url = typeof request?.url === 'function' ? request.url() : '';
  const resourceType =
    typeof request?.resourceType === 'function' ? request.resourceType() : 'other';
  return { method, path: sanitizePath(url), resourceType };
}

function failureText(request) {
  const failure = typeof request?.failure === 'function' ? request.failure() : null;
  const text = typeof failure?.errorText === 'string' ? failure.errorText : 'unknown';
  return text.slice(0, 120);
}

export function createNetworkRecorder(options = {}) {
  const limit =
    Number.isInteger(options.limit) && options.limit > 0 ? options.limit : DEFAULT_LIMIT;
  const entries = [];
  let dropped = 0;

  const push = (entry) => {
    if (entries.length < limit) entries.push(entry);
    else dropped += 1;
  };

  return {
    onResponse(response) {
      const status = typeof response?.status === 'function' ? response.status() : 0;
      if (status < 400) return;
      push({ kind: 'response', ...describeRequest(response.request?.()), status });
    },
    onRequestFailed(request) {
      push({ kind: 'requestfailed', ...describeRequest(request), error: failureText(request) });
    },
    entries: () => entries.map((entry) => ({ ...entry })),
    dropped: () => dropped,
  };
}

export function summarizeNetwork(entries) {
  const counts = new Map();
  for (const entry of entries) {
    const outcome =
      entry.kind === 'response' ? String(entry.status) : `sin respuesta (${entry.error})`;
    const key = `${entry.method} ${entry.path} → ${outcome} [${entry.resourceType}]`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([key, count]) => (count === 1 ? key : `${key} ×${count}`));
}
