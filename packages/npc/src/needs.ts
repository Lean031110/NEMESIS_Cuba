import type { NeedKey, NpcNeed } from './types.js';

/** Puntos de necesidad que se pierden por hora de simulación. */
export type NpcNeedDecayRates = Readonly<Record<NeedKey, number>>;

export const NPC_NEED_DECAY_PER_HOUR: NpcNeedDecayRates = Object.freeze({
  energy: 3,
  hunger: 4,
  social: 2,
  safety: 0.5,
  purpose: 1.5,
});

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

/**
 * Aplica el paso del tiempo a las necesidades de un NPC.
 *
 * `value` es satisfacción: 100 significa necesidad cubierta. Por eso el tiempo
 * resta, nunca suma. La función es pura y determinista; el llamador decide el
 * intervalo y persiste el resultado en la misma transacción que la acción.
 */
export function decayNeeds(
  needs: readonly NpcNeed[],
  elapsedMs: number,
  rates: NpcNeedDecayRates = NPC_NEED_DECAY_PER_HOUR,
): NpcNeed[] {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    throw new Error('elapsedMs debe ser finito y no negativo');
  }
  for (const key of Object.keys(rates) as NeedKey[]) {
    if (!Number.isFinite(rates[key]) || rates[key] < 0) {
      throw new Error(`tasa de ${key} debe ser finita y no negativa`);
    }
  }
  const hours = elapsedMs / 3_600_000;
  return needs.map((need) => ({
    ...need,
    value: round(clamp(need.value - rates[need.key] * hours, 0, 100)),
  }));
}
