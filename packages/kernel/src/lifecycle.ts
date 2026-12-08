import { HealthManager } from './coordinators.js';
import { ModuleRegistry, type ModuleManifest, type ModuleStatus } from './moduleRegistry.js';

export type KernelState = 'STOPPED' | 'STARTING' | 'READY' | 'DEGRADED' | 'FAILED';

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
  readonly version: string;
  readonly health: KernelHealth | null;
}

export interface KernelSnapshot {
  readonly state: KernelState;
  readonly modules: readonly KernelModuleSnapshot[];
  readonly startedAt: string | null;
  readonly stoppedAt: string | null;
}

export class KernelError extends Error {
  override readonly name = 'KernelError';
}

/**
 * Ciclo de vida del kernel: arranca módulos en orden de dependencias, detiene
 * en orden inverso y publica salud agregada. El kernel no ejecuta reglas de
 * negocio; cada módulo conserva su implementación.
 */
export class Kernel {
  readonly registry = new ModuleRegistry();
  readonly health = new HealthManager();
  readonly #modules = new Map<string, KernelModule>();
  readonly #started: string[] = [];
  #state: KernelState = 'STOPPED';
  #startedAt: string | null = null;
  #stoppedAt: string | null = null;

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
    if (this.#state === 'STARTING') throw new KernelError('el kernel ya está arrancando');
    this.#state = 'STARTING';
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
      this.registry.setStatus(id, 'INITIALIZING');
      try {
        await module.start?.();
        this.registry.activate(id);
        this.health.report(id, 'READY');
        this.#started.push(id);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        this.registry.setStatus(id, 'FAILED');
        this.health.report(id, 'FAILED', detail);
        this.#state = 'FAILED';
        await this.#stopStarted();
        throw new KernelError(`falló el arranque de ${id}: ${detail}`);
      }
    }

    await this.refreshHealth();
    this.#state = this.#aggregateState();
    return this.snapshot();
  }

  async stop(): Promise<KernelSnapshot> {
    if (this.#state === 'STOPPED') return this.snapshot();
    await this.#stopStarted();
    this.#stoppedAt = new Date().toISOString();
    this.#state = this.#aggregateState();
    return this.snapshot();
  }

  async refreshHealth(): Promise<KernelSnapshot> {
    for (const id of this.#started) {
      const module = this.#modules.get(id);
      if (module === undefined) continue;
      try {
        const result = await module.health?.();
        if (result !== undefined) {
          this.health.report(id, result.state, result.detail);
          if (
            result.state === 'READY' ||
            result.state === 'DEGRADED' ||
            result.state === 'FAILED'
          ) {
            this.registry.setStatus(id, result.state);
          }
        }
      } catch (error) {
        this.health.report(id, 'FAILED', error instanceof Error ? error.message : String(error));
      }
    }
    this.#state = this.#aggregateState();
    return this.snapshot();
  }

  snapshot(): KernelSnapshot {
    return {
      state: this.#state,
      startedAt: this.#startedAt,
      stoppedAt: this.#stoppedAt,
      modules: this.registry.list().map(({ manifest, status }) => ({
        id: manifest.id,
        status,
        version: manifest.version,
        health: this.health.get(manifest.id) ?? null,
      })),
    };
  }

  async #stopStarted(): Promise<void> {
    for (const id of [...this.#started].reverse()) {
      const module = this.#modules.get(id);
      if (module === undefined) continue;
      this.registry.setStatus(id, 'STOPPING');
      try {
        await module.stop?.();
        this.registry.setStatus(id, 'STOPPED');
        this.health.report(id, 'PAUSED', 'detenido');
      } catch (error) {
        this.registry.setStatus(id, 'FAILED');
        this.health.report(id, 'FAILED', error instanceof Error ? error.message : String(error));
      }
    }
    this.#started.length = 0;
  }

  #aggregateState(): KernelState {
    const modules = this.registry.list();
    if (modules.some((module) => module.status === 'FAILED')) return 'FAILED';
    if (modules.some((module) => module.status === 'DEGRADED')) return 'DEGRADED';
    if (modules.length > 0 && modules.every((module) => module.status === 'READY')) {
      return 'READY';
    }
    return 'STOPPED';
  }
}
