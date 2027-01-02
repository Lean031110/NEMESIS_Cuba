import { describe, expect, it } from 'vitest';
import {
  ADMINISTRATIVE_CATALOG,
  auditNationalGeography,
  buildAtlas,
  buildNationalManifest,
  coverageReport,
  exportSceneBundle,
  exportSettlementScene,
  generateSettlement,
  municipalityPackage,
  allMunicipalityPackages,
  nationalManifest,
  nationalRouteLinks,
  provinceSceneBundle,
  verifyNationalManifest,
  verifySceneBundle,
  contentHash,
} from '../src/index.js';

describe('cobertura nacional', () => {
  it('publica un manifiesto con los 168 municipios y 16 territorios', () => {
    const manifest = nationalManifest();
    expect(manifest.municipalities).toHaveLength(168);
    expect(manifest.provinces).toHaveLength(16);
    expect(manifest.totals.firstLevel).toBe(16);
    expect(manifest.totals.municipalities).toBe(168);
    expect(manifest.totals.scenes).toBe(168);
    expect(manifest.totals.buildings).toBeGreaterThan(1000);
    expect(manifest.totals.streets).toBeGreaterThan(1000);
    expect(manifest.totals.interiors).toBeGreaterThan(500);
  });

  it('verifica hashes y no acepta un manifiesto manipulado', () => {
    const manifest = nationalManifest();
    expect(verifyNationalManifest(manifest)).toEqual([]);
    const tampered = {
      ...manifest,
      totals: { ...manifest.totals, municipalities: 167 },
    };
    expect(verifyNationalManifest(tampered).length).toBeGreaterThan(0);
  });

  it('genera un manifiesto determinista', () => {
    const first = buildNationalManifest();
    const second = buildNationalManifest();
    expect(first.manifestHash).toBe(second.manifestHash);
    expect(first.municipalities.map((item) => item.contentHash)).toEqual(
      second.municipalities.map((item) => item.contentHash),
    );
  });

  it('valida los 168 municipios y reporta los totales por provincia', () => {
    const report = coverageReport();
    expect(report.ok).toBe(true);
    expect(report.validated).toBe(168);
    expect(report.provinces).toHaveLength(16);
    const total = report.provinces.reduce((sum, province) => sum + province.municipalities, 0);
    expect(total).toBe(168);
    for (const province of report.provinces) {
      expect(province.validated).toBe(province.municipalities);
    }
  });

  it('pasa la auditoría nacional completa', () => {
    const audit = auditNationalGeography();
    expect(audit.problems).toEqual([]);
    expect(audit.ok).toBe(true);
  });

  it('cada entrada del manifiesto apunta a un paquete regenerable con el mismo hash', () => {
    const manifest = nationalManifest();
    for (const summary of manifest.municipalities) {
      const pkg = municipalityPackage(summary.municipalityId);
      expect(pkg.hash).toBe(summary.contentHash);
      expect(pkg.manifest.sceneId).toBe(summary.sceneId);
      expect(pkg.manifest.localityId).toBe(summary.localityId);
    }
  });

  it('construye el atlas con provincias, rasgos y red nacional', () => {
    const atlas = buildAtlas();
    expect(atlas.provinces).toHaveLength(16);
    expect(atlas.features.length).toBeGreaterThanOrEqual(10);
    expect(atlas.routes.length).toBe(nationalRouteLinks().length);
    expect(atlas.country.points.length).toBeGreaterThan(20);
    expect(atlas.notice).toMatch(/GAME_GENERATED/);
    const municipalities = atlas.provinces.reduce(
      (sum, province) => sum + province.municipalities.length,
      0,
    );
    expect(municipalities).toBe(168);
    expect(atlas.provinces.some((province) => province.code === '4001')).toBe(true);
  });

  it('exporta paquetes de escena verificables y estables', () => {
    const first = provinceSceneBundle('23');
    const second = provinceSceneBundle('23');
    expect(first.contentHash).toBe(second.contentHash);
    expect(verifySceneBundle(first)).toBe(true);
    expect(first.scenes).toHaveLength(15);
    const tampered = { ...first, scenes: first.scenes.slice(0, 2) };
    expect(verifySceneBundle(tampered)).toBe(false);
  });

  it('asocia cada escena a su municipio y no mezcla provincias', () => {
    const bundle = provinceSceneBundle('30');
    expect(bundle.provinceCode).toBe('30');
    for (const entry of bundle.manifest) {
      const record = ADMINISTRATIVE_CATALOG.byId.get(entry.municipalityId);
      expect(record?.parentId).toBe('cu-camaguey');
      const pkg = municipalityPackage(entry.municipalityId);
      expect(entry.contentHash).toBe(pkg.hash);
    }
  });
});

describe('exportación de escenas', () => {
  it('produce una escena válida con calles, edificios y puntos interactivos', () => {
    const pkg = generateSettlement('cu-camaguey-camaguey');
    const scene = exportSettlementScene(pkg);
    expect(scene.sceneId).toBe(pkg.manifest.sceneId);
    expect(scene.territoryId).toBe(pkg.manifest.municipalityId);
    expect(scene.roads.length).toBe(pkg.roads.length);
    expect(scene.buildings.length).toBe(pkg.buildings.length);
    expect(scene.interactionPoints.length).toBeGreaterThan(0);
    expect(scene.size).toEqual({ width: pkg.bounds.width, height: pkg.bounds.height });
    for (const road of scene.roads) {
      const cross = road.orientation === 'horizontal' ? scene.size.height : scene.size.width;
      expect(road.at - road.sidewalk).toBeGreaterThanOrEqual(0);
      expect(road.at + road.width + road.sidewalk).toBeLessThanOrEqual(cross);
    }
    for (const building of scene.buildings) {
      expect(building.x).toBeGreaterThanOrEqual(0);
      expect(building.y).toBeGreaterThanOrEqual(0);
      expect(building.x + building.width).toBeLessThanOrEqual(scene.size.width);
      expect(building.y + building.height).toBeLessThanOrEqual(scene.size.height);
    }
  });

  it('incluye mar y playa solo en asentamientos costeros', () => {
    const packages = allMunicipalityPackages();
    const coastal = packages.find((pkg) => pkg.coast !== null)!;
    const inland = packages.find((pkg) => pkg.coast === null)!;
    const coastalScene = exportSettlementScene(coastal);
    const inlandScene = exportSettlementScene(inland);
    expect(coastalScene.templateId).toBe('coastal-base');
    expect(coastalScene.coastal.some((feature) => feature.kind === 'sea')).toBe(true);
    expect(inlandScene.templateId).toBe('urban-base');
    expect(inlandScene.coastal).toHaveLength(0);
  });

  it('no exporta edificios fuera de la escena ni duplica identificadores', () => {
    const pkg = generateSettlement('cu-guantanamo-baracoa');
    const scene = exportSettlementScene(pkg);
    const ids = new Set<string>();
    for (const item of [
      ...scene.roads,
      ...scene.parks,
      ...scene.buildings,
      ...scene.interactionPoints,
    ]) {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
    }
  });

  it('un cambio en el paquete cambia el hash del paquete de escenas', () => {
    const pkg = generateSettlement('cu-las-tunas-puerto-padre');
    const bundle = exportSceneBundle('31', [pkg]);
    const variant = exportSceneBundle('31', [
      generateSettlement('cu-las-tunas-puerto-padre', { seed: 99 }),
    ]);
    expect(bundle.contentHash).not.toBe(variant.contentHash);
    expect(contentHash(bundle.scenes[0]! as never)).toHaveLength(64);
  });
});
