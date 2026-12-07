/**
 * Registro de parámetros del laboratorio.
 *
 * Refleja el estado real del documento 44. Ningún valor de este archivo es una
 * decisión de producción: los campos `testOnlyValue` existen solo para ejecutar
 * escenarios y siempre llevan procedencia, rango experimental y motivo.
 *
 * Regla de uso: el motor solo resuelve un parámetro si su estado permite
 * simulación. `DISABLED` no se resuelve nunca, ni siquiera en el laboratorio:
 * se modela como ausente y la función dependiente queda apagada.
 */

export type ParameterStatus =
  | 'LOCKED'
  | 'PROVISIONAL'
  | 'PENDING_SIMULATION'
  | 'PENDING_LEGAL'
  | 'PENDING_OWNER'
  | 'PENDING_BENCHMARK'
  | 'PENDING_SOURCE_VALIDATION'
  | 'DISABLED'
  | 'APPROVED'
  | 'RETIRED';

export interface ParameterRecord {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
  readonly status: ParameterStatus;
  readonly testOnlyValue: number | null;
  readonly testOnlyRange: readonly [number, number] | null;
  readonly provenance: string;
  readonly sourceDocument: string;
  readonly affects: readonly string[];
  readonly approvedForProduction: boolean;
}

const records: ParameterRecord[] = [
  {
    id: 'ECON-001',
    name: 'Tasa NEM→CUP-R',
    unit: 'CUP-R por NEM (centavos)',
    status: 'PENDING_SIMULATION',
    testOnlyValue: 10_000,
    testOnlyRange: [5_000, 25_000],
    provenance:
      'Valor sintético para estudiar sensibilidad; no es tipo de cambio real ni aprobado.',
    sourceDocument: 'docs/25 §3, docs/status/44',
    affects: ['exchange', 'premium'],
    approvedForProduction: false,
  },
  {
    id: 'ECON-002',
    name: 'Catálogo CUP-R',
    unit: 'categoría',
    status: 'LOCKED',
    testOnlyValue: null,
    testOnlyRange: null,
    provenance:
      'Salvaguarda: solo cosméticos, decoración, coleccionables no comerciables y ocio opcional.',
    sourceDocument: 'docs/25 §2 y §12, NC-055',
    affects: ['premium'],
    approvedForProduction: true,
  },
  {
    id: 'ECON-003',
    name: 'Salarios, precios, impuestos, rentas y costes',
    unit: 'centavos CUP y puntos básicos',
    status: 'PENDING_SIMULATION',
    testOnlyValue: null,
    testOnlyRange: null,
    provenance:
      'Perfil TEST_ONLY completo en fixtures/test-only/baseline.json; pendiente de balance.',
    sourceDocument: 'docs/status/44, F0-021',
    affects: ['households', 'firms', 'markets', 'treasury'],
    approvedForProduction: false,
  },
  {
    id: 'ECON-004',
    name: 'Impuesto de transmisión inmobiliaria',
    unit: 'puntos básicos',
    status: 'PENDING_OWNER',
    testOnlyValue: 400,
    testOnlyRange: [0, 1_000],
    provenance: 'Escenario aislado de vivienda; no hay ventas habilitadas en el prototipo.',
    sourceDocument: 'docs/30 §3, docs/status/44',
    affects: ['treasury', 'housing'],
    approvedForProduction: false,
  },
  {
    id: 'ECON-005',
    name: 'Tarifas de energía y agua',
    unit: 'centavos CUP por hogar y día',
    status: 'PENDING_SIMULATION',
    testOnlyValue: 2_000,
    testOnlyRange: [0, 12_000],
    provenance:
      'Factura plana de prueba; sustituible por tarifa por tramos cuando exista contador.',
    sourceDocument: 'docs/30 §8, docs/status/44',
    affects: ['households', 'energy', 'treasury'],
    approvedForProduction: false,
  },
  {
    id: 'REM-003',
    name: 'Importe de remesa',
    unit: 'centavos CUP por ciclo',
    status: 'PENDING_SIMULATION',
    testOnlyValue: 5_000,
    testOnlyRange: [1_000, 30_000],
    provenance: 'Sobre de prueba con presupuesto externo finito; no se acumula ni se reinicia.',
    sourceDocument: 'docs/31 §8, docs/status/44',
    affects: ['remittances', 'monetary'],
    approvedForProduction: false,
  },
  {
    id: 'BANK-001',
    name: 'Interés de ahorro',
    unit: 'puntos básicos por año',
    status: 'DISABLED',
    testOnlyValue: null,
    testOnlyRange: [0, 2_000],
    provenance: 'Deshabilitado: no se paga interés si no existe ingreso contabilizado del banco.',
    sourceDocument: 'docs/economy/37 §3, docs/status/44',
    affects: ['banking'],
    approvedForProduction: false,
  },
  {
    id: 'BANK-002',
    name: 'Préstamos: tasa, plazo, cuota y comisión',
    unit: 'puntos básicos y días',
    status: 'PENDING_SIMULATION',
    testOnlyValue: 1_800,
    testOnlyRange: [500, 4_000],
    provenance: 'Crédito experimental fondeado con reservas existentes; nunca crea CUP.',
    sourceDocument: 'docs/economy/37 §4-§7, docs/status/44',
    affects: ['banking'],
    approvedForProduction: false,
  },
  {
    id: 'SOCIAL-001',
    name: 'Límites de regalos y transferencias CUP',
    unit: 'centavos CUP por día',
    status: 'PENDING_SIMULATION',
    testOnlyValue: 20_000,
    testOnlyRange: [5_000, 100_000],
    provenance: 'Límite de prueba anti-multicuenta; no aprobado.',
    sourceDocument: 'docs/status/44',
    affects: ['households', 'premium'],
    approvedForProduction: false,
  },
  {
    id: 'SERVER-001',
    name: 'Concurrencia, SLO y coste mensual',
    unit: 'agentes sintéticos',
    status: 'PENDING_BENCHMARK',
    testOnlyValue: 100_000,
    testOnlyRange: [1_000, 100_000],
    provenance: 'Objetivo de ensayo de rendimiento, no concurrencia real del videojuego.',
    sourceDocument: 'docs/32, docs/status/44',
    affects: ['performance'],
    approvedForProduction: false,
  },
];

