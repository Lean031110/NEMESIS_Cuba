import type { PolicyOption } from './types.js';

/**
 * Cartera pública escrita del primer barrio. Los costes son menores en CUP y
 * la cobertura es una estimación declarada, no una promesa del motor.
 */
export const STATE_POLICY_CATALOG_V1: readonly PolicyOption[] = Object.freeze([
  {
    optionId: 'reparar-consultorio',
    costMinor: 180_000,
    coveragePeople: 240,
    serviceGain: 0.82,
    legality: 0.95,
    corruptionRisk: 0.08,
  },
  {
    optionId: 'reponer-farmacia',
    costMinor: 120_000,
    coveragePeople: 320,
    serviceGain: 0.74,
    legality: 0.92,
    corruptionRisk: 0.12,
  },
  {
    optionId: 'arreglar-aula',
    costMinor: 95_000,
    coveragePeople: 180,
    serviceGain: 0.68,
    legality: 0.97,
    corruptionRisk: 0.05,
  },
  {
    optionId: 'alumbrado-parque',
    costMinor: 65_000,
    coveragePeople: 400,
    serviceGain: 0.52,
    legality: 0.9,
    corruptionRisk: 0.18,
  },
  {
    optionId: 'transporte-barrio',
    costMinor: 210_000,
    coveragePeople: 520,
    serviceGain: 0.79,
    legality: 0.86,
    corruptionRisk: 0.22,
  },
  {
    optionId: 'fondo-emergencia',
    costMinor: 50_000,
    coveragePeople: 90,
    serviceGain: 0.45,
    legality: 0.99,
    corruptionRisk: 0.03,
  },
]);
