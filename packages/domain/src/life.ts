/**
 * Reglas puras de vida del personaje (energía, saciedad, estado general y siesta).
 *
 * Contrato de producto:
 * - El indicador persistido `hunger` representa **saciedad**: 100 = saciado.
 *   Con el tiempo activo el personaje se va saciando menos, así que el valor
 *   **disminuye**. El ritmo se expresa como «hambre ganada por hora», por eso
 *   la tasa `hungerGainPerHour` se resta de la saciedad.
 * - La energía también disminuye con el tiempo activo.
 * - La siesta dura 30 segundos reales, recupera energía parcialmente y su
 *   ventana no cuenta como tiempo activo (no avanza el tiempo del personaje).
 * - El estado general (`mood`) es una proyección de energía y saciedad.
 *
 * Nada aquí lee `Date.now()` ni escribe en base de datos: recibe instantes
 * explícitos para que el resultado sea reproducible y comprobable. Las tasas
 * son configurables pero acotadas: no se aceptan velocidades arbitrarias.
 */

export const SIESTA_DURATION_MS = 30_000;
export const SIESTA_ENERGY_RECOVERY = 25;
export const DEFAULT_ENERGY_DECAY_PER_HOUR = 3;
export const DEFAULT_SATIETY_DECAY_PER_HOUR = 4;
/** @deprecated Usar DEFAULT_SATIETY_DECAY_PER_HOUR. Alias conservado por compatibilidad. */
export const DEFAULT_HUNGER_GAIN_PER_HOUR = DEFAULT_SATIETY_DECAY_PER_HOUR;
export const MIN_STAT = 0;
export const MAX_STAT = 100;

/** Límites documentados de las tasas configurables (por hora). */
export const MAX_ENERGY_DECAY_PER_HOUR = 20;
export const MAX_SATIETY_DECAY_PER_HOUR = 20;
/** @deprecated Usar MAX_SATIETY_DECAY_PER_HOUR. */
export const MAX_HUNGER_GAIN_PER_HOUR = MAX_SATIETY_DECAY_PER_HOUR;

/** Umbral por debajo del cual un indicador se considera bajo. */
export const LOW_STAT_THRESHOLD = 25;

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
  /** Energía perdida por hora de tiempo activo. */
  energyDecayPerHour: number;
  /** Puntos de saciedad que se pierden por cada hora de tiempo activo. */
  satietyDecayPerHour?: number;
  /** @deprecated Alias de satietyDecayPerHour. Se acepta por compatibilidad. */
  hungerGainPerHour?: number;
}

export interface FoodEffect {
  /** Puntos de saciedad que aporta el alimento (se suma, acotado a 100). */
  readonly satietyDelta: number;
  /** Puntos de energía que aporta el alimento (puede ser negativo). */
  readonly energyDelta: number;
}

/**
 * Efecto alimenticio por unidad del catálogo base del primer barrio.
 *
 * Los valores son **puntos de diseño** (saciedad y energía por unidad), no
 * nutrición clínica: hacen el metabolismo jugable y verificable. Se declaran
 * aquí para que cualquier ajuste quede revisable en código. Un producto sin
 * entrada en este catálogo no es consumible como alimento.
 */
export interface FoodDefinition {
  readonly productId: string;
  readonly satietyPerUnit: number;
  readonly energyPerUnit: number;
  readonly description: string;
}

export const BASE_FOOD_CATALOG: readonly FoodDefinition[] = Object.freeze([
  {
    productId: 'pan',
    satietyPerUnit: 12,
    energyPerUnit: 2,
    description: 'Pan de la bodega (una unidad): saciedad moderada y energía ligera.',
  },
  {
    productId: 'arroz',
    satietyPerUnit: 30,
    energyPerUnit: 6,
    description: 'Libra de arroz: alta saciedad por porción cocinada.',
  },
  {
    productId: 'frijol',
    satietyPerUnit: 28,
    energyPerUnit: 5,
    description: 'Libra de frijol negro: saciedad alta y energía sostenida.',
  },
  {
    productId: 'aceite',
    satietyPerUnit: 20,
    energyPerUnit: 15,
    description: 'Litro de aceite: muy denso en energía, sacia poco por unidad.',
  },
]);

export type LifeMood = 'neutral' | 'bien' | 'cansado' | 'hambriento' | 'mal';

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

