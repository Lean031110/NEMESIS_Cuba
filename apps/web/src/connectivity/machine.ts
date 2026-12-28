/**
 * Máquina de estados pura del sistema de conectividad.
 *
 * Transiciones relevantes:
 *   checking ──ok──▶ online
 *   checking ──fallo/probe──▶ server_unavailable | offline
 *   online ──offline──▶ offline
 *   online ──fallo de comunicación──▶ server_unavailable
 *   offline ──online──▶ reconnecting ──ok──▶ online (aviso único)
 *   reconnecting ──fallo (con reintentos)──▶ reconnecting
 *   reconnecting ──reintentos agotados──▶ server_unavailable
 *   server_unavailable ──ok──▶ online (aviso único)
 *   cualquier estado ──offline──▶ offline
 */
import type {
  ConnectivityEvent,
  ConnectivityFailure,
  ConnectivityState,
  DegradedPreviousStatus,
} from './types';

export function createInitialConnectivityState(now = 0): ConnectivityState {
  return {
    status: 'checking',
    failure: null,
    since: now,
    lastServerResponseAt: null,
    lastReadyAt: null,
    attempt: 0,
    nextRetryAt: null,
    recovery: null,
  };
}

function degradedPrevious(status: ConnectivityState['status']): DegradedPreviousStatus | null {
  if (status === 'offline' || status === 'server_unavailable' || status === 'reconnecting') {
    return status;
  }
  return null;
}

function failureFromOutcome(outcome: 'not_ready' | 'unreachable' | 'timeout'): ConnectivityFailure {
  return outcome;
}

export function transitionConnectivity(
  state: ConnectivityState,
  event: ConnectivityEvent,
): ConnectivityState {
  switch (event.type) {
    case 'server_contact': {
      if (state.lastServerResponseAt === event.at) return state;
      return { ...state, lastServerResponseAt: event.at };
    }

    case 'server_failure': {
      if (state.status === 'offline') return state;
      if (state.status === 'reconnecting') {
        // La evidencia de transporte durante una reconexión no adelanta el
        // resultado de la sonda con backoff.
        return state;
      }
      if (state.status === 'server_unavailable' && state.failure === event.failure) {
        return state;
      }
      return {
        ...state,
        status: 'server_unavailable',
        failure: event.failure,
        since: state.status === 'server_unavailable' ? state.since : event.at,
        attempt: state.status === 'online' || state.status === 'checking' ? 1 : state.attempt,
        nextRetryAt: event.nextRetryAt,
        recovery: null,
      };
    }

    case 'probe_result': {
      if (event.outcome === 'online') {
        const previous = state.status;
        if (previous === 'online') {
          return {
            ...state,
            failure: null,
            lastServerResponseAt: event.at,
            lastReadyAt: event.at,
            attempt: 0,
            nextRetryAt: null,
          };
        }
        const degraded = degradedPrevious(previous);
        return {
          ...state,
          status: 'online',
          failure: null,
          since: event.at,
          lastServerResponseAt: event.at,
          lastReadyAt: event.at,
          attempt: 0,
          nextRetryAt: null,
          recovery: degraded === null ? state.recovery : { at: event.at, previous: degraded },
        };
      }

      if (event.browserOffline) {
        return browserOffline(state, event.at);
      }

      // Un fallo de sonda mientras el estado ya es offline se ignora salvo que
      // se haya pedido un reintento manual (en ese caso el estado es
      // `reconnecting`).
      if (state.status === 'offline') return state;

      const failure = failureFromOutcome(event.outcome);
      const nextAttempt = state.attempt + 1;

      if (state.status === 'reconnecting' && !event.exhausted) {
        return {
          ...state,
          failure,
          attempt: nextAttempt,
          nextRetryAt: event.nextRetryAt,
          recovery: null,
        };
      }

      return {
        ...state,
        status: 'server_unavailable',
        failure,
        // Un 503 o una respuesta de readiness inválida demuestran contacto real
        // con el servidor; un timeout o error de transporte no.
        lastServerResponseAt: event.outcome === 'not_ready' ? event.at : state.lastServerResponseAt,
        since: state.status === 'server_unavailable' ? state.since : event.at,
        attempt: nextAttempt,
        nextRetryAt: event.nextRetryAt,
        recovery: null,
      };
    }

    case 'browser_offline':
      return browserOffline(state, event.at);

    case 'browser_online': {
      if (state.status !== 'offline') return state;
      return {
        ...state,
        status: 'reconnecting',
        failure: null,
        since: event.at,
        attempt: 0,
        nextRetryAt: event.at,
        recovery: null,
      };
    }

    case 'retry_requested': {
      if (state.status === 'online' || state.status === 'checking') return state;
      if (state.status === 'reconnecting' && state.attempt === 0) return state;
      return {
        ...state,
        status: 'reconnecting',
        failure: null,
        since: state.status === 'reconnecting' ? state.since : event.at,
        attempt: 0,
        nextRetryAt: event.at,
        recovery: null,
      };
    }

    case 'recovery_dismissed': {
      if (state.recovery === null) return state;
      return { ...state, recovery: null };
    }
  }
}

function browserOffline(state: ConnectivityState, at: number): ConnectivityState {
  if (state.status === 'offline' && state.failure === 'offline') return state;
  return {
    ...state,
    status: 'offline',
    failure: 'offline',
    since: state.status === 'offline' ? state.since : at,
    attempt: 0,
    nextRetryAt: null,
    recovery: null,
  };
}

/**
 * Indica si dos estados suponen un cambio visible para la interfaz. Las
 * marcas de tiempo silenciosas, los intentos y los reintentos programados no
 * deben provocar renders, parpadeos ni anuncios repetidos.
 */
export function hasMeaningfulChange(previous: ConnectivityState, next: ConnectivityState): boolean {
  return (
    previous.status !== next.status ||
    previous.failure !== next.failure ||
    previous.since !== next.since ||
    previous.recovery?.at !== next.recovery?.at ||
    previous.recovery?.previous !== next.recovery?.previous
  );
}
