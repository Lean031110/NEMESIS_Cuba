import { describe, expect, expectTypeOf, it } from 'vitest';
import type {
  EconomyWalletView as ContractWallet,
  WalletBalances as ContractBalances,
  WorldClockView as ContractClock,
} from '@nemesis/contracts';
import type { ClockView, EconomyWalletView, WalletBalances } from './types';
import type { WalletView, WorldClockView } from '../player/playerStatusApi';

describe('DTO compartidos de la vista del jugador', () => {
  it('los tipos web son idénticos a los del contrato', () => {
    expectTypeOf<WalletBalances>().toEqualTypeOf<ContractBalances>();
    expectTypeOf<ClockView>().toEqualTypeOf<ContractClock>();
    expectTypeOf<WorldClockView>().toEqualTypeOf<ContractClock>();
    expectTypeOf<EconomyWalletView>().toEqualTypeOf<ContractWallet>();
    expectTypeOf<WalletView>().toEqualTypeOf<ContractWallet>();
  });

  it('acepta las respuestas reales de la API sin cambios de forma', () => {
    const balances: ContractBalances = { CUP: 12_600, NEM: 500, 'CUP-R': 0 };
    const wallet: ContractWallet = {
      worldId: 'cuba-dev',
      characterId: 'char-1',
      balances,
    };
    const clock: ContractClock = {
      worldId: 'cuba-dev',
      worldTimeMs: 1_700_000_000_000,
      tick: 340,
      tickMs: 5_000,
      version: 7,
    };
    const webWallet: WalletView = wallet;
    const webClock: WorldClockView = clock;
    expect(webWallet.balances).toEqual({ CUP: 12_600, NEM: 500, 'CUP-R': 0 });
    expect(webClock.tickMs).toBe(5_000);
  });
});
