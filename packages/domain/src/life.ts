/**
 * Reglas puras de vida del personaje (energía, hambre y siesta).
 *
 * Regla de producto obligatoria: la siesta dura 30 segundos reales y recupera
 * parcialmente la energía. El reloj del mundo nunca se pausa: durante la siesta
 * el tiempo real sigue avanzando y las necesidades siguen su curso.
 * Este módulo implementa el cálculo; la persistencia y la API lo consumen.
 *
 * Nada aquí lee `Date.now()` ni escribe en base de datos: recibe instantes
 * explícitos para que el resultado sea reproducible y comprobable.
 */

export const SIESTA_DURATION_MS = 30_000;
export const SIESTA_ENERGY_RECOVERY = 25;
export const DEFAULT_ENERGY_DECAY_PER_HOUR = 3;
export const DEFAULT_SATIETY_DECAY_PER_HOUR = 4;
/** @deprecated Usar DEFAULT_SATIETY_DECAY_PER_HOUR. Alias conservado por compatibilidad. */
export const DEFAULT_HUNGER_GAIN_PER_HOUR = DEFAULT_SATIETY_DECAY_PER_HOUR;
export const MIN_STAT = 0;
export const MAX_STAT = 100;

export interface LifeState {
  /** Energía disponible, 0-100. */
  readonly energy: number;
  /** Saciedad, 0-100 (100 = completamente saciado, 0 = hambre extrema). */
  readonly hunger: number;
}

export interface Siesta {
  readonly startedAtMs: number;
  readonly endsAtMs: number;
}

export interface LifeRates {
  energyDecayPerHour: number;
  /** Puntos de saciedad que se pierden por cada hora de tiempo activo. */
  satietyDecayPerHour?: number;
  /** @deprecated Alias de satietyDecayPerHour. Se acepta por compatibilidad. */
  hungerGainPerHour?: number;
}

export class LifeRuleError extends Error {
  override readonly name = 'LifeRuleError';
}

const DEFAULT_RATES = {
  energyDecayPerHour: DEFAULT_ENERGY_DECAY_PER_HOUR,
  satietyDecayPerHour: DEFAULT_SATIETY_DECAY_PER_HOUR,
};

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new LifeRuleError(`${label} debe ser finito`);
}

function assertNonNegative(value: number, label: string): void {
  assertFinite(value, label);
  if (value < 0) throw new LifeRuleError(`${label} no puede ser negativo`);
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function clampStat(value: number): number {
  assertFinite(value, 'stat');
  return Math.min(MAX_STAT, Math.max(MIN_STAT, round(value)));
}

export function createLifeState(state: Partial<LifeState> = {}): LifeState {
  return {
    energy: clampStat(state.energy ?? MAX_STAT),
    hunger: clampStat(state.hunger ?? MAX_STAT),
  };
}

export function startSiesta(startedAtMs: number): Siesta {
  assertNonNegative(startedAtMs, 'startedAtMs');
  return { startedAtMs, endsAtMs: startedAtMs + SIESTA_DURATION_MS };
}

export function isSiestaDue(siesta: Siesta, nowMs: number): boolean {
  assertNonNegative(nowMs, 'nowMs');
  return nowMs >= siesta.endsAtMs;
}

/**
 * Aplica el desgaste de un intervalo de tiempo real. El tiempo no se detiene
 * durante la siesta, la desconexión ni el cierre del navegador: no existe
 * tiempo personal congelado ni compensación posterior.
 *
 * `hunger` es saciedad: 100 significa completamente saciado. Por eso el paso
 * del tiempo la reduce de forma proporcional y determinista, en lugar
 * de sumarle puntos.
 */
export function applyPassiveDecay(
  state: LifeState,
  elapsedMs: number,
  rates: Partial<LifeRates> = {},
): LifeState {
  assertNonNegative(elapsedMs, 'elapsedMs');
  const energyRate = rates.energyDecayPerHour ?? DEFAULT_RATES.energyDecayPerHour;
  const satietyRate =
    rates.satietyDecayPerHour ?? rates.hungerGainPerHour ?? DEFAULT_RATES.satietyDecayPerHour;
  assertNonNegative(energyRate, 'energyDecayPerHour');
  assertNonNegative(satietyRate, 'satietyDecayPerHour');
  const hours = elapsedMs / 3_600_000;
  return {
    energy: clampStat(state.energy - energyRate * hours),
    hunger: clampStat(state.hunger - satietyRate * hours),
  };
}

/**
 * Para registros con tres decimales se restan los contadores acumulados en
 * milésimas. Redondear cada intervalo perdería desgaste en consultas rápidas.
 * Los intervalos contiguos comparten exactamente la misma frontera.
 */
export function applyPassiveDecayBetween(
  state: LifeState,
  fromMs: number,
  toMs: number,
): LifeState {
  assertNonNegative(fromMs, 'fromMs');
  assertNonNegative(toMs - fromMs, 'elapsedMs');
  const loss = (rate: number) =>
    (Math.round((toMs * rate) / 3600) - Math.round((fromMs * rate) / 3600)) / 1000;
  return {
    energy: clampStat(state.energy - loss(DEFAULT_ENERGY_DECAY_PER_HOUR)),
    hunger: clampStat(state.hunger - loss(DEFAULT_SATIETY_DECAY_PER_HOUR)),
  };
}

export interface SiestaCompletion {
  completed: boolean;
  state: LifeState;
  recoveredEnergy: number;
}

/**
 * Completa una siesta solo cuando ha transcurrido su ventana completa.
 * La recuperación es parcial (25 puntos por defecto), nunca energía infinita.
 */
export function completeSiesta(
  state: LifeState,
  siesta: Siesta,
  nowMs: number,
  recovery: number = SIESTA_ENERGY_RECOVERY,
): SiestaCompletion {
  assertNonNegative(nowMs, 'nowMs');
  assertNonNegative(recovery, 'recovery');
  if (!isSiestaDue(siesta, nowMs)) {
    return { completed: false, state, recoveredEnergy: 0 };
  }
  const nextEnergy = clampStat(state.energy + recovery);
  return {
    completed: true,
    state: { energy: nextEnergy, hunger: state.hunger },
    recoveredEnergy: round(nextEnergy - state.energy),
  };
}

/** Tiempo de mundo transcurrido: idéntico al tiempo real, sin pausas. */
export function worldTimeAfter(worldMs: number, startMs: number, endMs: number): number {
  assertNonNegative(startMs, 'startMs');
  assertNonNegative(endMs, 'endMs');
  if (endMs < startMs) throw new LifeRuleError('endMs no puede ser anterior a startMs');
  return worldMs + (endMs - startMs);
}
