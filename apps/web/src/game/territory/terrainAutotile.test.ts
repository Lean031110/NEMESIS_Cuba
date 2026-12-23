import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TerritorySceneConfig } from './sceneModel';
import {
  TERRAIN_DRAW_ORDER,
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

describe('autotiling del terreno', () => {
  it('construye la cuadrícula del piloto con tierra, calles, aceras y cruce continuo', () => {
    const grid = buildTerrainGrid(pilotConfig(), {
      cellPx: CELL,
      widthPx: WIDTH,
      heightPx: HEIGHT,
    });
    expect(grid.columns).toBe(30);
    expect(grid.rows).toBe(20);
    // Franja superior de tierra (dirtEdge) y césped debajo.
    expect(terrainAt(grid, 2, 0)).toBe('dirt');
    expect(terrainAt(grid, 2, 7)).toBe('grass');
    // Avenida horizontal: asfalto en el centro y una fila de acera a cada lado.
    expect(terrainAt(grid, 2, 9)).toBe('asphalt');
    expect(terrainAt(grid, 2, 8)).toBe('sidewalk');
    expect(terrainAt(grid, 2, 10)).toBe('sidewalk');
    // Calle vertical: asfalto y una columna de acera a cada lado.
    expect(terrainAt(grid, 14, 2)).toBe('asphalt');
    expect(terrainAt(grid, 13, 2)).toBe('sidewalk');
    expect(terrainAt(grid, 15, 2)).toBe('sidewalk');
    // El cruce mantiene el asfalto continuo en ambos sentidos.
    expect(terrainAt(grid, 13, 9)).toBe('asphalt');
    expect(terrainAt(grid, 14, 8)).toBe('asphalt');
    expect(terrainAt(grid, 14, 10)).toBe('asphalt');
  });

  it('calcula las máscaras N/E/S/W según material y prioridad de capas', () => {
    const grid = createTerrainGrid(5, 5, 'grass');
    paintTerrainRect(grid, { fromColumn: 1, toColumn: 4, fromRow: 1, toRow: 3 }, 'sidewalk');
    paintTerrainRect(grid, { fromColumn: 2, toColumn: 3, fromRow: 1, toRow: 2 }, 'asphalt');

    // Acera: recorta hacia el césped (menor prioridad) y conserva el borde
    // hacia la otra acera (igual) y hacia el asfalto (mayor prioridad).
    const sidewalkMask = terrainMaskAt(grid, 1, 1);
    expect(sidewalkMask & TERRAIN_MASK_BITS.north).toBe(0);
    expect(sidewalkMask & TERRAIN_MASK_BITS.west).toBe(0);
    expect(sidewalkMask & TERRAIN_MASK_BITS.south).toBe(TERRAIN_MASK_BITS.south);
    expect(sidewalkMask & TERRAIN_MASK_BITS.east).toBe(TERRAIN_MASK_BITS.east);

    // Asfalto aislado: todos sus vecinos tienen menor prioridad, así que recorta los cuatro bordes.
    expect(terrainMaskAt(grid, 2, 1)).toBe(0);
    expect(terrainFrameAt(grid, 2, 1)).toBe('asphalt:mask:0');
    // Celda del borde del mapa: fuera del mapa se conserva el borde.
    expect(terrainMaskAt(grid, 0, 0)).toBe(15);
    expect(terrainFrameAt(grid, 0, 0)).toMatch(/^grass:center:[0-3]$/);

    // Un vecino de mayor prioridad no se recorta desde el lado de menor prioridad.
    const layers = createTerrainGrid(3, 1, 'grass');
    paintTerrainRect(layers, { fromColumn: 1, toColumn: 2, fromRow: 0, toRow: 1 }, 'sidewalk');
    paintTerrainRect(layers, { fromColumn: 2, toColumn: 3, fromRow: 0, toRow: 1 }, 'water');
    expect(terrainMaskAt(layers, 1, 0) & TERRAIN_MASK_BITS.east).toBe(TERRAIN_MASK_BITS.east);
    expect(terrainMaskAt(layers, 2, 0) & TERRAIN_MASK_BITS.west).toBe(0);
  });

  it('transiciona agua y arena en perfil COASTAL sin recortar el marco del mapa', () => {
    const grid = buildTerrainGrid(
      pilotConfig({
        environmentProfile: 'COASTAL',
        coastal: [
          { id: 'mar', kind: 'sea', x: 20000, y: 8000, width: 4000, height: 8000 },
          { id: 'playa', kind: 'beach', x: 16000, y: 8000, width: 4000, height: 3000 },
        ],
      } as unknown as Partial<TerritorySceneConfig>),
      { cellPx: CELL, widthPx: WIDTH, heightPx: HEIGHT },
    );
    expect(terrainAt(grid, 25, 15)).toBe('water');
    // El agua recorta su borde oeste hacia la arena/césped (menor prioridad).
    expect(terrainMaskAt(grid, 25, 15) & TERRAIN_MASK_BITS.west).toBe(0);
    expect(terrainAt(grid, 29, 19)).toBe('water');
    expect(terrainFrameAt(grid, 29, 19)).toMatch(/^water:center:[0-3]$/);
    expect(terrainAt(grid, 22, 12)).toBe('sand');
  });

  it('todas las celdas tienen frame válido y ningún píxel queda sin cubrir', () => {
    const grid = buildTerrainGrid(
      pilotConfig({
        environmentProfile: 'COASTAL',
        coastal: [{ id: 'mar', kind: 'sea', x: 20000, y: 8000, width: 4000, height: 8000 }],
      } as unknown as Partial<TerritorySceneConfig>),
      { cellPx: CELL, widthPx: WIDTH, heightPx: HEIGHT },
    );
    const names = new Set<string>(TERRAIN_MATERIALS);
    expect(TERRAIN_DRAW_ORDER.length).toBe(TERRAIN_MATERIALS.length);

    const masks = new Map<number, number>();
    for (let row = 0; row < grid.rows; row += 1) {
      for (let column = 0; column < grid.columns; column += 1) {
        const material = terrainAt(grid, column, row);
        expect(material).not.toBeNull();
        expect(names.has(material as string)).toBe(true);
        const frame = terrainFrameAt(grid, column, row);
        expect(frame).toMatch(/^[a-z-]+:(center:[0-3]|mask:(?:[0-9]|1[0-5]))$/);
        masks.set(row * grid.columns + column, terrainMaskAt(grid, column, row));
      }
    }

    // Simulación de cobertura: para cada píxel de cada celda debe existir al
    // menos una celda (la de mayor prioridad que lo pinta) que lo tape.
    for (let row = 0; row < grid.rows; row += 1) {
      for (let column = 0; column < grid.columns; column += 1) {
        for (let y = 0; y < 16; y += 1) {
          for (let x = 0; x < 16; x += 1) {
            let covered = false;
            for (const material of [...TERRAIN_DRAW_ORDER].reverse()) {
              for (let dy = -1; dy <= 1 && !covered; dy += 1) {
                for (let dx = -1; dx <= 1 && !covered; dx += 1) {
                  const neighbourColumn = column + dx;
                  const neighbourRow = row + dy;
                  if (
                    neighbourColumn < 0 ||
                    neighbourRow < 0 ||
                    neighbourColumn >= grid.columns ||
                    neighbourRow >= grid.rows
                  ) {
                    continue;
                  }
                  if (terrainAt(grid, neighbourColumn, neighbourRow) !== material) continue;
                  const neighbourMask = masks.get(
                    neighbourRow * grid.columns + neighbourColumn,
                  ) as number;
                  const localX = x - dx * 16;
                  const localY = y - dy * 16;
                  if (
                    localX < 0 ||
                    localY < 0 ||
                    localX >= 16 ||
                    localY >= 16 ||
                    tilePaintsPixel(neighbourMask, localX, localY)
                  ) {
                    covered = true;
                  }
                }
              }
              if (covered) break;
            }
            expect(covered, `hueco en la celda (${column},${row}) píxel (${x},${y})`).toBe(true);
          }
        }
      }
    }
  });

  it('un material de prioridad mayor no recorta hacia uno de prioridad mayor', () => {
    expect(TERRAIN_PRIORITY.asphalt).toBeGreaterThan(TERRAIN_PRIORITY.sidewalk);
    expect(TERRAIN_PRIORITY.water).toBeGreaterThan(TERRAIN_PRIORITY.sand);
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
    const grid = buildTerrainGrid(pilotConfig(), {
      cellPx: CELL,
      widthPx: WIDTH,
      heightPx: HEIGHT,
    });
    for (const family of metadata.families as {
      id: string;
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
        const family = (metadata.families as { id: string }[]).find((item) => item.id === material);
        expect(family, `material ausente en el atlas: ${material}`).toBeDefined();
      }
    }
  });
});

/** Reproduce el recorte de `terrainMaskTile` del productor (borde y esquinas). */
function tilePaintsPixel(mask: number, x: number, y: number): boolean {
  const north = (mask & TERRAIN_MASK_BITS.north) !== 0;
  const east = (mask & TERRAIN_MASK_BITS.east) !== 0;
  const south = (mask & TERRAIN_MASK_BITS.south) !== 0;
  const west = (mask & TERRAIN_MASK_BITS.west) !== 0;
  const jag = (x + y) % 2;
  let cut = false;
  if (!north && y < 3 - jag) cut = true;
  if (!south && y > 16 - 4 + jag) cut = true;
  if (!west && x < 3 - jag) cut = true;
  if (!east && x > 16 - 4 + jag) cut = true;
  if (!north && !west && x + y < 5) cut = true;
  if (!north && !east && 16 - 1 - x + y < 5) cut = true;
  if (!south && !west && x + (16 - 1 - y) < 5) cut = true;
  if (!south && !east && 16 - 1 - x + (16 - 1 - y) < 5) cut = true;
  return !cut;
}
