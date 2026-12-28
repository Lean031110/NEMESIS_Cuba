/** Modelo de estado global de conectividad de NÉMESIS CUBA. */

export type ConnectivityStatus =
  'checking' | 'online' | 'offline' | 'server_unavailable' | 'reconnecting';

export type ConnectivityFailure = 'offline' | 'unreachable' | 'timeout' | 'not_ready';

export type DegradedPreviousStatus = Exclude<ConnectivityStatus, 'online' | 'checking'>;

export interface RecoveryNotice {
  readonly at: number;
  readonly previous: DegradedPreviousStatus;
}

export interface ConnectivityState {
  readonly status: ConnectivityStatus;
  readonly failure: ConnectivityFailure | null;
  /** Instante en que comenzó el estado actual. */
  readonly since: number;
  /**
   * Hora de la última respuesta HTTP real del servidor. No es la hora de
   * sincronización de los datos en memoria de cada módulo.
   */
  readonly lastServerResponseAt: number | null;
  /** Hora de la última confirmación de disponibilidad (`/ready`). */
  readonly lastReadyAt: number | null;
  /** Intentos fallidos consecutivos dentro del episodio actual. */
  readonly attempt: number;
  readonly nextRetryAt: number | null;
  /** Aviso de recuperación pendiente de mostrar y cerrar una sola vez. */
  readonly recovery: RecoveryNotice | null;
}

export type ProbeOutcome = 'online' | 'not_ready' | 'unreachable' | 'timeout';

export type ConnectivityEvent =
  | { readonly type: 'server_contact'; readonly at: number }
  | {
      readonly type: 'server_failure';
      readonly failure: Exclude<ConnectivityFailure, 'offline'>;
      readonly at: number;
      readonly nextRetryAt: number;
    }
  | {
      readonly type: 'probe_result';
      readonly outcome: ProbeOutcome;
      readonly at: number;
      readonly nextRetryAt: number | null;
      /** El navegador informó que no hay red en el momento de fallar. */
      readonly browserOffline: boolean;
      /** Se agotaron los reintentos de reconexión. */
      readonly exhausted: boolean;
    }
  | { readonly type: 'browser_offline'; readonly at: number }
  | { readonly type: 'browser_online'; readonly at: number }
  | { readonly type: 'retry_requested'; readonly at: number }
  | { readonly type: 'recovery_dismissed' };

export type ConnectivitySignal =
  | { readonly kind: 'server_contact' }
  | {
      readonly kind: 'server_unavailable';
      readonly failure: Exclude<ConnectivityFailure, 'offline'>;
    }
  | { readonly kind: 'ignore' };
