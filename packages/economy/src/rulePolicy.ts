/**
 * Política de activación de reglas económicas (P0-03).
 *
 * Una regla `TEST_ONLY` solo puede ejecutarse en desarrollo y pruebas. Staging
 * exige una autorización explícita y aislada. Producción solo acepta reglas
 * `APPROVED`; ninguna bandera puede saltarse esa condición.
 *
 * El checksum canónico permite comprobar que API y worker ejecutan exactamente
 * la misma versión de regla, aunque el objeto se haya construido por separado.
 */
import type { EconomyRuleSet } from './ruleSet.js';

export type EconomyNodeEnv = 'development' | 'test' | 'staging' | 'production';

export class EconomyRulePolicyError extends Error {
  override readonly name = 'EconomyRulePolicyError';
  readonly code = 'economy_rule_not_allowed';

  constructor(message: string) {
    super(message);
  }
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, entry]) => [key, canonicalize(entry)]),
    );
  }
  return value;
}

/** JSON estable de la regla completa; sirve como checksum verificable. */
export function ruleSetChecksum(ruleSet: EconomyRuleSet): string {
  return JSON.stringify(canonicalize(ruleSet));
}

export interface RulePolicyOptions {
  readonly nodeEnv: EconomyNodeEnv;
  /** Solo staging: permite TEST_ONLY de forma explícita y aislada. */
  readonly allowTestOnly?: boolean;
}

/** Lanza si la regla no puede ejecutarse en el entorno indicado. */
export function assertRuleSetAllowed(
  ruleSet: {
    readonly ruleSet: string;
    readonly version: number;
    readonly status: EconomyRuleSet['status'];
  },
  options: RulePolicyOptions,
): void {
  if (ruleSet.status === 'APPROVED') {
    return;
  }
  if (options.nodeEnv === 'development' || options.nodeEnv === 'test') {
    return;
  }
  if (options.nodeEnv === 'staging' && options.allowTestOnly === true) {
    return;
  }
  throw new EconomyRulePolicyError(
    `la regla ${ruleSet.ruleSet}@${ruleSet.version} es TEST_ONLY y no puede ejecutarse en ${options.nodeEnv}`,
  );
}

export function resolveEconomyRuleSet(
  ruleSet: EconomyRuleSet,
  options: RulePolicyOptions,
): EconomyRuleSet {
  assertRuleSetAllowed(ruleSet, options);
  return ruleSet;
}
