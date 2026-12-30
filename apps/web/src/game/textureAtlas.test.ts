import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import {
  atlasRowFor,
  ensureAtlasFrames,
  frameIndexFor,
  readAtlas,
  type AtlasMetadata,
} from './textureAtlas';

function terrainMetadata(): AtlasMetadata {
  return {
    schema: 'nemesis.terrain-tileset/1',
    cell: { width: 16, height: 16 },
    grid: { columns: 20, rows: 1 },
    frames: [{ id: 'grass', row: 0, frame: 0 }],
    families: [
      {
        id: 'grass',
        row: 0,
        centerColumns: [0, 1, 2, 3],
        maskColumns: Object.fromEntries(
          Array.from({ length: 16 }, (_, mask) => [String(mask), 4 + mask]),
        ),
      },
    ],
  };
}

function fakeScene(metadata: Record<string, unknown>, textureKeys: string[] = ['game:terrain']) {
  const textures = new Map(
    textureKeys.map((key) => {
      const frames = new Set<string>(['__BASE']);
      const texture = {
        frames,
        addCalls: 0,
        has: (name: string) => frames.has(name),
        add: (name: string) => {
          texture.addCalls += 1;
          frames.add(name);
          return null;
        },
      };
      return [key, texture] as const;
    }),
  );
  const json = new Map(Object.entries(metadata));
  const scene = {
    cache: {
      json: {
        get: (key: string) => json.get(key),
      },
    },
    textures: {
      exists: (key: string) => textures.has(key),
      get: (key: string) => textures.get(key),
    },
  };
  return { scene: scene as unknown as Phaser.Scene, textures };
}

describe('registro de frames de atlas', () => {
  it('registra centros, máscaras 0-15 y filas una sola vez por escena', () => {
    const { scene, textures } = fakeScene({ 'game:terrain:meta': terrainMetadata() });
    expect(ensureAtlasFrames(scene, 'game:terrain')).toBe(true);
    const texture = textures.get('game:terrain');
    expect(texture?.has('grass:center:0')).toBe(true);
    expect(texture?.has('grass:center:3')).toBe(true);
    expect(texture?.has('grass:mask:0')).toBe(true);
    expect(texture?.has('grass:mask:15')).toBe(true);
    expect(texture?.has('0:19')).toBe(true);
    const calls = texture?.addCalls ?? 0;
    expect(calls).toBeGreaterThan(20);

    // Reentrada a la escena: no duplica frames ni vuelve a añadirlos.
    expect(ensureAtlasFrames(scene, 'game:terrain')).toBe(true);
    expect(texture?.addCalls).toBe(calls);

    const atlas = readAtlas(scene, 'game:terrain');
    expect(atlasRowFor(atlas, 'grass')).toBe(0);
    expect(frameIndexFor(atlas, 'grass')).toBe(0);
    expect(atlasRowFor(atlas, 'inexistente')).toBeNull();
  });

  it('sin textura o sin metadatos devuelve fallback en lugar de romper', () => {
    const missingTexture = fakeScene({ 'game:terrain:meta': terrainMetadata() }, []);
    expect(ensureAtlasFrames(missingTexture.scene, 'game:terrain')).toBe(false);

    const missingMetadata = fakeScene({});
    expect(ensureAtlasFrames(missingMetadata.scene, 'game:terrain')).toBe(false);
    expect(readAtlas(missingMetadata.scene, 'game:terrain')).toBeNull();
    expect(atlasRowFor(null, 'grass')).toBeNull();
    expect(frameIndexFor(null, 'grass')).toBeNull();
  });

  it('ignora metadatos con forma inválida', () => {
    const { scene } = fakeScene({ 'game:terrain:meta': { schema: 'x' } });
    expect(readAtlas(scene, 'game:terrain')).toBeNull();
    expect(ensureAtlasFrames(scene, 'game:terrain')).toBe(false);
  });
});
