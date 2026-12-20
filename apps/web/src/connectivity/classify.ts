/**
 * Clasificación de resultados HTTP. Un error de dominio (401, 403, 404, 409 o
 * 429) demuestra que el servidor responde: nunca se confunde con una caída de
 * red. Solo los fallos de transporte, timeout y 5xx de servicio pueden indicar
 * indisponibilidad.
 */
import type { ApiTransportOutcome } from '../api/transportEvents';
import type { ConnectivitySignal, ProbeOutcome } from './types';

export function classifyTransportOutcome(outcome: ApiTransportOutcome): ConnectivitySignal {
  switch (outcome.kind) {
    case 'cancelled':
      return { kind: 'ignore' };
    case 'timeout':
      return { kind: 'server_unavailable', failure: 'timeout' };
    case 'transport':
      return { kind: 'server_unavailable', failure: 'unreachable' };
    case 'invalid_response':
      // El servidor respondió, aunque con una forma inesperada: no es una
      // pérdida de conexión del dispositivo.
      return { kind: 'server_contact' };
    case 'response': {
      const { status } = outcome;
      if (status >= 500) {
        if (status === 502 || status === 504) {
          return { kind: 'server_unavailable', failure: 'unreachable' };
        }
        return { kind: 'server_unavailable', failure: 'not_ready' };
      }
      return { kind: 'server_contact' };
    }
  }
}

export function classifyHttpStatus(status: number): ProbeOutcome {
  if (status >= 500) {
    if (status === 502 || status === 504) return 'unreachable';
    return 'not_ready';
  }
  // 1xx–4xx (incluidos 401, 403, 404 y 429) acreditan que la API responde.
  return 'online';
}

export function isRecoveredFrom(previous: string): boolean {
  return previous === 'offline' || previous === 'server_unavailable' || previous === 'reconnecting';
}
