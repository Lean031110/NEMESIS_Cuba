import { describe, expect, it } from 'vitest';
import {
  NPC_AGGREGATE_POLICY_V1,
  advanceAggregateRegion,
  applyProductionPlan,
  observeNpcWorld,
  planNpcSimulation,
  planProduction,
  proposeGovernmentActions,
  sanitizeAdvisorHint,
  sanitizeAdvisorProposal,
  type GovernmentContext,
  type NpcAggregateState,
  type NpcEnterpriseDefinition,
  type NpcState,
} from '../src/index.js';

function state(memory: NpcState['memory'] = []): NpcState {
  return {
    npcId: 'npc-1',
    locationId: 'casa',
    needs: [{ key: 'hunger', value: 70, weight: 1 }],
    mood: 50,
    goals: [],
    memory,
    cooldownUntilMs: {},
  };
}

describe('Fase 6 — percepción y memoria', () => {
  it('convierte personas, eventos y lugar en memoria persistente sin duplicar', () => {
    const first = observeNpcWorld(
      state(),
      {
        nearbyNpcIds: ['npc-2', 'npc-2', 'npc-3'],
        recentEventIds: ['event-1'],
        placeId: 'parque',
        foodUnits: 2,
        moneyMinor: 500,
      },
      1_000,
    );
    expect(first.added.sort()).toEqual(['event:event-1', 'npc:npc-2', 'npc:npc-3', 'place:parque']);
    const second = observeNpcWorld(
      state(first.memory),
      {
        nearbyNpcIds: ['npc-2'],
        recentEventIds: [],
        placeId: 'parque',
        foodUnits: 1,
        moneyMinor: 500,
      },
      2_000,
    );
    expect(second.added).toEqual([]);
    expect(second.memory).toHaveLength(first.memory.length);
    expect(second.memory.find((entry) => entry.id === 'npc:npc-2')?.lastSeenMs).toBe(2_000);
  });

  it('rechaza observaciones inválidas', () => {
    expect(() =>
      observeNpcWorld(
        state(),
        {
          nearbyNpcIds: [],
          recentEventIds: [],
          placeId: '',
          foodUnits: 0,
          moneyMinor: null,
        },
        1_000,
      ),
    ).toThrow();
    expect(() =>
      observeNpcWorld(
        state(),
        {
          nearbyNpcIds: [],
          recentEventIds: [],
          placeId: 'parque',
          foodUnits: -1,
          moneyMinor: null,
        },
        1_000,
      ),
    ).toThrow();
  });
});

describe('Fase 6 — carga selectiva', () => {
  it('prioriza visibles y cercanos y difiere el excedente', () => {
    const plan = planNpcSimulation(
      [
        { npcId: 'npc-lejos', level: 'batch', visible: false, distanceUnits: 9_000 },
        { npcId: 'npc-cerca', level: 'detailed', visible: true, distanceUnits: 100 },
        { npcId: 'npc-medio', level: 'detailed', visible: true, distanceUnits: 500 },
        { npcId: 'npc-agregado', level: 'aggregate', visible: false },
      ],
      { detailed: 1, batch: 1 },
    );
    expect(plan.assignments).toEqual([
      { npcId: 'npc-cerca', level: 'detailed' },
      { npcId: 'npc-medio', level: 'batch' },
    ]);
    expect(plan.deferred).toEqual(['npc-lejos']);
    expect(plan.aggregate).toEqual(['npc-agregado']);
  });

  it('es determinista y no acepta presupuestos negativos', () => {
    const candidates = [
      { npcId: 'b', level: 'detailed' as const, visible: true, distanceUnits: 10 },
      { npcId: 'a', level: 'detailed' as const, visible: true, distanceUnits: 10 },
    ];
    expect(planNpcSimulation(candidates, { detailed: 2, batch: 0 }).assignments).toEqual(
      planNpcSimulation([...candidates].reverse(), { detailed: 2, batch: 0 }).assignments,
    );
    expect(() => planNpcSimulation(candidates, { detailed: -1, batch: 0 })).toThrow();
  });
});

