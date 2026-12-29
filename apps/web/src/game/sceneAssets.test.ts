import { describe, expect, it, vi } from 'vitest';
import type Phaser from 'phaser';
import { GAME_ASSET_LIST, GAME_ASSETS, INTERIOR_ASSET_LIST, metadataKey } from './assets';
import {
  assetLoadFailures,
  loadedAssetCount,
  preloadGameAssets,
  preloadInteriorAssets,
  releaseInteriorAssets,
} from './sceneAssets';

function fakeScene(options: { failFirst?: readonly string[] } = {}) {
  const textures = new Map<string, string>();
  const json = new Map<string, unknown>();
  const failFirst = new Set(options.failFirst ?? []);
  let errorListener: ((file: { key?: string }) => void) | null = null;
  const load = {
    listenerCount: () => (errorListener === null ? 0 : 1),
    on: (event: string, callback: (file: { key?: string }) => void) => {
      if (event === 'loaderror') errorListener = callback;
    },
    image: vi.fn((key: string, url: string) => {
      // Primer intento fallido: el recurso no queda en la caché de texturas.
      if (failFirst.delete(key)) return;
      textures.set(key, url);
    }),
    json: vi.fn((key: string) => {
      if (failFirst.delete(key)) return;
      json.set(key, {});
    }),
  };
  const scene = {
    textures: {
      exists: (key: string) => textures.has(key),
      remove: (key: string) => textures.delete(key),
    },
    cache: {
      json: {
        get: (key: string) => json.get(key),
        remove: (key: string) => json.delete(key),
      },
    },
    load,
  };
  return {
    scene: scene as unknown as Phaser.Scene,
    load,
    textures,
    json,
    triggerError: (key: string) => errorListener?.({ key }),
  };
}

describe('precarga, diagnóstico y liberación de assets de Phaser', () => {
  it('pide cada imagen y JSON del mundo una sola vez y cuenta los recursos cargados', () => {
    const { scene, load } = fakeScene();
    expect(GAME_ASSET_LIST.length).toBe(7);
    preloadGameAssets(scene);
    expect(load.image).toHaveBeenCalledTimes(GAME_ASSET_LIST.length);
    expect(load.json).toHaveBeenCalledTimes(GAME_ASSET_LIST.length);
    expect(loadedAssetCount(scene)).toBe(GAME_ASSET_LIST.length);

    // Reentrada a la escena: lo ya cargado en el TextureManager no se vuelve a pedir.
    const before = load.image.mock.calls.length;
    preloadGameAssets(scene);
    expect(load.image).toHaveBeenCalledTimes(before);
  });

  it('el grupo de interiores es perezoso: no se pide con el mundo y se libera al salir', () => {
    const { scene, load, textures, json } = fakeScene();
    preloadGameAssets(scene);
    expect(load.image).not.toHaveBeenCalledWith(GAME_ASSETS.interiors.key, expect.anything());
    expect(textures.has(GAME_ASSETS.interiors.key)).toBe(false);

    preloadInteriorAssets(scene);
    expect(load.image).toHaveBeenCalledWith(GAME_ASSETS.interiors.key, GAME_ASSETS.interiors.image);
    expect(INTERIOR_ASSET_LIST.map((asset) => asset.key)).toEqual([GAME_ASSETS.interiors.key]);
    expect(loadedAssetCount(scene, INTERIOR_ASSET_LIST)).toBe(1);

    releaseInteriorAssets(scene);
    expect(textures.has(GAME_ASSETS.interiors.key)).toBe(false);
    expect(json.has(metadataKey(GAME_ASSETS.interiors.key))).toBe(false);
    // El mundo sigue intacto.
    expect(textures.has(GAME_ASSETS.terrain.key)).toBe(true);
    expect(json.has(metadataKey(GAME_ASSETS.terrain.key))).toBe(true);
  });

  it('libera y vuelve a pedir el atlas interior en diez ciclos sin retener textura ni metadatos', () => {
    const { scene, load, textures, json } = fakeScene();
    preloadGameAssets(scene);
    const imagesBefore = load.image.mock.calls.length;
    const jsonBefore = load.json.mock.calls.length;
    for (let cycle = 1; cycle <= 10; cycle += 1) {
      preloadInteriorAssets(scene);
      expect(textures.has(GAME_ASSETS.interiors.key)).toBe(true);
      expect(json.has(metadataKey(GAME_ASSETS.interiors.key))).toBe(true);
      releaseInteriorAssets(scene);
      expect(textures.has(GAME_ASSETS.interiors.key)).toBe(false);
      expect(json.has(metadataKey(GAME_ASSETS.interiors.key))).toBe(false);
    }
    // Cada entrada pide de nuevo solo el recurso interior; el mundo no se toca.
    expect(load.image.mock.calls.length - imagesBefore).toBe(10);
    expect(load.json.mock.calls.length - jsonBefore).toBe(10);
    expect(loadedAssetCount(scene)).toBe(GAME_ASSET_LIST.length);
  });

  it('registra fallos de carga sin lanzar y mantiene el fallback disponible', () => {
    const { scene, triggerError } = fakeScene();
    preloadGameAssets(scene);
    expect(assetLoadFailures(scene)).toEqual([]);
    triggerError('game:terrain');
    triggerError('game:props:meta');
    expect(assetLoadFailures(scene)).toEqual(['game:terrain', 'game:props:meta']);
    expect(metadataKey('game:terrain')).toBe('game:terrain:meta');
    expect(loadedAssetCount(scene)).toBe(GAME_ASSET_LIST.length);
  });

  it('un reintento exitoso borra el fallo anterior y conserva solo los fallos actuales', () => {
    const { scene, triggerError } = fakeScene({
      failFirst: ['game:terrain', metadataKey('game:terrain')],
    });
    preloadGameAssets(scene);
    // El primer intento no deja textura ni metadatos y notifica loaderror.
    triggerError('game:terrain');
    triggerError(metadataKey('game:terrain'));
    expect(assetLoadFailures(scene)).toEqual(['game:terrain', 'game:terrain:meta']);

    // Segundo intento: los dos recursos faltantes se piden y ahora cargan.
    preloadGameAssets(scene);
    expect(assetLoadFailures(scene)).toEqual([]);
    expect(loadedAssetCount(scene)).toBe(GAME_ASSET_LIST.length);

    // Un fallo nuevo del intento actual sí aparece en el diagnóstico.
    triggerError('game:props');
    expect(assetLoadFailures(scene)).toEqual(['game:props']);

    // Tercer intento desde cero tampoco arrastra el fallo recuperado.
    preloadGameAssets(scene);
    expect(assetLoadFailures(scene)).toEqual([]);
  });
});
