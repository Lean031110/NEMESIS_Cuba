/**
 * Planificador de regiones para mapas grandes.
 *
 * Lógica pura, sin Phaser ni sistema de archivos: decide qué celdas del mundo
 * deben estar cargadas, cuáles se pueden descargar y cuánta memoria ocupan.
 * La escena solo aplica el plan. Así la política de memoria se prueba sin
 * arrancar un canvas.
 *
 * Convención: `camera.x`/`camera.y` son la esquina superior izquierda del mundo
 * visible (en Phaser, `camera.worldView.x/y`). El zoom reduce el mundo visible.
 */
export const REGION_FORMAT = 'nemesis.region-plan/1';

const DEFAULT_CELL_PX = 512;
const DEFAULT_RING = 1;
const MAX_CELL_PX = 8192;

function positive(value, label) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} debe ser > 0`);
  return value;
}

export function cellKey(col, row) {
  if (!Number.isInteger(col) || !Number.isInteger(row)) throw new Error('celda no entera');
  return `${col}:${row}`;
}

export function cellForPoint(x, y, cellPx = DEFAULT_CELL_PX) {
  positive(cellPx, 'cellPx');
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('punto inválido');
  return { col: Math.floor(x / cellPx), row: Math.floor(y / cellPx) };
}

/** Rango de celdas que toca el rectángulo visible, sin anillo. */
export function visibleCellBounds({
  cameraX = 0,
  cameraY = 0,
  viewportWidth,
  viewportHeight,
  zoom = 1,
  cellPx = DEFAULT_CELL_PX,
} = {}) {
  positive(viewportWidth, 'viewportWidth');
  positive(viewportHeight, 'viewportHeight');
  positive(zoom, 'zoom');
  positive(cellPx, 'cellPx');
  if (!Number.isFinite(cameraX) || !Number.isFinite(cameraY)) throw new Error('cámara inválida');
  const worldWidth = viewportWidth / zoom;
  const worldHeight = viewportHeight / zoom;
  // Borde derecho/abajo abierto: un viewport de 3 celdas exactas no toca la 4.ª.
  const maxCol = Math.ceil((cameraX + worldWidth) / cellPx) - 1;
  const maxRow = Math.ceil((cameraY + worldHeight) / cellPx) - 1;
  return {
    minCol: Math.floor(cameraX / cellPx),
    maxCol: Math.max(Math.floor(cameraX / cellPx), maxCol),
    minRow: Math.floor(cameraY / cellPx),
    maxRow: Math.max(Math.floor(cameraY / cellPx), maxRow),
  };
}

export function expandBounds(bounds, ring = DEFAULT_RING) {
  if (!Number.isInteger(ring) || ring < 0) throw new Error('ring debe ser un entero >= 0');
  return {
    minCol: bounds.minCol - ring,
    maxCol: bounds.maxCol + ring,
    minRow: bounds.minRow - ring,
    maxRow: bounds.maxRow + ring,
  };
}

export function cellsInBounds(bounds) {
  const cells = [];
  for (let row = bounds.minRow; row <= bounds.maxRow; row += 1) {
    for (let col = bounds.minCol; col <= bounds.maxCol; col += 1) {
      cells.push(cellKey(col, row));
    }
  }
  return cells;
}

function parseCell(key) {
  const [col, row] = key.split(':').map(Number);
  return { col, row };
}

function distanceToCamera(key, camera, cellPx) {
  const { col, row } = parseCell(key);
  const centreX = (col + 0.5) * cellPx;
  const centreY = (row + 0.5) * cellPx;
  const dx = centreX - camera.x;
  const dy = centreY - camera.y;
  return dx * dx + dy * dy;
}

/** Orden estable: primero lo más cercano a la cámara y, a igual distancia, por clave. */
export function orderForLoading(cells, camera, cellPx = DEFAULT_CELL_PX) {
  return [...cells].sort((left, right) => {
    const delta = distanceToCamera(left, camera, cellPx) - distanceToCamera(right, camera, cellPx);
    return delta !== 0 ? delta : left.localeCompare(right);
  });
}

/**
 * Plan de carga para un fotograma.
 *
 * `viewport` va en píxeles de pantalla; el zoom se aplica aquí. `maxLoadsPerTick`
 * limita cuántos atlas se piden de golpe para no bloquear el hilo principal.
 */
export function planRegions({
  camera = { x: 0, y: 0 },
  viewport,
  cellPx = DEFAULT_CELL_PX,
  zoom = 1,
  ring = DEFAULT_RING,
  loaded = [],
  maxLoadsPerTick = 4,
} = {}) {
  positive(cellPx, 'cellPx');
  if (cellPx > MAX_CELL_PX) throw new Error(`cellPx no puede superar ${MAX_CELL_PX}`);
  if (!Number.isInteger(maxLoadsPerTick) || maxLoadsPerTick < 1) {
    throw new Error('maxLoadsPerTick debe ser un entero >= 1');
  }
  if (!viewport) throw new Error('falta viewport');
  const visibleBounds = visibleCellBounds({
    cameraX: camera.x,
    cameraY: camera.y,
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    zoom,
    cellPx,
  });
  const keep = cellsInBounds(expandBounds(visibleBounds, ring));
  const visible = cellsInBounds(visibleBounds);
  const resident = new Set(loaded);
  const keepSet = new Set(keep);
  const pending = orderForLoading(
    keep.filter((key) => !resident.has(key)),
    camera,
    cellPx,
  );
  const load = pending.slice(0, maxLoadsPerTick);
  const deferred = pending.slice(maxLoadsPerTick);
  const unload = [...new Set(loaded)].filter((key) => !keepSet.has(key));
  return {
    format: REGION_FORMAT,
    cellPx,
    zoom,
    ring,
    bounds: visibleBounds,
    visible,
    keep,
    load,
    deferred,
    unload,
  };
}

/** Bytes de una textura RGBA sin comprimir, el peor caso alojado en GPU/CPU. */
export function textureBytes(width, height) {
  positive(width, 'width');
  positive(height, 'height');
  return Math.ceil(width) * Math.ceil(height) * 4;
}

export function planBytes(cells, bytesPerCell) {
  positive(bytesPerCell, 'bytesPerCell');
  return cells.length * bytesPerCell;
}

export function withinBudget(plan, { bytesPerCell, budgetBytes } = {}) {
  positive(bytesPerCell, 'bytesPerCell');
  positive(budgetBytes, 'budgetBytes');
  const bytes = planBytes(plan.keep, bytesPerCell);
  return { ok: bytes <= budgetBytes, bytes, budgetBytes, cells: plan.keep.length };
}
