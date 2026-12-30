/**
 * Precarga, diagnóstico y liberación de assets de Phaser.
 *
 * Cada recurso se pide una sola vez por clave y por grupo. Un fallo de carga
 * no detiene la escena: se registra en `scene.loadFailures` y el renderizador
 * usa el dibujo geométrico de emergencia.
 *
 * El grupo `interior` es perezoso: `preloadInteriorAssets` carga solo el
 * mobiliario al entrar en un edificio y `releaseInteriorAssets` elimina la
 * textura y sus metadatos al salir para no retener memoria en dispositivos
 * modestos. El terreno compartido no se libera porque sigue en el barrio.
 */
import type Phaser from 'phaser';
import { GAME_ASSET_LIST, INTERIOR_ASSET_LIST, metadataKey, type GameAssetEntry } from './assets';
import { forgetAtlas } from './textureAtlas';

const failures = new WeakMap<Phaser.Scene, string[]>();

function failuresFor(scene: Phaser.Scene): string[] {
  let list = failures.get(scene);
  if (list === undefined) {
    list = [];
    failures.set(scene, list);
  }
  return list;
}

function preloadEntries(scene: Phaser.Scene, entries: readonly GameAssetEntry[]): void {
  const list = failuresFor(scene);
  // Un nuevo intento de carga de un recurso borra su fallo anterior. Así un
  // error recuperado no sigue apareciendo en el diagnóstico ni un fallo de
  // una visita previa contamina la siguiente.
  for (const asset of entries) {
    for (const key of [asset.key, metadataKey(asset.key)]) {
      const index = list.indexOf(key);
      if (index !== -1) list.splice(index, 1);
    }
  }
  if (!scene.load.listenerCount('loaderror')) {
    scene.load.on('loaderror', (file: { key?: string }) => {
      const current = failuresFor(scene);
      const key = file.key ?? 'unknown';
      if (!current.includes(key)) current.push(key);
    });
  }
  for (const asset of entries) {
    if (!scene.textures.exists(asset.key)) scene.load.image(asset.key, asset.image);
    if (scene.cache.json.get(metadataKey(asset.key)) === undefined) {
      scene.load.json(metadataKey(asset.key), asset.metadata);
    }
  }
}

export function preloadGameAssets(scene: Phaser.Scene): void {
  preloadEntries(scene, GAME_ASSET_LIST);
}

export function preloadInteriorAssets(scene: Phaser.Scene): void {
  preloadEntries(scene, INTERIOR_ASSET_LIST);
}

/**
 * Elimina textura y metadatos de un grupo para no retenerlos. Es seguro
 * llamarlo si el recurso nunca cargó o ya no existe.
 */
export function releaseEntries(scene: Phaser.Scene, entries: readonly GameAssetEntry[]): void {
  for (const asset of entries) {
    try {
      if (scene.textures.exists(asset.key)) scene.textures.remove(asset.key);
      forgetAtlas(scene, asset.key);
    } catch {
      // El gestor de texturas puede haberse apagado con la escena.
    }
    try {
      if (scene.cache.json.get(metadataKey(asset.key)) !== undefined) {
        scene.cache.json.remove(metadataKey(asset.key));
      }
    } catch {
      // La caché puede no tener `remove` en dobles de prueba mínimos.
    }
  }
}

/** Libera el mobiliario de interiores al salir del edificio. */
export function releaseInteriorAssets(scene: Phaser.Scene): void {
  releaseEntries(scene, INTERIOR_ASSET_LIST);
}

export function assetLoadFailures(scene: Phaser.Scene): readonly string[] {
  return failuresFor(scene);
}

export function loadedAssetCount(
  scene: Phaser.Scene,
  entries: readonly GameAssetEntry[] = GAME_ASSET_LIST,
): number {
  return entries.filter((asset) => scene.textures.exists(asset.key)).length;
}
