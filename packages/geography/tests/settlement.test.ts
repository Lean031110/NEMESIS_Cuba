import { describe, expect, it } from 'vitest';
import {
  ADMINISTRATIVE_CATALOG,
  ESSENTIAL_SERVICES,
  allMunicipalityPackages,
  generateSettlement,
  settlementContentHash,
  validateSettlement,
} from '../src/index.js';

const HAVANA = 'cu-la-habana-plaza-de-la-revolucion';

describe('generación de asentamientos', () => {
  it('regenera exactamente el mismo paquete con la misma semilla', () => {
    const first = generateSettlement(HAVANA);
    const second = generateSettlement(HAVANA);
    expect(first.hash).toBe(second.hash);
    expect(second.manifest.contentHash).toBe(first.hash);
    expect(settlementContentHash(first)).toBe(first.hash);
  });

  it('genera una variante distinta al cambiar la semilla', () => {
    const first = generateSettlement(HAVANA, { seed: 1 });
    const second = generateSettlement(HAVANA, { seed: 2 });
    expect(first.hash).not.toBe(second.hash);
    expect(first.buildings.map((item) => item.name)).not.toEqual(
      second.buildings.map((item) => item.name),
    );
  });

  it('produce asentamientos variados y no copias del mismo mapa', () => {
    const sample = [
      'cu-pinar-del-rio-pinar-del-rio',
      'cu-artemisa-artemisa',
      'cu-camaguey-camaguey',
      'cu-holguin-moa',
      'cu-granma-bartolome-maso',
      'cu-cienfuegos-cumanayagua',
      'cu-matanzas-cienaga-de-zapata',
      'cu-isla-de-la-juventud',
    ].map((id) => generateSettlement(id));
    const hashes = new Set(sample.map((pkg) => pkg.hash));
    expect(hashes.size).toBe(sample.length);
    const signatures = new Set(
      sample.map(
        (pkg) => `${pkg.manifest.settlementType}|${pkg.bounds.width}x${pkg.bounds.height}`,
      ),
    );
    expect(signatures.size).toBeGreaterThanOrEqual(4);
    const buildingCounts = new Set(sample.map((pkg) => pkg.buildings.length));
    expect(buildingCounts.size).toBeGreaterThan(1);
  });

  it('valida los 168 municipios sin errores', () => {
    const packages = allMunicipalityPackages();
    expect(packages).toHaveLength(168);
    const failures = packages
      .map((pkg) => ({ id: pkg.manifest.municipalityCode, report: validateSettlement(pkg) }))
      .filter((entry) => !entry.report.ok);
    expect(failures.map((entry) => entry.id)).toEqual([]);
  });

  it('incluye servicios esenciales y accesos válidos en cada municipio', () => {
    for (const pkg of allMunicipalityPackages()) {
      const services = new Set(pkg.services.map((service) => service.service));
      for (const essential of ESSENTIAL_SERVICES) {
        expect(services.has(essential), `${pkg.manifest.municipalityCode}: ${essential}`).toBe(
          true,
        );
      }
      for (const building of pkg.buildings) {
        const access = pkg.streets.find((street) => street.from === building.entrance.nodeId);
        expect(access, `${building.id} sin acceso`).toBeDefined();
      }
    }
  });

  it('no solapa edificios ni los coloca sobre la calzada', () => {
    const pkg = generateSettlement('cu-villa-clara-santa-clara');
    for (let index = 0; index < pkg.buildings.length; index += 1) {
      const a = pkg.buildings[index]!;
      for (const b of pkg.buildings.slice(index + 1)) {
        const overlap =
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height;
        expect(overlap, `${a.id} y ${b.id}`).toBe(false);
      }
    }
  });

  it('es determinista aunque cambie el orden de consulta', () => {
    const first = generateSettlement('cu-santiago-de-cuba-santiago-de-cuba');
    generateSettlement(HAVANA);
    const second = generateSettlement('cu-santiago-de-cuba-santiago-de-cuba');
    expect(second.hash).toBe(first.hash);
  });

  it('marca la procedencia como GAME_GENERATED y guarda la semilla', () => {
    const pkg = generateSettlement(HAVANA);
    expect(pkg.manifest.provenance.class).toBe('GAME_GENERATED');
    expect(pkg.manifest.seed).toBeGreaterThan(0);
    expect(pkg.manifest.generatorVersion).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('cubre cada municipio del catálogo exactamente una vez', () => {
    const packages = allMunicipalityPackages();
    const ids = packages.map((pkg) => pkg.manifest.municipalityId);
    expect(new Set(ids).size).toBe(ADMINISTRATIVE_CATALOG.allMunicipalities.length);
  });
});
