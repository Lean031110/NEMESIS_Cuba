import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../../src/engine/simulation.ts';

const BASE = { days: 60, household: { households: 300 }, seed: 11, scenarioId: 'stress' } as const;

test('apagones reducen la cobertura eléctrica y la producción', () => {
  const result = createSimulation({
    ...BASE,
    shocks: { startDay: 10, durationDays: 40, energyGenerationBp: 4_000 },
  }).run();
  const min = Math.min(...result.series.map((snapshot) => snapshot.minEnergyCoverageBp));
  assert.ok(min < 9_500, `cobertura mínima ${min}`);
  assert.equal(result.summary.reconciles, true);
});

test('Tesorería sin caja deja salarios públicos impagados', () => {
  const result = createSimulation({
    ...BASE,
    treasury: { initialCashCup: 50_000 },
  }).run();
  assert.ok(result.summary.treasuryArrearsEnd > 0);
  assert.ok(result.summary.findings.some((finding) => finding.code === 'TREASURY_SHORTFALL'));
});

test('el intento de convertir CUP-R en CUP se bloquea', () => {
  const result = createSimulation({
    ...BASE,
    days: 70,
    shocks: { startDay: 1, durationDays: 69, cupRLeakAttempt: true },
  }).run();
  assert.ok(result.summary.premiumCuprConverted > 0);
  assert.ok(result.summary.findings.some((finding) => finding.code === 'CUPR_LEAK_BLOCKED'));
});

test('multicuenta: los cobros duplicados de remesa se bloquean', () => {
  const result = createSimulation({
    ...BASE,
    shocks: { startDay: 0, durationDays: 60, multiAccountClaim: true },
  }).run();
  const last = result.series[result.series.length - 1];
  assert.ok((last?.duplicateClaimsBlocked ?? 0) > 0);
  assert.equal(result.summary.reconciles, true);
});

test('un choque de demanda y energía produce comidas no cubiertas', () => {
  const result = createSimulation({
    ...BASE,
    shocks: { startDay: 5, durationDays: 40, demandBp: 16_000, energyGenerationBp: 5_000 },
  }).run();
  assert.ok(result.summary.foodMissedUnits > 0);
});

test('el crédito experimental se emite sin crear CUP', () => {
  const funded = createSimulation({
    ...BASE,
    bank: { loansEnabled: true, maxLoanCup: 200_000 },
  }).run();
  assert.ok(funded.summary.bankLoansEnd > 0);
  const unfunded = createSimulation({ ...BASE }).run();
  assert.equal(unfunded.summary.bankLoansEnd, 0);
  assert.equal(funded.summary.reconciles, true);
});
