/**
 * Visibilidad por regiones de los objetos estáticos del barrio.
 *
 * El planificador completo vive en `tools/assets/src/regions.mjs` y decide qué
 * celdas cargar y descargar. Aquí solo se traduce la vista de la cámara a
 * claves de celda y se aplica visibilidad a objetos ya dibujados: no mueve
 * coordenadas, no altera colisiones y no toca entidades con autoridad del
 * servidor. La carga de atlas por región sigue pendiente de arte aprobado.
 */
export const REGION_CELL_PX = 512;

export interface WorldView {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface RegionObject {
  setVisible(visible: boolean): unknown;
}

export function regionKeyFor(x: number, y: number, cellPx: number = REGION_CELL_PX): string {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('punto de región inválido');
  if (!Number.isFinite(cellPx) || cellPx <= 0) throw new Error('cellPx de región inválido');
  return `${Math.floor(x / cellPx)}:${Math.floor(y / cellPx)}`;
}

/** Celdas que toca la vista, con anillo de precarga. Borde derecho abierto. */
export function visibleRegionKeys(
  view: WorldView,
  cellPx: number = REGION_CELL_PX,
  ring = 1,
): Set<string> {
  if (!Number.isFinite(cellPx) || cellPx <= 0) throw new Error('cellPx de región inválido');
  if (!Number.isInteger(ring) || ring < 0) throw new Error('anillo de región inválido');
  for (const value of [view.x, view.y, view.width, view.height]) {
    if (!Number.isFinite(value)) throw new Error('vista de región inválida');
  }
  if (view.width <= 0 || view.height <= 0) throw new Error('vista de región vacía');
  const minCol = Math.floor(view.x / cellPx) - ring;
  const maxCol =
    Math.max(Math.floor(view.x / cellPx), Math.ceil((view.x + view.width) / cellPx) - 1) + ring;
  const minRow = Math.floor(view.y / cellPx) - ring;
  const maxRow =
    Math.max(Math.floor(view.y / cellPx), Math.ceil((view.y + view.height) / cellPx) - 1) + ring;
  const keys = new Set<string>();
  for (let row = minRow; row <= maxRow; row += 1) {
    for (let col = minCol; col <= maxCol; col += 1) keys.add(`${col}:${row}`);
  }
  return keys;
}

/** Oculta lo que no está en `keep` y muestra lo que sí. Devuelve el recuento. */
export function applyRegionVisibility(
  groups: ReadonlyMap<string, readonly RegionObject[]>,
  keep: ReadonlySet<string>,
): { shown: number; hidden: number } {
  let shown = 0;
  let hidden = 0;
  for (const [key, objects] of groups) {
    const visible = keep.has(key);
    for (const object of objects) object.setVisible(visible);
    if (visible) shown += objects.length;
    else hidden += objects.length;
  }
  return { shown, hidden };
}
