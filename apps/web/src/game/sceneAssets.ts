/**
 * Precarga y diagnóstico de assets de Phaser.
 *
 * Cada recurso se pide una sola vez por clave. Un fallo de carga no detiene la
 * escena: se registra en `scene.loadFailures` y el renderizador usa el dibujo
 * geométrico de emergencia.
 */
import type Phaser from 'phaser';
import { GAME_ASSET_LIST, metadataKey } from './assets';

const failures = new WeakMap<Phaser.Scene, string[]>();

export function preloadGameAssets(scene: Phaser.Scene): void {
  const list: string[] = [];
  failures.set(scene, list);
  if (!scene.load.listenerCount('loaderror')) {
    scene.load.on('loaderror', (file: { key?: string }) => {
      list.push(file.key ?? 'unknown');
    });
  }
  for (const asset of GAME_ASSET_LIST) {
    if (!scene.textures.exists(asset.key)) scene.load.image(asset.key, asset.image);
    if (scene.cache.json.get(metadataKey(asset.key)) === undefined) {
      scene.load.json(metadataKey(asset.key), asset.metadata);
    }
  }
}

export function assetLoadFailures(scene: Phaser.Scene): readonly string[] {
  return failures.get(scene) ?? [];
}

export function loadedAssetCount(scene: Phaser.Scene): number {
  return GAME_ASSET_LIST.filter((asset) => scene.textures.exists(asset.key)).length;
}
