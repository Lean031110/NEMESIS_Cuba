import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Rng } from '../../src/core/rng.ts';
import { createSimulation } from '../../src/engine/simulation.ts';
import { SCENARIOS } from '../../src/scenarios/catalog.ts';

test('fuzz: configuraciones extremas no rompen la conservación ni el motor', () => {
  const rng = new Rng(2026, 'fuzz');
  for (let i = 0; i < 6; i += 1) {
    const households = rng.nextInt(60, 260);
    const days = rng.nextInt(8, 24);
    const scenario = rng.pick(SCENARIOS);
    const result = createSimulation({
      ...scenario.overrides,
      days,
      seed: rng.nextInt(1, 1_000_000),
      household: {
        ...scenario.overrides.household,
        households,
        dependentsPerHousehold: rng.nextInt(0, 4),
      },
      market: {
        ...scenario.overrides.market,
        salesTaxBp: rng.nextInt(0, 2_000),
        rentCupDay: rng.nextInt(0, 3_000),
      },
      shocks: {
        ...scenario.overrides.shocks,
        startDay: rng.nextInt(0, 5),
        durationDays: rng.nextInt(0, days),
        demandBp: rng.nextInt(5_000, 18_000),
        energyGenerationBp: rng.nextInt(3_000, 10_000),
      },
    }).run();
    assert.equal(
      result.summary.reconciles,
      true,
      `${scenario.id}: ${result.invariantFailures.slice(0, 3).join(' | ')}`,
    );
    assert.equal(result.invariantFailures.length, 0);
    const last = result.series[result.series.length - 1];
    assert.ok((last?.m1 ?? 0) >= 0);
    assert.ok((last?.treasuryCash ?? 0) >= 0);
  }
});
