import { describe, expect, it } from 'vitest';
import {
  ECONOMY_RULE_SET_V0,
  EconomyRulePolicyError,
  assertRuleSetAllowed,
  resolveEconomyRuleSet,
  ruleSetChecksum,
  type EconomyRuleSet,
} from '../src/index.js';

const approved: EconomyRuleSet = { ...ECONOMY_RULE_SET_V0, status: 'APPROVED' };

describe('economy — política de activación de reglas', () => {
  it('acepta reglas APPROVED en cualquier entorno', () => {
    for (const nodeEnv of ['development', 'test', 'staging', 'production'] as const) {
      expect(() => assertRuleSetAllowed(approved, { nodeEnv })).not.toThrow();
    }
  });

  it('acepta TEST_ONLY en desarrollo y pruebas', () => {
    expect(() =>
      assertRuleSetAllowed(ECONOMY_RULE_SET_V0, { nodeEnv: 'development' }),
    ).not.toThrow();
    expect(() => assertRuleSetAllowed(ECONOMY_RULE_SET_V0, { nodeEnv: 'test' })).not.toThrow();
  });

  it('staging exige autorización explícita', () => {
    expect(() => assertRuleSetAllowed(ECONOMY_RULE_SET_V0, { nodeEnv: 'staging' })).toThrow(
      EconomyRulePolicyError,
    );
    expect(() =>
      assertRuleSetAllowed(ECONOMY_RULE_SET_V0, { nodeEnv: 'staging', allowTestOnly: true }),
    ).not.toThrow();
  });

  it('producción nunca acepta TEST_ONLY, ni con la bandera', () => {
    expect(() =>
      assertRuleSetAllowed(ECONOMY_RULE_SET_V0, { nodeEnv: 'production', allowTestOnly: true }),
    ).toThrow(EconomyRulePolicyError);
  });

  it('el checksum es estable e independiente del orden de claves', () => {
    const reordered = Object.fromEntries(
      Object.entries(ECONOMY_RULE_SET_V0).reverse(),
    ) as unknown as EconomyRuleSet;
    expect(ruleSetChecksum(reordered)).toBe(ruleSetChecksum(ECONOMY_RULE_SET_V0));
    expect(ruleSetChecksum(ECONOMY_RULE_SET_V0)).not.toBe(ruleSetChecksum(approved));
  });

  it('resolve devuelve la misma regla solo si pasa la política', () => {
    expect(resolveEconomyRuleSet(ECONOMY_RULE_SET_V0, { nodeEnv: 'test' })).toBe(
      ECONOMY_RULE_SET_V0,
    );
    expect(() => resolveEconomyRuleSet(ECONOMY_RULE_SET_V0, { nodeEnv: 'production' })).toThrow(
      EconomyRulePolicyError,
    );
  });
});
