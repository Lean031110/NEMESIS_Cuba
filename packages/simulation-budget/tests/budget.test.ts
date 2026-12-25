import { describe, expect, it } from 'vitest';
import {
  SIMULATION_BUDGET_V1,
  planSimulation,
  type SimulationBudgetPolicy,
  type SimulationCandidate,
} from '../src/index.js';

function candidate(
  npcId: string,
  overrides: Partial<SimulationCandidate> = {},
): SimulationCandidate {
  return {
    npcId,
    visible: false,
    playerNearby: false,
    distanceToPlayer: null,
    needUrgency: 0.1,
    lastSimulatedTick: 0,
    ...overrides,
  };
}

const policy: SimulationBudgetPolicy = {
  ...SIMULATION_BUDGET_V1,
  maxDetailed: 2,
  maxBatch: 2,
  staleTicksForPromotion: 10,
  urgencyPromotion: 0.8,
  batchCadenceCycles: 2,
  aggregateCadenceCycles: 4,
  maxCriticalPromotions: 1,
};

describe('simulation-budget — planificador determinista', () => {
  it('mantiene todo detallado cuando la población cabe', () => {
    const plan = planSimulation({
      tick: 1,
      candidates: [candidate('b'), candidate('a')],
      policy,
    });
    expect(plan.degraded).toBe(false);
    expect(plan.detailed.map((item) => item.npcId)).toEqual(['a', 'b']);
    expect(plan.batch).toHaveLength(0);
    expect(plan.aggregate).toHaveLength(0);
    expect(plan.reason).toContain('todos');
  });

  it('prioriza jugador cercano, visibilidad y urgencia', () => {
    const plan = planSimulation({
      tick: 1,
      policy,
      candidates: [
        candidate('lejos', { needUrgency: 0.5 }),
        candidate('visible', { visible: true }),
        candidate('jugador', { playerNearby: true, distanceToPlayer: 100 }),
        candidate('base'),
        candidate('extra'),
      ],
    });
    expect(plan.detailed.map((item) => item.npcId)).toEqual(['jugador', 'visible']);
    expect(plan.detailed[0]?.reasons).toContain('jugador cerca');
    expect(plan.batch.map((item) => item.npcId)).toEqual(['lejos', 'base']);
    expect(plan.aggregate.map((item) => item.npcId)).toEqual(['extra']);
  });

  it('permite una promoción crítica acotada por encima del cupo', () => {
    const plan = planSimulation({
      tick: 1,
      policy: { ...policy, maxCriticalPromotions: 2 },
      candidates: [
        candidate('a', { playerNearby: true }),
        candidate('b', { visible: true, relationshipSignal: 1 }),
        candidate('c', { visible: true, relationshipSignal: 1 }),
        candidate('d', { needUrgency: 0.8 }),
      ],
    });
    expect(plan.detailed).toHaveLength(3);
    expect(plan.detailed.map((item) => item.npcId)).toEqual(['a', 'b', 'd']);
    expect(plan.batch.map((item) => item.npcId)).toEqual(['c']);
  });

  it('respeta la cadencia de lotes y agregados', () => {
    const plan = planSimulation({
      tick: 5,
      policy,
      candidates: [
        candidate('d1', { visible: true, lastSimulatedTick: 5 }),
        candidate('d2', { visible: true, lastSimulatedTick: 5 }),
        candidate('b1', { lastSimulatedTick: 5, relationshipSignal: 1 }),
        candidate('b2', { lastSimulatedTick: 2, relationshipSignal: 1 }),
        candidate('a1', { lastSimulatedTick: 1 }),
      ],
    });
    expect(plan.batch.find((item) => item.npcId === 'b1')?.due).toBe(false);
    expect(plan.batch.find((item) => item.npcId === 'b2')?.due).toBe(true);
    expect(plan.aggregate[0]?.due).toBe(true);
    expect(plan.aggregate[0]?.cadenceCycles).toBe(4);
  });

  it('es reproducible y no muta la entrada', () => {
    const candidates = Array.from({ length: 20 }, (_, index) =>
      candidate(`npc-${String(index).padStart(2, '0')}`, {
        needUrgency: index % 5 === 0 ? 0.9 : 0.2,
      }),
    );
    const before = JSON.stringify(candidates);
    const first = planSimulation({ tick: 10, candidates, policy });
    const second = planSimulation({ tick: 10, candidates, policy });
    expect(first).toEqual(second);
    expect(JSON.stringify(candidates)).toBe(before);
    expect(first.detailed.length + first.batch.length + first.aggregate.length).toBe(20);
  });

  it('rechaza duplicados y políticas inválidas', () => {
    expect(() =>
      planSimulation({
        tick: 1,
        candidates: [candidate('a'), candidate('a')],
        policy,
      }),
    ).toThrow('duplicado');
    expect(() =>
      planSimulation({ tick: -1, candidates: [], policy }),
    ).toThrow('tick');
    expect(() =>
      planSimulation({ tick: 1, candidates: [], policy: { ...policy, maxDetailed: 0 } }),
    ).toThrow('maxDetailed');
  });

  it('el cupo agregado no crece con la población', () => {
    const candidates = Array.from({ length: 500 }, (_, index) =>
      candidate(`npc-${String(index).padStart(3, '0')}`),
    );
    const plan = planSimulation({ tick: 100, candidates, policy });
    expect(plan.detailed).toHaveLength(2);
    expect(plan.batch).toHaveLength(2);
    expect(plan.aggregate).toHaveLength(496);
    expect(plan.degraded).toBe(true);
  });
});
