/**
 * Rutinas persistibles y percepción determinista de NPC.
 *
 * El horario se interpreta siempre en `America/Havana` a partir del reloj
 * autoritativo del mundo. Este módulo no lee la hora del proceso ni el reloj
 * del navegador: recibe `worldTimeMs` y devuelve una ranura reproducible.
 */
import type { NeedKey, NpcAction, NpcNeed, NpcPerception, NpcState } from './types.js';

export type NpcRoutineActivity =
  'wake' | 'prepare' | 'commute' | 'work' | 'eat' | 'visit' | 'socialize' | 'return_home' | 'rest';

export interface NpcRoutineConditions {
  readonly minHunger?: number;
  readonly maxHunger?: number;
  readonly minEnergy?: number;
  readonly maxEnergy?: number;
  readonly foodRequired?: boolean;
  readonly nearbyNpcRequired?: boolean;
}

export interface NpcRoutineSlot {
  readonly id: string;
  readonly activity: NpcRoutineActivity;
  /** Minuto local del día, 0–1439. */
  readonly startMinute: number;
  readonly endMinute: number;
  /** 0 = lunes … 6 = domingo. Si falta, todos los días. */
  readonly weekdays?: readonly number[];
  readonly placeId: string;
  readonly label: string;
  readonly priority: number;
  readonly durationMinutes: number;
  readonly effects?: Partial<Record<NeedKey, number>>;
  readonly conditions?: NpcRoutineConditions;
}

export interface NpcRoutine {
  readonly routineId: string;
  readonly version: number;
  readonly timezone: 'America/Havana';
  readonly homePlaceId: string;
  readonly workPlaceId: string;
  readonly slots: readonly NpcRoutineSlot[];
}

export interface LocalMinute {
  readonly minuteOfWeek: number;
  readonly weekday: number;
  readonly hour: number;
  readonly minute: number;
}

export interface RoutineContext {
  readonly worldTimeMs: number;
  readonly currentLocationId: string;
  readonly needs: readonly NpcNeed[];
  readonly foodAtCurrentPlace: boolean;
  readonly nearbyNpcCount: number;
}

export interface RoutineSelection {
  readonly slot: NpcRoutineSlot;
  readonly source: 'routine' | 'interruption';
  readonly reason: string;
}

const WEEKDAYS: Readonly<Record<string, number>> = Object.freeze({
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
});

function part(
  parts: readonly Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): string {
  const value = parts.find((item) => item.type === type)?.value;
  if (value === undefined) throw new Error(`falta la parte ${type} de la hora local`);
  return value;
}

/** Minuto de la semana en la zona indicada, sin depender del huso del servidor. */
export function localMinuteOfWeek(worldTimeMs: number, timeZone: string): LocalMinute {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  const parts = formatter.formatToParts(new Date(worldTimeMs));
  const weekday = WEEKDAYS[part(parts, 'weekday')];
  if (weekday === undefined) throw new Error('día de la semana no reconocido');
  const hour = Number(part(parts, 'hour'));
  const minute = Number(part(parts, 'minute'));
  if (!Number.isSafeInteger(hour) || hour > 23 || !Number.isSafeInteger(minute) || minute > 59) {
    throw new Error('hora local inválida');
  }
  return { minuteOfWeek: weekday * 1_440 + hour * 60 + minute, weekday, hour, minute };
}

function inSlot(slot: NpcRoutineSlot, local: LocalMinute): boolean {
  if (slot.weekdays !== undefined && !slot.weekdays.includes(local.weekday)) return false;
  if (slot.startMinute < slot.endMinute) {
    return (
      local.minuteOfWeek >= local.weekday * 1_440 + slot.startMinute &&
      local.minuteOfWeek < local.weekday * 1_440 + slot.endMinute
    );
  }
  // Ranura que cruza medianoche: cubre desde el inicio hasta el final del día
  // y desde el comienzo del día siguiente hasta el final.
  const start = local.weekday * 1_440 + slot.startMinute;
  const end = local.weekday * 1_440 + slot.endMinute;
  return local.minuteOfWeek >= start || local.minuteOfWeek < end;
}

function needValue(needs: readonly NpcNeed[], key: NeedKey): number {
  return needs.find((need) => need.key === key)?.value ?? 100;
}

