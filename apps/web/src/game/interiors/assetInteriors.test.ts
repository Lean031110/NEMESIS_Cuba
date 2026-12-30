import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import { GAME_ASSETS, INTERIOR_ASSET_LIST, metadataKey } from '../assets';
import { preloadInteriorAssets, releaseInteriorAssets } from '../sceneAssets';
import { ensureAtlasFrames, readAtlas } from '../textureAtlas';
import {
  FURNITURE_SPECS,
  INTERIOR_TEMPLATE_IDS,
  INTERIORS_FRAME_IDS_USED,
  planInteriorFurniture,
} from './interiorTemplates';

interface PngImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs') as { PNG: { sync: { read: (bytes: Buffer) => PngImage } } };

const furnitureJsonUrl = new URL(
  '../../../../../assets/generated/interiors/furniture-atlas-v001.json',
  import.meta.url,
);
const furniturePngUrl = new URL(
  '../../../../../assets/generated/interiors/furniture-atlas-v001.png',
  import.meta.url,
);

const metadata = JSON.parse(readFileSync(furnitureJsonUrl, 'utf8')) as {
  assetId: string;
  cell: { width: number; height: number };
  grid: { columns: number; rows: number };
  frames: { id: string; frame: number }[];
};
const png = PNG.sync.read(readFileSync(furniturePngUrl));

function opaque(column: number, row: number): boolean {
  for (let y = 0; y < metadata.cell.height; y += 1) {
    for (let x = 0; x < metadata.cell.width; x += 1) {
      const offset =
        ((row * metadata.cell.height + y) * png.width + column * metadata.cell.width + x) * 4;
      if (png.data[offset + 3] !== 0) return true;
    }
  }
  return false;
}

/** Escena mínima con texturas y caché reales en memoria. */
function fakeInteriorScene(options: { withAtlas?: boolean } = {}) {
  const textures = new Map<string, Set<string>>();
  const json = new Map<string, unknown>();
  textures.set(GAME_ASSETS.terrain.key, new Set(['__BASE']));
  json.set(metadataKey(GAME_ASSETS.terrain.key), { schema: 'terrain' });
  if (options.withAtlas !== false) {
    textures.set(GAME_ASSETS.interiors.key, new Set(['__BASE']));
    json.set(metadataKey(GAME_ASSETS.interiors.key), metadata);
  }
  const loadedImages: string[] = [];
  const loadedJson: string[] = [];
  const scene = {
    load: {
      listenerCount: () => 1,
      on: () => undefined,
      image: (key: string) => {
        loadedImages.push(key);
        textures.set(key, new Set(['__BASE']));
      },
      json: (key: string) => {
        loadedJson.push(key);
        json.set(key, { schema: 'simulated' });
      },
    },
    textures: {
      exists: (key: string) => textures.has(key),
      remove: (key: string) => textures.delete(key),
      get: (key: string) => {
        const frames = textures.get(key);
        if (frames === undefined) throw new Error(`textura ausente: ${key}`);
        return {
          has: (name: string) => frames.has(name),
          add: (name: string) => frames.add(name),
        };
      },
    },
    cache: {
      json: {
        get: (key: string) => json.get(key),
        remove: (key: string) => json.delete(key),
      },
    },
  };
  return {
    scene: scene as unknown as Phaser.Scene,
    textures,
    json,
    loadedImages,
    loadedJson,
  };
}

describe('consumidor real: interiores-furniture-v001', () => {
  it('declara el recurso de mobiliario en el grupo perezoso de interiores', () => {
    expect(metadata.assetId).toBe('interiors-furniture-v001');
    expect(INTERIOR_ASSET_LIST.map((asset) => asset.key)).toEqual(['game:interiors']);
    expect(GAME_ASSETS.interiors.key).toBe('game:interiors');
    expect(INTERIORS_FRAME_IDS_USED).toHaveLength(24);
  });

  it('cada mueble de las plantillas tiene frame registrado y píxeles reales', () => {
    const { scene, textures } = fakeInteriorScene();
    expect(ensureAtlasFrames(scene, GAME_ASSETS.interiors.key)).toBe(true);
    const frames = textures.get(GAME_ASSETS.interiors.key)!;
    for (const id of INTERIOR_TEMPLATE_IDS) {
      for (const plan of planInteriorFurniture(id)) {
        const frame = String(plan.spec.frame);
        expect(frames.has(frame), `frame no registrado: ${id}/${plan.placement.id}`).toBe(true);
        const column = plan.spec.frame % metadata.grid.columns;
        const row = Math.floor(plan.spec.frame / metadata.grid.columns);
        expect(opaque(column, row), `celda vacía para ${plan.placement.id}`).toBe(true);
        const entry = metadata.frames.find((item) => item.id === plan.placement.id);
        expect(entry?.frame).toBe(plan.spec.frame);
      }
    }
    expect(readAtlas(scene, GAME_ASSETS.interiors.key)?.frames.length).toBe(24);
  });

  it('sin atlas usa el plan geométrico de respaldo y no lanza', () => {
    const { scene } = fakeInteriorScene({ withAtlas: false });
    expect(ensureAtlasFrames(scene, GAME_ASSETS.interiors.key)).toBe(false);
    expect(readAtlas(scene, GAME_ASSETS.interiors.key)).toBeNull();
    const plans = planInteriorFurniture('bodega');
    expect(plans.length).toBeGreaterThan(5);
    for (const plan of plans) {
      expect(plan.x).toBeGreaterThan(0);
      expect(plan.y).toBeGreaterThan(0);
      expect(Number.isFinite(plan.spec.footprint.width)).toBe(true);
    }
  });

  it('la carga es perezosa y la descarga elimina solo el mobiliario interior', () => {
    const { scene, textures, json, loadedImages, loadedJson } = fakeInteriorScene({
      withAtlas: false,
    });
    preloadInteriorAssets(scene);
    expect(loadedImages).toEqual([GAME_ASSETS.interiors.key]);
    expect(loadedJson).toEqual([metadataKey(GAME_ASSETS.interiors.key)]);
    // La precarga simulada deja la textura y los metadatos en caché.
    expect(textures.has(GAME_ASSETS.interiors.key)).toBe(true);
    expect(textures.has(GAME_ASSETS.terrain.key)).toBe(true);
    // Al salir se elimina el mobiliario y se conserva el terreno del barrio.
    releaseInteriorAssets(scene);
    expect(textures.has(GAME_ASSETS.interiors.key)).toBe(false);
    expect(json.has(metadataKey(GAME_ASSETS.interiors.key))).toBe(false);
    expect(textures.has(GAME_ASSETS.terrain.key)).toBe(true);
    expect(json.has(metadataKey(GAME_ASSETS.terrain.key))).toBe(true);
    // Reentrar vuelve a pedir el atlas, una sola vez.
    preloadInteriorAssets(scene);
    expect(loadedImages).toHaveLength(2);
  });

  it('los specs de las plantillas cubren todo el atlas de muebles', () => {
    expect(Object.keys(FURNITURE_SPECS)).toHaveLength(24);
  });
});
