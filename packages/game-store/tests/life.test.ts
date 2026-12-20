import { describe, expect, it } from 'vitest';
import { advanceLife } from '../src/life.js';

describe('vida y siesta', () => {
  it('aplica desgaste fuera de la siesta', () => {
    const result = advanceLife({ energy: 100, hunger: 100 }, null, 0, 3_600_000);
    expect(result.state.energy).toBe(97);
    expect(result.state.hunger).toBe(96);
  });

  it('la saciedad baja con el tiempo activo y no permanece saciada', () => {
    const first = advanceLife({ energy: 100, hunger: 100 }, null, 0, 3_600_000);
    const second = advanceLife(first.state, first.siesta, first.lastAppliedMs, 2 * 3_600_000);
    expect(first.state.hunger).toBe(96);
    expect(second.state.hunger).toBe(92);
    expect(second.state.hunger).toBeLessThan(first.state.hunger);
  });

  it('consume vida durante la siesta', () => {
    const siesta = { startedAtMs: 0, endsAtMs: 30_000 };
    const result = advanceLife({ energy: 40, hunger: 50 }, siesta, 0, 20_000);
    expect(result.state.energy).toBeLessThan(40);
    expect(result.state.hunger).toBeLessThan(50);
    expect(result.siesta).toEqual(siesta);
  });

  it('recupera 25 de energía al completar los 30 s', () => {
    const siesta = { startedAtMs: 0, endsAtMs: 30_000 };
    const result = advanceLife({ energy: 40, hunger: 50 }, siesta, 0, 30_000);
    expect(result.state.energy).toBeCloseTo(64.975, 6);
    expect(result.siesta).toBeNull();
  });

  it('no duplica la recuperación en lecturas repetidas', () => {
    const siesta = { startedAtMs: 0, endsAtMs: 30_000 };
    const first = advanceLife({ energy: 40, hunger: 50 }, siesta, 0, 30_000);
    const second = advanceLife(first.state, first.siesta, first.lastAppliedMs, 31_000);
    expect(second.state.energy).toBeCloseTo(64.975 - 3 / 3600, 3);
  });
});