/** Ranura vigente. Si hay solapes, gana la prioridad y luego el id estable. */
export function resolveRoutineSlot(
  routine: NpcRoutine,
  worldTimeMs: number,
): NpcRoutineSlot | null {
  const local = localMinuteOfWeek(worldTimeMs, routine.timezone);
  return (
    routine.slots
      .filter((slot) => inSlot(slot, local))
      .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))[0] ?? null
  );
}

function conditionAllows(slot: NpcRoutineSlot, context: RoutineContext): boolean {
  const conditions = slot.conditions;
  if (conditions === undefined) return true;
  const hunger = needValue(context.needs, 'hunger');
  const energy = needValue(context.needs, 'energy');
  if (conditions.minHunger !== undefined && hunger < conditions.minHunger) return false;
  if (conditions.maxHunger !== undefined && hunger > conditions.maxHunger) return false;
  if (conditions.minEnergy !== undefined && energy < conditions.minEnergy) return false;
  if (conditions.maxEnergy !== undefined && energy > conditions.maxEnergy) return false;
  if (conditions.foodRequired === true && !context.foodAtCurrentPlace) return false;
  if (conditions.nearbyNpcRequired === true && context.nearbyNpcCount < 1) return false;
  return true;
}

function synthetic(
  routine: NpcRoutine,
  id: string,
  activity: NpcRoutineActivity,
  placeId: string,
  label: string,
  effects: Partial<Record<NeedKey, number>>,
): NpcRoutineSlot {
  return {
    id,
    activity,
    startMinute: 0,
    endMinute: 1_440,
    placeId,
    label,
    priority: 100,
    durationMinutes: activity === 'rest' ? 45 : 20,
    effects,
  };
}

/**
 * Elige la ranura efectiva. Las necesidades críticas pueden interrumpir la
 * agenda; no pueden crear acciones imposibles (comer sin alimento, trabajar sin
 * lugar de trabajo o socializar sin vecinos).
 */
export function evaluateRoutine(
  routine: NpcRoutine,
  context: RoutineContext,
): RoutineSelection | null {
  const hunger = needValue(context.needs, 'hunger');
  const energy = needValue(context.needs, 'energy');
  if (hunger <= 15 && context.foodAtCurrentPlace) {
    return {
      slot: synthetic(
        routine,
        'interrupt: hunger',
        'eat',
        routine.homePlaceId,
        'Comiendo por necesidad',
        {
          hunger: 45,
        },
      ),
      source: 'interruption',
      reason: `hambre crítica (${Math.round(hunger)}) y alimento disponible`,
    };
  }
  if (energy <= 12) {
    return {
      slot: synthetic(
        routine,
        'interrupt: energy',
        'rest',
        routine.homePlaceId,
        'Descansando por agotamiento',
        {
          energy: 35,
        },
      ),
      source: 'interruption',
      reason: `energía crítica (${Math.round(energy)})`,
    };
  }

  const local = localMinuteOfWeek(context.worldTimeMs, routine.timezone);
  const slots = routine.slots
    .filter((slot) => inSlot(slot, local) && conditionAllows(slot, context))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const slot = slots[0];
  if (slot === undefined) return null;
  return { slot, source: 'routine', reason: `horario ${slot.id} en ${routine.timezone}` };
}

export interface NpcPerceptionSources {
  readonly nowMs: number;
  readonly worldTimeMs: number;
  readonly state: NpcState;
  readonly selected: RoutineSelection;
  readonly nearbyNpcIds: readonly string[];
  readonly foodUnits: number;
  /** Producto y precio que el NPC puede comprar en el lugar actual. */
  readonly foodProductId?: string;
  readonly foodPriceMinor?: number;
  readonly canBuyHere?: boolean;
  readonly recentEventIds: readonly string[];
  /** `null` = el dominio económico no tiene una cuenta para este NPC. */
  readonly moneyMinor: number | null;
}

export interface NpcCapabilityReport {
  readonly money: boolean;
  readonly food: boolean;
  readonly nearbyNpcs: boolean;
  readonly routine: boolean;
}

export interface NpcPerceptionResult {
  readonly perception: NpcPerception;
  readonly capabilities: NpcCapabilityReport;
  readonly activity: NpcRoutineActivity;
  readonly label: string;
  readonly targetPlaceId: string;
}

