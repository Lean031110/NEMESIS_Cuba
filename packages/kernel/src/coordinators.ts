import { advanceClock, type WorldClock } from '@nemesis/runtime';
import type { ModuleRegistry } from './moduleRegistry.js';
export interface TimeRegistration {
  moduleId: string;
  everyTicks: number;
  priority: number;
  nextTick: number;
  dependsOn?: readonly string[];
}
export class TimeCoordinator {
  private readonly registrations = new Map<string, TimeRegistration>();
  constructor(
    private clock: WorldClock,
    private readonly registry: ModuleRegistry,
  ) {}
  register(input: TimeRegistration): void {
    if (!Number.isSafeInteger(input.everyTicks) || input.everyTicks < 1) {
      throw new Error('frecuencia temporal inválida');
    }
    if (!Number.isSafeInteger(input.nextTick) || input.nextTick < 0) {
      throw new Error('próximo tick inválido');
    }
    if (!this.registry.get(input.moduleId))
      throw new Error(`módulo temporal ausente: ${input.moduleId}`);
    if (this.registrations.has(input.moduleId))
      throw new Error(`declaración temporal duplicada: ${input.moduleId}`);
    this.registrations.set(input.moduleId, {
      ...input,
      ...(input.dependsOn ? { dependsOn: [...input.dependsOn] } : {}),
    });
  }
  due(): readonly TimeRegistration[] {
    return [...this.registrations.values()]
      .filter((entry) => entry.nextTick <= this.clock.tick)
      .filter((entry) =>
        (entry.dependsOn ?? []).every((id) => this.registry.get(id)?.status === 'READY'),
      )
      .sort(
        (left, right) =>
          right.priority - left.priority || left.moduleId.localeCompare(right.moduleId),
      );
  }
  advance(ticks = 1): WorldClock {
    this.clock = advanceClock(this.clock, ticks);
    return this.clock;
  }
  now(): WorldClock {
    return this.clock;
  }
}
export type HealthState = 'UNKNOWN' | 'READY' | 'DEGRADED' | 'FAILED' | 'PAUSED';
export interface HealthReport {
  moduleId: string;
  state: HealthState;
  detail?: string;
  checkedAt: number;
}
export class HealthManager {
  private readonly reports = new Map<string, HealthReport>();
  report(moduleId: string, state: HealthState, detail?: string, checkedAt = Date.now()): void {
    this.reports.set(moduleId, { moduleId, state, ...(detail ? { detail } : {}), checkedAt });
  }
  get(moduleId: string): HealthReport | undefined {
    return this.reports.get(moduleId);
  }
  list(): readonly HealthReport[] {
    return [...this.reports.values()];
  }
}
