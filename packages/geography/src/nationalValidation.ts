/**
 * Auditoría global de la geografía nacional.
 *
 * Comprueba la jerarquía administrativa, la cobertura de los 168 municipios, los
 * paquetes, y las rutas nacionales por cada medio de transporte. Un fallo aquí
 * bloquea la publicación del manifiesto.
 */
import {
  ADMINISTRATIVE_CATALOG,
  auditAdministrativeCatalog,
  firstLevelTerritories,
} from './administrative.js';
import { coverageReport, nationalManifest, verifyNationalManifest } from './coverage.js';
import { firstLevelCoverageCheck } from './national/catalog.js';
import { nationalGraph, planNationalRoute } from './navigation/nationalNetwork.js';
import { ACCESS_MODES, type AccessMode } from './types.js';

export interface NationalGeographyAudit {
  readonly ok: boolean;
  readonly problems: readonly string[];
  readonly checks: readonly string[];
  readonly routeEvidence: readonly {
    readonly from: string;
    readonly to: string;
    readonly mode: AccessMode;
    readonly minutes: number;
    readonly distance: number;
    readonly transports: readonly string[];
  }[];
}

const REFERENCE_ROUTES: readonly {
  readonly from: string;
  readonly to: string;
  readonly mode: AccessMode;
}[] = Object.freeze([
  { from: 'cu-pinar-del-rio-pinar-del-rio', to: 'cu-artemisa-artemisa', mode: 'car' },
  { from: 'cu-pinar-del-rio-pinar-del-rio', to: 'cu-guantanamo-guantanamo', mode: 'car' },
  { from: 'cu-la-habana-plaza-de-la-revolucion', to: 'cu-camaguey-camaguey', mode: 'bus' },
  {
    from: 'cu-la-habana-plaza-de-la-revolucion',
    to: 'cu-santiago-de-cuba-santiago-de-cuba',
    mode: 'train',
  },
  { from: 'cu-la-habana-plaza-de-la-revolucion', to: 'cu-isla-de-la-juventud', mode: 'ferry' },
  { from: 'cu-mayabeque-batabano', to: 'cu-isla-de-la-juventud', mode: 'ferry' },
  { from: 'cu-la-habana-plaza-de-la-revolucion', to: 'cu-guantanamo-guantanamo', mode: 'air' },
  { from: 'cu-villa-clara-santa-clara', to: 'cu-cienfuegos-cienfuegos', mode: 'walk' },
  { from: 'cu-holguin-holguin', to: 'cu-granma-bayamo', mode: 'bike' },
]);

export function auditNationalGeography(): NationalGeographyAudit {
  const problems: string[] = [];
  const checks: string[] = [];
  const routeEvidence: NationalGeographyAudit['routeEvidence'][number][] = [];

  checks.push('administrative-catalog');
  problems.push(...auditAdministrativeCatalog());

  checks.push('first-level-coverage');
  const territories = firstLevelTerritories();
  if (territories.length !== 16) {
    problems.push(`se esperaban 16 territorios de primer nivel y hay ${territories.length}`);
  }
  problems.push(...firstLevelCoverageCheck());

  checks.push('national-manifest');
  const manifest = nationalManifest();
  problems.push(...verifyNationalManifest(manifest));

  checks.push('settlement-validation');
  const coverage = coverageReport();
  if (!coverage.ok) {
    for (const failure of coverage.failures) {
      problems.push(
        `municipio ${failure.municipalityCode} inválido: ${failure.findings
          .filter((finding) => finding.severity === 'error')
          .map((finding) => finding.code)
          .join(', ')}`,
      );
    }
  }
  if (coverage.validated !== ADMINISTRATIVE_CATALOG.allMunicipalities.length) {
    problems.push(
      `cobertura incompleta: ${coverage.validated}/${ADMINISTRATIVE_CATALOG.allMunicipalities.length}`,
    );
  }

  checks.push('national-graph');
  const graph = nationalGraph();
  for (const municipality of ADMINISTRATIVE_CATALOG.allMunicipalities) {
    const nodeId = `nat-${municipality.id}`;
    if (!graph.nodes.has(nodeId)) {
      problems.push(`municipio sin nodo nacional: ${municipality.id}`);
      continue;
    }
    const expectedReach = ADMINISTRATIVE_CATALOG.allMunicipalities.length - 1;
    const reachable = graph.reachableFrom(nodeId, 'walk');
    if (reachable.size < expectedReach) {
      problems.push(`municipio desconectado a pie: ${municipality.id}`);
    }
    const byCar = graph.reachableFrom(nodeId, 'car');
    if (byCar.size < expectedReach) {
      problems.push(`municipio desconectado por carretera: ${municipality.id}`);
    }
  }

  checks.push('reference-routes');
  for (const route of REFERENCE_ROUTES) {
    const plan = planNationalRoute(route.from, route.to, route.mode);
    if (!plan.ok) {
      problems.push(`sin ruta ${route.mode}: ${route.from} → ${route.to} (${plan.reason})`);
      continue;
    }
    routeEvidence.push({
      from: route.from,
      to: route.to,
      mode: route.mode,
      minutes: plan.plan.totalMinutes,
      distance: plan.plan.totalDistanceUnits,
      transports: plan.plan.transportKinds,
    });
  }

  checks.push('water-isolation');
  for (const mode of ACCESS_MODES) {
    if (mode === 'ferry' || mode === 'boat' || mode === 'air') continue;
    const plan = planNationalRoute(
      'cu-la-habana-plaza-de-la-revolucion',
      'cu-isla-de-la-juventud',
      mode,
    );
    if (plan.ok) {
      // Solo es correcto si existe un tramo marítimo declarado.
      if (!plan.plan.transportKinds.includes('ferry')) {
        problems.push(`ruta terrestre cruza agua hacia la Isla de la Juventud en modo ${mode}`);
      }
    }
  }

  checks.push('cycle-free-route');
  const loop = planNationalRoute('cu-camaguey-camaguey', 'cu-camaguey-camaguey', 'car');
  if (!loop.ok || loop.plan.totalDistanceUnits !== 0) {
    problems.push('la ruta de un municipio a sí mismo debe ser vacía');
  }

  return { ok: problems.length === 0, problems, checks, routeEvidence };
}
