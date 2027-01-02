import { describe, expect, it } from 'vitest';
import {
  activityKindFor,
  buildNpcPerception,
  decide,
  evaluateRoutine,
  localMinuteOfWeek,
  resolveRoutineSlot,
  type NpcNeed,
  type NpcRoutine,
  type NpcState,
} from '../src/index.js';

const routine: NpcRoutine = {
  routineId: 'test-routine',
  version: 3,
  timezone: 'America/Havana',
  homePlaceId: 'home',
  workPlaceId: 'work',
  slots: [
    {
      id: 'work-slot',
      activity: 'work',
      startMinute: 7 * 60,
      endMinute: 15 * 60,
      placeId: 'work',
      label: 'Trabajando',
      priority: 10,
      durationMinutes: 60,
      effects: { purpose: 20 },
    },
    {
      id: 'rest-slot',
      activity: 'rest',
      startMinute: 22 * 60,
      endMinute: 6 * 60,
      placeId: 'home',
      label: 'Durmiendo',
      priority: 10,
      durationMinutes: 120,
      effects: { energy: 25 },
    },
  ],
};

const needs = (energy: number, hunger: number, social = 50): NpcNeed[] => [
  { key: 'energy', value: energy, weight: 1 },
  { key: 'hunger', value: hunger, weight: 1 },
  { key: 'social', value: social, weight: 0.5 },
];

const state: NpcState = {
  npcId: 'npc-1',
  locationId: 'work',
  needs: needs(80, 80),
  mood: 50,
  goals: [],
  memory: [],
  cooldownUntilMs: {},
};