describe('Fase 6 — simulación agregada', () => {
  const base: NpcAggregateState = {
    regionId: 'la-habana',
    population: 1_000,
    foodUnits: 1_000,
    needs: { energy: 80, hunger: 80, social: 70, safety: 80, purpose: 70 },
    unrest: 20,
    infrastructure: 60,
    lastSimulatedAtMs: 0,
  };

  it('consume alimento y mantiene la saciedad si hay reservas', () => {
    const next = advanceAggregateRegion(base, 3_600_000);
    expect(next.foodUnits).toBeLessThan(base.foodUnits);
    expect(next.needs.hunger).toBeGreaterThanOrEqual(base.needs.hunger);
    expect(next.unrest).toBeLessThan(base.unrest);
  });

  it('sube el descontento y baja la saciedad sin alimento', () => {
    const next = advanceAggregateRegion({ ...base, foodUnits: 0 }, 6 * 3_600_000);
    expect(next.needs.hunger).toBeLessThan(base.needs.hunger);
    expect(next.unrest).toBeGreaterThan(base.unrest);
    expect(next.needs.energy).toBeLessThan(base.needs.energy);
  });

  it('es determinista y acota todos los valores', () => {
    const a = advanceAggregateRegion({ ...base, foodUnits: 0 }, 24 * 3_600_000);
    const b = advanceAggregateRegion({ ...base, foodUnits: 0 }, 24 * 3_600_000);
    expect(a).toEqual(b);
    for (const value of Object.values(a.needs)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
    expect(a.unrest).toBeLessThanOrEqual(100);
    expect(a.infrastructure).toBeGreaterThanOrEqual(0);
    expect(NPC_AGGREGATE_POLICY_V1.foodUnitsPerPersonPerHour).toBeGreaterThan(0);
  });
});

describe('Fase 6 — producción NPC', () => {
  const enterprise: NpcEnterpriseDefinition = {
    enterpriseId: 'ent-pan',
    ownerNpcId: 'npc-1',
    placeId: 'bodega',
    name: 'Panadería',
    productId: 'pan',
    inputProductId: 'harina',
    inputUnits: 2,
    outputUnits: 4,
    capacityPerCycle: 2,
  };

  it('consume insumos y produce sin superar la capacidad', () => {
    const plan = planProduction(enterprise, { harina: 10, pan: 0 });
    expect(plan.batches).toBe(2);
    expect(plan.inputUnits).toBe(4);
    expect(plan.outputUnits).toBe(8);
    const inventory = applyProductionPlan({ harina: 10, pan: 0 }, plan);
    expect(inventory).toEqual({ harina: 6, pan: 8 });
  });

  it('no produce sin insumos y rechaza inventario negativo', () => {
    const plan = planProduction(enterprise, { harina: 1 });
    expect(plan.batches).toBe(0);
    expect(plan.reason).toMatch(/insuficientes/);
    expect(() => applyProductionPlan({ harina: 1 }, plan)).not.toThrow();
    expect(() =>
      applyProductionPlan({ harina: 0 }, { ...plan, inputUnits: 1, batches: 1 }),
    ).toThrow();
  });
});

describe('Fase 6 — gobierno y asesor opcional', () => {
  const context: GovernmentContext = {
    regionId: 'la-habana',
    population: 1_000,
    foodUnits: 100,
    unrest: 70,
    hunger: 20,
    infrastructure: 40,
    nowMs: Date.parse('2026-12-09T12:00:00Z'),
  };

  it('genera propuestas deterministas sin aprobarlas ni aplicarlas', () => {
    const first = proposeGovernmentActions(context);
    const second = proposeGovernmentActions(context);
    expect(first).toEqual(second);
    expect(first.map((proposal) => proposal.kind).sort()).toEqual(['food_subsidy', 'public_works']);
    expect(first.every((proposal) => proposal.source === 'rule')).toBe(true);
    expect(first[0]?.idempotencyKey).toContain('gov:rule:la-habana');
  });

  it('un asesor no puede aprobar ni inventar efectos', () => {
    const valid = sanitizeAdvisorProposal(
      {
        kind: 'food_subsidy',
        title: 'Compra de emergencia',
        summary: 'Propuesta del asesor',
        effects: { regionId: 'la-habana', foodUnits: 500 },
        status: 'approved',
        approvedBy: 'llm',
      },
      context,
    );
    expect(valid?.source).toBe('advisor');
    expect(valid?.effects).toEqual({ regionId: 'la-habana', foodUnits: 500 });
    expect('status' in (valid ?? {})).toBe(false);
    expect(
      sanitizeAdvisorProposal(
        {
          kind: 'admin.grant',
          title: 'Poder',
          summary: 'No permitido',
          effects: { regionId: 'la-habana', foodUnits: 1 },
        },
        context,
      ),
    ).toBeNull();
    expect(
      sanitizeAdvisorProposal(
        {
          kind: 'food_subsidy',
          title: 'Fuera de rango',
          summary: 'No permitido',
          effects: { regionId: 'la-habana', foodUnits: 999_999 },
        },
        context,
      ),
    ).toBeNull();
  });

  it('una sugerencia de acción solo puede señalar acciones percibidas', () => {
    const perception = {
      nowMs: 1_000,
      locationId: 'casa',
      availableActions: [{ id: 'npc.rest', kind: 'rest' as const, durationMinutes: 30 }],
      nearbyNpcIds: [],
      moneyMinor: 0,
    };
    expect(
      sanitizeAdvisorHint({ actionId: 'npc.rest', rationale: 'descansar' }, perception),
    ).toEqual({
      actionId: 'npc.rest',
      rationale: 'descansar',
    });
    expect(sanitizeAdvisorHint({ actionId: 'admin.grant' }, perception)).toBeNull();
  });
});
