import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../../src/engine/simulation.ts';
import { hashSeed } from '../../src/core/rng.ts';

/**
 * Valores dorados de la versión 1.1.0 del motor.
 *
 * Se actualizaron tras la auditoría porque el comportamiento cambió a propósito:
 * - la demanda no satisfecha ya no se suma una vez por nivel (free/premium);
 * - la cobertura de alimentos no vuelve a sumar la producción del día;
 * - los choques se aplican en su día exacto ([d*1440, (d+1)*1440));
 * - la nómina y las remesas se publican antes de acreditar a los agentes.
 * No se ajustaron para "hacer pasar" la prueba: antes de fijarlos se comprobó
 * que la serie mantiene conservación, conciliación y determinismo, y que las
 * diferencias son consecuencia de esas correcciones.
 */
const GOLDEN = {
  seed: 20261203,
  days: 20,
  households: 200,
  seriesHash: 'c16b8c57',
  m1End: 409136097,
  cpiEnd: 14320.322128851543,
};

test('regresión: una configuración fija produce exactamente la misma serie', () => {
  const result = createSimulation({
    seed: GOLDEN.seed,
    days: GOLDEN.days,
    household: { households: GOLDEN.households },
    scenarioId: 'golden',
  }).run();
  const payload = result.series
    .map(
      (snapshot) =>
        `${snapshot.day}:${snapshot.cpi}:${snapshot.m1}:${snapshot.treasuryCash}:${snapshot.foodPrice}:${snapshot.unemploymentBp}`,
    )
    .join('|');
  const hash = hashSeed(payload).toString(16);
  const last = result.series[result.series.length - 1];
  assert.equal(hash, GOLDEN.seriesHash, `hash=${hash} m1=${last?.m1} cpi=${last?.cpi}`);
  assert.equal(last?.m1, GOLDEN.m1End);
  assert.equal(last?.cpi, GOLDEN.cpiEnd);
  assert.equal(result.summary.reconciles, true);
});
