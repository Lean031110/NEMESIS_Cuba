import { describe, expect, it } from 'vitest';
import {
  PolicyError,
  evaluateCondition,
  evaluatePolicies,
  evaluatePolicy,
  validatePolicy,
  type PolicyDefinition,
} from '../src/index.js';

const context = { player: { level: 3, banned: false }, amount: 1200, kind: 'transfer' };

describe('@nemesis/policy', () => {
  it('evalúa comparaciones y rutas anidadas', () => {
    expect(evaluateCondition({ field: 'player.level', op: 'gte', value: 3 }, context)).toBe(true);
    expect(evaluateCondition({ field: 'player.banned', op: 'eq', value: true }, context)).toBe(
      false,
    );
    expect(evaluateCondition({ field: 'amount', op: 'lt', value: 1000 }, context)).toBe(false);
  });

  it('compone all, any y not', () => {
    const condition = {
      all: [
        { field: 'kind', op: 'in', value: ['transfer', 'purchase'] },
        { not: { field: 'player.banned', op: 'eq', value: true } },
        {
          any: [
            { field: 'amount', op: 'gt', value: 500 },
            { field: 'player.level', op: 'gt', value: 9 },
          ],
        },
      ],
    };
    expect(evaluateCondition(condition, context)).toBe(true);
  });

  it('trata campos ausentes como null', () => {
    expect(evaluateCondition({ field: 'missing.path', op: 'eq', value: null }, context)).toBe(true);
    expect(evaluateCondition({ field: 'missing.path', op: 'gt', value: 1 }, context)).toBe(false);
  });

  it('aplica set y allow', () => {
    const definition: PolicyDefinition = {
      conditions: { field: 'amount', op: 'lte', value: 5000 },
      actions: [
        { type: 'set', field: 'limit', value: 5000 },
        { type: 'allow', reason: 'dentro del límite' },
      ],
    };
    expect(evaluatePolicy(definition, context)).toEqual({
      matched: true,
      decision: 'allow',
      assignments: { limit: 5000 },
      reason: 'dentro del límite',
    });
  });

  it('deniega con motivo', () => {
    const definition: PolicyDefinition = {
      conditions: { field: 'amount', op: 'gt', value: 1000 },
      actions: [{ type: 'deny', reason: 'excede el límite' }],
    };
    const result = evaluatePolicy(definition, context);
    expect(result.decision).toBe('deny');
    expect(result.reason).toBe('excede el límite');
  });

  it('no coincide devuelve abstain sin asignaciones', () => {
    const definition: PolicyDefinition = {
      conditions: { field: 'amount', op: 'gt', value: 999999 },
      actions: [{ type: 'allow' }],
    };
    expect(evaluatePolicy(definition, context)).toEqual({
      matched: false,
      decision: 'abstain',
      assignments: {},
      reason: null,
    });
  });

  it('rechaza condiciones y acciones inválidas', () => {
    expect(() => validatePolicy({ conditions: { all: [] }, actions: [{ type: 'allow' }] })).toThrow(
      PolicyError,
    );
    expect(() =>
      validatePolicy({
        conditions: { field: 'x', op: 'nope' as never, value: 1 },
        actions: [{ type: 'allow' }],
      }),
    ).toThrow(PolicyError);
    expect(() =>
      validatePolicy({
        conditions: { field: 'x', op: 'eq', value: 1 },
        actions: [{ type: 'allow' }, { type: 'deny' }],
      }),
    ).toThrow(PolicyError);
  });

  it('rechaza profundidad excesiva', () => {
    let condition: unknown = { field: 'x', op: 'eq', value: 1 };
    for (let i = 0; i < 10; i += 1) condition = { not: condition };
    expect(() =>
      validatePolicy({ conditions: condition as never, actions: [{ type: 'allow' }] }),
    ).toThrow(/profunda/);
  });

  it('la primera política de mayor prioridad decide', () => {
    const policies = [
      {
        policyId: 'low',
        version: 1,
        priority: 10,
        definition: {
          conditions: { field: 'amount', op: 'gt', value: 0 },
          actions: [{ type: 'allow' as const }],
        },
      },
      {
        policyId: 'high',
        version: 2,
        priority: 20,
        definition: {
          conditions: { field: 'amount', op: 'gt', value: 1000 },
          actions: [{ type: 'deny' as const, reason: 'límite' }],
        },
      },
    ];
    const trace = evaluatePolicies(policies, context);
    expect(trace[0]?.policyId).toBe('high');
    expect(trace[0]?.decision).toBe('deny');
    expect(trace[1]?.decision).toBe('abstain');
  });

  it('empata por identificador de forma estable', () => {
    const policies = [
      {
        policyId: 'b',
        version: 1,
        priority: 5,
        definition: {
          conditions: { field: 'amount', op: 'gt', value: 0 },
          actions: [{ type: 'allow' as const }],
        },
      },
      {
        policyId: 'a',
        version: 1,
        priority: 5,
        definition: {
          conditions: { field: 'amount', op: 'gt', value: 0 },
          actions: [{ type: 'deny' as const }],
        },
      },
    ];
    expect(evaluatePolicies(policies, context)[0]?.policyId).toBe('a');
  });
});
