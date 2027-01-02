/**
 * Reglas de servicio público y cola de atención.
 *
 * Las reglas son datos versionados. Una solicitud no se aprueba por urgencia
 * declarada: sin documentos o sin residencia mínima, el resultado es explícito.
 */
import type {
  QueuePolicy,
  QueueResult,
  ServiceAssessment,
  ServiceRequest,
  ServiceRule,
} from './types.js';

export const SERVICE_RULES_V1: readonly ServiceRule[] = Object.freeze([
  {
    serviceId: 'registro-civil',
    version: 'state-services-v1',
    requiredDocuments: ['carnet-identidad'],
    minResidencyDays: 0,
    slaDays: 5,
    maxWaitingDays: 15,
    weights: { urgency: 0.3, vulnerability: 0.2, waiting: 0.5 },
  },
  {
    serviceId: 'licencia-trabajo',
    version: 'state-services-v1',
    requiredDocuments: ['carnet-identidad', 'certificado-residencia'],
    minResidencyDays: 30,
    slaDays: 10,
    maxWaitingDays: 30,
    weights: { urgency: 0.4, vulnerability: 0.3, waiting: 0.3 },
  },
  {
    serviceId: 'consulta-medica',
    version: 'state-services-v1',
    requiredDocuments: ['carnet-identidad'],
    minResidencyDays: 0,
    slaDays: 2,
    maxWaitingDays: 7,
    weights: { urgency: 0.5, vulnerability: 0.35, waiting: 0.15 },
  },
  {
    serviceId: 'matricula-escolar',
    version: 'state-services-v1',
    requiredDocuments: ['carnet-identidad', 'certificado-residencia'],
    minResidencyDays: 15,
    slaDays: 7,
    maxWaitingDays: 21,
    weights: { urgency: 0.25, vulnerability: 0.35, waiting: 0.4 },
  },
  {
    serviceId: 'ayuda-alimentaria',
    version: 'state-services-v1',
    requiredDocuments: ['carnet-identidad'],
    minResidencyDays: 0,
    slaDays: 1,
    maxWaitingDays: 5,
    weights: { urgency: 0.45, vulnerability: 0.4, waiting: 0.15 },
  },
]);

export const SERVICE_RULE_INDEX: ReadonlyMap<string, ServiceRule> = new Map(
  SERVICE_RULES_V1.map((rule) => [rule.serviceId, rule]),
);

export const QUEUE_POLICY_V1: QueuePolicy = Object.freeze({
  version: 'state-queue-v1',
  capacityPerCycle: 3,
  starvationAfterDays: 10,
});

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function assertUnit(value: number, label: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${label} debe estar entre 0 y 1`);
  }
}

export function assessServiceRequest(
  request: ServiceRequest,
  rule: ServiceRule | undefined,
  nowMs: number,
): ServiceAssessment {
  if (!Number.isFinite(nowMs) || nowMs < 0) throw new Error('nowMs inválido');
  if (!Number.isFinite(request.submittedAtMs) || request.submittedAtMs > nowMs) {
    throw new Error('submittedAtMs inválido');
  }
  assertUnit(request.urgency, 'urgency');
  assertUnit(request.vulnerability, 'vulnerability');
  if (!Number.isInteger(request.residencyDays) || request.residencyDays < 0) {
    throw new Error('residencyDays inválido');
  }
  const waitMs = Math.max(0, nowMs - request.submittedAtMs);
  const waitDays = round(waitMs / 86_400_000);
  if (rule === undefined) {
    return {
      requestId: request.requestId,
      serviceId: request.serviceId,
      decision: 'rejected',
      missingDocuments: [],
      priorityScore: 0,
      waitDays,
      legalBasis: ['SERVICIO-NO-REGISTRADO'],
      reasons: ['el servicio no existe en el reglamento vigente'],
    };
  }
  const missing = rule.requiredDocuments.filter(
    (document) => !request.documents.includes(document),
  );
  const legalBasis: string[] = [`REGLA:${rule.serviceId}:${rule.version}`];
  if (missing.length > 0) {
    legalBasis.push('DOCUMENTOS-FALTANTES');
    return {
      requestId: request.requestId,
      serviceId: request.serviceId,
      decision: 'pending',
      missingDocuments: missing,
      priorityScore: 0,
      waitDays,
      legalBasis,
      reasons: [`faltan documentos: ${missing.join(', ')}`],
    };
  }
  if (request.residencyDays < rule.minResidencyDays) {
    legalBasis.push('RESIDENCIA-MINIMA');
    return {
      requestId: request.requestId,
      serviceId: request.serviceId,
      decision: 'rejected',
      missingDocuments: [],
      priorityScore: 0,
      waitDays,
      legalBasis,
      reasons: [`residencia ${request.residencyDays} días; mínimo ${rule.minResidencyDays}`],
    };
  }
  const waitingRatio = Math.min(3, waitDays / Math.max(1, rule.slaDays));
  const priorityScore = round(
    request.urgency * rule.weights.urgency +
      request.vulnerability * rule.weights.vulnerability +
      waitingRatio * rule.weights.waiting,
  );
  return {
    requestId: request.requestId,
    serviceId: request.serviceId,
    decision: 'approved',
    missingDocuments: [],
    priorityScore,
    waitDays,
    legalBasis,
    reasons: [`prioridad ${priorityScore}`],
  };
}

/** Evalúa y ordena la cola. La urgencia acelera; la espera excesiva no olvida. */
export function runServiceQueue(input: {
  readonly requests: readonly ServiceRequest[];
  readonly rules?: readonly ServiceRule[];
  readonly nowMs: number;
  readonly policy?: QueuePolicy;
}): QueueResult {
  const policy = input.policy ?? QUEUE_POLICY_V1;
  if (!Number.isInteger(policy.capacityPerCycle) || policy.capacityPerCycle < 0) {
    throw new Error('capacityPerCycle inválido');
  }
  const rules = new Map((input.rules ?? SERVICE_RULES_V1).map((rule) => [rule.serviceId, rule]));
  const assessments = input.requests.map((request) =>
    assessServiceRequest(request, rules.get(request.serviceId), input.nowMs),
  );
  const approved = assessments.filter((item) => item.decision === 'approved');
  const pending = assessments.filter((item) => item.decision === 'pending');
  const rejected = assessments.filter((item) => item.decision === 'rejected');

  approved.sort((left, right) => {
    const leftStarved = left.waitDays >= policy.starvationAfterDays ? 1 : 0;
    const rightStarved = right.waitDays >= policy.starvationAfterDays ? 1 : 0;
    if (leftStarved !== rightStarved) return rightStarved - leftStarved;
    if (left.waitDays !== right.waitDays) return right.waitDays - left.waitDays;
    return (
      right.priorityScore - left.priorityScore || left.requestId.localeCompare(right.requestId)
    );
  });

  const served = approved.slice(0, policy.capacityPerCycle);
  const waiting = [...approved.slice(policy.capacityPerCycle), ...pending].sort(
    (left, right) =>
      right.waitDays - left.waitDays || left.requestId.localeCompare(right.requestId),
  );
  return {
    served,
    waiting,
    rejected,
    policyVersion: policy.version,
  };
}

/** Prioridad efectiva para mostrar en una ventanilla; no concede el servicio. */
export function displayPriority(assessment: ServiceAssessment): number {
  return round(clamp(assessment.priorityScore, 0, 100));
}
