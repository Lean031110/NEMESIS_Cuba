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
  landwardSideForBeach,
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

/**
 * `true` solo si la celda de 16×16 px cabe completa en el PNG y tiene al
 * menos un píxel con alfa definido mayor que cero.
 */
function cellOpaque(png: PngImage, familyRow: number, columnIndex: number): boolean {
  const left = columnIndex * 16;
  const top = familyRow * 16;
  if (left < 0 || top < 0 || left + 16 > png.width || top + 16 > png.height) return false;
  if (png.data.length < png.width * png.height * 4) return false;
  for (let y = top; y < top + 16; y += 1) {
    for (let x = left; x < left + 16; x += 1) {
      const alpha = png.data[(y * png.width + x) * 4 + 3];
      if (alpha === undefined) return false;
      if (alpha > 0) return true;
    }
  }
  return false;
}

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
  });

  it('las 16 máscaras salen de configuraciones reales de vecinos en terrainFrameAt', () => {
    const metadata = JSON.parse(
      readFileSync(
        new URL(
          '../../../../../assets/generated/tilesets/caribbean-terrain-v002.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as {
      cell: { width: number; height: number };
      grid: { columns: number; rows: number };
      families: { id: string; maskColumns: Record<string, number> }[];
    };
    const asphaltFamily = metadata.families.find((family) => family.id === 'asphalt')!;
    expect(Object.keys(asphaltFamily.maskColumns).sort((a, b) => Number(a) - Number(b))).toEqual(
      Array.from({ length: 16 }, (_, mask) => String(mask)),
    );
    const bits: readonly (readonly [number, number, number])[] = [
      [TERRAIN_MASK_BITS.north, 0, -1],
      [TERRAIN_MASK_BITS.east, 1, 0],
      [TERRAIN_MASK_BITS.south, 0, 1],
      [TERRAIN_MASK_BITS.west, -1, 0],
    ];
    const frames = new Set<string>();
    const selectedColumns = new Set<number>();
    for (let expected = 0; expected <= 15; expected += 1) {
      const grid = createTerrainGrid(3, 3, 'grass');
      paintTerrainRect(grid, { fromColumn: 1, toColumn: 2, fromRow: 1, toRow: 2 }, 'asphalt');
      for (const [bit, deltaColumn, deltaRow] of bits) {
        if ((expected & bit) === 0) continue;
        // Bit activo: el vecino conserva el borde (mismo material u otro de
        // prioridad mayor; fuera del mapa también conserva).
        const column = 1 + deltaColumn;
        const row = 1 + deltaRow;
        grid.cells[row * grid.columns + column] = 'asphalt';
      }
      expect(terrainMaskAt(grid, 1, 1), `máscara ${expected}`).toBe(expected);
      const frame = terrainFrameAt(grid, 1, 1);
      // La máscara completa (15) se dibuja con una variante de centro; las 15
      // restantes con su máscara de borde.
      const variantMatch = /^asphalt:center:([0-3])$/.exec(frame);
      if (expected === 15) {
        expect(variantMatch, `centro esperado para la máscara 15: ${frame}`).not.toBeNull();
        const variant = Number(variantMatch![1]);
        const columnIndex = (asphaltFamily as { centerColumns?: number[] }).centerColumns?.[
          variant
        ];
        if (columnIndex !== undefined) {
          expect(columnIndex * metadata.cell.width + metadata.cell.width).toBeLessThanOrEqual(
            metadata.grid.columns * metadata.cell.width,
          );
          selectedColumns.add(columnIndex);
        }
      } else {
        expect(frame).toBe(`asphalt:mask:${expected}`);
        const columnIndex = asphaltFamily.maskColumns[String(expected)]!;
        expect(Number.isInteger(columnIndex)).toBe(true);
        expect(columnIndex * metadata.cell.width + metadata.cell.width).toBeLessThanOrEqual(
          metadata.grid.columns * metadata.cell.width,
        );
        expect(asphaltFamily.maskColumns[String(expected - 1)]).not.toBe(columnIndex);
        selectedColumns.add(columnIndex);
      }
      frames.add(frame);
    }
    expect(frames.size).toBe(16);
    expect(selectedColumns.size).toBe(16);
  });

  it('cada una de las 15 máscaras de borde tiene columna propia y no vacía', () => {
    const metadata = JSON.parse(
      readFileSync(
        new URL(
          '../../../../../assets/generated/tilesets/caribbean-terrain-v002.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as {
      families: { id: string; maskColumns: Record<string, number>; centerColumns: number[] }[];
    };
    const asphalt = metadata.families.find((family) => family.id === 'asphalt')!;
    const maskColumns = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map(
      (mask) => asphalt.maskColumns[String(mask)]!,
    );
    expect(new Set(maskColumns).size).toBe(15);
    for (const column of asphalt.centerColumns) expect(maskColumns).not.toContain(column);
  });

  it('los senderos conectan el punto de interacción con el borde real de calles anchas', () => {
    // Calle horizontal de 160 px (5 celdas) y calle vertical de 160 px.
    const horizontal = pilotConfig({
      pixelsPerUnit: 1,
      roads: [{ id: 'avenida', orientation: 'horizontal', at: 64, width: 160, sidewalk: 0 }],
      interactionPoints: [
        { locationId: 'norte', x: 320, y: 20 },
      ] as unknown as TerritorySceneConfig['interactionPoints'],
    });
    const above = buildTerrainGrid(horizontal, { cellPx: CELL, widthPx: 640, heightPx: 320 });
    // El asfalto ocupa las filas 2..6 (banda 64..224 px). El punto está en la fila 1.
    expect(terrainAt(above, 10, 2)).toBe('asphalt');
    expect(terrainAt(above, 10, 6)).toBe('asphalt');
    expect(terrainAt(above, 10, 1)).toBe('path');
    expect(terrainAt(above, 10, 7)).toBe('grass');
    const belowConfig = pilotConfig({
      pixelsPerUnit: 1,
      roads: [{ id: 'avenida', orientation: 'horizontal', at: 64, width: 160, sidewalk: 0 }],
      interactionPoints: [
        { locationId: 'sur', x: 320, y: 260 },
      ] as unknown as TerritorySceneConfig['interactionPoints'],
    });
    const below = buildTerrainGrid(belowConfig, { cellPx: CELL, widthPx: 640, heightPx: 320 });
    // El punto está en la fila 8: el sendero toca la fila 6 (borde inferior real),
    // no la fila 3 ni el lado opuesto de la calle.
    expect(terrainAt(below, 10, 8)).toBe('path');
    expect(terrainAt(below, 10, 7)).toBe('path');
    expect(terrainAt(below, 10, 6)).toBe('asphalt');
    expect(terrainAt(below, 10, 5)).toBe('asphalt');
    expect(terrainAt(below, 10, 9)).toBe('grass');
    expect(terrainAt(below, 10, 4)).toBe('asphalt');
    // Lado opuesto de la calle: sin sendero en la fila 0 ni en la 1.
    expect(terrainAt(below, 10, 1)).toBe('grass');

    const vertical = pilotConfig({
      pixelsPerUnit: 1,
      roads: [{ id: 'calle', orientation: 'vertical', at: 64, width: 160, sidewalk: 0 }],
      interactionPoints: [
        { locationId: 'este', x: 260, y: 160 },
      ] as unknown as TerritorySceneConfig['interactionPoints'],
    });
    const right = buildTerrainGrid(vertical, { cellPx: CELL, widthPx: 640, heightPx: 320 });
    // El asfalto ocupa las columnas 2..6. El punto está en la columna 8.
    expect(terrainAt(right, 2, 5)).toBe('asphalt');
    expect(terrainAt(right, 6, 5)).toBe('asphalt');
    expect(terrainAt(right, 7, 5)).toBe('path');
    expect(terrainAt(right, 8, 5)).toBe('path');
    expect(terrainAt(right, 9, 5)).toBe('grass');
    expect(terrainAt(right, 1, 5)).toBe('grass');
    expect(terrainAt(right, 0, 5)).toBe('grass');
    const leftConfig = pilotConfig({
      pixelsPerUnit: 1,
      roads: [{ id: 'calle', orientation: 'vertical', at: 64, width: 160, sidewalk: 0 }],
      interactionPoints: [
        { locationId: 'oeste', x: 20, y: 160 },
      ] as unknown as TerritorySceneConfig['interactionPoints'],
    });
    const left = buildTerrainGrid(leftConfig, { cellPx: CELL, widthPx: 640, heightPx: 320 });
    expect(terrainAt(left, 0, 5)).toBe('grass');
    expect(terrainAt(left, 1, 5)).toBe('path');
    expect(terrainAt(left, 2, 5)).toBe('asphalt');
    expect(terrainAt(left, 6, 5)).toBe('asphalt');
    expect(terrainAt(left, 15, 5)).toBe('grass');
  });

  it('el malecón queda en el lado terrestre real con el mar en cualquier orientación', () => {
    // Mar arriba: la tierra está al sur de la playa.
    expect(
      landwardSideForBeach({ x: 0, y: 64, width: 200, height: 24 }, [
        { x: 0, y: 0, width: 200, height: 64 },
      ]),
    ).toBe('south');
    // Mar abajo: la tierra está al norte.
    expect(
      landwardSideForBeach({ x: 0, y: 48, width: 200, height: 32 }, [
        { x: 0, y: 96, width: 200, height: 64 },
      ]),
    ).toBe('north');
    // Mar a la izquierda: la tierra está a la derecha.
    expect(
      landwardSideForBeach({ x: 64, y: 0, width: 64, height: 160 }, [
        { x: 0, y: 0, width: 64, height: 160 },
      ]),
    ).toBe('east');
    // Mar a la derecha: la tierra está a la izquierda.
    expect(
      landwardSideForBeach({ x: 32, y: 0, width: 64, height: 160 }, [
        { x: 96, y: 0, width: 64, height: 160 },
      ]),
    ).toBe('west');

    const coastalConfig = (coastal: Record<string, unknown>[]) =>
      pilotConfig({
        pixelsPerUnit: 1,
        roads: [],
        ground: { kind: 'urban-earth', dirtEdge: false },
        coastal: coastal as unknown as TerritorySceneConfig['coastal'],
      });
    // Mar arriba (escena del piloto): hidráulico en las filas 4 y 5, nunca en el agua.
    const topWithBeach = buildTerrainGrid(
      coastalConfig([
        { kind: 'sea', x: 0, y: 0, width: 200, height: 64 },
        { kind: 'beach', x: 0, y: 64, width: 200, height: 24 },
      ]),
      { cellPx: CELL, widthPx: 224, heightPx: 320 },
    );
    expect(terrainAt(topWithBeach, 2, 1)).toBe('water');
    expect(terrainAt(topWithBeach, 2, 2)).toBe('shore');
    expect(terrainAt(topWithBeach, 2, 3)).toBe('sand');
    expect(terrainAt(topWithBeach, 2, 4)).toBe('hydraulic');
    expect(terrainAt(topWithBeach, 2, 5)).toBe('hydraulic');
    expect(terrainAt(topWithBeach, 2, 0)).toBe('water');

    // Mar abajo: la playa está arriba del mar y el malecón, encima de la playa.
    const bottom = buildTerrainGrid(
      coastalConfig([
        { kind: 'beach', x: 0, y: 48, width: 200, height: 32 },
        { kind: 'sea', x: 0, y: 96, width: 200, height: 64 },
      ]),
      { cellPx: CELL, widthPx: 224, heightPx: 320 },
    );
    expect(terrainAt(bottom, 2, 0)).toBe('hydraulic');
    expect(terrainAt(bottom, 2, 1)).toBe('sand');
    expect(terrainAt(bottom, 2, 2)).toBe('shore');
    expect(terrainAt(bottom, 2, 3)).toBe('water');
    expect(terrainAt(bottom, 2, 4)).toBe('water');
    expect(terrainAt(bottom, 2, 5)).toBe('grass');

    // Mar a la izquierda: arena y orilla a la izquierda, malecón a la derecha.
    const leftSea = buildTerrainGrid(
      coastalConfig([
        { kind: 'sea', x: 0, y: 0, width: 64, height: 160 },
        { kind: 'beach', x: 64, y: 0, width: 64, height: 160 },
      ]),
      { cellPx: CELL, widthPx: 224, heightPx: 160 },
    );
    expect(terrainAt(leftSea, 0, 2)).toBe('water');
    expect(terrainAt(leftSea, 1, 2)).toBe('water');
    expect(terrainAt(leftSea, 2, 2)).toBe('shore');
    expect(terrainAt(leftSea, 3, 2)).toBe('sand');
    expect(terrainAt(leftSea, 4, 2)).toBe('hydraulic');
    expect(terrainAt(leftSea, 5, 2)).toBe('hydraulic');
    expect(terrainAt(leftSea, 6, 2)).toBe('grass');

    // Mar a la derecha: malecón a la izquierda de la playa.
    const rightSea = buildTerrainGrid(
      coastalConfig([
        { kind: 'sea', x: 96, y: 0, width: 64, height: 160 },
        { kind: 'beach', x: 32, y: 0, width: 64, height: 160 },
      ]),
      { cellPx: CELL, widthPx: 224, heightPx: 160 },
    );
    expect(terrainAt(rightSea, 0, 2)).toBe('hydraulic');
    expect(terrainAt(rightSea, 1, 2)).toBe('sand');
    expect(terrainAt(rightSea, 2, 2)).toBe('shore');
    expect(terrainAt(rightSea, 3, 2)).toBe('water');
    expect(terrainAt(rightSea, 4, 2)).toBe('water');
    expect(terrainAt(rightSea, 5, 2)).toBe('grass');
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
        expect(
          cellOpaque(png, family!.row, columnIndex),
          `celda vacía o fuera de límites para ${frame}`,
        ).toBe(true);
      }
    }
    // Una celda fuera del PNG real se rechaza antes de leer alfa.
    const family = (metadata.families as { id: string; row: number }[])[0]!;
    expect(cellOpaque(png, family.row, Math.ceil(png.width / 16))).toBe(false);
    expect(cellOpaque(png, Math.ceil(png.height / 16), 0)).toBe(false);
    expect(cellOpaque(png, family.row, -1)).toBe(false);
    expect(cellOpaque(png, family.row, 0)).toBe(true);
  });
});
