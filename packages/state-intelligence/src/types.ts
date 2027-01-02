export type ServiceDecision = 'approved' | 'pending' | 'rejected';

export interface ServiceWeights {
  readonly urgency: number;
  readonly vulnerability: number;
  readonly waiting: number;
}

export interface ServiceRule {
  readonly serviceId: string;
  readonly version: string;
  readonly requiredDocuments: readonly string[];
  readonly minResidencyDays: number;
  readonly slaDays: number;
  readonly maxWaitingDays: number;
  readonly weights: ServiceWeights;
}

export interface ServiceRequest {
  readonly requestId: string;
  readonly serviceId: string;
  readonly citizenId: string;
  readonly submittedAtMs: number;
  readonly residencyDays: number;
  /** 0–1, evaluado por el dominio social. */
  readonly urgency: number;
  /** 0–1, situación de vulnerabilidad comprobada. */
  readonly vulnerability: number;
  readonly documents: readonly string[];
}

export interface ServiceAssessment {
  readonly requestId: string;
  readonly serviceId: string;
  readonly decision: ServiceDecision;
  readonly missingDocuments: readonly string[];
  readonly priorityScore: number;
  readonly waitDays: number;
  readonly legalBasis: readonly string[];
  readonly reasons: readonly string[];
}

export interface QueuePolicy {
  readonly version: string;
  readonly capacityPerCycle: number;
  readonly starvationAfterDays: number;
}

export interface QueueResult {
  readonly served: readonly ServiceAssessment[];
  readonly waiting: readonly ServiceAssessment[];
  readonly rejected: readonly ServiceAssessment[];
  readonly policyVersion: string;
}

export interface LegitimacySignals {
  /** 0–1. */
  readonly transparency: number;
  /** 0–1. */
  readonly serviceDelivery: number;
  /** 0–1. */
  readonly ruleOfLaw: number;
  /** 0–1. */
  readonly participation: number;
  /** 0–1; resta legitimidad. */
  readonly corruption: number;
  /** 0–1; resta legitimidad. */
  readonly coercion: number;
}

export interface LegitimacyWeights {
  readonly transparency: number;
  readonly serviceDelivery: number;
  readonly ruleOfLaw: number;
  readonly participation: number;
  readonly corruption: number;
  readonly coercion: number;
}

export type LegitimacyBand = 'solida' | 'estable' | 'fragil' | 'en_riesgo';

export interface LegitimacyReport {
  readonly score: number;
  readonly band: LegitimacyBand;
  readonly components: Readonly<Record<keyof LegitimacySignals, number>>;
  readonly reasons: readonly string[];
}

export interface PolicyOption {
  readonly optionId: string;
  readonly costMinor: number;
  readonly coveragePeople: number;
  /** 0–1, mejora esperada del servicio. */
  readonly serviceGain: number;
  /** 0–1, encaje con las reglas vigentes. */
  readonly legality: number;
  /** 0–1, riesgo de captura o corrupción. */
  readonly corruptionRisk: number;
}

export interface PolicyPlanInput {
  readonly budgetMinor: number;
  readonly options: readonly PolicyOption[];
}

export interface PolicyFunding {
  readonly optionId: string;
  readonly costMinor: number;
  readonly value: number;
  readonly reason: 'financiada';
}

export interface PolicyPlan {
  readonly budgetMinor: number;
  readonly spentMinor: number;
  readonly funded: readonly PolicyFunding[];
  readonly notFunded: readonly {
    readonly optionId: string;
    readonly reason: 'sin_presupuesto' | 'ilegal' | 'sin_beneficio';
  }[];
  readonly coveragePeople: number;
  readonly policyVersion: string;
}
