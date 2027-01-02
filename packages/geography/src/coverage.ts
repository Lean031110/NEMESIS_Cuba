/**
 * Cobertura nacional: los 168 municipios generados, validados y versionados.
 *
 * El manifiesto nacional contiene una entrada por municipio con semilla, tipo,
 * perfil ambiental, ancla, hash del paquete y estado de validación. Los paquetes
 * completos se regeneran con la misma semilla; CI comprueba que el hash coincide.
 */
import { contentHash, type CanonicalValue } from './canonical.js';
import { ADMINISTRATIVE_CATALOG, firstLevelTerritories } from './administrative.js';
import {
  municipalitySummary,
  nationalAtlas,
  nationalPlacements,
  provinceShapes,
} from './national/catalog.js';
import { nationalRouteLinks, portalTargetsFor } from './navigation/nationalNetwork.js';
import { generateSettlement } from './settlement/generator.js';
import { validateSettlement } from './settlement/validate.js';
import { exportSceneBundle, type SettlementSceneBundle } from './settlement/sceneExport.js';
import {
  GEOGRAPHY_CONTENT_VERSION,
  GENERATOR_VERSION,
  NATIONAL_MANIFEST_FORMAT,
  type NationalAtlas,
  type NationalManifest,
  type NationalMunicipalitySummary,
  type SettlementPackage,
  type SettlementValidationFinding,
} from './types.js';

export interface MunicipalityValidation {
  readonly municipalityId: string;
  readonly municipalityCode: string;
  readonly ok: boolean;
  readonly findings: readonly SettlementValidationFinding[];
}

export interface NationalCoverageReport {
  readonly ok: boolean;
  readonly total: number;
  readonly validated: number;
  readonly failed: number;
  readonly provinces: readonly {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly municipalities: number;
    readonly validated: number;
  }[];
  readonly failures: readonly MunicipalityValidation[];
  readonly totals: NationalManifest['totals'];
  readonly checksums: {
    readonly administrativeCatalog: string;
    readonly manifest: string;
    readonly atlas: string;
  };
}

const packageCache = new Map<string, SettlementPackage>();

export function municipalityPackage(municipalityId: string): SettlementPackage {
  const cached = packageCache.get(municipalityId);
  if (cached !== undefined) return cached;
  const pkg = generateSettlement(municipalityId, {
    contentVersion: GEOGRAPHY_CONTENT_VERSION,
    portalTargets: portalTargetsFor(municipalityId),
  });
  packageCache.set(municipalityId, pkg);
  return pkg;
}

export function allMunicipalityPackages(): readonly SettlementPackage[] {
  return ADMINISTRATIVE_CATALOG.allMunicipalities.map((municipality) =>
    municipalityPackage(municipality.id),
  );
}

export function provincePackages(provinceCode: string): readonly SettlementPackage[] {
  return ADMINISTRATIVE_CATALOG.allMunicipalities
    .filter((municipality) => {
      if (provinceCode === '4001')
        return municipality.id === ADMINISTRATIVE_CATALOG.specialMunicipality.id;
      const parent =
        municipality.parentId === null
          ? null
          : ADMINISTRATIVE_CATALOG.byId.get(municipality.parentId);
      return parent?.administrativeCode === provinceCode;
    })
    .map((municipality) => municipalityPackage(municipality.id));
}

function provinceNameFor(provinceCode: string): string {
  if (provinceCode === '4001') return ADMINISTRATIVE_CATALOG.specialMunicipality.name;
  return (
    ADMINISTRATIVE_CATALOG.provinces.find(
      (province) => province.administrativeCode === provinceCode,
    )?.name ?? ''
  );
}