describe('rutinas y percepción NPC', () => {
  it('interpreta la hora en America/Havana, no en el huso del servidor', () => {
    const local = localMinuteOfWeek(Date.parse('2026-12-08T17:00:00.000Z'), 'America/Havana');
    expect(local.hour).toBe(12);
    expect(local.minute).toBe(0);
    expect(local.weekday).toBe(1);
  });

  it('elige la ranura vigente y admite horarios que cruzan medianoche', () => {
    const atNoon = Date.parse('2026-12-08T17:00:00.000Z');
    expect(resolveRoutineSlot(routine, atNoon)?.id).toBe('work-slot');
    const atNight = Date.parse('2026-12-09T04:00:00.000Z');
    expect(resolveRoutineSlot(routine, atNight)?.id).toBe('rest-slot');
  });

  it('interrumpe por hambre crítica solo si hay alimento disponible', () => {
    const atNoon = Date.parse('2026-12-08T17:00:00.000Z');
    const hungry = evaluateRoutine(routine, {
      worldTimeMs: atNoon,
      currentLocationId: 'work',
      needs: needs(80, 10),
      foodAtCurrentPlace: true,
      nearbyNpcCount: 0,
    });
    expect(hungry?.source).toBe('interruption');
    expect(hungry?.slot.activity).toBe('eat');
    const noFood = evaluateRoutine(routine, {
      worldTimeMs: atNoon,
      currentLocationId: 'work',
      needs: needs(80, 10),
      foodAtCurrentPlace: false,
      nearbyNpcCount: 0,
    });
    expect(noFood?.source).toBe('routine');
    expect(noFood?.slot.id).toBe('work-slot');
  });

  it('interrumpe por energía crítica sin inventar una acción imposible', () => {
    const atNoon = Date.parse('2026-12-08T17:00:00.000Z');
    const result = evaluateRoutine(routine, {
      worldTimeMs: atNoon,
      currentLocationId: 'work',
      needs: needs(5, 80),
      foodAtCurrentPlace: false,
      nearbyNpcCount: 0,
    });
    expect(result?.source).toBe('interruption');
    expect(result?.slot.activity).toBe('rest');
    expect(result?.slot.placeId).toBe('home');
  });

  it('genera movimiento, trabajo, comida y socialización desde datos autoritativos', () => {
    const atNoon = Date.parse('2026-12-08T17:00:00.000Z');
    const selected = evaluateRoutine(routine, {
      worldTimeMs: atNoon,
      currentLocationId: 'work',
      needs: needs(80, 80),
      foodAtCurrentPlace: true,
      nearbyNpcCount: 2,
    });
    expect(selected).not.toBeNull();
    const built = buildNpcPerception({
      nowMs: atNoon,
      worldTimeMs: atNoon,
      state,
      selected: selected!,
      nearbyNpcIds: ['npc-2', 'npc-3'],
      foodUnits: 2,
      recentEventIds: [],
      moneyMinor: null,
    });
    expect(built.capabilities).toEqual({
      money: false,
      food: true,
      nearbyNpcs: true,
      routine: true,
    });
    expect(built.perception.availableActions.map((action) => action.id)).toEqual(
      expect.arrayContaining(['npc.rest', 'npc.eat', 'npc.socialize', 'npc.work:work-slot']),
    );
    expect(
      built.perception.availableActions.some((action) => action.id.startsWith('npc.move')),
    ).toBe(false);
  });

  it('no permite comer sin alimento ni moverse sin destino disponible', () => {
    const selected = evaluateRoutine(routine, {
      worldTimeMs: Date.parse('2026-12-08T17:00:00.000Z'),
      currentLocationId: 'home',
      needs: needs(80, 10),
      foodAtCurrentPlace: false,
      nearbyNpcCount: 0,
    });
    const built = buildNpcPerception({
      nowMs: 0,
      worldTimeMs: 0,
      state: { ...state, locationId: 'home' },
      selected: selected!,
      nearbyNpcIds: [],
      foodUnits: 0,
      recentEventIds: [],
      moneyMinor: null,
    });
    expect(built.perception.availableActions.some((action) => action.id === 'npc.eat')).toBe(false);
    expect(built.perception.availableActions.map((action) => action.id)).toContain('npc.move:work');
    expect(built.perception.moneyMinor).toBe(0);
  });

  it('ofrece comprar alimento solo con dinero, lugar habilitado y stock agotado', () => {
    const atNoon = Date.parse('2026-12-08T17:00:00.000Z');
    const selected = evaluateRoutine(routine, {
      worldTimeMs: atNoon,
      currentLocationId: 'work',
      needs: needs(100, 20, 100),
      foodAtCurrentPlace: false,
      nearbyNpcCount: 0,
    })!;
    const hungryState: NpcState = {
      ...state,
      needs: needs(100, 20, 100),
    };
    const built = buildNpcPerception({
      nowMs: atNoon,
      worldTimeMs: atNoon,
      state: hungryState,
      selected,
      nearbyNpcIds: [],
      foodUnits: 0,
      foodProductId: 'pan',
      foodPriceMinor: 1_200,
      canBuyHere: true,
      recentEventIds: [],
      moneyMinor: 5_000,
    });
    expect(built.perception.availableActions.map((action) => action.id)).toContain('npc.buy:pan');
    expect(decide(hungryState, built.perception).actionId).toBe('npc.buy:pan');

    const withoutMoney = buildNpcPerception({
      nowMs: atNoon,
      worldTimeMs: atNoon,
      state: hungryState,
      selected,
      nearbyNpcIds: [],
      foodUnits: 0,
      foodProductId: 'pan',
      foodPriceMinor: 1_200,
      canBuyHere: true,
      recentEventIds: [],
      moneyMinor: 100,
    });
    expect(
      withoutMoney.perception.availableActions.some((action) => action.id.startsWith('npc.buy:')),
    ).toBe(false);
  });

  it('es determinista y respeta prioridad y disponibilidad', () => {
    const selected = evaluateRoutine(routine, {
      worldTimeMs: Date.parse('2026-12-08T17:00:00.000Z'),
      currentLocationId: 'work',
      needs: needs(20, 80),
      foodAtCurrentPlace: true,
      nearbyNpcCount: 0,
    })!;
    const built = buildNpcPerception({
      nowMs: 0,
      worldTimeMs: 0,
      state,
      selected,
      nearbyNpcIds: [],
      foodUnits: 1,
      recentEventIds: [],
      moneyMinor: null,
    });
    expect(decide(state, built.perception)).toEqual(decide(state, built.perception));
    expect(activityKindFor(selected.slot.activity)).toBe('working');
  });

  it('mantiene una actividad desconocida fuera de la percepción autoritativa', () => {
    const atNoon = Date.parse('2026-12-08T17:00:00.000Z');
    const selected = evaluateRoutine(routine, {
      worldTimeMs: atNoon,
      currentLocationId: 'work',
      needs: needs(80, 80),
      foodAtCurrentPlace: false,
      nearbyNpcCount: 0,
    })!;
    const built = buildNpcPerception({
      nowMs: 0,
      worldTimeMs: 0,
      state,
      selected,
      nearbyNpcIds: [],
      foodUnits: 0,
      recentEventIds: [],
      moneyMinor: null,
    });
    expect(built.perception.availableActions.every((action) => action.id.startsWith('npc.'))).toBe(
      true,
    );
  });
});
