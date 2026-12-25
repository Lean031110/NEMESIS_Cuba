/**
 * Cartera de políticas públicas bajo presupuesto.
 *
 * La selección es un problema de mochila resuelto con una heurística voraz
 * determinista: valor por unidad de coste, con desempate estable. Una política
 * por debajo del umbral de legalidad nunca se financia, aunque sea barata.
 */
import type { PolicyOption, PolicyPlan } from './types.js';

export interface PolicyRules {
  readonly version: string;
  readonly minLegality: number;
  readonly maxCorruptionRisk: number;
  readonly value: {
    readonly coverage: number;
    readonly serviceGain: number;
    readonly corruptionPenalty: number;
    readonly legalityPenalty: number;
  };
}

export const POLICY_RULES_V1: PolicyRules = Object.freeze({
  version: 'state-policy-v1',
  minLegality: 0.6,
  maxCorruptionRisk: 0.4,
  value: Object.freeze({
    coverage: 0.45,
    serviceGain: 0.45,
    corruptionPenalty: 0.25,
    legalityPenalty: 0.15,
  }),
});

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function unit(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${label} debe estar entre 0 y 1`);
  }
  return value;
}

function assertOption(option: PolicyOption): void {
  if (!Number.isSafeInteger(option.costMinor) || option.costMinor < 0) {
    throw new Error(`${option.optionId}.costMinor inválido`);
  }
  if (!Number.isInteger(option.coveragePeople) || option.coveragePeople < 0) {
    throw new Error(`${option.optionId}.coveragePeople inválido`);
  }
  unit(option.serviceGain, `${option.optionId}.serviceGain`);
  unit(option.legality, `${option.optionId}.legality`);
  unit(option.corruptionRisk, `${option.optionId}.corruptionRisk`);
}

export function optionValue(option: PolicyOption, rules: PolicyRules = POLICY_RULES_V1): number {
  const coverage =
    option.coveragePeople === 0 ? 0 : Math.min(1, Math.log10(option.coveragePeople + 1) / 4);
  return round(
    (coverage * rules.value.coverage +
      option.serviceGain * rules.value.serviceGain -
      option.corruptionRisk * rules.value.corruptionPenalty) *
      (1 - (1 - option.legality) * rules.value.legalityPenalty),
  );
}

export function planPolicy(
  options: readonly PolicyOption[],
  budgetMinor: number,
  rules: PolicyRules = POLICY_RULES_V1,
): PolicyPlan {
  if (!Number.isSafeInteger(budgetMinor) || budgetMinor < 0) {
    throw new Error('budgetMinor inválido');
  }
  const seen = new Set<string>();
  for (const option of options) {
    assertOption(option);
    if (seen.has(option.optionId)) throw new Error(`opción repetida: ${option.optionId}`);
    seen.add(option.optionId);
  }
  const notFunded: PolicyPlan['notFunded'][number][] = [];
  const candidates: { option: PolicyOption; value: number; ratio: number }[] = [];
  for (const option of options) {
    if (option.legality < rules.minLegality) {
      notFunded.push({ optionId: option.optionId, reason: 'ilegal' });
      continue;
    }
    if (option.corruptionRisk > rules.maxCorruptionRisk) {
      notFunded.push({ optionId: option.optionId, reason: 'ilegal' });
      continue;
    }
    const value = optionValue(option, rules);
    if (value <= 0 || option.coveragePeople <= 0) {
      notFunded.push({ optionId: option.optionId, reason: 'sin_beneficio' });
      continue;
    }
    candidates.push({
      option,
      value,
      ratio: option.costMinor === 0 ? Number.MAX_SAFE_INTEGER : value / option.costMinor,
    });
  }
  candidates.sort(
    (left, right) =>
      right.ratio - left.ratio ||
      right.value - left.value ||
      left.option.optionId.localeCompare(right.option.optionId),
  );
  let remaining = budgetMinor;
  let spent = 0;
  let coverage = 0;
  const funded: PolicyPlan['funded'][number][] = [];
  for (const candidate of candidates) {
    if (candidate.option.costMinor > remaining) {
      notFunded.push({ optionId: candidate.option.optionId, reason: 'sin_presupuesto' });
      continue;
    }
    remaining -= candidate.option.costMinor;
    spent += candidate.option.costMinor;
    coverage += candidate.option.coveragePeople;
    funded.push({
      optionId: candidate.option.optionId,
      costMinor: candidate.option.costMinor,
      value: candidate.value,
      reason: 'financiada',
    });
  }
  return {
    budgetMinor,
    spentMinor: spent,
    funded,
    notFunded: notFunded.sort((left, right) => left.optionId.localeCompare(right.optionId)),
    coveragePeople: coverage,
    policyVersion: rules.version,
  };
}
