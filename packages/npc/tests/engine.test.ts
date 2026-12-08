import { describe, expect, it } from 'vitest';
import {
  NPC_POLICY_V1,
  NpcRuleError,
  applyAction,
  assertActionAllowed,
  decide,
  effectiveSalience,
  remember,
  type NpcAction,
  type NpcMemory,
  type NpcPerception,
  type NpcState,
} from '../src/index.js';

const state: NpcState = {
  npcId: 'npc-1',
  locationId: 'habana-centro',
  needs: [
    { key: 'energy', value: 20, weight: 1 },
    { key: 'hunger', value: 30, weight: 1 },
    { key: 'social', value: 80, weight: 0.5 },
  ],
  mood: 50,
  goals: [{ id: 'descansar', need: 'energy', weight: 1 }],
  memory: [],
  cooldownUntilMs: {},
};

const actions: NpcAction[] = [
  { id: 'rest', kind: 'rest', durationMinutes: 60, effects: { energy: 30 } },
  {
    id: 'eat',
    kind: 'eat',
    durationMinutes: 15,
    effects: { hunger: 40 },
    requires: { moneyMinor: 100 },
  },
  { id: 'chat', kind: 'socialize', durationMinutes: 20, effects: { social: 10 } },
  { id: 'admin.grant', kind: 'work', durationMinutes: 1, effects: { energy: 100 } },
];

const perception: NpcPerception = {
  nowMs: 1_000,
  locationId: 'habana-centro',
  availableActions: actions.filter((action) => action.id !== 'admin.grant'),
  nearbyNpcIds: ['npc-2'],
  moneyMinor: 500,
};

describe('motor NPC determinista', () => {
  it('elige la acción de mayor utilidad y es reproducible', () => {
    const first = decide(state, perception);
    const second = decide(state, perception);
    expect(first).toEqual(second);
    expect(first.actionId).toBe('eat');
    expect(first.policyVersion).toBe(NPC_POLICY_V1.version);
  });

  it('desempata por id, no por orden de entrada', () => {
    const tied: NpcAction[] = [
      { id: 'b', kind: 'rest', durationMinutes: 10, effects: { energy: 10 } },
      { id: 'a', kind: 'rest', durationMinutes: 10, effects: { energy: 10 } },
    ];
    const result = decide(state, { ...perception, availableActions: tied });
    expect(result.actionId).toBe('a');
  });

  it('descarta acciones sin dinero, en cooldown o fuera de lugar', () => {
    const poor = decide(state, { ...perception, moneyMinor: 0 });
    expect(poor.considered.some((item) => item.actionId === 'eat')).toBe(false);
    const cooling = decide(state, {
      ...perception,
      availableActions: [
        { id: 'rest', kind: 'rest', durationMinutes: 10, effects: { energy: 10 } },
      ],
    });
    const cooledState = { ...state, cooldownUntilMs: { rest: 5_000 } };
    const onlyRest = {
      ...perception,
      availableActions: [
        { id: 'rest', kind: 'rest' as const, durationMinutes: 10, effects: { energy: 10 } },
      ],
    };
    expect(decide(cooledState, onlyRest).considered).toHaveLength(0);
    const elsewhere = decide(state, {
      ...perception,
      availableActions: [{ id: 'far', kind: 'move', locationId: 'santiago', durationMinutes: 1 }],
    });
    expect(elsewhere.actionId).toBeNull();
    expect(cooling.actionId).toBe('rest');
  });

  it('rechaza acciones privilegiadas', () => {
    expect(() => assertActionAllowed(actions[3]!)).toThrow(NpcRuleError);
    expect(() => decide(state, { ...perception, availableActions: [actions[3]!] })).toThrow(
      NpcRuleError,
    );
  });

  it('la memoria decae y está acotada', () => {
    const memory: NpcMemory = {
      id: 'm1',
      kind: 'person',
      subjectId: 'npc-2',
      salience: 1,
      createdAtMs: 0,
      lastSeenMs: 0,
    };
    expect(effectiveSalience(memory, 0, NPC_POLICY_V1)).toBe(1);
    expect(effectiveSalience(memory, NPC_POLICY_V1.memoryHalfLifeMs, NPC_POLICY_V1)).toBe(0.5);
    let entries: readonly NpcMemory[] = [];
    for (let i = 0; i < 100; i += 1) {
      entries = remember(
        entries,
        { ...memory, id: `m${i}`, lastSeenMs: i },
        { ...NPC_POLICY_V1, maxMemoryEntries: 3 },
      );
    }
    expect(entries).toHaveLength(3);
    expect(entries.map((item) => item.id)).toEqual(['m99', 'm98', 'm97']);
  });

  it('aplica efectos con límites y cooldown', () => {
    const next = applyAction(state, actions[0]!, 10_000);
    expect(next.needs.find((need) => need.key === 'energy')?.value).toBe(50);
    expect(next.cooldownUntilMs['rest']).toBe(10_000 + 60 * 60_000);
    const capped = applyAction(
      { ...state, needs: [{ key: 'energy', value: 95, weight: 1 }] },
      { id: 'boost', kind: 'rest', durationMinutes: 1, effects: { energy: 50 } },
      0,
    );
    expect(capped.needs[0]?.value).toBe(100);
  });

  it('rechaza percepciones y políticas inválidas', () => {
    expect(() => decide(state, { ...perception, nowMs: -1 })).toThrow(NpcRuleError);
    expect(() => decide(state, { ...perception, nowMs: Number.NaN })).toThrow(NpcRuleError);
    expect(() => decide(state, perception, { ...NPC_POLICY_V1, maxMemoryEntries: 0 })).toThrow(
      NpcRuleError,
    );
    expect(() => decide(state, perception, { ...NPC_POLICY_V1, memoryHalfLifeMs: 0 })).toThrow(
      NpcRuleError,
    );
  });
});
