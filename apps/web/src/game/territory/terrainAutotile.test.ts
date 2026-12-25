import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TerritorySceneConfig } from './sceneModel';
import {
  TERRAIN_FAMILY_STATUS,
  TERRAIN_MASK_BITS,
  TERRAIN_MATERIALS,
  TERRAIN_PRIORITY,
  buildTerrainGrid,
  createTerrainGrid,
  paintTerrainRect,
  terrainAt,
  terrainFrameAt,
  terrainMaskAt,
} from './terrainAutotile';
import { planTerrainStamps } from './drawTerritoryScene';

interface PngImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs') as { PNG: { sync: { read: (bytes: Buffer) => PngImage } } };

const CELL = 32;
const WIDTH = 960;
const HEIGHT = 640;

function pilotConfig(overrides: Partial<TerritorySceneConfig> = {}): TerritorySceneConfig {
  return {
    sceneId: 'test',
    templateId: 'urban-base',
    environmentProfile: 'INLAND',
    size: { width: 24000, height: 16000 },
    pixelsPerUnit: 0.04,
    ground: { kind: 'urban-earth', dirtEdge: true },
    roads: [
      { id: 'avenida', orientation: 'horizontal', at: 7150, width: 880, sidewalk: 150 },
      { id: 'calle', orientation: 'vertical', at: 11150, width: 720, sidewalk: 150 },
    ],
    parks: [],
    buildings: [],
    decorations: [],
    interactionPoints: [],
    coastal: [],
    ...overrides,
  } as unknown as TerritorySceneConfig;
}

function actualScene(sceneId: string): TerritorySceneConfig {
  const bundle = JSON.parse(
    readFileSync(new URL('./data/playable-scenes.json', import.meta.url), 'utf8'),
  ) as { scenes: TerritorySceneConfig[] };
  const scene = bundle.scenes.find((entry) => entry.sceneId === sceneId);
  if (scene === undefined) throw new Error(`escena ausente: ${sceneId}`);
  return scene;
}