const ACTIVITY_KIND: Readonly<Record<NpcRoutineActivity, NpcAction['kind']>> = Object.freeze({
  wake: 'rest',
  prepare: 'rest',
  commute: 'move',
  work: 'work',
  eat: 'eat',
  visit: 'move',
  socialize: 'socialize',
  return_home: 'move',
  rest: 'rest',
});

function locationMatches(slot: NpcRoutineSlot, state: NpcState): boolean {
  return slot.placeId === state.locationId;
}

/**
 * Construye la percepción desde datos autoritativos. El cliente no participa.
 * Las capacidades ausentes se declaran explícitamente (`money: false`).
 */
export function buildNpcPerception(sources: NpcPerceptionSources): NpcPerceptionResult {
  const { state, selected, nearbyNpcIds } = sources;
  const { slot } = selected;
  const actions: NpcAction[] = [];
  const atPlace = locationMatches(slot, state);

  if (!atPlace) {
    actions.push({
      id: `npc.move:${slot.placeId}`,
      kind: 'move',
      targetLocationId: slot.placeId,
      durationMinutes: Math.max(5, Math.min(slot.durationMinutes, 45)),
      effects: { purpose: 5 },
      moodDelta: 1,
    });
  }

  actions.push({
    id: 'npc.rest',
    kind: 'rest',
    durationMinutes: 30,
    effects: { energy: 25 },
    moodDelta: 2,
  });

  if (sources.foodUnits > 0) {
    actions.push({
      id: 'npc.eat',
      kind: 'eat',
      durationMinutes: 20,
      effects: { hunger: 40 },
      moodDelta: 3,
    });
  } else if (
    sources.canBuyHere === true &&
    sources.moneyMinor !== null &&
    sources.foodProductId !== undefined &&
    sources.foodPriceMinor !== undefined &&
    sources.foodPriceMinor > 0 &&
    sources.moneyMinor >= sources.foodPriceMinor
  ) {
    actions.push({
      id: `npc.buy:${sources.foodProductId}`,
      kind: 'buy',
      durationMinutes: 10,
      requires: { moneyMinor: sources.foodPriceMinor },
      effects: { hunger: 5, purpose: 2 },
    });
  }

  if (atPlace && ACTIVITY_KIND[slot.activity] === 'work') {
    actions.push({
      id: `npc.work:${slot.id}`,
      kind: 'work',
      durationMinutes: Math.max(20, slot.durationMinutes),
      effects: { ...(slot.effects ?? {}), purpose: 20, energy: -8 },
    });
  }

  if (nearbyNpcIds.length > 0) {
    actions.push({
      id: 'npc.socialize',
      kind: 'socialize',
      durationMinutes: 25,
      effects: { social: 22 },
      moodDelta: 4,
    });
  }

  if (atPlace && slot.activity === 'visit') {
    actions.push({
      id: `npc.visit:${slot.id}`,
      kind: 'socialize',
      durationMinutes: Math.max(15, slot.durationMinutes),
      effects: { social: 10, purpose: 5 },
      moodDelta: 2,
    });
  }

  const perception: NpcPerception = {
    nowMs: sources.nowMs,
    locationId: state.locationId,
    availableActions: actions,
    nearbyNpcIds,
    moneyMinor: sources.moneyMinor ?? 0,
    recentEventIds: sources.recentEventIds,
  };

  return {
    perception,
    capabilities: {
      money: sources.moneyMinor !== null,
      food: sources.foodUnits > 0,
      nearbyNpcs: nearbyNpcIds.length > 0,
      routine: true,
    },
    activity: slot.activity,
    label: slot.label,
    targetPlaceId: slot.placeId,
  };
}

export function activityKindFor(
  activity: NpcRoutineActivity,
):
  | 'idle'
  | 'waking'
  | 'preparing'
  | 'commuting'
  | 'working'
  | 'eating'
  | 'visiting'
  | 'socializing'
  | 'returning'
  | 'resting' {
  switch (activity) {
    case 'wake':
      return 'waking';
    case 'prepare':
      return 'preparing';
    case 'commute':
      return 'commuting';
    case 'work':
      return 'working';
    case 'eat':
      return 'eating';
    case 'visit':
      return 'visiting';
    case 'socialize':
      return 'socializing';
    case 'return_home':
      return 'returning';
    case 'rest':
      return 'resting';
  }
}
