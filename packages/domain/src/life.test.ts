import { describe, expect, it } from 'vitest';
import {
  activeElapsedMs,
  applyPassiveDecay,
  clampStat,
  completeSiesta,
  createLifeState,
  isSiestaDue,
  LifeRuleError,
  SIESTA_DURATION_MS,
  SIESTA_ENERGY_RECOVERY,
  startSiesta,
  worldTimeAfter,
} from './life.js';

describe('regla de siesta (producto)', () => {
  it('dura exactamente 30 segundos', () => {
    const siesta = startSiesta(1_000);
    expect(SIESTA_DURATION_MS).toBe(30_000);
    expect(siesta.endsAtMs - siesta.startedAtMs).toBe(30_000);
  });

  it('no completa antes de tiempo y completa al vencer', () => {
    const siesta = startSiesta(10_000);
    expect(isSiestaDue(siesta, 39_999)).toBe(false);
    expect(isSiestaDue(siesta, 40_000)).toBe(true);
    const early = completeSiesta(createLifeState({ energy: 40 }), siesta, 39_999);
    expect(early.completed).toBe(false);
    expect(early.recoveredEnergy).toBe(0);
    expect(early.state.energy).toBe(40);
  });

  it('recupera energía parcialmente y nunca supera 100', () => {
    const siesta = startSiesta(0);
    const partial = completeSiesta(createLifeState({ energy: 40 }), siesta, 30_000);
    expect(partial.completed).toBe(true);
    expect(partial.state.energy).toBe(40 + SIESTA_ENERGY_RECOVERY);
    expect(partial.recoveredEnergy).toBe(SIESTA_ENERGY_RECOVERY);
    const capped = completeSiesta(createLifeState({ energy: 90 }), siesta, 30_000);
    expect(capped.state.energy).toBe(100);
    expect(capped.recoveredEnergy).toBe(10);
  });

  it('el reloj del mundo avanza también durante la siesta (NC-101/102)', () => {
    const siesta = startSiesta(5_000);
    expect(worldTimeAfter(1_000, 5_000, 35_000, [siesta])).toBe(31_000);
    expect(activeElapsedMs(5_000, 35_000, [siesta])).toBe(30_000);
    expect(worldTimeAfter(1_000, 0, 40_000, [siesta])).toBe(41_000);
  });

  it('cuenta el tiempo real completo aunque haya siestas solapadas', () => {
    const siesta = startSiesta(10_000);
    expect(activeElapsedMs(0, 20_000, [siesta])).toBe(20_000);
    expect(activeElapsedMs(20_000, 40_000, [siesta])).toBe(20_000);
    expect(activeElapsedMs(0, 40_000, [siesta])).toBe(40_000);
  });

  it('aplica desgaste con el tiempo real completo, también en siesta', () => {
    const siesta = startSiesta(0);
    const active = activeElapsedMs(0, 2 * 3_600_000, [siesta]);
    const state = applyPassiveDecay(createLifeState(), active);
    expect(active).toBe(2 * 3_600_000);
    expect(state.energy).toBeLessThan(100);
    expect(state.hunger).toBeLessThan(100);
    expect(state.hunger).toBeCloseTo(100 - 4 * 2, 3);
  });

  it('la saciedad disminuye con el tiempo activo y no se queda en 100', () => {
    const oneHour = applyPassiveDecay(createLifeState({ hunger: 100 }), 3_600_000);
    expect(oneHour.hunger).toBe(96);
    const later = applyPassiveDecay(oneHour, 3_600_000);
    expect(later.hunger).toBe(92);
    const exhausted = applyPassiveDecay(createLifeState({ hunger: 100 }), 30 * 3_600_000);
    expect(exhausted.hunger).toBe(0);
  });

  it('la saciedad nunca aumenta por el paso del tiempo', () => {
    const state = applyPassiveDecay(createLifeState({ hunger: 60 }), 6 * 3_600_000);
    expect(state.hunger).toBe(36);
    expect(state.hunger).toBeLessThan(60);
  });

  it('mantiene las estadísticas dentro de 0-100', () => {
    const empty = applyPassiveDecay(createLifeState({ energy: 1 }), 3_600_000, {
      energyDecayPerHour: 10,
    });
    expect(empty.energy).toBe(0);
    expect(clampStat(-5)).toBe(0);
    expect(clampStat(105)).toBe(100);
  });

  it('rechaza entradas inválidas', () => {
    expect(() => startSiesta(-1)).toThrow(LifeRuleError);
    expect(() => activeElapsedMs(10, 5, [])).toThrow(LifeRuleError);
    expect(() => applyPassiveDecay(createLifeState(), -1)).toThrow(LifeRuleError);
    expect(() => applyPassiveDecay(createLifeState(), 1, { energyDecayPerHour: -1 })).toThrow(
      LifeRuleError,
    );
    expect(() => applyPassiveDecay(createLifeState(), 1, { satietyDecayPerHour: -1 })).toThrow(
      LifeRuleError,
    );
  });
});
