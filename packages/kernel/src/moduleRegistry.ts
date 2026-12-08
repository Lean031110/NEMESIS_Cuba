export type ModuleStatus =
  | 'SPECIFIED'
  | 'REGISTERED'
  | 'INITIALIZING'
  | 'READY'
  | 'DEGRADED'
  | 'FAILED'
  | 'PAUSED'
  | 'STOPPING'
  | 'STOPPED';
export interface ModuleDependency {
  id: string;
  version: string;
  optional?: boolean;
}
export type ModuleKind = 'critical' | 'optional' | 'declarative';
export interface RetryPolicy {
  attempts?: number;
  delayMs?: number;
  maxDelayMs?: number;
  backoff?: number;
}
export interface ModuleManifest {
  id: string;
  name: string;
  version: string;
  owner: string;
  dependencies?: readonly ModuleDependency[];
  permissions?: readonly string[];
  featureFlags?: readonly string[];
  commands?: readonly string[];
  queries?: readonly string[];
  publishes?: readonly string[];
  consumes?: readonly string[];
  /** Contrato explícito: crítico, opcional o declarativo. */
  kind?: ModuleKind;
  /** Reintentos de arranque para fallos temporales de una dependencia. */
  retry?: RetryPolicy;
}
export interface RegisteredModule {
  manifest: ModuleManifest;
  status: ModuleStatus;
}
export class ModuleRegistryError extends Error {
  override readonly name = 'ModuleRegistryError';
}

function major(version: string): number {
  const match = /^(\d+)\./.exec(version);
  if (!match) throw new ModuleRegistryError(`versión inválida: ${version}`);
  return Number(match[1]);
}
function compatible(actual: string, required: string): boolean {
  return major(actual) === major(required);
}

export class ModuleRegistry {
  private readonly modules = new Map<string, RegisteredModule>();
  register(manifest: ModuleManifest): void {
    if (!manifest.id.trim() || !manifest.name.trim() || !manifest.owner.trim())
      throw new ModuleRegistryError('manifest incompleto');
    if (this.modules.has(manifest.id))
      throw new ModuleRegistryError(`módulo duplicado: ${manifest.id}`);
    major(manifest.version);
    this.modules.set(manifest.id, { manifest, status: 'REGISTERED' });
    try {
      this.validateGraph();
    } catch (error) {
      this.modules.delete(manifest.id);
      throw error;
    }
  }
  get(id: string): RegisteredModule | undefined {
    return this.modules.get(id);
  }
  list(): readonly RegisteredModule[] {
    return [...this.modules.values()];
  }
  initializationOrder(): readonly string[] {
    const result: string[] = [];
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const visit = (id: string) => {
      if (visited.has(id)) return;
      if (visiting.has(id)) throw new ModuleRegistryError(`dependencia circular: ${id}`);
      const module = this.modules.get(id);
      if (!module) throw new ModuleRegistryError(`módulo ausente: ${id}`);
      visiting.add(id);
      for (const dep of module.manifest.dependencies ?? [])
        if (this.modules.has(dep.id)) visit(dep.id);
      visiting.delete(id);
      visited.add(id);
      result.push(id);
    };
    for (const id of this.modules.keys()) visit(id);
    return result;
  }
  verify(id: string, requireReady = false): void {
    const module = this.modules.get(id);
    if (!module) throw new ModuleRegistryError(`módulo ausente: ${id}`);
    for (const dep of module.manifest.dependencies ?? []) {
      const target = this.modules.get(dep.id);
      if (!target) {
        if (dep.optional) continue;
        throw new ModuleRegistryError(`${id} requiere ${dep.id}`);
      }
      if (!compatible(target.manifest.version, dep.version))
        throw new ModuleRegistryError(
          `${id} incompatible con ${dep.id}@${target.manifest.version}`,
        );
      if (!dep.optional) {
        const allowed = requireReady ? ['READY', 'DEGRADED'] : ['REGISTERED', 'READY', 'DEGRADED'];
        if (!allowed.includes(target.status))
          throw new ModuleRegistryError(`${id} depende de ${dep.id} en estado ${target.status}`);
      }
    }
  }
  activate(id: string): void {
    this.verify(id, true);
    const module = this.modules.get(id)!;
    module.status = 'READY';
  }
  /** Transición de ciclo de vida usada por el kernel; no valida reglas de negocio. */
  setStatus(id: string, status: ModuleStatus): void {
    const module = this.modules.get(id);
    if (!module) throw new ModuleRegistryError(`módulo ausente: ${id}`);
    module.status = status;
  }
  pause(id: string): void {
    const module = this.modules.get(id);
    if (!module) throw new ModuleRegistryError(`módulo ausente: ${id}`);
    module.status = 'PAUSED';
  }
  stop(id: string): void {
    const module = this.modules.get(id);
    if (!module) throw new ModuleRegistryError(`módulo ausente: ${id}`);
    module.status = 'STOPPED';
  }
  private validateGraph(): void {
    this.initializationOrder();
    for (const module of this.modules.values())
      for (const dep of module.manifest.dependencies ?? []) {
        const target = this.modules.get(dep.id);
        if (!target && !dep.optional)
          throw new ModuleRegistryError(`${module.manifest.id} requiere ${dep.id}`);
        if (target && !compatible(target.manifest.version, dep.version))
          throw new ModuleRegistryError(
            `${module.manifest.id} incompatible con ${dep.id}@${target.manifest.version}`,
          );
      }
  }
}
