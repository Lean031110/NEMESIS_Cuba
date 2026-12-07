import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../../src/engine/simulation.ts';

const SMALL = { days: 45, household: { households: 300 }, scenarioId: 'integration' } as const;

test('45 días: el libro cuadra, los hogares concilian y no hay saldos negativos', () => {
  const simulation = createSimulation(SMALL);
  const result = simulation.run();
  assert.equal(result.summary.reconciles, true, result.invariantFailures.join(' | '));
  assert.deepEqual(result.invariantFailures, []);
  assert.equal(simulation.ledger.isBalanced(), true);
  for (const snapshot of result.series) {
    assert.equal(snapshot.reconciles, true, `día ${snapshot.day}`);
    assert.ok(snapshot.m1 >= 0);
    assert.ok(snapshot.householdCash >= 0);
    assert.ok(snapshot.treasuryCash >= 0);
  }
  for (let i = 0; i < simulation.agents.count; i += 1) {
    assert.ok((simulation.agents.cash[i] ?? 0) >= 0, `agente ${i} con efectivo negativo`);
    assert.ok((simulation.agents.savings[i] ?? 0) >= 0);
  }
});

test('cada asiento usa la moneda de su cuenta y ninguna transacción mezcla monedas', () => {
  const simulation = createSimulation(SMALL);
  simulation.run();
  for (const entry of simulation.ledger.entries()) {
    for (const line of entry.lines) {
      assert.equal(simulation.ledger.account(line.account).currency, entry.currency);
    }
  }
});

test('determinismo: misma configuración y semilla producen la misma serie', () => {
  const run = (): string => {
    const simulation = createSimulation(SMALL);
    const result = simulation.run();
    return JSON.stringify(
      result.series.map((snapshot) => [
        snapshot.day,
        snapshot.cpi,
        snapshot.m1,
        snapshot.treasuryCash,
        snapshot.gini,
      ]),
    );
  };
  assert.equal(run(), run());
});

test('semillas distintas producen historias distintas pero contabilidad válida', () => {
  const a = createSimulation({ ...SMALL, seed: 1 }).run();
  const b = createSimulation({ ...SMALL, seed: 2 }).run();
  assert.notEqual(
    JSON.stringify(a.series.map((s) => s.m1)),
    JSON.stringify(b.series.map((s) => s.m1)),
  );
  assert.equal(a.summary.reconciles, true);
  assert.equal(b.summary.reconciles, true);
});

test('los circuitos NEM/CUP-R no alteran el CUP de los hogares', () => {
  const without = createSimulation({
    ...SMALL,
    household: { households: 300, premiumHouseholdsBp: 0 },
  }).run();
  const withPremium = createSimulation({
    ...SMALL,
    household: { households: 300, premiumHouseholdsBp: 1_000 },
  }).run();
  assert.equal(without.summary.m1End, withPremium.summary.m1End);
  assert.equal(without.summary.treasuryEnd, withPremium.summary.treasuryEnd);
  assert.deepEqual(
    without.series.map((s) => s.foodPrice),
    withPremium.series.map((s) => s.foodPrice),
  );
  assert.deepEqual(
    without.series.map((s) => s.gini),
    withPremium.series.map((s) => s.gini),
  );
  assert.equal(withPremium.summary.premiumCuprConverted > 0, true);
});

test('la bodega entrega una sola vez por hogar y semana', () => {
  const simulation = createSimulation({
    days: 21,
    household: { households: 100 },
    scenarioId: 'bodega',
  });
  const result = simulation.run();
  const last = result.series[result.series.length - 1];
  assert.ok((last?.bodegaDelivered ?? 0) > 0);
  assert.equal(simulation.bodega.rejectedDuplicates, 0);
});

test('la remesa no se duplica ni reinicia al reconectar', () => {
  const simulation = createSimulation(SMALL);
  const result = simulation.run();
  const last = result.series[result.series.length - 1];
  assert.ok((last?.remittancePaid ?? 0) > 0);
  assert.equal(result.summary.reconciles, true);
  assert.equal(simulation.remittances.budgetExhausted, false);
});
