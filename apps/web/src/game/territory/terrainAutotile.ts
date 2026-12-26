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
import { PARK_FOOTPRINT_PX, type ArchetypeId, type TerritorySceneConfig } from './sceneModel';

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
    garden: 'integrated',
    'interior-wood': 'integrated',
    path: 'integrated',
    patio: 'integrated',
    'commercial-tile': 'integrated',
    hydraulic: 'integrated',
    cobblestone: 'integrated',
    sidewalk: 'integrated',
    curb: 'integrated',
    asphalt: 'integrated',
    sand: 'integrated',
    shore: 'integrated',
    water: 'integrated',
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
  // La acera corta hacia la calzada y el bordillo media entre ambas.
  curb: 3.5,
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

/** Material del zócalo que rodea cada tipo de edificio. */
export const BUILDING_APRON_MATERIAL: Readonly<Record<ArchetypeId, TerrainMaterial | null>> =
  Object.freeze({
    casa: 'patio',
    bodega: 'commercial-tile',
    mercado: 'commercial-tile',
    cadeca: 'commercial-tile',
    banco: 'commercial-tile',
    farmacia: 'commercial-tile',
    restaurante: 'commercial-tile',
    cafeteria: 'commercial-tile',
    postal: 'commercial-tile',
    escuela: 'cobblestone',
    consultorio: 'cobblestone',
    hospital: 'cobblestone',
    delegacion: 'cobblestone',
    transporte: 'cobblestone',
    parque: null,
  });

/** Pinta el zócalo de una construcción (patio, losa comercial o plaza). */
function paintBuildingApron(
  grid: TerrainGrid,
  building: TerritorySceneConfig['buildings'][number],
  pixelsPerUnit: number,
  cellPx: number,
): void {
  const material = BUILDING_APRON_MATERIAL[building.archetype];
  if (material === null || material === undefined) return;
  const range = cellRangeForRect(
    grid,
    building.x * pixelsPerUnit,
    building.y * pixelsPerUnit,
    (building.x + building.width) * pixelsPerUnit,
    (building.y + building.height) * pixelsPerUnit,
    cellPx,
  );
  paintTerrainRect(
    grid,
    {
      fromColumn: range.fromColumn - 1,
      toColumn: range.toColumn + 1,
      fromRow: range.fromRow - 1,
      toRow: range.toRow + 1,
    },
    material,
  );
}

/**
 * Borde real de una banda de calle más cercano a una coordenada: usa toda la
 * banda alineada (`from`..`to`), no solo su primera celda. Devuelve la fila o
 * columna de asfalto que el sendero debe tocar y la distancia en celdas.
 */
function nearestBandEdge(
  coordinate: number,
  band: { readonly from: number; readonly to: number },
): { edge: number; distance: number } {
  if (coordinate < band.from) return { edge: band.from, distance: band.from - coordinate };
  if (coordinate >= band.to) return { edge: band.to - 1, distance: coordinate - (band.to - 1) };
  return { edge: Math.floor(coordinate), distance: 0 };
}

/** Pinta un sendero de dos celdas desde cada punto de interacción a la calle más cercana. */
function paintAccessPaths(
  grid: TerrainGrid,
  config: TerritorySceneConfig,
  pixelsPerUnit: number,
  cellPx: number,
): void {
  const px = (value: number): number => value * pixelsPerUnit;
  for (const point of config.interactionPoints) {
    const column = Math.min(grid.columns - 1, Math.max(0, Math.round(px(point.x) / cellPx)));
    const row = Math.min(grid.rows - 1, Math.max(0, Math.round(px(point.y) / cellPx)));
    let best: { distance: number; orientation: 'horizontal' | 'vertical'; edge: number } | null =
      null;
    for (const road of config.roads) {
      const at = px(road.at);
      const size = px(road.width);
      if (road.orientation === 'horizontal') {
        const band = alignedBandCells(at, at + size, cellPx, grid.rows);
        const { edge, distance } = nearestBandEdge(px(point.y) / cellPx, band);
        if (best === null || distance < best.distance)
          best = { distance, orientation: 'horizontal', edge };
      } else {
        const band = alignedBandCells(at, at + size, cellPx, grid.columns);
        const { edge, distance } = nearestBandEdge(px(point.x) / cellPx, band);
        if (best === null || distance < best.distance)
          best = { distance, orientation: 'vertical', edge };
      }
    }
    if (best === null) continue;
    if (best.orientation === 'horizontal') {
      paintTerrainRect(
        grid,
        {
          fromColumn: column,
          toColumn: column + 2,
          fromRow: Math.min(row, best.edge),
          toRow: Math.max(row, best.edge) + 1,
        },
        'path',
      );
    } else {
      paintTerrainRect(
        grid,
        {
          fromColumn: Math.min(column, best.edge),
          toColumn: Math.max(column, best.edge) + 1,
          fromRow: row,
          toRow: row + 2,
        },
        'path',
      );
    }
  }
}

