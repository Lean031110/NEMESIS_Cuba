/**
 * Monitor global de conectividad.
 *
 * Combina `navigator.onLine`, eventos online/offline, visibilidad de la
 * pestaña, una sonda real a `/ready` y los resultados de los clientes HTTP.
 * No depende de React ni de la sesión: el proveedor solo lo suscribe.
 */
import { subscribeTransportOutcomes, type ApiTransportOutcome } from '../api/transportEvents';
import { classifyTransportOutcome } from './classify';
import {
  createInitialConnectivityState,
  hasMeaningfulChange,
  transitionConnectivity,
} from './machine';
import type { ConnectivityEvent, ConnectivityState, ProbeOutcome } from './types';

export interface MonitorEnvironment {
  isOnline(): boolean;
  isVisible(): boolean;
  onOnline(listener: () => void): () => void;
  onOffline(listener: () => void): () => void;
  onVisibility(listener: () => void): () => void;
}

export interface ConnectivityMonitorOptions {
  readonly probe: (signal: AbortSignal) => Promise<ProbeOutcome>;
  readonly now?: () => number;
  readonly environment?: MonitorEnvironment;
  /** Intervalo de comprobación cuando todo funciona y la pestaña está visible. */
  readonly onlineIntervalMs?: number;
  readonly retryBaseMs?: number;
  readonly retryMaxMs?: number;
  readonly maxReconnectAttempts?: number;
  /** Devuelve un valor en [0, 1) para añadir jitter acotado al backoff. */
  readonly jitter?: () => number;
  readonly subscribeTransport?: boolean;
  readonly minRecoveryProbeGapMs?: number;
}

export function browserEnvironment(): MonitorEnvironment {
  const hasWindow = typeof window !== 'undefined';
  const hasDocument = typeof document !== 'undefined';
  return {
    isOnline: () => typeof navigator === 'undefined' || navigator.onLine !== false,
    isVisible: () => !hasDocument || document.visibilityState !== 'hidden',
    onOnline: (listener) => {
      if (!hasWindow) return () => undefined;
      window.addEventListener('online', listener);
      return () => window.removeEventListener('online', listener);
    },
    onOffline: (listener) => {
      if (!hasWindow) return () => undefined;
      window.addEventListener('offline', listener);
      return () => window.removeEventListener('offline', listener);
    },
    onVisibility: (listener) => {
      if (!hasDocument) return () => undefined;
      document.addEventListener('visibilitychange', listener);
      return () => document.removeEventListener('visibilitychange', listener);
    },
  };
}

export class ConnectivityMonitor {
  readonly #probe: ConnectivityMonitorOptions['probe'];
  readonly #now: () => number;
  readonly #env: MonitorEnvironment;
  readonly #onlineIntervalMs: number;
  readonly #retryBaseMs: number;
  readonly #retryMaxMs: number;
  readonly #maxReconnectAttempts: number;
  readonly #jitter: () => number;
  readonly #subscribeTransport: boolean;
  readonly #minRecoveryProbeGapMs: number;
  readonly #listeners = new Set<() => void>();

  #state: ConnectivityState = createInitialConnectivityState();
  #running = false;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #controller: AbortController | null = null;
  #probeSeq = 0;
  #probeInFlight = false;
  #pendingProbe = false;
  #lastProbeStartedAt: number | null = null;
  #unsubscribeTransport: (() => void) | null = null;
  #envCleanups: (() => void)[] = [];

  constructor(options: ConnectivityMonitorOptions) {
    this.#probe = options.probe;
    this.#now = options.now ?? Date.now;
    this.#env = options.environment ?? browserEnvironment();
    this.#onlineIntervalMs = options.onlineIntervalMs ?? 30_000;
    this.#retryBaseMs = options.retryBaseMs ?? 1_000;
    this.#retryMaxMs = options.retryMaxMs ?? 16_000;
    this.#maxReconnectAttempts = Math.max(1, options.maxReconnectAttempts ?? 5);
    this.#jitter = options.jitter ?? Math.random;
    this.#subscribeTransport = options.subscribeTransport ?? true;
    this.#minRecoveryProbeGapMs = options.minRecoveryProbeGapMs ?? 1_000;
    this.#state = createInitialConnectivityState(this.#now());
  }

  getSnapshot = (): ConnectivityState => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  isRunning(): boolean {
    return this.#running;
  }

