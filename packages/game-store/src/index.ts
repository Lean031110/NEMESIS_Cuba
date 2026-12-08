import type { Pool } from 'pg';
import { AuditStore, type AppendAuditInput, type AuditEntry } from './audit.js';
import { WorldClockStore, characterWorldTimeAt, type ClockView } from './clock.js';
import { InventoryStore, type InventoryItem } from './inventory.js';
import { LifeStore, type LifeView } from './life.js';

export { AuditStore } from './audit.js';
export type { AppendAuditInput, AuditActorKind, AuditEntry } from './audit.js';
export { WorldClockStore, characterWorldTimeAt, tickAt, worldTimeAt } from './clock.js';
export type { ClockRow, ClockView } from './clock.js';
export { InventoryStore } from './inventory.js';
export type { InventoryItem } from './inventory.js';
export { LifeStore, advanceLife } from './life.js';
export type { LifeView } from './life.js';

export interface LifeSnapshot extends LifeView {
  /** Tiempo del mundo visto por este personaje (excluye su siesta). */
  readonly worldTimeMs: number;
}

export interface GameStoreOptions {
  readonly pool: Pool;
  readonly tickMs?: number;
}

/** Fachada de los servicios lúdicos; cada dominio conserva su propio store. */
export class GameStore {
  readonly clock: WorldClockStore;
  readonly life: LifeStore;
  readonly inventory: InventoryStore;
  readonly audit: AuditStore;

  constructor(options: GameStoreOptions) {
    this.clock = new WorldClockStore(options);
    this.life = new LifeStore({ pool: options.pool });
    this.inventory = new InventoryStore({ pool: options.pool });
    this.audit = new AuditStore({ pool: options.pool });
  }

  async getClock(worldId: string, nowMs: number): Promise<ClockView> {
    return this.clock.get(worldId, nowMs);
  }

  async getLife(worldId: string, characterId: string, nowMs: number): Promise<LifeSnapshot> {
    const [life, clock] = await Promise.all([
      this.life.get(worldId, characterId, nowMs),
      this.clock.row(worldId, nowMs),
    ]);
    return { ...life, worldTimeMs: characterWorldTimeAt(clock, nowMs, life.siesta) };
  }

  async startSiesta(worldId: string, characterId: string, nowMs: number): Promise<LifeSnapshot> {
    const life = await this.life.startSiesta(worldId, characterId, nowMs);
    const clock = await this.clock.row(worldId, nowMs);
    return { ...life, worldTimeMs: characterWorldTimeAt(clock, nowMs, life.siesta) };
  }

  async listInventory(worldId: string, characterId: string): Promise<InventoryItem[]> {
    return this.inventory.listCharacter(worldId, characterId);
  }

  async appendAudit(input: AppendAuditInput): Promise<AuditEntry> {
    return this.audit.append(input);
  }

  async listAudit(
    worldId: string,
    options: { limit?: number; offset?: number } = {},
  ): Promise<{ items: AuditEntry[]; total: number }> {
    return this.audit.list(worldId, options);
  }

  async pauseClock(worldId: string, nowMs: number, reason: string): Promise<ClockView> {
    return this.clock.pause(worldId, nowMs, reason);
  }

  async resumeClock(worldId: string, nowMs: number): Promise<ClockView> {
    return this.clock.resume(worldId, nowMs);
  }
}
