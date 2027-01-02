import { describe, expect, it } from 'vitest';
import {
  QUEUE_POLICY_V1,
  SERVICE_RULE_INDEX,
  assessServiceRequest,
  computeLegitimacy,
  displayPriority,
  legitimacyBand,
  optionValue,
  planPolicy,
  runServiceQueue,
  type ServiceRequest,
} from '../src/index.js';

const NOW = Date.UTC(2026, 11, 25, 12, 0, 0);
const DAY = 86_400_000;

function request(overrides: Partial<ServiceRequest> = {}): ServiceRequest {
  return {
    requestId: 'req-1',
    serviceId: 'consulta-medica',
    citizenId: 'player-ana',
    submittedAtMs: NOW - DAY,
    residencyDays: 90,
    urgency: 0.5,
    vulnerability: 0.2,
    documents: ['carnet-identidad'],
    ...overrides,
  };
}

describe('servicios públicos', () => {
  it('aprueba una solicitud completa y explica la regla', () => {
    const rule = SERVICE_RULE_INDEX.get('consulta-medica');
    const result = assessServiceRequest(request(), rule, NOW);
    expect(result.decision).toBe('approved');
    expect(result.legalBasis[0]).toContain('REGLA:consulta-medica');
    expect(result.priorityScore).toBeGreaterThan(0);
    expect(displayPriority(result)).toBeLessThanOrEqual(100);
  });

  it('deja pendiente una solicitud sin documentos', () => {
    const result = assessServiceRequest(
      request({ documents: [] }),
      SERVICE_RULE_INDEX.get('consulta-medica'),
      NOW,
    );
    expect(result.decision).toBe('pending');
    expect(result.missingDocuments).toEqual(['carnet-identidad']);
    expect(result.legalBasis).toContain('DOCUMENTOS-FALTANTES');
  });

  it('rechaza por residencia insuficiente con base legal', () => {
    const result = assessServiceRequest(
      request({
        serviceId: 'licencia-trabajo',
        residencyDays: 5,
        documents: ['carnet-identidad', 'certificado-residencia'],
      }),
      SERVICE_RULE_INDEX.get('licencia-trabajo'),
      NOW,
    );
    expect(result.decision).toBe('rejected');
    expect(result.legalBasis).toContain('RESIDENCIA-MINIMA');
  });

  it('rechaza un servicio no registrado', () => {
    const result = assessServiceRequest(request({ serviceId: 'inventado' }), undefined, NOW);
    expect(result.decision).toBe('rejected');
    expect(result.legalBasis).toContain('SERVICIO-NO-REGISTRADO');
  });

  it('valida rangos y fechas', () => {
    expect(() =>
      assessServiceRequest(request({ urgency: 2 }), SERVICE_RULE_INDEX.get('consulta-medica'), NOW),
    ).toThrow();
    expect(() =>
      assessServiceRequest(
        request({ submittedAtMs: NOW + 1 }),
        SERVICE_RULE_INDEX.get('consulta-medica'),
        NOW,
      ),
    ).toThrow();
  });

  it('atiende primero a quien lleva más espera y no olvida a nadie', () => {
    const result = runServiceQueue({
      nowMs: NOW,
      requests: [
        request({ requestId: 'reciente', submittedAtMs: NOW - DAY, urgency: 0.9 }),
        request({ requestId: 'antigua', submittedAtMs: NOW - 20 * DAY, urgency: 0.1 }),
        request({ requestId: 'media', submittedAtMs: NOW - 5 * DAY, urgency: 0.5 }),
        request({ requestId: 'sin-doc', documents: [] }),
      ],
    });
    expect(result.served.map((item) => item.requestId)).toContain('antigua');
    expect(result.waiting.map((item) => item.requestId)).toContain('sin-doc');
    expect(result.served.length).toBeLessThanOrEqual(QUEUE_POLICY_V1.capacityPerCycle);
    const total = result.served.length + result.waiting.length + result.rejected.length;
    expect(total).toBe(4);
  });

  it('la cola es determinista', () => {
    const requests = [
      request({ requestId: 'b', submittedAtMs: NOW - 2 * DAY }),
      request({ requestId: 'a', submittedAtMs: NOW - 2 * DAY }),
    ];
    const first = runServiceQueue({ nowMs: NOW, requests });
    const second = runServiceQueue({ nowMs: NOW, requests: [...requests].reverse() });
    expect(first.served.map((item) => item.requestId)).toEqual(
      second.served.map((item) => item.requestId),
    );
  });
});

