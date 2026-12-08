import { HealthManager } from './coordinators.js';
import {
  ModuleRegistry,
  type ModuleKind,
  type ModuleManifest,
  type ModuleStatus,
  type RetryPolicy,
} from './moduleRegistry.js';

export type KernelState = 'STOPPED' | 'STARTING' | 'READY' | 'DEGRADED' | 'FAILED' | 'STOPPING';

export interface KernelHealth {
  readonly state: 'READY' | 'DEGRADED' | 'FAILED' | 'PAUSED' | 'UNKNOWN';
  readonly detail?: string;
}

export interface KernelModule {
  readonly manifest: ModuleManifest;
  start?(): void | Promise<void>;
  stop?(): void | Promise<void>;
  health?(): KernelHealth | Promise<KernelHealth>;
}

export interface KernelModuleSnapshot {
  readonly id: string;
  readonly status: ModuleStatus;
  readonly kind: ModuleKind;
  readonly version: string;
  readonly attempts: number;
  readonly health: KernelHealth | null;
  readonly lastError: string | null;
}

export interface KernelSnapshot {
  readonly state: KernelState;
  readonly modules: readonly KernelModuleSnapshot[];
  readonly startedAt: string | null;
  readonly stoppedAt: string | null;
}

export interface KernelLifecycleEvent {
  readonly type:
    | 'kernel.starting'
    | 'kernel.ready'
    | 'kernel.degraded'
    | 'kernel.failed'
    | 'kernel.stopping'
    | 'kernel.stopped'
    | 'module.starting'
    | 'module.retrying'
    | 'module.ready'
    | 'module.failed'
    | 'module.stopped';
  readonly moduleId?: string;
  readonly detail?: string;
  readonly state?: KernelState;
}

export interface KernelOptions {
  readonly defaultRetry?: RetryPolicy;
  readonly onEvent?: (event: KernelLifecycleEvent) => void;
}

export class KernelError extends Error {
  override readonly name = 'KernelError';
}

const DEFAULT_RETRY: Required<RetryPolicy> = {
  attempts: 1,
  delayMs: 0,
  maxDelayMs: 0,
  backoff: 2,
};

function moduleKind(module: KernelModule): ModuleKind {
  return (
    module.manifest.kind ??
    (module.start !== undefined || module.health !== undefined ? 'critical' : 'declarative')
  );
}

function retryPolicy(module: KernelModule, fallback: Required<RetryPolicy>): Required<RetryPolicy> {
  const configured = module.manifest.retry;
  if (configured === undefined) return fallback;
  return {
    attempts: Math.max(1, configured.attempts ?? fallback.attempts),
    delayMs: Math.max(0, configured.delayMs ?? fallback.delayMs),
    maxDelayMs: Math.max(0, configured.maxDelayMs ?? fallback.maxDelayMs),
    backoff: Math.max(1, configured.backoff ?? fallback.backoff),
  };
}

