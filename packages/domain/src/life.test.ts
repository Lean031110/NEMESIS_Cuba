import { describe, expect, it } from 'vitest';
import {
  activeElapsedMs,
  applyFoodEffect,
  applyPassiveDecay,
  clampStat,
  completeSiesta,
  createLifeState,
  DEFAULT_ENERGY_DECAY_PER_HOUR,
  DEFAULT_HUNGER_GAIN_PER_HOUR,
  deriveMood,
  foodEffectForUnits,
  isLowEnergy,
  isLowSatiety,
  isSiestaActive,
  isSiestaDue,
  LifeRuleError,
  MAX_ENERGY_DECAY_PER_HOUR,
  MAX_HUNGER_GAIN_PER_HOUR,
  SIESTA_DURATION_MS,
  SIESTA_ENERGY_RECOVERY,
  startSiesta,
  worldTimeAfter,
} from './life.js';

const HOUR = 3_600_000;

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
    expect(isSiestaActive(siesta, 39_999)).toBe(true);
    expect(isSiestaActive(siesta, 40_000)).toBe(false);
    expect(isSiestaActive(null, 40_000)).toBe(false);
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

  it('no avanza el reloj del mundo durante la siesta', () => {
    const siesta = startSiesta(5_000);
    expect(worldTimeAfter(1_000, 5_000, 35_000, [siesta])).toBe(1_000);
    expect(activeElapsedMs(5_000, 35_000, [siesta])).toBe(0);
    expect(worldTimeAfter(1_000, 0, 40_000, [siesta])).toBe(1_000 + 10_000);
  });

  it('excluye siestas solapadas parcialmente', () => {
    const siesta = startSiesta(10_000);
    expect(activeElapsedMs(0, 20_000, [siesta])).toBe(10_000);
    expect(activeElapsedMs(20_000, 40_000, [siesta])).toBe(0);
    expect(activeElapsedMs(0, 40_000, [siesta])).toBe(10_000);
  });
});

describe('metabolismo pasivo (saciedad = 100)', () => {
  it('después de una hora activa baja energía y saciedad con las tasas por defecto', () => {
    const state = applyPassiveDecay(createLifeState(), HOUR);
    expect(DEFAULT_ENERGY_DECAY_PER_HOUR).toBe(3);
    expect(DEFAULT_HUNGER_GAIN_PER_HOUR).toBe(4);
    expect(state.energy).toBe(97);
    // La saciedad disminuye: 100 = saciado; el hambre ganada por hora se resta.
    expect(state.hunger).toBe(96);
  });

  it('el desgaste es proporcional al tiempo activo', () => {
    const oneHour = applyPassiveDecay(createLifeState(), HOUR);
    const twoHours = applyPassiveDecay(createLifeState(), 2 * HOUR);
    const halfHour = applyPassiveDecay(createLifeState(), HOUR / 2);
    expect(twoHours.energy).toBe(94);
    expect(twoHours.hunger).toBe(92);
    expect(halfHour.energy).toBe(98.5);
    expect(halfHour.hunger).toBe(98);
    expect(oneHour.energy).toBe(97);
    const rates = { energyDecayPerHour: 1, satietyDecayPerHour: 1 };
    const first = applyPassiveDecay(createLifeState(), 1000, rates);
    expect(first.energy).toBeLessThan(100);
    const split = applyPassiveDecay(first, 1000, rates);
    const continuous = applyPassiveDecay(createLifeState(), 2000, rates);
    expect(split.energy).toBeCloseTo(continuous.energy, 10);
    expect(split.hunger).toBeCloseTo(continuous.hunger, 10);
  });

  it('aplica desgaste solo al tiempo activo (excluye la siesta)', () => {
    const siesta = startSiesta(0);
    const active = activeElapsedMs(0, 2 * HOUR, [siesta]);
    const state = applyPassiveDecay(createLifeState(), active);
    expect(active).toBe(2 * HOUR - 30_000);
    expect(state.energy).toBeLessThan(100);
    expect(state.hunger).toBeLessThan(100);
    // 2 h menos 30 s = 1.99166... h → saciedad ≈ 92.033.
    expect(state.hunger).toBeCloseTo(92.033, 3);
    expect(state.hunger).toBeCloseTo(100 - 4 * ((2 * 3_600_000 - 30_000) / 3_600_000), 3);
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
    const empty = applyPassiveDecay(createLifeState({ energy: 1, hunger: 1 }), HOUR, {
      energyDecayPerHour: 10,
      hungerGainPerHour: 10,
    });
    expect(empty.energy).toBe(0);
    expect(empty.hunger).toBe(0);
    expect(clampStat(-5)).toBe(0);
    expect(clampStat(Number.MAX_VALUE)).toBe(100);
    expect(() => clampStat(Infinity)).toThrow(LifeRuleError);
    expect(() => applyFoodEffect(createLifeState(), { satietyDelta: -1, energyDelta: 0 })).toThrow(
      LifeRuleError,
    );
    expect(applyFoodEffect(createLifeState(), { satietyDelta: 0, energyDelta: -1 }).energy).toBe(
      99,
    );
    expect(clampStat(105)).toBe(100);
    expect(clampStat(Number.MAX_VALUE)).toBe(100);
    expect(() =>
      applyFoodEffect({ energy: 50, hunger: 50 }, { energyDelta: 0, satietyDelta: -1 }),
    ).toThrow();
    const full = applyPassiveDecay(createLifeState(), 0);
    expect(full.energy).toBe(100);
    expect(full.hunger).toBe(100);
  });

  it('respeta tasas configurables pero acotadas', () => {
    const custom = applyPassiveDecay(createLifeState(), HOUR, {
      energyDecayPerHour: 10,
      hungerGainPerHour: 8,
    });
    expect(custom.energy).toBe(90);
    expect(custom.hunger).toBe(92);
    expect(() =>
      applyPassiveDecay(createLifeState(), HOUR, {
        energyDecayPerHour: MAX_ENERGY_DECAY_PER_HOUR + 1,
      }),
    ).toThrow(LifeRuleError);
    expect(() =>
      applyPassiveDecay(createLifeState(), HOUR, {
        hungerGainPerHour: MAX_HUNGER_GAIN_PER_HOUR + 1,
      }),
    ).toThrow(LifeRuleError);
  });

  it('es determinista con las mismas entradas', () => {
    const a = applyPassiveDecay(createLifeState({ energy: 80, hunger: 60 }), 12_345);
    const b = applyPassiveDecay(createLifeState({ energy: 80, hunger: 60 }), 12_345);
    expect(a).toEqual(b);
  });
});