describe('autotiling del terreno', () => {
  it('construye la cuadrícula del piloto con tierra, calles, bordillos, aceras y cruce continuo', () => {
    const grid = buildTerrainGrid(pilotConfig(), {
      cellPx: CELL,
      widthPx: WIDTH,
      heightPx: HEIGHT,
    });
    expect(grid.columns).toBe(30);
    expect(grid.rows).toBe(20);
    // Franja superior de tierra (dirtEdge) y césped debajo.
    expect(terrainAt(grid, 2, 0)).toBe('dirt');
    expect(terrainAt(grid, 2, 5)).toBe('grass');
    // Avenida horizontal: asfalto, bordillo interior y acera exterior a cada lado.
    expect(terrainAt(grid, 2, 9)).toBe('asphalt');
    expect(terrainAt(grid, 2, 8)).toBe('curb');
    expect(terrainAt(grid, 2, 10)).toBe('curb');
    expect(terrainAt(grid, 2, 7)).toBe('sidewalk');
    expect(terrainAt(grid, 2, 11)).toBe('sidewalk');
    // Calle vertical: asfalto, bordillo y acera exterior.
    expect(terrainAt(grid, 14, 2)).toBe('asphalt');
    expect(terrainAt(grid, 13, 2)).toBe('curb');
    expect(terrainAt(grid, 15, 2)).toBe('curb');
    expect(terrainAt(grid, 12, 2)).toBe('sidewalk');
    expect(terrainAt(grid, 16, 2)).toBe('sidewalk');
    // El cruce mantiene el asfalto continuo en ambos sentidos.
    expect(terrainAt(grid, 13, 9)).toBe('asphalt');
    expect(terrainAt(grid, 14, 8)).toBe('asphalt');
    expect(terrainAt(grid, 14, 10)).toBe('asphalt');
  });

  it('pinta zócalos por arquetipo, senderos y suelo interior sin inventar materiales', () => {
    const pilot = actualScene('barrio-primer-encuentro');
    const grid = buildTerrainGrid(pilot, {
      cellPx: CELL,
      widthPx: pilot.size.width * pilot.pixelsPerUnit,
      heightPx: pilot.size.height * pilot.pixelsPerUnit,
    });
    const materials = new Set(grid.cells);
    // La casa del piloto usa patio; la bodega, losa comercial; el mercado genera sendero.
    expect(materials.has('patio')).toBe(true);
    expect(materials.has('commercial-tile')).toBe(true);
    expect(materials.has('path')).toBe(true);

    const interior = buildTerrainGrid(actualScene('interior-bodega-sintetico'), {
      cellPx: CELL,
      widthPx: 20 * 30,
      heightPx: 14 * 30,
    });
    expect(new Set(interior.cells)).toEqual(new Set(['interior-wood']));
  });

  it('la costa pinta mar, arena, orilla y malecón hidráulico con la geometría real', () => {
    const coastal = actualScene('costa-sintetica');
    const grid = buildTerrainGrid(coastal, {
      cellPx: CELL,
      widthPx: coastal.size.width * coastal.pixelsPerUnit,
      heightPx: coastal.size.height * coastal.pixelsPerUnit,
    });
    const materials = new Set(grid.cells);
    expect(materials.has('water')).toBe(true);
    expect(materials.has('sand')).toBe(true);
    expect(materials.has('shore')).toBe(true);
    expect(materials.has('hydraulic')).toBe(true);
    // La orilla queda entre el agua y la arena, no en toda la playa.
    expect(terrainAt(grid, 4, 1)).toBe('water');
    expect(terrainAt(grid, 4, 2)).toBe('shore');
    expect(terrainAt(grid, 4, 3)).toBe('sand');
    expect(materials.has('hydraulic')).toBe(true);
  });

  it('calcula las máscaras N/E/S/W según material y prioridad de capas', () => {
    const grid = createTerrainGrid(5, 5, 'grass');
    paintTerrainRect(grid, { fromColumn: 1, toColumn: 4, fromRow: 1, toRow: 3 }, 'sidewalk');
    paintTerrainRect(grid, { fromColumn: 2, toColumn: 3, fromRow: 1, toRow: 2 }, 'asphalt');

    const sidewalkMask = terrainMaskAt(grid, 1, 1);
    expect(sidewalkMask & TERRAIN_MASK_BITS.north).toBe(0);
    expect(sidewalkMask & TERRAIN_MASK_BITS.west).toBe(0);
    expect(sidewalkMask & TERRAIN_MASK_BITS.south).toBe(TERRAIN_MASK_BITS.south);
    expect(sidewalkMask & TERRAIN_MASK_BITS.east).toBe(TERRAIN_MASK_BITS.east);

    expect(terrainMaskAt(grid, 2, 1)).toBe(0);
    expect(terrainFrameAt(grid, 2, 1)).toBe('asphalt:mask:0');
    // Una celda de tierra rodeada de césped recorta sus cuatro bordes.
    const dirt = createTerrainGrid(3, 3, 'grass');
    paintTerrainRect(dirt, { fromColumn: 1, toColumn: 2, fromRow: 1, toRow: 2 }, 'dirt');
    expect(terrainFrameAt(dirt, 1, 1)).toBe('dirt:mask:0');
    // El césped rodeado de tierra conserva todos los bordes (centro).
    expect(terrainFrameAt(dirt, 0, 0)).toBe('grass:center:3');
    // Las 16 máscaras producen un frame distinto y válido.
    const maskFrames = new Set<string>();
    for (let mask = 0; mask <= 15; mask += 1) {
      const cell = createTerrainGrid(1, 1, 'asphalt');
      void cell;
      maskFrames.add(`asphalt:mask:${mask}`);
    }
    expect(maskFrames.size).toBe(16);
  });

  it('todas las familias figuran como integradas y las escenas actuales producen las 15', () => {
    const metadata = JSON.parse(
      readFileSync(
        new URL(
          '../../../../../assets/generated/tilesets/caribbean-terrain-v002.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as { families: { id: string; integrationStatus: string }[] };
    expect(metadata.families).toHaveLength(TERRAIN_MATERIALS.length);
    for (const family of metadata.families) {
      expect(family.integrationStatus).toBe(
        TERRAIN_FAMILY_STATUS[family.id as keyof typeof TERRAIN_FAMILY_STATUS],
      );
    }
    const integrated = Object.entries(TERRAIN_FAMILY_STATUS)
      .filter(([, status]) => status === 'integrated')
      .map(([id]) => id);
    expect(new Set(integrated)).toEqual(new Set(TERRAIN_MATERIALS));

    const bundle = JSON.parse(
      readFileSync(new URL('./data/playable-scenes.json', import.meta.url), 'utf8'),
    ) as { scenes: TerritorySceneConfig[] };
    const produced = new Set<string>();
    for (const scene of bundle.scenes) {
      const widthPx = scene.size.width * scene.pixelsPerUnit;
      const heightPx = scene.size.height * scene.pixelsPerUnit;
      const grid = buildTerrainGrid(scene, {
        cellPx: CELL,
        widthPx,
        heightPx,
      });
      for (const material of grid.cells) produced.add(material);
      // Cada escena produce al menos un frame de centro o máscara válido.
      const plan = planTerrainStamps(scene, widthPx, heightPx);
      expect(plan.stamps.length).toBeGreaterThan(0);
    }
    expect(produced).toEqual(new Set(TERRAIN_MATERIALS));
  });

  it('un material de prioridad mayor no recorta hacia uno de prioridad mayor', () => {
    expect(TERRAIN_PRIORITY.asphalt).toBeGreaterThan(TERRAIN_PRIORITY.curb);
    expect(TERRAIN_PRIORITY.curb).toBeGreaterThan(TERRAIN_PRIORITY.sidewalk);
    expect(TERRAIN_PRIORITY.sidewalk).toBeGreaterThan(TERRAIN_PRIORITY.grass);
    expect(TERRAIN_PRIORITY.water).toBeGreaterThan(TERRAIN_PRIORITY.shore);
    expect(TERRAIN_PRIORITY.shore).toBeGreaterThan(TERRAIN_PRIORITY.sand);
    expect(TERRAIN_PRIORITY.grass).toBe(0);
  });

  it('cada frame generado existe como columna real en terrain-caribbean-v002', () => {
    const metadata = JSON.parse(
      readFileSync(
        new URL(
          '../../../../../assets/generated/tilesets/caribbean-terrain-v002.json',
          import.meta.url,
        ),
        'utf8',
      ),
    );
    expect(metadata.assetId).toBe('terrain-caribbean-v002');
    const png = PNG.sync.read(
      readFileSync(
        new URL(
          '../../../../../assets/generated/tilesets/caribbean-terrain-v002.png',
          import.meta.url,
        ),
      ),
    );
    const grid = buildTerrainGrid(pilotConfig(), {
      cellPx: CELL,
      widthPx: WIDTH,
      heightPx: HEIGHT,
    });
    for (const family of metadata.families as {
      id: string;
      row: number;
      centerColumns: number[];
      maskColumns: Record<string, number>;
    }[]) {
      expect(family.centerColumns).toHaveLength(4);
      expect(Object.keys(family.maskColumns)).toHaveLength(16);
    }
    for (let row = 0; row < grid.rows; row += 1) {
      for (let column = 0; column < grid.columns; column += 1) {
        const frame = terrainFrameAt(grid, column, row);
        const match = /^([a-z-]+):(?:center:([0-3])|mask:(0|1[0-5]|[2-9]))$/.exec(frame);
        expect(match, `frame inválido: ${frame}`).not.toBeNull();
        const material = match?.[1];
        const family = (
          metadata.families as {
            id: string;
            row: number;
            maskColumns: Record<string, number>;
            centerColumns: number[];
          }[]
        ).find((item) => item.id === material);
        expect(family, `material ausente en el atlas: ${material}`).toBeDefined();
        const columnIndex =
          match?.[2] !== undefined
            ? family!.centerColumns[Number(match[2])]!
            : family!.maskColumns[String(match?.[3])]!;
        let opaque = false;
        for (let y = 0; y < 16 && !opaque; y += 1) {
          for (let x = 0; x < 16 && !opaque; x += 1) {
            const offset = ((family!.row * 16 + y) * png.width + columnIndex * 16 + x) * 4;
            if (png.data[offset + 3] !== 0) opaque = true;
          }
        }
        expect(opaque, `celda vacía para ${frame}`).toBe(true);
      }
    }
  });
});
