import { describe, expect, it } from 'vitest';
import {
  NPC_PRIORITY_POLICY_V1,
  evaluatePriorities,
  shouldReconsider,
  type PriorityInput,
} from '../src/index.js';

const NOW = Date.UTC(2026, 11, 25, 12, 0, 0);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function input(overrides: Partial<PriorityInput> = {}): PriorityInput {
  return {
    npcId: 'npc-marta-bodega',
    nowMs: NOW,
    placeId: 'bodega-la-esquina',
    moneyMinor: 10_000,
    needs: [
      { key: 'energy', value: 80, weight: 1 },
      { key: 'hunger', value: 80, weight: 1 },
      { key: 'social', value: 70, weight: 1 },
      { key: 'safety', value: 90, weight: 1 },
      { key: 'purpose', value: 65, weight: 1 },
    ],
    mood: 60,
    routineActivity: null,
    obligations: [],
    opportunities: [],
    relationships: [],
    currentGoalId: null,
    committedUntilMs: 0,
    lastDecisionAtMs: NOW - HOUR,
    ...overrides,
  };
}

describe('prioridades autónomas', () => {
  it('elige una obligación activa sin oportunidades', () => {
    const decision = evaluatePriorities(
      input({
        obligations: [
          {
            obligationId: 'turno-bodega',
            kind: 'shift',
            goalKind: 'work',
            targetId: 'bodega-la-esquina',
            placeId: 'bodega-la-esquina',
            startsAtMs: NOW - MINUTE,
            endsAtMs: NOW + 3 * HOUR,
            importance: 0.9,
          },
        ],
      }),
    );
    expect(decision.chosen?.goalId).toBe('obligation:turno-bodega');
    expect(decision.reason).toContain('prioridad');
    expect(decision.committedUntilMs).toBeGreaterThan(NOW);
  });

  it('una crisis de energía interrumpe el compromiso', () => {
    const decision = evaluatePriorities(
      input({
        needs: [
          { key: 'energy', value: 5, weight: 1 },
          { key: 'hunger', value: 80, weight: 1 },
          { key: 'social', value: 70, weight: 1 },
          { key: 'safety', value: 90, weight: 1 },
          { key: 'purpose', value: 65, weight: 1 },
        ],
        obligations: [
          {
            obligationId: 'turno',
            kind: 'shift',
            goalKind: 'work',
            targetId: 'bodega-la-esquina',
            placeId: 'bodega-la-esquina',
            startsAtMs: NOW - HOUR,
            endsAtMs: NOW + 4 * HOUR,
            importance: 0.5,
          },
        ],
        currentGoalId: 'obligation:turno',
        committedUntilMs: NOW + 10 * MINUTE,
      }),
    );
    expect(decision.chosen?.goalId).toBe('need:rest');
    expect(decision.reason).toContain('crisis');
  });

  it('mantiene la meta comprometida cuando la alternativa no es crisis', () => {
    const decision = evaluatePriorities(
      input({
        currentGoalId: 'opportunity:conversar',
        committedUntilMs: NOW + 10 * MINUTE,
        opportunities: [
          {
            opportunityId: 'conversar',
            goalKind: 'social',
            targetId: 'nena',
            placeId: 'parque-central',
            payoff: 0.5,
            effortMinutes: 10,
          },
          {
            opportunityId: 'trabajar',
            goalKind: 'work',
            targetId: 'bodega',
            placeId: 'bodega-la-esquina',
            payoff: 0.55,
            effortMinutes: 0,
          },
        ],
      }),
    );
    expect(decision.chosen?.goalId).toBe('opportunity:conversar');
    expect(decision.reason).toContain('compromiso');
  });

  it('descarta oportunidades sin dinero o sin energía', () => {
    const decision = evaluatePriorities(
      input({
        moneyMinor: 100,
        needs: [
          { key: 'energy', value: 10, weight: 1 },
          { key: 'hunger', value: 90, weight: 1 },
          { key: 'social', value: 90, weight: 1 },
          { key: 'safety', value: 90, weight: 1 },
          { key: 'purpose', value: 90, weight: 1 },
        ],
        opportunities: [
          {
            opportunityId: 'comprar',
            goalKind: 'economy',
            targetId: 'bodega',
            placeId: 'bodega-la-esquina',
            payoff: 0.9,
            effortMinutes: 5,
            moneyCostMinor: 50_000,
          },
          {
            opportunityId: 'correr',
            goalKind: 'travel',
            targetId: 'parque',
            placeId: 'parque-central',
            payoff: 0.9,
            effortMinutes: 5,
            minEnergy: 50,
          },
        ],
      }),
    );
    const ids = decision.ranked.map((goal) => goal.goalId);
    expect(ids).not.toContain('opportunity:comprar');
    expect(ids).not.toContain('opportunity:correr');
  });

  it('prefiere la oportunidad que expira antes', () => {
    const decision = evaluatePriorities(
      input({
        opportunities: [
          {
            opportunityId: 'larga',
            goalKind: 'social',
            targetId: 'a',
            placeId: 'parque-central',
            payoff: 0.6,
            effortMinutes: 10,
            availableUntilMs: NOW + 4 * HOUR,
          },
          {
            opportunityId: 'corta',
            goalKind: 'social',
            targetId: 'b',
            placeId: 'parque-central',
            payoff: 0.6,
            effortMinutes: 10,
            availableUntilMs: NOW + 2 * MINUTE,
          },
        ],
      }),
    );
    expect(decision.ranked[0]?.goalId).toBe('opportunity:corta');
  });

  it('valora más una oportunidad con vínculo de confianza', () => {
    const decision = evaluatePriorities(
      input({
        opportunities: [
          {
            opportunityId: 'amiga',
            goalKind: 'social',
            targetId: 'nena',
            actorId: 'npc-nena-parque',
            placeId: 'parque-central',
            payoff: 0.6,
            effortMinutes: 5,
          },
          {
            opportunityId: 'desconocido',
            goalKind: 'social',
            targetId: 'otro',
            actorId: 'npc-desconocido',
            placeId: 'parque-central',
            payoff: 0.6,
            effortMinutes: 5,
          },
        ],
        relationships: [{ actorId: 'npc-nena-parque', familiarity: 70, trust: 60, conflict: 0 }],
      }),
    );
    const amiga = decision.ranked.find((goal) => goal.goalId === 'opportunity:amiga');
    const otro = decision.ranked.find((goal) => goal.goalId === 'opportunity:desconocido');
    expect(amiga).toBeDefined();
    expect(otro).toBeDefined();
    expect((amiga?.score ?? 0) > (otro?.score ?? 0)).toBe(true);
  });

  it('desempata de forma estable por identificador', () => {
    const opportunities = [
      {
        opportunityId: 'b',
        goalKind: 'social' as const,
        targetId: 'b',
        placeId: 'parque-central',
        payoff: 0.5,
        effortMinutes: 5,
      },
      {
        opportunityId: 'a',
        goalKind: 'social' as const,
        targetId: 'a',
        placeId: 'parque-central',
        payoff: 0.5,
        effortMinutes: 5,
      },
    ];
    const first = evaluatePriorities(input({ opportunities }));
    const second = evaluatePriorities(input({ opportunities: [...opportunities].reverse() }));
    expect(first.ranked.map((goal) => goal.goalId)).toEqual(
      second.ranked.map((goal) => goal.goalId),
    );
    expect(first.ranked[0]?.goalId).toBe('opportunity:a');
  });

  it('no elige nada si no hay metas por encima del umbral', () => {
    const decision = evaluatePriorities(
      input({
        needs: [
          { key: 'energy', value: 100, weight: 1 },
          { key: 'hunger', value: 100, weight: 1 },
          { key: 'social', value: 100, weight: 1 },
          { key: 'safety', value: 100, weight: 1 },
          { key: 'purpose', value: 100, weight: 1 },
        ],
      }),
    );
    expect(decision.chosen).toBeNull();
    expect(decision.reason).toBe('sin meta por encima del umbral');
  });

  it('limita la lista de metas y las explica', () => {
    const opportunities = Array.from({ length: 40 }, (_, index) => ({
      opportunityId: `op-${index.toString().padStart(2, '0')}`,
      goalKind: 'social' as const,
      targetId: `actor-${index}`,
      placeId: 'parque-central',
      payoff: 0.4 + (index % 5) / 10,
      effortMinutes: index,
    }));
    const decision = evaluatePriorities(input({ opportunities }));
    expect(decision.ranked.length).toBeLessThanOrEqual(NPC_PRIORITY_POLICY_V1.maxRanked);
    for (const goal of decision.ranked) {
      expect(goal.reasons.length).toBeGreaterThan(0);
      expect(Number.isFinite(goal.score)).toBe(true);
    }
  });

  it('reconsidera al vencer el compromiso o en crisis', () => {
    const base = evaluatePriorities(
      input({
        opportunities: [
          {
            opportunityId: 'trabajo',
            goalKind: 'work',
            targetId: 'bodega',
            placeId: 'bodega-la-esquina',
            payoff: 0.6,
            effortMinutes: 10,
          },
        ],
      }),
    );
    const context = input({ currentGoalId: base.chosen?.goalId ?? null });
    expect(shouldReconsider(base, context)).toBe(false);
    expect(shouldReconsider(base, { ...context, nowMs: base.committedUntilMs + 1 })).toBe(true);
    expect(
      shouldReconsider(base, {
        ...context,
        needs: [
          { key: 'energy', value: 3, weight: 1 },
          { key: 'hunger', value: 50, weight: 1 },
          { key: 'social', value: 70, weight: 1 },
          { key: 'safety', value: 90, weight: 1 },
          { key: 'purpose', value: 65, weight: 1 },
        ],
      }),
    ).toBe(true);
  });

  it('rechaza entradas y políticas inválidas', () => {
    expect(() => evaluatePriorities(input({ moneyMinor: -1 }))).toThrow();
    expect(() => evaluatePriorities(input({ nowMs: Number.NaN }))).toThrow();
    expect(() =>
      evaluatePriorities(input(), { ...NPC_PRIORITY_POLICY_V1, maxRanked: 0 }),
    ).toThrow();
  });
});