const byId = new Map(records.map((record) => [record.id, record]));

export function getParameter(id: string): ParameterRecord {
  const record = byId.get(id);
  if (!record) throw new Error(`parámetro no registrado: ${id}`);
  return record;
}

export function listParameters(): ParameterRecord[] {
  return [...records];
}

export function pendingParameters(): ParameterRecord[] {
  return records.filter((record) => !record.approvedForProduction);
}

/**
 * Resuelve un valor experimental. Rechaza parámetros deshabilitados o sin valor
 * de prueba: el laboratorio no inventa el número que falta.
 */
export function resolveTestOnly(id: string): number {
  const record = getParameter(id);
  if (record.status === 'DISABLED') {
    throw new Error(`${id} está DISABLED: la función dependiente debe permanecer apagada`);
  }
  if (record.testOnlyValue === null) {
    throw new Error(`${id} no tiene valor TEST_ONLY registrado`);
  }
  const [min, max] = record.testOnlyRange ?? [record.testOnlyValue, record.testOnlyValue];
  if (record.testOnlyValue < min || record.testOnlyValue > max) {
    throw new Error(`${id} tiene un valor fuera de su rango experimental`);
  }
  return record.testOnlyValue;
}

/** Verifica que un valor propuesto cae en el rango experimental declarado. */
export function withinExperimentalRange(id: string, value: number): boolean {
  const record = getParameter(id);
  if (!record.testOnlyRange) return false;
  return value >= record.testOnlyRange[0] && value <= record.testOnlyRange[1];
}

/** Un conjunto de parámetros aprobados no puede declararse si alguno sigue pendiente. */
export function assertNoProductionClaim(ids: readonly string[]): void {
  const unapproved = ids.map(getParameter).filter((record) => !record.approvedForProduction);
  if (unapproved.length > 0) {
    throw new Error(
      `no se puede declarar producción con parámetros pendientes: ${unapproved.map((r) => r.id).join(', ')}`,
    );
  }
}
