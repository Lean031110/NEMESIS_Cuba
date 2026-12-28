/**
 * Autotiling del terreno a partir del atlas `terrain-caribbean-v002`.
 *
 * El atlas tiene 4 variantes de centro (columnas 0-3) y 16 máscaras de borde
 * (columnas 4-19; bit 1=N, 2=E, 4=S, 8=W). Una máscara con un bit activo
 * conserva ese borde; sin el bit, recorta el borde y deja ver la capa inferior.
 *
 * Para que nunca queden huecos entre dos materiales, las celdas se pintan por
 * prioridad ascendente: un material solo recorta el borde hacia materiales de
 * prioridad menor (ya pintados debajo) y conserva el borde hacia materiales de
 * prioridad mayor (que se pintarán encima y recortarán su propio borde). Fuera
 * del mapa el vecino se trata como el mismo material para no recortar el marco.
 */
import type { TerritorySceneConfig } from './sceneModel';

export const TERRAIN_MATERIALS = Object.freeze([
  'grass',
  'dirt',
  'garden',
  'interior-wood',
  'path',
  'patio',
  'commercial-tile',
  'hydraulic',
  'cobblestone',
  'sidewalk',
  'curb',
  'asphalt',
  'sand',
  'shore',
  'water',
] as const);

export type TerrainMaterial = (typeof TERRAIN_MATERIALS)[number];

/**
 * Estado honesto por familia del atlas `terrain-caribbean-v002`.
 * `integrated`: buildTerrainGrid la pinta en alguna escena/configuración actual
 * y el autotiling la estampa. `prepared`: existe en el atlas y se valida, pero
 * ninguna escena actual la pinta todavía.
 */
export type TerrainFamilyStatus = 'integrated' | 'prepared';

export const TERRAIN_FAMILY_STATUS: Readonly<Record<TerrainMaterial, TerrainFamilyStatus>> =
  Object.freeze({
    grass: 'integrated',
    dirt: 'integrated',
    sidewalk: 'integrated',
    asphalt: 'integrated',
    water: 'integrated',
    sand: 'integrated',
    garden: 'prepared',
    'interior-wood': 'prepared',
    path: 'prepared',
    patio: 'prepared',
    'commercial-tile': 'prepared',
    hydraulic: 'prepared',
    cobblestone: 'prepared',
    curb: 'prepared',
    shore: 'prepared',
  });

export const TERRAIN_MASK_BITS = Object.freeze({
  north: 1,
  east: 2,
  south: 4,
  west: 8,
} as const);

export const TERRAIN_FULL_MASK = 15;

/** Prioridad de pintado: menor se dibuja antes (queda debajo). */
export const TERRAIN_PRIORITY: Readonly<Record<TerrainMaterial, number>> = Object.freeze({
  grass: 0,
  dirt: 1,
  garden: 1,
  'interior-wood': 0,
  path: 2,
  patio: 2,
  'commercial-tile': 2,
  hydraulic: 2,
  cobblestone: 3,
  sidewalk: 3,
  curb: 3,
  asphalt: 4,
  sand: 5,
  shore: 6,
  water: 7,
});

/** Orden estable de pintado por prioridad ascendente y, a igualdad, por nombre. */
export const TERRAIN_DRAW_ORDER: readonly TerrainMaterial[] = Object.freeze(
  [...TERRAIN_MATERIALS].sort(
    (left, right) => TERRAIN_PRIORITY[left] - TERRAIN_PRIORITY[right] || left.localeCompare(right),
  ),
);

export interface TerrainGrid {
  readonly columns: number;
  readonly rows: number;
  readonly cells: TerrainMaterial[];
}

export interface TerrainCellRange {
  readonly fromColumn: number;
  readonly toColumn: number;
  readonly fromRow: number;
  readonly toRow: number;
}

const NEIGHBOURS: readonly (readonly [number, number, number])[] = Object.freeze([
  [TERRAIN_MASK_BITS.north, 0, -1],
  [TERRAIN_MASK_BITS.east, 1, 0],
  [TERRAIN_MASK_BITS.south, 0, 1],
  [TERRAIN_MASK_BITS.west, -1, 0],
]);

