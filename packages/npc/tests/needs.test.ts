import { describe, expect, it } from 'vitest';
import { NPC_NEED_DECAY_PER_HOUR, decayNeeds } from '../src/needs.js';
import type { NpcNeed } from '../src/types.js';

function needs(hunger = 100, energy = 100): NpcNeed[] {
  return [
    { key: 'energy', value: energy, weight: 1 },
    { key: 'hunger', value: hunger, weight: 1.1 },
    { key: 'social', value: 80, weight: 0.6 },
    { key: 'safety', value: 82, weight: 0.4 },
    { key: 'purpose', value: 70, weight: 0.7 },
  ];
}

describe('decaimiento pasivo de necesidades NPC', () => {
  it('resta saciedad con el tiempo activo en vez de sumarla', () => {
    const after = decayNeeds(needs(100), 3_600_000);
    expect(after.find((need) => need.key === 'hunger')?.value).toBe(96);
    expect(after.find((need) => need.key === 'energy')?.value).toBe(97);
  });

  it('es proporcional y acumulativo', () => {
    const first = decayNeeds(needs(100), 3_600_000);
    const second = decayNeeds(first, 2 * 3_600_000);
    expect(second.find((need) => need.key === 'hunger')?.value).toBe(88);
  });

  it('nunca baja de 0 ni sube de 100', () => {
    const after = decayNeeds(needs(100), 100 * 3_600_000);
    for (const need of after) expect(need.value).toBeGreaterThanOrEqual(0);
    for (const need of after) expect(need.value).toBeLessThanOrEqual(100);
  });

  it('conserva los pesos y el orden de las necesidades', () => {
    const after = decayNeeds(needs(50), 3_600_000);
    expect(after.map((need) => need.key)).toEqual([
      'energy',
      'hunger',
      'social',
      'safety',
      'purpose',
    ]);
    expect(after.find((need) => need.key === 'hunger')?.weight).toBe(1.1);
  });

  it('un intervalo cero no cambia nada', () => {
    expect(decayNeeds(needs(73), 0)).toEqual(needs(73));
  });

  it('rechaza intervalos y tasas inválidas', () => {
    expect(() => decayNeeds(needs(), -1)).toThrow();
    expect(() => decayNeeds(needs(), Number.NaN)).toThrow();
    expect(() =>
      decayNeeds(needs(), 1, { ...NPC_NEED_DECAY_PER_HOUR, hunger: -1 }),
    ).toThrow();
  });
});
