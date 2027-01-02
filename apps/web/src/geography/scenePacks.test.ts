import { describe, expect, it } from 'vitest';
import { getTerritory } from '@nemesis/territory';
import {
  blockingFindings,
  parseSceneConfig,
  validateSceneConfig,
} from '../game/territory/sceneModel';
import { loadProvinceScenePack, scenePackCodes } from './scenePacks';

describe('paquetes de escena provinciales', () => {
  it('cubre las 16 provincias y los 168 municipios', async () => {
    const codes = scenePackCodes();
    expect(codes).toHaveLength(16);
    let scenes = 0;
    const sceneIds = new Set<string>();
    for (const code of codes) {
      const bundle = await loadProvinceScenePack(code);
      expect(bundle.provinceCode).toBe(code);
      scenes += bundle.scenes.length;
      for (const scene of bundle.scenes) {
        expect(sceneIds.has(scene.sceneId)).toBe(false);
        sceneIds.add(scene.sceneId);
      }
    }
    expect(scenes).toBe(168);
    expect(sceneIds.size).toBe(168);
  });

  it('todas las escenas pasan el validador compartido sin errores', async () => {
    const problems: string[] = [];
    for (const code of scenePackCodes()) {
      const bundle = await loadProvinceScenePack(code);
      for (const scene of bundle.scenes) {
        const parsed = parseSceneConfig(scene);
        if (!parsed.ok) {
          problems.push(`${scene.sceneId}: ${parsed.findings.map((item) => item.code).join(',')}`);
          continue;
        }
        const blocking = blockingFindings(validateSceneConfig(parsed.config));
        if (blocking.length > 0) {
          problems.push(`${scene.sceneId}: ${blocking.map((item) => item.code).join(',')}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('cada escena declara un territorio administrativo existente', async () => {
    for (const code of scenePackCodes()) {
      const bundle = await loadProvinceScenePack(code);
      for (const scene of bundle.scenes) {
        expect(scene.synthetic).toBe(true);
        const territory = getTerritory(scene.territoryId);
        expect(territory).not.toBeNull();
        expect(['municipality', 'special-municipality']).toContain(territory?.type);
      }
    }
  });

  it('cada escena tiene calles, edificios y puntos interactivos utilizables', async () => {
    const bundle = await loadProvinceScenePack('23');
    for (const scene of bundle.scenes) {
      expect(scene.roads.length).toBeGreaterThan(0);
      expect(scene.buildings.length).toBeGreaterThan(0);
      expect(scene.interactionPoints.length).toBeGreaterThan(0);
      const ids = new Set(scene.buildings.map((building) => building.id));
      for (const point of scene.interactionPoints) {
        expect(ids.has(point.locationId)).toBe(true);
        expect(point.radius).toBeGreaterThan(0);
      }
    }
  });

  it('rechaza un paquete manipulado', async () => {
    const bundle = await loadProvinceScenePack('23');
    const tampered = { ...bundle, contentHash: '0'.repeat(64) };
    const { verifySceneBundle } = await import('@nemesis/geography');
    expect(verifySceneBundle(tampered)).toBe(false);
  });
});
