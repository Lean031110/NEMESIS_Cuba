import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rng } from '../../src/core/rng.ts';
import { allocate } from '../../src/core/money.ts';
import { Ledger, type Account } from '../../src/core/ledger.ts';

function wallet(id: string, allowNegative = false): Account {
  return {
    id,
    currency: 'CUP',
    kind: 'wallet',
    holder: 'household',
    label: id,
    allowNegative,
    tags: [],
  };
}

test('propiedad: allocate conserva el total en 500 casos aleatorios', () => {
  const rng = new Rng(123, 'allocate');
  for (let i = 0; i < 500; i += 1) {
    const amount = rng.nextInt(0, 1_000_000);
    const size = rng.nextInt(1, 12);
    const weights: number[] = Array.from({ length: size }, () => rng.nextInt(0, 1_000));
    if (weights.every((weight) => weight === 0)) (weights as number[])[0] = 1;
    const parts = allocate(amount, weights);
    assert.equal(
      parts.reduce((acc, part) => acc + part, 0),
      amount,
    );
    assert.ok(parts.every((part) => part >= 0));
  }
});

test('propiedad: cualquier secuencia de transferencias válidas conserva la suma', () => {
  const rng = new Rng(77, 'ledger-property');
  const accounts = Array.from({ length: 6 }, (_, index) => wallet(`w${index}`));
  const ledger = new Ledger([...accounts, wallet('issue', true)]);
  ledger.post({
    id: 'seed',
    atMinute: 0,
    currency: 'CUP',
    reason: 'seed',
    lines: [
      { account: 'w0', amount: 1_000_000 },
      { account: 'issue', amount: -1_000_000 },
    ],
  });
  let minute = 0;
  for (let i = 0; i < 600; i += 1) {
    minute += 1;
    const from = `w${rng.nextInt(0, 5)}`;
    const to = `w${rng.nextInt(0, 5)}`;
    if (from === to) continue;
    const amount = rng.nextInt(1, 5_000);
    const available = ledger.balance(from);
    if (available < amount) continue;
    ledger.post({
      id: `p${i}`,
      atMinute: minute,
      currency: 'CUP',
      reason: 'property',
      lines: [
        { account: from, amount: -amount },
        { account: to, amount },
      ],
    });
    assert.equal(ledger.totalFor('CUP'), 0);
    for (const account of accounts) assert.ok(ledger.balance(account.id) >= 0);
  }
});

test('propiedad: un intento inválido no altera ningún saldo', () => {
  const ledger = new Ledger([wallet('a'), wallet('b'), wallet('issue', true)]);
  ledger.post({
    id: 'seed',
    atMinute: 0,
    currency: 'CUP',
    reason: 'seed',
    lines: [
      { account: 'a', amount: 100 },
      { account: 'issue', amount: -100 },
    ],
  });
  const before = [ledger.balance('a'), ledger.balance('b'), ledger.balance('issue')];
  for (const lines of [
    [
      { account: 'a', amount: -200 },
      { account: 'b', amount: 200 },
    ],
    [
      { account: 'a', amount: 10 },
      { account: 'b', amount: -9 },
    ],
    [
      { account: 'a', amount: 10 },
      { account: 'b', amount: -10 },
      { account: 'issue', amount: 1 },
    ],
  ]) {
    assert.equal(ledger.tryPost({ atMinute: 1, currency: 'CUP', reason: 'bad', lines }), null);
  }
  assert.deepEqual([ledger.balance('a'), ledger.balance('b'), ledger.balance('issue')], before);
  assert.equal(ledger.entries().length, 1);
});