describe('legitimidad', () => {
  it('calcula bandas y explica los extremos', () => {
    const strong = computeLegitimacy({
      transparency: 0.9,
      serviceDelivery: 0.9,
      ruleOfLaw: 0.85,
      participation: 0.8,
      corruption: 0.05,
      coercion: 0.05,
    });
    expect(strong.score).toBeGreaterThan(75);
    expect(strong.band).toBe('solida');
    expect(strong.reasons.length).toBeGreaterThan(0);

    const weak = computeLegitimacy({
      transparency: 0.2,
      serviceDelivery: 0.2,
      ruleOfLaw: 0.1,
      participation: 0.1,
      corruption: 0.9,
      coercion: 0.8,
    });
    expect(weak.score).toBeLessThan(35);
    expect(weak.band).toBe('en_riesgo');
    expect(weak.reasons).toContain('corrupción alta');
  });

  it('rechaza señales fuera de rango y pesos nulos', () => {
    expect(() =>
      computeLegitimacy({
        transparency: 2,
        serviceDelivery: 0.5,
        ruleOfLaw: 0.5,
        participation: 0.5,
        corruption: 0.1,
        coercion: 0.1,
      }),
    ).toThrow();
    expect(() =>
      computeLegitimacy(
        {
          transparency: 0.5,
          serviceDelivery: 0.5,
          ruleOfLaw: 0.5,
          participation: 0.5,
          corruption: 0.1,
          coercion: 0.1,
        },
        {
          transparency: 0,
          serviceDelivery: 0,
          ruleOfLaw: 0,
          participation: 0,
          corruption: 0,
          coercion: 0,
        },
      ),
    ).toThrow();
  });

  it('los umbrales de banda son estables', () => {
    expect(legitimacyBand(75)).toBe('solida');
    expect(legitimacyBand(55)).toBe('estable');
    expect(legitimacyBand(35)).toBe('fragil');
    expect(legitimacyBand(34.9)).toBe('en_riesgo');
  });
});

describe('cartera de políticas', () => {
  const options = [
    {
      optionId: 'barata-util',
      costMinor: 1_000_000,
      coveragePeople: 500,
      serviceGain: 0.7,
      legality: 0.9,
      corruptionRisk: 0.1,
    },
    {
      optionId: 'carisima',
      costMinor: 9_000_000,
      coveragePeople: 900,
      serviceGain: 0.8,
      legality: 0.9,
      corruptionRisk: 0.1,
    },
    {
      optionId: 'ilegal',
      costMinor: 10_000,
      coveragePeople: 1_000,
      serviceGain: 0.9,
      legality: 0.2,
      corruptionRisk: 0.1,
    },
    {
      optionId: 'corrupta',
      costMinor: 10_000,
      coveragePeople: 1_000,
      serviceGain: 0.9,
      legality: 0.9,
      corruptionRisk: 0.9,
    },
  ];

  it('financia por valor/coste y respeta el presupuesto', () => {
    const plan = planPolicy(options, 2_000_000);
    expect(plan.funded.map((item) => item.optionId)).toContain('barata-util');
    expect(plan.spentMinor).toBeLessThanOrEqual(2_000_000);
    expect(plan.notFunded.map((item) => item.optionId)).toContain('carisima');
  });

  it('nunca financia opciones ilegales o corruptas', () => {
    const plan = planPolicy(options, 100_000_000);
    const fundedIds = plan.funded.map((item) => item.optionId);
    expect(fundedIds).not.toContain('ilegal');
    expect(fundedIds).not.toContain('corrupta');
    expect(plan.notFunded.find((item) => item.optionId === 'ilegal')?.reason).toBe('ilegal');
  });

  it('es determinista y estable ante el orden de entrada', () => {
    const first = planPolicy(options, 2_000_000);
    const second = planPolicy([...options].reverse(), 2_000_000);
    expect(first.funded).toEqual(second.funded);
  });

  it('calcula valor sin depender del presupuesto', () => {
    expect(optionValue(options[0]!)).toBeGreaterThan(0);
    expect(() =>
      planPolicy(
        [
          {
            optionId: 'mal',
            costMinor: -1,
            coveragePeople: 1,
            serviceGain: 0.5,
            legality: 0.9,
            corruptionRisk: 0,
          },
        ],
        100,
      ),
    ).toThrow();
  });
});
