import type { Pool } from 'pg';
import type { NotificationEventPort } from '@nemesis/notifications';
import { GameStore, type PolicyStore } from '@nemesis/game-store';
import type { EconomyStore } from '@nemesis/economy-store';

export interface GameStoreWiringOptions {
  readonly pool: Pool;
  readonly economy: EconomyStore;
  readonly policies?: PolicyStore;
  readonly lifeRates?: Partial<import('@nemesis/domain').LifeRates>;
  readonly tickMs?: number;
  readonly notifications?: NotificationEventPort;
  readonly now?: () => number;
}

/**
 * Punto único de cableado del servidor. El puerto de recompensas debe ser el
 * ledger real; un GameStore sin puerto rechaza cualquier misión con premio.
 */
export function createGameStore(options: GameStoreWiringOptions): GameStore {
  return new GameStore({
    pool: options.pool,
    rewards: options.economy,
    ...(options.lifeRates ? { lifeRates: options.lifeRates } : {}),
    ...(options.policies === undefined ? {} : { policies: options.policies }),
    ...(options.tickMs === undefined ? {} : { tickMs: options.tickMs }),
    ...(options.notifications === undefined ? {} : { notifications: options.notifications }),
    ...(options.now === undefined ? {} : { now: options.now }),
  });
}