  start(): void {
    if (this.#running) return;
    this.#running = true;
    this.#lastProbeStartedAt = null;
    if (this.#subscribeTransport) {
      this.#unsubscribeTransport = subscribeTransportOutcomes((outcome) =>
        this.#onTransportOutcome(outcome),
      );
    }
    this.#envCleanups = [
      this.#env.onOnline(() => this.#onBrowserOnline()),
      this.#env.onOffline(() => this.#onBrowserOffline()),
      this.#env.onVisibility(() => this.#onVisibility()),
    ];
    if (!this.#env.isOnline()) {
      this.#dispatch({ type: 'browser_offline', at: this.#now() });
    } else {
      void this.#runProbe();
    }
  }

  stop(): void {
    if (!this.#running) {
      this.#clearTimer();
      return;
    }
    this.#running = false;
    this.#pendingProbe = false;
    this.#clearTimer();
    this.#cancelProbe();
    this.#unsubscribeTransport?.();
    this.#unsubscribeTransport = null;
    for (const cleanup of this.#envCleanups) cleanup();
    this.#envCleanups = [];
    this.#lastProbeStartedAt = null;
  }

  /** Fuerza una comprobación inmediata (botón Reintentar). */
  retryNow(): void {
    if (!this.#running) return;
    const at = this.#now();
    this.#dispatch({ type: 'retry_requested', at });
    this.#pendingProbe = false;
    this.#cancelProbe();
    this.#clearTimer();
    void this.#runProbe(true);
  }

  dismissRecovery(): void {
    this.#dispatch({ type: 'recovery_dismissed' });
  }

  /** Expuesto para pruebas deterministas; equivale a una comprobación manual. */
  async checkNow(): Promise<void> {
    this.#pendingProbe = false;
    this.#cancelProbe();
    this.#clearTimer();
    await this.#runProbe(true);
  }

  #dispatch(event: ConnectivityEvent): void {
    const previous = this.#state;
    const next = transitionConnectivity(previous, event);
    if (next === previous) return;
    this.#state = next;
    if (!hasMeaningfulChange(previous, next)) return;
    for (const listener of [...this.#listeners]) listener();
  }

  #backoffDelay(failedAttempt: number): number {
    const exponent = Math.max(0, Math.min(failedAttempt - 1, 5));
    const base = Math.min(this.#retryMaxMs, this.#retryBaseMs * 2 ** exponent);
    const jitterValue = Math.min(1, Math.max(0, this.#jitter()));
    return Math.round(base * (1 + jitterValue * 0.25));
  }

  #clearTimer(): void {
    if (this.#timer !== null) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
  }

  #scheduleAt(at: number): void {
    this.#clearTimer();
    if (!this.#running || !this.#env.isVisible()) return;
    const delay = Math.max(0, at - this.#now());
    this.#timer = setTimeout(() => {
      this.#timer = null;
      if (!this.#running) return;
      if (!this.#env.isVisible()) return;
      void this.#runProbe();
    }, delay);
  }

  #scheduleNext(): void {
    const state = this.#state;
    if (state.status === 'offline') {
      this.#clearTimer();
      return;
    }
    if (state.status === 'online') {
      this.#scheduleAt(this.#now() + this.#onlineIntervalMs);
      return;
    }
    if (state.nextRetryAt !== null) {
      this.#scheduleAt(state.nextRetryAt);
    }
  }

  #cancelProbe(): void {
    this.#probeSeq += 1;
    this.#probeInFlight = false;
    this.#controller?.abort();
    this.#controller = null;
  }

  async #runProbe(manual = false): Promise<void> {
    if (!this.#running) return;
    if (!manual && !this.#env.isOnline()) {
      this.#clearTimer();
      this.#dispatch({ type: 'browser_offline', at: this.#now() });
      return;
    }
    if (this.#probeInFlight) {
      this.#pendingProbe = true;
      return;
    }
    const seq = ++this.#probeSeq;
    const controller = new AbortController();
    this.#controller = controller;
    this.#probeInFlight = true;
    this.#clearTimer();
    this.#lastProbeStartedAt = this.#now();

    let outcome: ProbeOutcome;
    try {
      outcome = await this.#probe(controller.signal);
    } catch {
      outcome = 'unreachable';
    }
    if (!this.#running || seq !== this.#probeSeq) return;

    this.#probeInFlight = false;
    this.#controller = null;
    const at = this.#now();

    let event: ConnectivityEvent;
    if (outcome === 'online') {
      event = {
        type: 'probe_result',
        outcome,
        at,
        nextRetryAt: null,
        browserOffline: false,
        exhausted: false,
      };
    } else if (!this.#env.isOnline()) {
      event = {
        type: 'probe_result',
        outcome,
        at,
        nextRetryAt: null,
        browserOffline: true,
        exhausted: false,
      };
    } else {
      const nextAttempt = this.#state.attempt + 1;
      const exhausted =
        this.#state.status === 'reconnecting' && nextAttempt >= this.#maxReconnectAttempts;
      const delay = exhausted
        ? this.#backoffDelay(this.#maxReconnectAttempts)
        : this.#backoffDelay(nextAttempt);
      event = {
        type: 'probe_result',
        outcome,
        at,
        nextRetryAt: at + delay,
        browserOffline: false,
        exhausted,
      };
    }

    this.#dispatch(event);
    this.#scheduleNext();

    if (this.#pendingProbe) {
      this.#pendingProbe = false;
      if (this.#running && this.#state.status !== 'offline') {
        // Una señal de transporte durante la sonda actual no debe abrir una
        // segunda petición inmediata ni saltarse el backoff exponencial.
        const minimumNextProbeAt =
          (this.#lastProbeStartedAt ?? at) + this.#minRecoveryProbeGapMs;
        this.#scheduleAt(Math.max(minimumNextProbeAt, this.#state.nextRetryAt ?? 0));
      }
    }
  }

  #onBrowserOffline(): void {
    if (!this.#running) return;
    this.#pendingProbe = false;
    this.#cancelProbe();
    this.#clearTimer();
    this.#dispatch({ type: 'browser_offline', at: this.#now() });
  }

  #onBrowserOnline(): void {
    if (!this.#running) return;
    const at = this.#now();
    if (this.#state.status === 'offline') {
      this.#dispatch({ type: 'browser_online', at });
    }
    this.#pendingProbe = false;
    this.#cancelProbe();
    this.#clearTimer();
    void this.#runProbe();
  }

  #onVisibility(): void {
    if (!this.#running) return;
    if (!this.#env.isVisible()) {
      // Suspende comprobaciones periódicas en segundo plano.
      this.#clearTimer();
      return;
    }
    if (this.#state.status === 'offline') return;
    if (this.#probeInFlight) return;
    if (this.#lastProbeStartedAt !== null) {
      const elapsed = this.#now() - this.#lastProbeStartedAt;
      if (elapsed < this.#minRecoveryProbeGapMs) {
        this.#scheduleAt(this.#lastProbeStartedAt + this.#minRecoveryProbeGapMs);
        return;
      }
    }
    void this.#runProbe();
  }

  #probeSoon(): void {
    if (!this.#running || !this.#env.isVisible()) return;
    if (this.#probeInFlight) {
      this.#pendingProbe = true;
      return;
    }
    if (this.#lastProbeStartedAt !== null) {
      const elapsed = this.#now() - this.#lastProbeStartedAt;
      if (elapsed < this.#minRecoveryProbeGapMs) {
        this.#scheduleAt(this.#lastProbeStartedAt + this.#minRecoveryProbeGapMs);
        return;
      }
    }
    this.#clearTimer();
    void this.#runProbe();
  }

  #onTransportOutcome(outcome: ApiTransportOutcome): void {
    if (!this.#running) return;
    const signal = classifyTransportOutcome(outcome);
    if (signal.kind === 'ignore') return;
    const at = this.#now();
    if (signal.kind === 'server_contact') {
      this.#dispatch({ type: 'server_contact', at });
      if (this.#state.status !== 'online' && this.#state.status !== 'checking') {
        this.#probeSoon();
      }
      return;
    }
    // server_unavailable
    if (!this.#env.isOnline()) {
      this.#dispatch({ type: 'browser_offline', at });
      return;
    }
    const current = this.#state;
    if (outcome.kind === 'response') {
      // 5xx es una respuesta HTTP real del servidor (aunque no sea saludable).
      this.#dispatch({ type: 'server_contact', at });
    }
    if (current.status === 'offline' || current.status === 'reconnecting') return;
    if (current.status === 'server_unavailable' && current.failure === signal.failure) return;
    const nextRetryAt = at + this.#backoffDelay(1);
    this.#dispatch({
      type: 'server_failure',
      failure: signal.failure,
      at,
      nextRetryAt,
    });
    this.#scheduleNext();
  }
}