export function buildNationalManifest(
  options: { readonly generatedAt?: string; readonly packages?: readonly SettlementPackage[] } = {},
): NationalManifest {
  const packages = options.packages ?? allMunicipalityPackages();
  const summaries: NationalMunicipalitySummary[] = packages.map((pkg) =>
    municipalitySummary(
      nationalPlacements().find(
        (placement) => placement.municipality.id === pkg.manifest.municipalityId,
      )!,
      pkg.hash,
      pkg.manifest.counts,
    ),
  );
  const provinceEntries = firstLevelTerritories()
    .map((province) => {
      const entries = summaries.filter((summary) => summary.provinceId === province.id);
      const shape = provinceShapes().find((item) => item.id === province.id);
      return {
        id: province.id,
        code: province.administrativeCode ?? '',
        name: province.name,
        municipalityCount: entries.length,
        anchor: shape?.anchor ?? entries[0]?.anchor ?? { x: 0, y: 0 },
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  const totals = {
    firstLevel: provinceEntries.length,
    municipalities: summaries.length,
    localities: summaries.length,
    scenes: new Set(summaries.map((summary) => summary.sceneId)).size,
    buildings: summaries.reduce((sum, summary) => sum + summary.counts.buildings, 0),
    streets: summaries.reduce((sum, summary) => sum + summary.counts.streets, 0),
    interiors: summaries.reduce((sum, summary) => sum + summary.counts.interiorBuildings, 0),
  };

  const projection: Omit<NationalManifest, 'manifestHash'> = {
    format: NATIONAL_MANIFEST_FORMAT,
    contentVersion: GEOGRAPHY_CONTENT_VERSION,
    generatorVersion: GENERATOR_VERSION,
    administrativeCatalogHash: ADMINISTRATIVE_CATALOG.contentHash,
    generatedAt: options.generatedAt ?? '2026-12-25T00:00:00.000Z',
    provinces: provinceEntries,
    municipalities: summaries,
    totals,
  };
  return {
    ...projection,
    manifestHash: contentHash(projection as unknown as CanonicalValue),
  };
}

let cachedManifest: NationalManifest | null = null;

export function nationalManifest(): NationalManifest {
  cachedManifest ??= buildNationalManifest();
  return cachedManifest;
}

export function verifyNationalManifest(manifest: NationalManifest): readonly string[] {
  const problems: string[] = [];
  const { manifestHash, ...rest } = manifest;
  if (contentHash(rest as unknown as CanonicalValue) !== manifestHash) {
    problems.push('el hash del manifiesto no coincide');
  }
  if (manifest.municipalities.length !== 168) {
    problems.push(
      `el manifiesto debe tener 168 municipios y tiene ${manifest.municipalities.length}`,
    );
  }
  if (manifest.provinces.length !== 16) {
    problems.push(
      `el manifiesto debe tener 16 territorios de primer nivel y tiene ${manifest.provinces.length}`,
    );
  }
  const ids = new Set<string>();
  for (const summary of manifest.municipalities) {
    if (ids.has(summary.municipalityId))
      problems.push(`municipio duplicado: ${summary.municipalityId}`);
    ids.add(summary.municipalityId);
    if (summary.contentHash.length !== 64)
      problems.push(`hash inválido: ${summary.municipalityId}`);
    if (summary.anchor === undefined || !Number.isFinite(summary.anchor.x)) {
      problems.push(`ancla inválida: ${summary.municipalityId}`);
    }
    if (summary.sceneId !== `geo-${summary.municipalityCode}`) {
      problems.push(`sceneId incoherente: ${summary.municipalityId}`);
    }
  }
  for (const municipality of ADMINISTRATIVE_CATALOG.allMunicipalities) {
    if (!ids.has(municipality.id)) problems.push(`municipio sin entrada: ${municipality.id}`);
  }
  return problems;
}

export function coverageReport(): NationalCoverageReport {
  const packages = allMunicipalityPackages();
  const validations: MunicipalityValidation[] = packages.map((pkg) => {
    const report = validateSettlement(pkg);
    return {
      municipalityId: pkg.manifest.municipalityId,
      municipalityCode: pkg.manifest.municipalityCode,
      ok: report.ok,
      findings: report.findings,
    };
  });
  const manifest = buildNationalManifest({ packages });
  const atlas = buildAtlas(manifest);
  const provinces = firstLevelTerritories()
    .map((province) => {
      const entries = validations.filter((validation) => {
        if (province.administrativeCode === '4001') {
          return validation.municipalityId === ADMINISTRATIVE_CATALOG.specialMunicipality.id;
        }
        const municipality = ADMINISTRATIVE_CATALOG.byId.get(validation.municipalityId);
        return municipality?.parentId === province.id;
      });
      return {
        id: province.id,
        code: province.administrativeCode ?? '',
        name: province.name,
        municipalities: entries.length,
        validated: entries.filter((entry) => entry.ok).length,
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
  const failures = validations.filter((validation) => !validation.ok);
  return {
    ok: failures.length === 0,
    total: validations.length,
    validated: validations.length - failures.length,
    failed: failures.length,
    provinces,
    failures,
    totals: manifest.totals,
    checksums: {
      administrativeCatalog: ADMINISTRATIVE_CATALOG.contentHash,
      manifest: manifest.manifestHash,
      atlas: contentHash(atlas as unknown as CanonicalValue),
    },
  };
}

export function buildAtlas(manifest: NationalManifest = nationalManifest()): NationalAtlas {
  return nationalAtlas(manifest.municipalities, nationalRouteLinks());
}

export function provinceSceneBundle(provinceCode: string): SettlementSceneBundle {
  const packages = provincePackages(provinceCode);
  return exportSceneBundle(provinceCode, packages);
}

export function allSceneBundles(): readonly SettlementSceneBundle[] {
  return firstLevelTerritories()
    .map((province) => provinceSceneBundle(province.administrativeCode ?? ''))
    .sort((a, b) => a.provinceCode.localeCompare(b.provinceCode));
}

/** Paquete de un municipio por código, sin cargar toda la provincia. */
export function municipalityByCode(code: string): SettlementPackage | null {
  const record = ADMINISTRATIVE_CATALOG.byCode.get(code);
  if (
    record === undefined ||
    (record.type !== 'municipality' && record.type !== 'special-municipality')
  ) {
    return null;
  }
  return municipalityPackage(record.id);
}

export function provinceName(code: string): string {
  return provinceNameFor(code);
}
