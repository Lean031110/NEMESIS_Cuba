import { describe, expect, it } from 'vitest';
import { GAME_ASSET_LIST, GAME_ASSETS, metadataKey } from './assets';

describe('catálogo de assets de juego', () => {
  it('expone claves estables y metadatos para cada atlas de ejecución', () => {
    expect(GAME_ASSET_LIST.length).toBeGreaterThanOrEqual(5);
    const keys = new Set<string>();
    for (const asset of GAME_ASSET_LIST) {
      expect(asset.key).toMatch(/^game:/);
      expect(keys.has(asset.key)).toBe(false);
      keys.add(asset.key);
      expect(asset.image).toMatch(/\.png$/);
      expect(asset.metadata).toMatch(/\.json$/);
      expect(metadataKey(asset.key)).toBe(`${asset.key}:meta`);
    }
    expect(GAME_ASSETS.terrain.key).toBe('game:terrain');
    expect(GAME_ASSETS.citizens.key).toBe('game:citizens');
  });
});
