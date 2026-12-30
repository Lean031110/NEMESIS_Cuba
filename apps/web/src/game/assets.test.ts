import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_GAME_ASSET_LIST,
  GAME_ASSET_LIST,
  GAME_ASSETS,
  INTERIOR_ASSET_LIST,
  metadataKey,
} from './assets';

describe('catálogo de assets de juego', () => {
  it('expone claves estables y metadatos para cada atlas de ejecución', () => {
    expect(GAME_ASSET_LIST.length).toBe(7);
    expect(INTERIOR_ASSET_LIST.length).toBe(1);
    expect(ALL_GAME_ASSET_LIST.length).toBe(8);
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
    expect(GAME_ASSETS.interiors.key).toBe('game:interiors');
    expect(GAME_ASSETS.effects.key).toBe('game:effects');
    expect(GAME_ASSETS.icons.key).toBe('game:icons');
  });

  it('cada URL literal apunta a un PNG y metadatos reales con licencia de assets', () => {
    for (const asset of ALL_GAME_ASSET_LIST) {
      const imagePath = fileURLToPath(asset.image);
      const metadataPath = fileURLToPath(asset.metadata);
      expect(existsSync(imagePath), `falta ${imagePath}`).toBe(true);
      expect(existsSync(metadataPath), `falta ${metadataPath}`).toBe(true);
      const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
      expect(metadata.image).toBe(basename(imagePath));
      expect(metadata.license?.id).toBe('LicenseRef-Nemesis-Cuba-Assets-1.0');
      expect(metadata.license?.file).toBe('LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md');
      expect(Array.isArray(metadata.frames)).toBe(true);
      expect(metadata.cell?.width).toBeGreaterThan(0);
      expect(metadata.grid?.columns).toBeGreaterThan(0);
    }
  });

  it('los prefabs compartidos buildings-community-v002 cubren los arquetipos del piloto', () => {
    const metadata = JSON.parse(
      readFileSync(fileURLToPath(GAME_ASSETS.buildings.metadata), 'utf8'),
    );
    expect(metadata.assetId).toBe('buildings-community-v002');
    const ids = new Set((metadata.frames as { id: string }[]).map((frame) => frame.id));
    for (const archetype of [
      'bodega',
      'consultorio',
      'escuela',
      'mercado',
      'casa',
      'delegacion',
      'parque',
    ]) {
      expect(ids.has(archetype), `falta el arquetipo ${archetype}`).toBe(true);
    }
  });
});
