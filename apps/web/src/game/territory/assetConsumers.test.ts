/**
 * Contrato de consumo de los atlas usados por la escena del piloto.
 *
 * Lee los metadatos JSON reales generados por `tools/asset-production/produce.mjs`
 * y comprueba que los frames que pide el renderizador (autotiling del terreno,
 * props, prefabs, ciudadanos y vehículos) existen en el atlas. Si se renombra
 * un frame o se rompe el atlas, esta prueba falla antes de abrir Phaser.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../../../..', import.meta.url);
const metadataOf = (relativePath: string) =>
  JSON.parse(readFileSync(new URL(relativePath, root), 'utf8'));

describe('contrato de frames de los atlas del piloto', () => {
  it('terrain-caribbean-v002: centros 0-3 y las 16 máscaras de cada material', () => {
    const metadata = metadataOf('assets/generated/tilesets/caribbean-terrain-v002.json');
    expect(metadata.families).toHaveLength(15);
    const frames = new Set((metadata.frames as { id: string }[]).map((frame) => frame.id));
    for (const id of ['grass', 'dirt', 'sidewalk', 'asphalt', 'water', 'sand', 'shore']) {
      expect(frames.has(id)).toBe(true);
    }
    for (const family of metadata.families as {
      centerColumns: number[];
      maskColumns: Record<string, number>;
    }[]) {
      expect(family.centerColumns).toHaveLength(4);
      expect(Object.keys(family.maskColumns).sort()).toEqual(
        Array.from({ length: 16 }, (_, index) => String(index)).sort(),
      );
    }
  });

  it('props-urban-v002: los siete props consumidos existen en el atlas', () => {
    const metadata = metadataOf('assets/generated/props/urban-props-v002.json');
    const ids = new Set((metadata.frames as { id: string }[]).map((frame) => frame.id));
    for (const id of [
      'palm-large',
      'palm-small',
      'street-lamp',
      'laundry-line',
      'crate',
      'market-stall',
      'domino-table',
    ]) {
      expect(ids.has(id), `falta el prop ${id}`).toBe(true);
    }
    expect(metadata.frames).toHaveLength(24);
  });

  it('buildings-community-v002: arquetipos del piloto y categorías VIS-001 presentes', () => {
    const metadata = metadataOf('assets/generated/buildings/community-prefabs-v002.json');
    const ids = new Set((metadata.frames as { id: string }[]).map((frame) => frame.id));
    for (const id of [
      'bodega',
      'consultorio',
      'escuela',
      'mercado',
      'casa',
      'delegacion',
      'parque',
      'vivienda-economy',
      'vivienda-standard',
      'vivienda-family',
      'vivienda-upper',
      'vivienda-luxury',
    ]) {
      expect(ids.has(id), `falta el prefab ${id}`).toBe(true);
    }
  });

  it('characters-citizens-v002: estados idle/walk integrados y estados preparados', () => {
    const metadata = metadataOf('assets/generated/characters/citizens-atlas-v002.json');
    expect(metadata.pivot).toEqual({ x: 8, y: 23 });
    expect(metadata.idleByFacing).toEqual({ south: 0, north: 6, east: 10, west: 14 });
    expect(metadata.preparedStates).toEqual(['interact', 'sit', 'phone']);
    for (const name of ['idle', 'walk-south', 'walk-north', 'walk-east', 'walk-west']) {
      expect(metadata.frameLayout[name].length).toBeGreaterThan(0);
    }
    const animationNames = (metadata.animations as { name: string }[]).map((entry) => entry.name);
    for (const name of ['idle', 'walk-south', 'walk-north', 'walk-east', 'walk-west']) {
      expect(animationNames).toContain(name);
    }
  });

  it('vehicles-cuban-v001: almendrón y cuatro orientaciones declaradas', () => {
    const metadata = metadataOf('assets/generated/vehicles/vehicles-v001.json');
    const almendron = (metadata.frames as { id: string; orientations: string[] }[]).find(
      (frame) => frame.id === 'almendron',
    );
    expect(almendron).toBeDefined();
    expect(almendron?.orientations).toEqual(['south', 'east', 'north', 'west']);
    expect(metadata.frames).toHaveLength(8);
  });
});
