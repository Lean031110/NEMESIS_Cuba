import { describe, expect, it } from 'vitest';
import {
  ASSET_LIBRARY,
  ASSET_LIBRARY_FORMAT,
  assetEntry,
  entriesByCategory,
  integratedAssetIds,
  parseAssetLibrary,
  prefabFootprint,
} from './library';

describe('biblioteca de recursos del motor', () => {
  it('carga el manifiesto generado con su hash de contenido', () => {
    expect(ASSET_LIBRARY.format).toBe(ASSET_LIBRARY_FORMAT);
    expect(ASSET_LIBRARY.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(ASSET_LIBRARY.entries.length).toBe(23);
  });

  it('no repite ids y cada entrada declara una textura resoluble', () => {
    const ids = integratedAssetIds();
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of ASSET_LIBRARY.entries) {
      expect(['approved', 'integrated']).toContain(entry.review);
      if (entry.texture.type === 'code-drawn') {
        expect(entry.texture.key).toBe(entry.assetId);
      }
      expect(entry.anchor !== null || entry.anchorRule !== null).toBe(true);
    }
  });

  it('resuelve prefabs integrados y no inventa huellas', () => {
    const bodega = assetEntry('prefab-bodega');
    expect(bodega?.category).toBe('building');
    expect(bodega?.texture).toEqual({ type: 'code-drawn', key: 'prefab-bodega' });
    expect(prefabFootprint('prefab-bodega')).toBeNull();
    expect(assetEntry('prefab-inexistente')).toBeNull();
  });

  it('solo expone categorías integradas: los generadores pendientes no llegan al juego', () => {
    expect(entriesByCategory('terrain').map((entry) => entry.assetId)).toEqual([
      'coastal-procedural',
    ]);
    expect(entriesByCategory('vegetation')).toEqual([]);
    expect(entriesByCategory('prop').map((entry) => entry.assetId)).toEqual([
      'prefab-parque',
      'street-prop-procedural',
    ]);
  });

  it('rechaza manifiestos inválidos antes de llegar a Phaser', () => {
    expect(parseAssetLibrary(null).ok).toBe(false);
    expect(parseAssetLibrary({ format: 'otro', entries: [] }).ok).toBe(false);
    const duplicated = {
      format: ASSET_LIBRARY_FORMAT,
      contentHash: 'a'.repeat(64),
      contentVersion: '1',
      entries: [ASSET_LIBRARY.entries[0], ASSET_LIBRARY.entries[0]],
    };
    const result = parseAssetLibrary(duplicated);
    expect(result.ok).toBe(false);
    expect(result.problems.join(' ')).toContain('duplicado');
  });
});
