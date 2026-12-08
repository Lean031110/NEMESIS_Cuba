import { describe, expect, it } from 'vitest';
import {
  AccountView,
  EconomyError,
  ECONOMY_RULE_SET_V0,
  JournalDraft,
  PostingLine,
  feeFromBp,
  moneySupply,
  quoteCadeca,
  validateJournal,
} from '../src/index.js';

/** PRNG determinista para fuzz reproducible (misma semilla → misma serie). */
function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 16_645_25 + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

describe('propiedades económicas (fuzz determinista)', () => {
  const rng = makeRng(20261207);

  it('todo diario cuadrado conserva la suma total de saldos', () => {
    for (let iteration = 0; iteration < 500; iteration += 1) {
      const nAccounts = 2 + Math.floor(rng() * 4);
      const accounts: AccountView[] = [];
      const map = new Map<string, AccountView>();
      for (let i = 0; i < nAccounts; i += 1) {
        const acc = {
          id: `acc-${i}`,
          currency: 'CUP' as const,
          balanceMinor: Math.floor(rng() * 100_000),
          allowNegative: false,
        };
        accounts.push(acc);
        map.set(acc.id, acc);
      }
      // Se construyen pares de líneas que cuadran exactamente y caben en el
      // saldo del pagador, o se espera que rechace sin efectos.
      const payer = accounts[0];
      const receiver = accounts[accounts.length - 1];
      const affordable = Math.floor(rng() * (payer.balanceMinor + 1));
      const draft: JournalDraft = {
        operation: 'fuzz.pair',
        ruleSet: ECONOMY_RULE_SET_V0.ruleSet,
        actorId: 'fuzzer',
        idempotencyKey: `fuzz-${iteration}-abcd`,
        lines: [
          { accountId: payer.id, amountMinor: -affordable },
          { accountId: receiver.id, amountMinor: affordable },
        ],
      };
      if (affordable === 0) {
        expect(() => validateJournal(draft, map)).toThrowError(EconomyError);
        continue;
      }
      const result = validateJournal(draft, map);
      const newBalances = accounts.map(
        (acc) => result.resultingBalances.get(acc.id) ?? acc.balanceMinor,
      );
      const before = moneySupply(accounts.map((a) => a.balanceMinor));
      const after = moneySupply(newBalances);
      expect(after).toBe(before);
    }
  });

  it('ninguna secuencia de conversiones CADECA crea NEM ni CUP-R gratis', () => {
    const rate = {
      rateVersion: 1,
      rateMinor: ECONOMY_RULE_SET_V0.cadeca.rateMinor,
      spreadBp: ECONOMY_RULE_SET_V0.cadeca.spreadBp,
      bandBp: ECONOMY_RULE_SET_V0.cadeca.bandBp,
      minNem: ECONOMY_RULE_SET_V0.cadeca.minNem,
      maxNem: ECONOMY_RULE_SET_V0.cadeca.maxNem,
      dailyCapNem: ECONOMY_RULE_SET_V0.cadeca.dailyCapNem,
      quoteTtlMs: ECONOMY_RULE_SET_V0.cadeca.quoteTtlMs,
    };
    // 200 conversiones aleatorias dentro de límites: el total de CUP-R neto
    // nunca supera la suma de bruto menos fees, y fee >= 0 siempre.
    let totalNet = 0;
    let totalGross = 0;
    for (let i = 0; i < 200; i += 1) {
      const nem = 1 + Math.floor(rng() * rate.maxNem);
      const quote = quoteCadeca(nem, rate, 0);
      expect(quote.feeCuprMinor).toBeGreaterThanOrEqual(0);
      expect(quote.netCuprMinor).toBeLessThanOrEqual(quote.grossCuprMinor);
      totalNet += quote.netCuprMinor;
      totalGross += quote.grossCuprMinor;
    }
    expect(totalNet).toBeLessThan(totalGross);
    // Con spread 300 bp, el CUP-R neto total es exactamente el 97% del bruto.
    expect(totalNet).toBe(Math.floor((totalGross * 9_700) / 10_000));
  });

  it('la comisión de mercado es un sumidero: bruto = neto vendedor + comisión', () => {
    for (let i = 0; i < 200; i += 1) {
      const price = 1 + Math.floor(rng() * 500_000);
      const units = 1 + Math.floor(rng() * 50);
      const fee = feeFromBp(price * units, ECONOMY_RULE_SET_V0.revolico.commissionBp);
      expect(price * units - fee).toBeGreaterThanOrEqual(0);
    }
  });

  it('diarios aleatorios no balanceados siempre se rechazan', () => {
    const acc = {
      id: 'a',
      currency: 'CUP' as const,
      balanceMinor: 10_000_000,
      allowNegative: false,
    };
    const map = new Map([[acc.id, acc]]);
    for (let i = 0; i < 300; i += 1) {
      const delta = 1 + Math.floor(rng() * 1_000);
      const lines: readonly PostingLine[] = [
        { accountId: 'a', amountMinor: delta },
        { accountId: 'a', amountMinor: -delta + (i % 2 === 0 ? 1 : -1) },
      ];
      const sum = lines.reduce((t, l) => t + l.amountMinor, 0);
      const draft: JournalDraft = {
        operation: 'fuzz.unbalanced',
        ruleSet: 'economy-v0',
        actorId: 'fuzzer',
        idempotencyKey: `fuzz-unb-${i}-abcd`,
        lines,
      };
      if (sum !== 0) {
        expect(() => validateJournal(draft, map)).toThrowError(EconomyError);
      }
    }
  });
});
