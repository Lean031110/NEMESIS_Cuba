import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { GAME_ASSET_LIST, metadataKey } from './assets';
import { assetLoadFailures, loadedAssetCount, preloadGameAssets } from './sceneAssets';

function fakeScene() {
  const loaded = new Set<string>();
  const json = new Map<string, unknown>();
  let errorListener: ((file: { key?: string }) => void) | null = null;
  const load = {
    listenerCount: () => (errorListener === null ? 0 : 1),
    on: (event: string, callback: (file: { key?: string }) => void) => {
      if (event === 'loaderror') errorListener = callback;
    },
    image: vi.fn(),
    json: vi.fn(),
  };
  const scene = {
    textures: { exists: (key: string) => loaded.has(key) },
    cache: { json: { get: (key: string) => json.get(key) } },
    load,
  };
  return {
    scene: scene as unknown as Phaser.Scene,
    load,
    loaded,
    triggerError: (key: string) => errorListener?.({ key }),
  };
}

describe('precarga y diagnóstico de assets de Phaser', () => {
  it('pide cada imagen y JSON una sola vez y cuenta los recursos cargados', () => {
    const { scene, load, loaded } = fakeScene();
    preloadGameAssets(scene);
    expect(load.image).toHaveBeenCalledTimes(GAME_ASSET_LIST.length);
    expect(load.json).toHaveBeenCalledTimes(GAME_ASSET_LIST.length);
    expect(loadedAssetCount(scene)).toBe(0);

    for (const asset of GAME_ASSET_LIST) loaded.add(asset.key);
    expect(loadedAssetCount(scene)).toBe(GAME_ASSET_LIST.length);

    // Reentrada a la escena: lo ya cargado en el TextureManager no se vuelve a pedir.
    preloadGameAssets(scene);
    expect(load.image).toHaveBeenCalledTimes(GAME_ASSET_LIST.length);
  });

  it('registra fallos de carga sin lanzar y mantiene el fallback disponible', () => {
    const { scene, triggerError } = fakeScene();
    preloadGameAssets(scene);
    expect(assetLoadFailures(scene)).toEqual([]);
    triggerError('game:terrain');
    triggerError('game:props:meta');
    expect(assetLoadFailures(scene)).toEqual(['game:terrain', 'game:props:meta']);
    expect(loadedAssetCount(scene)).toBe(0);
    expect(metadataKey('game:terrain')).toBe('game:terrain:meta');
  });
});
