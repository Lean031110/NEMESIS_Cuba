import type { LifeSnapshot, ClockView, EconomyWalletView } from '../api/types';
import type { AuthSession } from '../auth/authApi';
export const LIFE: LifeSnapshot = {
  worldId: 'cuba',
  characterId: 'ana',
  energy: 50,
  hunger: 50,
  mood: 'neutral',
  siesta: null,
  timeOffsetMs: 0,
  siestaWorldStartMs: null,
  version: 1,
  updatedAtMs: 1_000,
  worldTimeMs: 1_000,
};

export const session: AuthSession = {
  account: {
    accountId: 'account-1',
    username: 'ana',
    email: 'ana@example.invalid',
    emailVerified: true,
  },
  character: { name: 'Ana', characterId: LIFE.characterId, worldId: LIFE.worldId },
  expiresAt: '2030-01-01T00:00:00Z',
};
export const clock: ClockView = {
  worldId: LIFE.worldId,
  worldTimeMs: 1234,
  tick: 123,
  tickMs: 1000,
  paused: false,
  pausedAtMs: null,
  pauseReason: null,
  version: 1,
};
export const wallet: EconomyWalletView = {
  worldId: LIFE.worldId,
  characterId: LIFE.characterId,
  balances: { CUP: 500, NEM: 0, 'CUP-R': 0 },
};