export type CoastalSide = 'north' | 'south' | 'east' | 'west';

/**
 * Lado terrestre de una playa según la geometría real del mar más cercano:
 * si el mar queda al norte, la tierra queda al sur; si queda al oeste, la
 * tierra queda al este, etc. No supone que la costa siempre esté arriba.
 */
export function landwardSideForBeach(
  beach: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  },
  seas: readonly {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[],
): CoastalSide | null {
  const beachRight = beach.x + beach.width;
  const beachBottom = beach.y + beach.height;
  let best: { side: CoastalSide; gap: number } | null = null;
  for (const sea of seas) {
    const seaRight = sea.x + sea.width;
    const seaBottom = sea.y + sea.height;
    const xOverlap = Math.min(beachRight, seaRight) - Math.max(beach.x, sea.x);
    const yOverlap = Math.min(beachBottom, seaBottom) - Math.max(beach.y, sea.y);
    const candidates: { seaSide: CoastalSide; gap: number; landSide: CoastalSide }[] = [];
    if (xOverlap > 0) {
      if (seaBottom <= beach.y + 0.5) {
        candidates.push({ seaSide: 'north', gap: beach.y - seaBottom, landSide: 'south' });
      }
      if (sea.y >= beachBottom - 0.5) {
        candidates.push({ seaSide: 'south', gap: sea.y - beachBottom, landSide: 'north' });
      }
    }
    if (yOverlap > 0) {
      if (seaRight <= beach.x + 0.5) {
        candidates.push({ seaSide: 'west', gap: beach.x - seaRight, landSide: 'east' });
      }
      if (sea.x >= beachRight - 0.5) {
        candidates.push({ seaSide: 'east', gap: sea.x - beachRight, landSide: 'west' });
      }
    }
    for (const candidate of candidates) {
      if (best === null || candidate.gap < best.gap) {
        best = { side: candidate.landSide, gap: candidate.gap };
      }
    }
  }
  return best?.side ?? null;
}

/**
 * Construye la cuadrícula de materiales del terreno para una escena.
 *
 * Todo material sale de datos reales de la escena: calles y aceras con
 * bordillo, zócalos por arquetipo de edificio, parques con jardín y cruce de
 * adoquines, senderos a la calle más cercana, costa con orilla y malecón
 * hidráulico y suelo interior de madera. No hay decoración territorial
 * inventada: el material es consecuencia de la geometría autoritativa.
 */