export function createTerrainGrid(
  columns: number,
  rows: number,
  base: TerrainMaterial = 'grass',
): TerrainGrid {
  return {
    columns: Math.max(0, Math.floor(columns)),
    rows: Math.max(0, Math.floor(rows)),
    cells: Array.from({ length: Math.max(0, Math.floor(columns * rows)) }, () => base),
  };
}

export function terrainAt(grid: TerrainGrid, column: number, row: number): TerrainMaterial | null {
  if (column < 0 || row < 0 || column >= grid.columns || row >= grid.rows) return null;
  return grid.cells[row * grid.columns + column] ?? null;
}

/** Pinta un rectángulo de celdas; solo sustituye materiales de prioridad menor o igual. */
export function paintTerrainRect(
  grid: TerrainGrid,
  range: TerrainCellRange,
  material: TerrainMaterial,
): void {
  const fromColumn = Math.max(0, range.fromColumn);
  const toColumn = Math.min(grid.columns, range.toColumn);
  const fromRow = Math.max(0, range.fromRow);
  const toRow = Math.min(grid.rows, range.toRow);
  for (let row = fromRow; row < toRow; row += 1) {
    for (let column = fromColumn; column < toColumn; column += 1) {
      const index = row * grid.columns + column;
      const current = grid.cells[index] ?? 'grass';
      if (TERRAIN_PRIORITY[material] >= TERRAIN_PRIORITY[current]) {
        grid.cells[index] = material;
      }
    }
  }
}

/**
 * Convierte un rectángulo en píxeles de escena a rango de celdas. Los bordes
 * se ajustan a la celda más cercana para que dos franjas contiguas (mar y
 * playa) no se pisen en la misma fila; un rectángulo no vacío conserva al
 * menos una celda.
 */
export function cellRangeForRect(
  grid: TerrainGrid,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  cellPx: number,
): TerrainCellRange {
  const fromColumn = Math.min(grid.columns - 1, Math.max(0, Math.round(startX / cellPx)));
  const fromRow = Math.min(grid.rows - 1, Math.max(0, Math.round(startY / cellPx)));
  let toColumn = Math.min(grid.columns, Math.max(0, Math.round(endX / cellPx)));
  let toRow = Math.min(grid.rows, Math.max(0, Math.round(endY / cellPx)));
  if (endX > startX && toColumn <= fromColumn) toColumn = Math.min(grid.columns, fromColumn + 1);
  if (endY > startY && toRow <= fromRow) toRow = Math.min(grid.rows, fromRow + 1);
  return {
    fromColumn,
    toColumn: Math.max(toColumn, 0),
    fromRow,
    toRow: Math.max(toRow, 0),
  };
}

/** Máscara N/E/S/W de una celda según sus vecinos y la prioridad de capas. */
export function terrainMaskAt(grid: TerrainGrid, column: number, row: number): number {
  const own = terrainAt(grid, column, row);
  if (own === null) return 0;
  let mask = 0;
  for (const [bit, deltaColumn, deltaRow] of NEIGHBOURS) {
    const neighbour = terrainAt(grid, column + deltaColumn, row + deltaRow);
    if (neighbour === null || neighbour === own) {
      // Fuera del mapa o mismo material: el borde continúa.
      mask |= bit;
      continue;
    }
    if (TERRAIN_PRIORITY[neighbour] < TERRAIN_PRIORITY[own]) {
      // El vecino ya está pintado debajo: se recorta el borde para revelarlo.
      continue;
    }
    // El vecino se pinta después y recortará su propio borde: aquí no se recorta.
    mask |= bit;
  }
  return mask;
}

/** Variante de centro determinista por celda para reducir repetición. */
export function terrainCenterVariant(column: number, row: number, material: string): number {
  const seed = (column * 31 + row * 17 + material.length * 7) % 4;
  return Math.abs(seed);
}

