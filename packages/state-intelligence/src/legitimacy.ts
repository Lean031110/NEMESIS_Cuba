/**
 * Legitimidad institucional derivada de señales medidas.
 *
 * No hay propaganda ni valores inventados: si una señal empeora, la
 * legitimidad baja y el informe explica qué componente pesó más.
 */
import type {
  LegitimacyBand,
  LegitimacyReport,
  LegitimacySignals,
  LegitimacyWeights,
} from './types.js';

export const LEGITIMACY_WEIGHTS_V1: LegitimacyWeights = Object.freeze({
  transparency: 0.22,
  serviceDelivery: 0.25,
  ruleOfLaw: 0.22,
  participation: 0.11,
  corruption: 0.12,
  coercion: 0.08,
});

const SIGNAL_KEYS: readonly (keyof LegitimacySignals)[] = [
  'transparency',
  'serviceDelivery',
  'ruleOfLaw',
  'participation',
  'corruption',
  'coercion',
];

const NEGATIVE: ReadonlySet<keyof LegitimacySignals> = new Set(['corruption', 'coercion']);

function clamp01(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${label} debe estar entre 0 y 1`);
  }
  return value;
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

export function legitimacyBand(score: number): LegitimacyBand {
  if (score >= 75) return 'solida';
  if (score >= 55) return 'estable';
  if (score >= 35) return 'fragil';
  return 'en_riesgo';
}

export function computeLegitimacy(
  signals: LegitimacySignals,
  weights: LegitimacyWeights = LEGITIMACY_WEIGHTS_V1,
): LegitimacyReport {
  let total = 0;
  let weightSum = 0;
  const components: Record<keyof LegitimacySignals, number> = {
    transparency: 0,
    serviceDelivery: 0,
    ruleOfLaw: 0,
    participation: 0,
    corruption: 0,
    coercion: 0,
  };
  const weighted: { key: keyof LegitimacySignals; contribution: number }[] = [];
  for (const key of SIGNAL_KEYS) {
    const value = clamp01(signals[key], key);
    const weight = weights[key];
    if (!Number.isFinite(weight) || weight < 0) throw new Error(`peso ${key} inválido`);
    const normalized = NEGATIVE.has(key) ? 1 - value : value;
    components[key] = round(value);
    total += normalized * weight;
    weightSum += weight;
    weighted.push({ key, contribution: normalized * weight });
  }
  if (weightSum <= 0) throw new Error('los pesos deben sumar más de cero');
  const score = round((total / weightSum) * 100);
  const sorted = [...weighted].sort(
    (left, right) => left.contribution - right.contribution || left.key.localeCompare(right.key),
  );
  const weakest = sorted[0];
  const strongest = sorted[sorted.length - 1];
  const reasons: string[] = [];
  if (weakest !== undefined) reasons.push(`lastra: ${weakest.key}`);
  if (strongest !== undefined) reasons.push(`sostiene: ${strongest.key}`);
  if (signals.corruption > 0.5) reasons.push('corrupción alta');
  if (signals.serviceDelivery < 0.4) reasons.push('servicios por debajo de lo esperado');
  return { score, band: legitimacyBand(score), components, reasons };
}
