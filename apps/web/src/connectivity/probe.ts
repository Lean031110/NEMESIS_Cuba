/**
 * Sonda real de disponibilidad de la API.
 *
 * Usa `GET /ready` (readiness): responde 200 cuando la API, la base y las
 * migraciones están listas; 503 cuando la API responde pero un servicio aún no
 * está preparado. Un 401/403/404/429 no se interpreta como pérdida de conexión:
 * demuestra que el servidor está alcanzable.
 */
import { classifyHttpStatus } from './classify';
import type { ProbeOutcome } from './types';

export const READINESS_PATH = '/ready';
export const DEFAULT_PROBE_TIMEOUT_MS = 5_000;

export interface ReadinessProbeOptions {
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function createReadinessProbe(
  options: ReadinessProbeOptions = {},
): (signal: AbortSignal) => Promise<ProbeOutcome> {
  const baseUrl = (options.baseUrl ?? '').replace(/\/$/, '');
  const timeoutMs = options.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
  return async (signal: AbortSignal): Promise<ProbeOutcome> => {
    const fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    const controller = new AbortController();
    let timedOut = false;
    const onAbort = (): void => controller.abort();
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', onAbort, { once: true });
    }
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            controller.abort();
          }, timeoutMs)
        : null;

    try {
      const response = await fetchImpl(`${baseUrl}${READINESS_PATH}`, {
        method: 'GET',
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) {
        return response.status < 500 ? 'not_ready' : classifyHttpStatus(response.status);
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        return 'not_ready';
      }
      if (isRecord(body) && body['status'] === 'ready') {
        return 'online';
      }
      return 'not_ready';
    } catch {
      if (timedOut) return 'timeout';
      return 'unreachable';
    } finally {
      if (timer !== null) clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    }
  };
}
