import { describe, expect, it } from 'vitest';
import { advanceLife } from '../src/life.js';

describe('vida y siesta', () => {
  it('aplica desgaste con el tiempo real', () => {
    const result = advanceLife({ energy: 100, hunger: 100 }, null, 0, 3_600_000);
    expect(result.state.energy).toBe(97);
    expect(result.state.hunger).toBe(96);
  });

  it('la saciedad baja con el tiempo y no permanece saciada', () => {
    const first = advanceLife({ energy: 100, hunger: 100 }, null, 0, 3_600_000);
    const second = advanceLife(first.state, first.siesta, first.lastAppliedMs, 2 * 3_600_000);
    expect(first.state.hunger).toBe(96);
    expect(second.state.hunger).toBe(92);
    expect(second.state.hunger).toBeLessThan(first.state.hunger);
  });

  it('el tiempo sigue avanzando durante la siesta: las necesidades no se congelan', () => {
    const siesta = { startedAtMs: 0, endsAtMs: 30_000 };
    const result = advanceLife({ energy: 40, hunger: 50 }, siesta, 0, 20_000);
    expect(result.state.energy).toBeCloseTo(40 - (3 * 20_000) / 3_600_000, 3);
    expect(result.state.energy).toBeLessThan(40);
    expect(result.state.hunger).toBeLessThan(50);
    expect(result.siesta).toEqual(siesta);
  });

  it('recupera 25 de energía una sola vez al completar los 30 s', () => {
    const siesta = { startedAtMs: 0, endsAtMs: 30_000 };
    const result = advanceLife({ energy: 40, hunger: 50 }, siesta, 0, 30_000);
    expect(result.state.energy).toBeCloseTo(40 - (3 * 30_000) / 3_600_000 + 25, 3);
    expect(result.siesta).toBeNull();
  });

  it('no duplica la recuperación en lecturas repetidas', () => {
    const siesta = { startedAtMs: 0, endsAtMs: 30_000 };
    const first = advanceLife({ energy: 40, hunger: 50 }, siesta, 0, 30_000);
    const second = advanceLife(first.state, first.siesta, first.lastAppliedMs, 31_000);
    expect(second.state.energy).toBeCloseTo(first.state.energy - 3 / 3600, 3);
  });
});