/**
 * Nombre de frame para una celda: centro 0-3 si todos los bordes continúan,
 * máscara 0-15 cuando hay transición.
 */
export function terrainFrameAt(grid: TerrainGrid, column: number, row: number): string {
  const material = terrainAt(grid, column, row) ?? 'grass';
  const mask = terrainMaskAt(grid, column, row);
  if (mask === TERRAIN_FULL_MASK) {
    return `${material}:center:${terrainCenterVariant(column, row, material)}`;
  }
  return `${material}:mask:${mask}`;
}

export interface TerrainGridOptions {
  readonly cellPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

/**
 * Alinea una banda estrecha (calle) a celdas completas: usa el número de
 * celdas más cercano al ancho real y centra el resultado sobre la banda.
 */
function alignedBandCells(
  startPx: number,
  endPx: number,
  cellPx: number,
  max: number,
): { from: number; to: number } {
  const span = Math.min(max, Math.max(1, Math.round((endPx - startPx) / cellPx)));
  const middle = (startPx + endPx) / 2;
  const from = Math.min(max - span, Math.max(0, Math.round(middle / cellPx - span / 2)));
  return { from, to: from + span };
}

/** Construye la cuadrícula de materiales del terreno para una escena. */
export function buildTerrainGrid(
  config: TerritorySceneConfig,
  options: TerrainGridOptions,
): TerrainGrid {
  const { cellPx, widthPx, heightPx } = options;
  const columns = Math.max(1, Math.ceil(widthPx / cellPx));
  const rows = Math.max(1, Math.ceil(heightPx / cellPx));
  const grid = createTerrainGrid(columns, rows, 'grass');
  const px = (value: number): number => value * config.pixelsPerUnit;

  if (config.ground.dirtEdge === true) {
    paintTerrainRect(grid, { fromColumn: 0, toColumn: columns, fromRow: 0, toRow: 1 }, 'dirt');
  }

  for (const road of config.roads) {
    const at = px(road.at);
    const size = px(road.width);
    const sidewalk = px(road.sidewalk);
    if (road.orientation === 'horizontal') {
      const band = alignedBandCells(at, at + size, cellPx, rows);
      if (sidewalk > 0) {
        // Una fila de acera a cada lado del asfalto: las aceras son continuas
        // y el autotiling dibuja la transición incluso si la banda original
        // medía pocos píxeles.
        for (const row of [band.from - 1, band.to]) {
          if (row < 0 || row >= rows) continue;
          paintTerrainRect(
            grid,
            { fromColumn: 0, toColumn: columns, fromRow: row, toRow: row + 1 },
            'sidewalk',
          );
        }
      }
      paintTerrainRect(
        grid,
        { fromColumn: 0, toColumn: columns, fromRow: band.from, toRow: band.to },
        'asphalt',
      );
    } else {
      const band = alignedBandCells(at, at + size, cellPx, columns);
      if (sidewalk > 0) {
        for (const column of [band.from - 1, band.to]) {
          if (column < 0 || column >= columns) continue;
          paintTerrainRect(
            grid,
            { fromColumn: column, toColumn: column + 1, fromRow: 0, toRow: rows },
            'sidewalk',
          );
        }
      }
      paintTerrainRect(
        grid,
        { fromColumn: band.from, toColumn: band.to, fromRow: 0, toRow: rows },
        'asphalt',
      );
    }
  }

  for (const feature of config.coastal) {
    if (feature.kind === 'sea') {
      paintTerrainRect(
        grid,
        cellRangeForRect(
          grid,
          px(feature.x),
          px(feature.y),
          px(feature.x + feature.width),
          px(feature.y + feature.height),
          cellPx,
        ),
        'water',
      );
    } else if (feature.kind === 'beach') {
      paintTerrainRect(
        grid,
        cellRangeForRect(
          grid,
          px(feature.x),
          px(feature.y),
          px(feature.x + feature.width),
          px(feature.y + feature.height),
          cellPx,
        ),
        'sand',
      );
    }
  }

  return grid;
}