describe('efecto de los alimentos', () => {
  it('suma saciedad y energía y acota a 100', () => {
    const fed = applyFoodEffect(createLifeState({ energy: 40, hunger: 50 }), {
      satietyDelta: 30,
      energyDelta: 5,
    });
    expect(fed.energy).toBe(45);
    expect(fed.hunger).toBe(80);
    const capped = applyFoodEffect(createLifeState({ energy: 99, hunger: 95 }), {
      satietyDelta: 30,
      energyDelta: 5,
    });
    expect(capped.energy).toBe(100);
    expect(capped.hunger).toBe(100);
  });

  it('agrega el efecto por unidades y rechaza cantidades inválidas', () => {
    const effect = foodEffectForUnits({ satietyPerUnit: 12, energyPerUnit: 2 }, 3);
    expect(effect).toEqual({ satietyDelta: 36, energyDelta: 6 });
    expect(() => foodEffectForUnits({ satietyPerUnit: 12, energyPerUnit: 2 }, 0)).toThrow(
      LifeRuleError,
    );
    expect(() => foodEffectForUnits({ satietyPerUnit: 12, energyPerUnit: 2 }, 1.5)).toThrow(
      LifeRuleError,
    );
  });
});

describe('estado general y umbrales', () => {
  it('deriva el ánimo de energía y saciedad', () => {
    expect(deriveMood({ energy: 100, hunger: 100 })).toBe('bien');
    expect(deriveMood({ energy: 20, hunger: 80 })).toBe('cansado');
    expect(deriveMood({ energy: 80, hunger: 20 })).toBe('hambriento');
    expect(deriveMood({ energy: 50, hunger: 30 })).toBe('mal');
    expect(deriveMood({ energy: 60, hunger: 60 })).toBe('neutral');
  });

  it('detecta indicadores bajos', () => {
    expect(isLowEnergy({ energy: 25, hunger: 80 })).toBe(true);
    expect(isLowEnergy({ energy: 26, hunger: 80 })).toBe(false);
    expect(isLowSatiety({ energy: 80, hunger: 25 })).toBe(true);
    expect(isLowSatiety({ energy: 80, hunger: 26 })).toBe(false);
  });
});

describe('entradas inválidas', () => {
  it('rechaza instantes y tasas inválidas', () => {
    expect(() => startSiesta(-1)).toThrow(LifeRuleError);
    expect(() => activeElapsedMs(10, 5, [])).toThrow(LifeRuleError);
    expect(() => applyPassiveDecay(createLifeState(), -1)).toThrow(LifeRuleError);
    expect(() => applyPassiveDecay(createLifeState(), 1, { energyDecayPerHour: -1 })).toThrow(
      LifeRuleError,
    );
    expect(() => applyPassiveDecay(createLifeState(), 1, { energyDecayPerHour: Infinity })).toThrow(
      LifeRuleError,
    );
    expect(() => applyPassiveDecay(createLifeState(), 1, { satietyDecayPerHour: -1 })).toThrow(
      LifeRuleError,
    );
    expect(() =>
      applyPassiveDecay(createLifeState(), 1, {
        satietyDecayPerHour: MAX_HUNGER_GAIN_PER_HOUR + 1,
      }),
    ).toThrow(LifeRuleError);
    expect(() => applyFoodEffect(createLifeState(), { satietyDelta: NaN, energyDelta: 0 })).toThrow(
      LifeRuleError,
    );
    expect(() => isSiestaActive(startSiesta(0), -1)).toThrow(LifeRuleError);
  });
});