export function buildTerrainGrid(
  config: TerritorySceneConfig,
  options: TerrainGridOptions,
): TerrainGrid {
  const { cellPx, widthPx, heightPx } = options;
  const columns = Math.max(1, Math.ceil(widthPx / cellPx));
  const rows = Math.max(1, Math.ceil(heightPx / cellPx));
  const interior = config.ground.kind === 'interior-floor';
  const grid = createTerrainGrid(columns, rows, interior ? 'interior-wood' : 'grass');
  const px = (value: number): number => value * config.pixelsPerUnit;
  if (interior) return grid;

  if (config.ground.dirtEdge === true) {
    paintTerrainRect(grid, { fromColumn: 0, toColumn: columns, fromRow: 0, toRow: 1 }, 'dirt');
  }

  // Parques: jardín con cruce de adoquines en el centro del parque.
  for (const park of config.parks) {
    const full = cellRangeForRect(
      grid,
      px(park.x) + PARK_FOOTPRINT_PX.offsetX,
      px(park.y) + PARK_FOOTPRINT_PX.offsetY,
      px(park.x) + PARK_FOOTPRINT_PX.offsetX + PARK_FOOTPRINT_PX.width,
      px(park.y) + PARK_FOOTPRINT_PX.offsetY + PARK_FOOTPRINT_PX.height,
      cellPx,
    );
    // Marco verde de dos celdas alrededor del parque: deja jardín visible
    // aunque la calle cruce la huella central.
    const green = {
      fromColumn: Math.max(0, full.fromColumn - 2),
      toColumn: Math.min(grid.columns, full.toColumn + 2),
      fromRow: Math.max(0, full.fromRow - 2),
      toRow: Math.min(grid.rows, full.toRow + 2),
    };
    paintTerrainRect(grid, green, 'garden');
    const middleColumn = Math.floor((green.fromColumn + green.toColumn) / 2);
    const middleRow = Math.floor((green.fromRow + green.toRow) / 2);
    paintTerrainRect(
      grid,
      {
        fromColumn: green.fromColumn,
        toColumn: green.toColumn,
        fromRow: middleRow,
        toRow: middleRow + 1,
      },
      'cobblestone',
    );
    paintTerrainRect(
      grid,
      {
        fromColumn: middleColumn,
        toColumn: middleColumn + 1,
        fromRow: green.fromRow,
        toRow: green.toRow,
      },
      'cobblestone',
    );
  }

  for (const building of config.buildings) {
    paintBuildingApron(grid, building, config.pixelsPerUnit, cellPx);
  }
  paintAccessPaths(grid, config, config.pixelsPerUnit, cellPx);

  for (const road of config.roads) {
    const at = px(road.at);
    const size = px(road.width);
    const sidewalk = px(road.sidewalk);
    if (road.orientation === 'horizontal') {
      const band = alignedBandCells(at, at + size, cellPx, rows);
      if (sidewalk > 0) {
        // Acera y bordillo continuos a cada lado del asfalto: el bordillo
        // mantiene una franja intermedia para que la transición no sea brusca.
        for (const [curbRow, walkRow] of [
          [band.from - 1, band.from - 2],
          [band.to, band.to + 1],
        ] as const) {
          if (curbRow >= 0 && curbRow < rows) {
            paintTerrainRect(
              grid,
              { fromColumn: 0, toColumn: columns, fromRow: curbRow, toRow: curbRow + 1 },
              'curb',
            );
          }
          if (walkRow >= 0 && walkRow < rows) {
            paintTerrainRect(
              grid,
              { fromColumn: 0, toColumn: columns, fromRow: walkRow, toRow: walkRow + 1 },
              'sidewalk',
            );
          }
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
        for (const [curbColumn, walkColumn] of [
          [band.from - 1, band.from - 2],
          [band.to, band.to + 1],
        ] as const) {
          if (curbColumn >= 0 && curbColumn < columns) {
            paintTerrainRect(
              grid,
              { fromColumn: curbColumn, toColumn: curbColumn + 1, fromRow: 0, toRow: rows },
              'curb',
            );
          }
          if (walkColumn >= 0 && walkColumn < columns) {
            paintTerrainRect(
              grid,
              { fromColumn: walkColumn, toColumn: walkColumn + 1, fromRow: 0, toRow: rows },
              'sidewalk',
            );
          }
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
      // La playa cubre las celdas completas que toca; así el ancho real de 24 px
      // deja una fila de arena visible junto a la orilla.
      const beach: TerrainCellRange = {
        fromColumn: Math.max(0, Math.floor(px(feature.x) / cellPx)),
        toColumn: Math.min(columns, Math.ceil(px(feature.x + feature.width) / cellPx)),
        fromRow: Math.max(0, Math.floor(px(feature.y) / cellPx)),
        // Dos filas como mínimo si la playa toca el borde superior: una queda
        // como orilla y la siguiente conserva arena visible.
        toRow: Math.min(
          rows,
          Math.max(
            Math.floor(px(feature.y) / cellPx) + 2,
            Math.ceil(px(feature.y + feature.height) / cellPx),
          ),
        ),
      };
      paintTerrainRect(grid, beach, 'sand');
      // Malecón hidráulico: franja de dos celdas del lado terrestre real de la
      // playa, calculado con la geometría del mar (arriba, abajo o a un lado).
      const side =
        landwardSideForBeach(
          {
            x: px(feature.x),
            y: px(feature.y),
            width: px(feature.width),
            height: px(feature.height),
          },
          config.coastal
            .filter((item) => item.kind === 'sea')
            .map((item) => ({
              x: px(item.x),
              y: px(item.y),
              width: px(item.width),
              height: px(item.height),
            })),
        ) ?? (beach.fromRow <= 1 ? 'south' : 'north');
      if (side === 'south') {
        paintTerrainRect(
          grid,
          {
            fromColumn: beach.fromColumn,
            toColumn: beach.toColumn,
            fromRow: beach.toRow,
            toRow: beach.toRow + 2,
          },
          'hydraulic',
        );
      } else if (side === 'north') {
        paintTerrainRect(
          grid,
          {
            fromColumn: beach.fromColumn,
            toColumn: beach.toColumn,
            fromRow: beach.fromRow - 2,
            toRow: beach.fromRow,
          },
          'hydraulic',
        );
      } else if (side === 'east') {
        paintTerrainRect(
          grid,
          {
            fromColumn: beach.toColumn,
            toColumn: beach.toColumn + 2,
            fromRow: beach.fromRow,
            toRow: beach.toRow,
          },
          'hydraulic',
        );
      } else {
        paintTerrainRect(
          grid,
          {
            fromColumn: beach.fromColumn - 2,
            toColumn: beach.fromColumn,
            fromRow: beach.fromRow,
            toRow: beach.toRow,
          },
          'hydraulic',
        );
      }
    }
  }

  // Orilla: una celda de arena junto al agua se convierte en transición shore.
  for (let row = 0; row < grid.rows; row += 1) {
    for (let column = 0; column < grid.columns; column += 1) {
      if (terrainAt(grid, column, row) !== 'water') continue;
      for (const [deltaColumn, deltaRow] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ] as const) {
        const neighbourColumn = column + deltaColumn;
        const neighbourRow = row + deltaRow;
        if (terrainAt(grid, neighbourColumn, neighbourRow) === 'sand') {
          grid.cells[neighbourRow * grid.columns + neighbourColumn] = 'shore';
        }
      }
    }
  }

  return grid;
}
