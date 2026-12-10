import type { NeedKey } from './types.js';

export interface NpcAggregateNeeds {
  readonly energy: number;
  readonly hunger: number;
  readonly social: number;
  readonly safety: number;
  readonly purpose: number;
}

export interface NpcAggregateState {
  readonly regionId: string;
  readonly population: number;
  readonly foodUnits: number;
  readonly needs: NpcAggregateNeeds;
  readonly unrest: number;
  readonly infrastructure: number;
  readonly lastSimulatedAtMs: number;
}

export interface NpcAggregatePolicy {
  readonly foodUnitsPerPersonPerHour: number;
  readonly maxElapsedHours: number;
  readonly hungerDecayPerHour: number;
  readonly energyDecayPerHour: number;
  readonly socialDecayPerHour: number;
  readonly safetyDecayPerHour: number;
  readonly purposeDecayPerHour: number;
}

export const NPC_AGGREGATE_POLICY_V1: NpcAggregatePolicy = Object.freeze({
  foodUnitsPerPersonPerHour: 0.02,
  maxElapsedHours: 24 * 30,
  hungerDecayPerHour: 4,
  energyDecayPerHour: 3,
  socialDecayPerHour: 2,
  safetyDecayPerHour: 0.5,
  purposeDecayPerHour: 1.5,
});

const NEED_KEYS: readonly NeedKey[] = ['energy', 'hunger', 'social', 'safety', 'purpose'];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function assertFiniteNonNegative(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} inválido`);
}

function assertUnit(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 100)
    throw new Error(`${label} fuera de 0-100`);
}

/**
 * Avance agregado de una región. No simula personas individuales: consume
 * alimento, actualiza necesidades promedio y descontento con una fórmula
 * determinista. El resultado siempre queda en rangos seguros.
 */
export function advanceAggregateRegion(
  state: NpcAggregateState,
  nowMs: number,
  policy: NpcAggregatePolicy = NPC_AGGREGATE_POLICY_V1,
): NpcAggregateState {
  if (!Number.isFinite(nowMs) || nowMs < state.lastSimulatedAtMs) {
    throw new Error('nowMs debe ser finito y no anterior al último avance');
  }
  if (!Number.isSafeInteger(state.population) || state.population < 0) {
    throw new Error('population debe ser un entero no negativo');
  }
  assertFiniteNonNegative(state.foodUnits, 'foodUnits');
  assertFiniteNonNegative(state.infrastructure, 'infrastructure');
  assertUnit(state.unrest, 'unrest');
  for (const key of NEED_KEYS) assertUnit(state.needs[key], `needs.${key}`);
  for (const key of Object.keys(policy) as (keyof NpcAggregatePolicy)[]) {
    assertFiniteNonNegative(policy[key], `policy.${key}`);
  }

  const elapsedHours = Math.min(
    (nowMs - state.lastSimulatedAtMs) / 3_600_000,
    policy.maxElapsedHours,
  );
  const required = state.population * elapsedHours * policy.foodUnitsPerPersonPerHour;
  const consumed = Math.min(state.foodUnits, required);
  const ratio = required <= 0 ? 1 : consumed / required;

  const hungerDelta = (ratio - 0.5) * 8 * elapsedHours;
  const needs: NpcAggregateNeeds = {
    energy: round(clamp(state.needs.energy - policy.energyDecayPerHour * elapsedHours, 0, 100)),
    hunger: round(clamp(state.needs.hunger + hungerDelta, 0, 100)),
    social: round(clamp(state.needs.social - policy.socialDecayPerHour * elapsedHours, 0, 100)),
    safety: round(clamp(state.needs.safety - policy.safetyDecayPerHour * elapsedHours, 0, 100)),
    purpose: round(clamp(state.needs.purpose - policy.purposeDecayPerHour * elapsedHours, 0, 100)),
  };
  const unrestDelta =
    (ratio < 0.5 ? 3 : -1) * elapsedHours +
    (needs.hunger < 30 ? 2 * elapsedHours : 0) +
    (needs.energy < 20 ? 1 * elapsedHours : 0);

  return {
    ...state,
    foodUnits: round(Math.max(0, state.foodUnits - consumed)),
    needs,
    unrest: round(clamp(state.unrest + unrestDelta, 0, 100)),
    infrastructure: round(clamp(state.infrastructure - 0.05 * elapsedHours, 0, 100)),
    lastSimulatedAtMs: nowMs,
  };
}