function delay(ms: number): Promise<void> {
  return ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Ciclo de vida del kernel: arranca módulos en orden de dependencias, detiene
 * en orden inverso y publica salud agregada. El kernel no ejecuta reglas de
 * negocio; cada módulo conserva su implementación.
 *
 * Un módulo declarativo (sin start/health) nunca se publica como READY. Un
 * módulo opcional puede degradarse sin tumbar el kernel. Los críticos deben
 * estar READY para que el agregado sea READY.
 */
export class Kernel {
  readonly registry = new ModuleRegistry();
  readonly health = new HealthManager();
  readonly #modules = new Map<string, KernelModule>();
  readonly #started: string[] = [];
  readonly #attempts = new Map<string, number>();
  readonly #errors = new Map<string, string>();
  readonly #defaultRetry: Required<RetryPolicy>;
  readonly #onEvent: ((event: KernelLifecycleEvent) => void) | undefined;
  #state: KernelState = 'STOPPED';
  #startedAt: string | null = null;
  #stoppedAt: string | null = null;
  #startPromise: Promise<KernelSnapshot> | null = null;
  #stopPromise: Promise<KernelSnapshot> | null = null;

  constructor(options: KernelOptions = {}) {
    this.#defaultRetry = { ...DEFAULT_RETRY, ...options.defaultRetry };
    this.#onEvent = options.onEvent;
  }

  register(module: KernelModule): void {
    if (this.#modules.has(module.manifest.id)) {
      throw new KernelError(`módulo duplicado: ${module.manifest.id}`);
    }
    this.registry.register(module.manifest);
    this.#modules.set(module.manifest.id, module);
  }

  get(id: string): KernelModule | undefined {
    return this.#modules.get(id);
  }

  state(): KernelState {
    return this.#state;
  }

  async start(): Promise<KernelSnapshot> {
    if (this.#state === 'READY' || this.#state === 'DEGRADED') return this.snapshot();
    if (this.#startPromise !== null) return this.#startPromise;
    this.#startPromise = (async () => {
      if (this.#stopPromise !== null) await this.#stopPromise.catch(() => undefined);
      return this.#startInternal();
    })().finally(() => {
      this.#startPromise = null;
    });
    return this.#startPromise;
  }

  async stop(): Promise<KernelSnapshot> {
    if (this.#stopPromise !== null) return this.#stopPromise;
    this.#stopPromise = (async () => {
      if (this.#startPromise !== null) await this.#startPromise.catch(() => undefined);
      if (this.#state === 'STOPPED') return this.snapshot();
      this.#setState('STOPPING');
      const failures = await this.#stopStarted();
      this.#stoppedAt = new Date().toISOString();
      this.#state = failures > 0 ? 'FAILED' : 'STOPPED';
      this.#emit({ type: this.#state === 'FAILED' ? 'kernel.failed' : 'kernel.stopped' });
      return this.snapshot();
    })().finally(() => {
      this.#stopPromise = null;
    });
    return this.#stopPromise;
  }

  /**
   * Reintenta los módulos críticos que quedaron FAILED/STOPPED y actualiza la
   * salud del resto. Es seguro llamarlo periódicamente: no arranca dos veces
   * los módulos READY ni compite con start/stop.
   */
  async recover(): Promise<KernelSnapshot> {
    if (this.#startPromise !== null) return this.#startPromise;
    if (this.#stopPromise !== null) return this.#stopPromise;
    const hasRecoverable = this.registry.list().some(({ manifest, status }) => {
      const module = this.#modules.get(manifest.id);
      return (
        module !== undefined &&
        moduleKind(module) !== 'declarative' &&
        (status === 'FAILED' || status === 'STOPPED' || status === 'PAUSED')
      );
    });
    if (!hasRecoverable) return this.refreshHealth();
    if (this.#state === 'READY' || this.#state === 'DEGRADED') return this.#startInternal();
    return this.start();
  }

  async refreshHealth(): Promise<KernelSnapshot> {
    for (const id of this.#started) {
      const module = this.#modules.get(id);
      if (module === undefined || module.health === undefined) continue;
      try {
        const result = await module.health();
        this.health.report(id, result.state, result.detail);
        if (result.state === 'FAILED') {
          this.registry.setStatus(id, 'FAILED');
          this.#errors.set(id, result.detail ?? 'health falló');
        } else if (result.state === 'DEGRADED') {
          this.registry.setStatus(id, 'DEGRADED');
        } else if (result.state === 'READY') {
          this.registry.setStatus(id, 'READY');
          this.#errors.delete(id);
        }
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        this.health.report(id, 'FAILED', detail);
        this.registry.setStatus(id, 'FAILED');
        this.#errors.set(id, detail);
      }
    }
    this.#state = this.#aggregateState();
    this.#emit({
      type:
        this.#state === 'READY'
          ? 'kernel.ready'
          : this.#state === 'DEGRADED'
            ? 'kernel.degraded'
            : this.#state === 'FAILED'
              ? 'kernel.failed'
              : 'kernel.starting',
      state: this.#state,
    });
    return this.snapshot();
  }

  snapshot(): KernelSnapshot {
    return {
      state: this.#state,
      startedAt: this.#startedAt,
      stoppedAt: this.#stoppedAt,
      modules: this.registry.list().map(({ manifest, status }) => {
        const module = this.#modules.get(manifest.id);
        return {
          id: manifest.id,
          status,
          kind: module === undefined ? 'declarative' : moduleKind(module),
          version: manifest.version,
          attempts: this.#attempts.get(manifest.id) ?? 0,
          health: this.health.get(manifest.id) ?? null,
          lastError: this.#errors.get(manifest.id) ?? null,
        };
      }),
    };
  }

  async #startInternal(): Promise<KernelSnapshot> {
    this.#setState('STARTING');
    this.#startedAt = new Date().toISOString();
    this.#stoppedAt = null;

    let order: readonly string[];
    try {
      order = this.registry.initializationOrder();
    } catch (error) {
      this.#state = 'FAILED';
      const detail = error instanceof Error ? error.message : String(error);
      throw new KernelError(`grafo de módulos inválido: ${detail}`);
    }

    for (const id of order) {
      const module = this.#modules.get(id);
      if (module === undefined) throw new KernelError(`módulo ausente: ${id}`);
      const kind = moduleKind(module);
      const current = this.registry.get(id)?.status;
      if (kind === 'declarative') {
        if (current !== 'READY') this.registry.setStatus(id, 'REGISTERED');
        continue;
      }
      if (current === 'READY' && this.health.get(id)?.state !== 'FAILED') continue;
      if (this.#started.includes(id) && current === 'DEGRADED') continue;

      this.registry.setStatus(id, 'INITIALIZING');
      this.#emit({ type: 'module.starting', moduleId: id });
      try {
        await this.#startModule(module);
        if (!this.#started.includes(id)) this.#started.push(id);
        this.registry.activate(id);
        this.health.report(id, 'READY');
        this.#errors.delete(id);
        this.#emit({ type: 'module.ready', moduleId: id });
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        this.registry.setStatus(id, kind === 'optional' ? 'DEGRADED' : 'FAILED');
        this.health.report(id, kind === 'optional' ? 'DEGRADED' : 'FAILED', detail);
        this.#errors.set(id, detail);
        this.#emit({ type: 'module.failed', moduleId: id, detail });
        if (kind === 'optional') continue;
        this.#state = 'FAILED';
        await this.#stopStarted();
        throw new KernelError(`falló el arranque de ${id}: ${detail}`);
      }
    }

    await this.refreshHealth();
    this.#state = this.#aggregateState();
    return this.snapshot();
  }

  async #startModule(module: KernelModule): Promise<void> {
    const id = module.manifest.id;
    const policy = retryPolicy(module, this.#defaultRetry);
    let lastError: unknown;
    for (let attempt = 1; attempt <= policy.attempts; attempt += 1) {
      this.#attempts.set(id, attempt);
      try {
        await module.start?.();
        return;
      } catch (error) {
        lastError = error;
        const detail = error instanceof Error ? error.message : String(error);
        this.#errors.set(id, detail);
        if (attempt >= policy.attempts) break;
        this.health.report(
          id,
          'DEGRADED',
          `reintento ${attempt + 1}/${policy.attempts} tras: ${detail}`,
        );
        this.#emit({
          type: 'module.retrying',
          moduleId: id,
          detail: `intento ${attempt}/${policy.attempts}: ${detail}`,
        });
        const backoff = policy.delayMs * policy.backoff ** (attempt - 1);
        await delay(Math.min(policy.maxDelayMs, backoff));
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  async #stopStarted(): Promise<number> {
    let failures = 0;
    for (const id of [...this.#started].reverse()) {
      const module = this.#modules.get(id);
      if (module === undefined) continue;
      this.registry.setStatus(id, 'STOPPING');
      try {
        await module.stop?.();
        this.registry.setStatus(id, 'STOPPED');
        this.health.report(id, 'PAUSED', 'detenido');
        this.#emit({ type: 'module.stopped', moduleId: id });
      } catch (error) {
        failures += 1;
        const detail = error instanceof Error ? error.message : String(error);
        this.registry.setStatus(id, 'FAILED');
        this.health.report(id, 'FAILED', detail);
        this.#errors.set(id, detail);
        this.#emit({ type: 'module.failed', moduleId: id, detail });
      }
    }
    this.#started.length = 0;
    return failures;
  }

  #aggregateState(): KernelState {
    const modules = this.registry.list();
    const critical = modules.filter(({ manifest }) => {
      const module = this.#modules.get(manifest.id);
      return module !== undefined && moduleKind(module) === 'critical';
    });
    const optional = modules.filter(({ manifest }) => {
      const module = this.#modules.get(manifest.id);
      return module !== undefined && moduleKind(module) === 'optional';
    });
    if (critical.some(({ status }) => status === 'FAILED')) return 'FAILED';
    if (optional.some(({ status }) => status === 'FAILED')) return 'DEGRADED';
    if (critical.some(({ status }) => status === 'DEGRADED')) return 'DEGRADED';
    if (optional.some(({ status }) => status === 'DEGRADED')) return 'DEGRADED';
    if (critical.length === 0) return 'STOPPED';
    if (critical.every(({ status }) => status === 'READY')) return 'READY';
    if (this.#state === 'STARTING') return 'STARTING';
    if (this.#state === 'STOPPING') return 'STOPPING';
    return 'STOPPED';
  }

  #setState(state: KernelState): void {
    this.#state = state;
    this.#emit({ type: state === 'STARTING' ? 'kernel.starting' : 'kernel.stopping', state });
  }

  #emit(event: KernelLifecycleEvent): void {
    this.#onEvent?.(event);
  }
}