function assertRate(value: number, max: number, label: string): void {
  assertNonNegative(value, label);
  if (value > max) {
    throw new LifeRuleError(`${label} no puede superar ${max} por hora`);
  }
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function clampStat(value: number): number {
  return round(boundStat(value));
}

function boundStat(value: number): number {
  assertFinite(value, 'stat');
  return Math.min(MAX_STAT, Math.max(MIN_STAT, value));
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

/** Una siesta está activa si existe y todavía no ha vencido. */
export function isSiestaActive(siesta: Siesta | null, nowMs: number): boolean {
  assertNonNegative(nowMs, 'nowMs');
  return siesta !== null && nowMs < siesta.endsAtMs;
}

/**
 * Aplica el desgaste de un intervalo **activo** (sin siestas). El llamador debe
 * pasar tiempo activo, no tiempo de pared, para que la siesta no consuma vida.
 *
 * `hunger` es saciedad: 100 significa completamente saciado. Por eso el paso
 * del tiempo activo la reduce de forma proporcional y determinista, en lugar
 * de sumarle puntos.
 */
export function applyPassiveDecay(
  state: LifeState,
  activeElapsedMs: number,
  rates: Partial<LifeRates> = {},
): LifeState {
  assertNonNegative(activeElapsedMs, 'activeElapsedMs');
  const energyRate = rates.energyDecayPerHour ?? DEFAULT_RATES.energyDecayPerHour;
  const satietyRate =
    rates.satietyDecayPerHour ?? rates.hungerGainPerHour ?? DEFAULT_RATES.satietyDecayPerHour;
  assertRate(energyRate, MAX_ENERGY_DECAY_PER_HOUR, 'energyDecayPerHour');
  assertRate(satietyRate, MAX_SATIETY_DECAY_PER_HOUR, 'satietyDecayPerHour');
  const hours = activeElapsedMs / 3_600_000;
  return {
    energy: boundStat(state.energy - energyRate * hours),
    hunger: boundStat(state.hunger - satietyRate * hours),
  };
}

/**
 * Aplica el efecto de un alimento. La saciedad sube (nunca baja por comer) y
 * la energía se ajusta; ambos quedan acotados a 0-100.
 */
export function applyFoodEffect(state: LifeState, effect: FoodEffect): LifeState {
  assertNonNegative(effect.satietyDelta, 'satietyDelta');
  assertFinite(effect.energyDelta, 'energyDelta');
  return {
    energy: boundStat(state.energy + effect.energyDelta),
    hunger: boundStat(state.hunger + effect.satietyDelta),
  };
}

/** Efecto agregado de consumir `units` unidades de un alimento definido. */
export function foodEffectForUnits(
  definition: Pick<FoodDefinition, 'satietyPerUnit' | 'energyPerUnit'>,
  units: number,
): FoodEffect {
  assertFinite(units, 'units');
  if (!Number.isInteger(units) || units < 1) {
    throw new LifeRuleError('units debe ser un entero >= 1');
  }
  return {
    satietyDelta: definition.satietyPerUnit * units,
    energyDelta: definition.energyPerUnit * units,
  };
}

/** Estado general derivado de energía y saciedad. */
export function deriveMood(state: LifeState): LifeMood {
  if (state.hunger <= LOW_STAT_THRESHOLD) return 'hambriento';
  if (state.energy <= LOW_STAT_THRESHOLD) return 'cansado';
  if (state.energy >= 70 && state.hunger >= 70) return 'bien';
  if (state.energy < 40 || state.hunger < 40) return 'mal';
  return 'neutral';
}

export function isLowEnergy(state: LifeState, threshold = LOW_STAT_THRESHOLD): boolean {
  return state.energy <= threshold;
}

export function isLowSatiety(state: LifeState, threshold = LOW_STAT_THRESHOLD): boolean {
  return state.hunger <= threshold;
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
  const nextEnergy = boundStat(state.energy + recovery);
  return {
    completed: true,
    state: { energy: nextEnergy, hunger: state.hunger },
    recoveredEnergy: round(nextEnergy - state.energy),
  };
}

/** Tiempo activo entre dos instantes, excluyendo las ventanas de siesta. */
export function activeElapsedMs(
  startMs: number,
  endMs: number,
  siestas: readonly Siesta[],
): number {
  assertNonNegative(startMs, 'startMs');
  assertNonNegative(endMs, 'endMs');
  if (endMs < startMs) throw new LifeRuleError('endMs no puede ser anterior a startMs');
  let paused = 0;
  for (const siesta of siestas) {
    const overlapStart = Math.max(startMs, siesta.startedAtMs);
    const overlapEnd = Math.min(endMs, siesta.endsAtMs);
    if (overlapEnd > overlapStart) paused += overlapEnd - overlapStart;
  }
  return Math.max(0, endMs - startMs - paused);
}

/**
 * Instante del mundo tras un intervalo de tiempo real. Si todo el intervalo
 * transcurrió dentro de una siesta, el reloj del mundo no avanza.
 */
export function worldTimeAfter(
  worldMs: number,
  startMs: number,
  endMs: number,
  siestas: readonly Siesta[],
): number {
  return worldMs + activeElapsedMs(startMs, endMs, siestas);
}
