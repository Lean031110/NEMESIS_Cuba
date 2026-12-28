/**
 * Sistema reutilizable de interiores.
 *
 * Una plantilla describe el suelo, las paredes, el vano de salida, los muebles
 * del atlas `interiors-furniture-v001` y los elementos con los que se puede
 * interactuar. Todas las acciones reutilizan contratos que ya existen en el
 * juego (abrir una app del teléfono o iniciar la siesta); el interior no crea
 * economía, saldos ni posiciones de servidor nuevas.
 *
 * El jugador se mueve en local dentro del inmueble. Su posición de mundo
 * confirmada por el servidor no cambia al entrar ni al salir: la escena
 * exterior se pausa y se reanuda en el mismo punto y con la misma cámara.
 *
 * Módulo puro (sin Phaser) para poder probar colisiones, rutas, puertas e
 * interacciones en Node.
 */
import type { SceneApp } from '../territory/sceneModel';
import type { MovementDirection } from '../movementClient';

export const INTERIOR_TILE_PX = 32;
export const INTERIOR_WALL_PX = 32;
export const INTERIOR_PLAYER_RADIUS = 7;
export const INTERIOR_EXIT_GAP_PX = 64;
export const INTERIOR_ZOOM = 1.4;
export const DOOR_INTERACTION_RADIUS_PX = 30;

export type InteriorTemplateId = 'bodega' | 'mercado' | 'consultorio' | 'escuela' | 'casa';
export type InteriorFloor = 'interior-wood' | 'commercial-tile';

export type InteriorAction =
  { readonly kind: 'app'; readonly app: SceneApp } | { readonly kind: 'rest' };

export interface InteriorFurniturePlacement {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export interface InteriorInteractable {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly label: string;
  readonly action: InteriorAction;
}

export interface InteriorTemplate {
  readonly id: InteriorTemplateId;
  readonly label: string;
  readonly archetype: string;
  readonly columns: number;
  readonly rows: number;
  readonly floor: InteriorFloor;
  readonly wallColor: number;
  readonly entry: { readonly x: number; readonly y: number; readonly facing: MovementDirection };
  readonly furniture: readonly InteriorFurniturePlacement[];
  readonly interactables: readonly InteriorInteractable[];
}

export interface FurnitureSpec {
  readonly frame: number;
  readonly footprint: { readonly width: number; readonly height: number };
  readonly collision: boolean;
}

/**
 * Muebles usados por las plantillas. Espeja los metadatos reales del atlas
 * `interiors-furniture-v001`; una prueba compara ambos para detectar deriva.
 */
export const FURNITURE_SPECS: Readonly<Record<string, FurnitureSpec>> = Object.freeze({
  'bed-single': { frame: 0, footprint: { width: 16, height: 24 }, collision: true },
  'bed-double': { frame: 1, footprint: { width: 30, height: 24 }, collision: true },
  sofa: { frame: 2, footprint: { width: 30, height: 16 }, collision: true },
  table: { frame: 3, footprint: { width: 16, height: 14 }, collision: true },
  chair: { frame: 4, footprint: { width: 10, height: 12 }, collision: true },
  wardrobe: { frame: 5, footprint: { width: 18, height: 24 }, collision: true },
  shelf: { frame: 6, footprint: { width: 20, height: 24 }, collision: true },
  stove: { frame: 7, footprint: { width: 18, height: 18 }, collision: true },
  fridge: { frame: 8, footprint: { width: 14, height: 22 }, collision: true },
  sink: { frame: 9, footprint: { width: 14, height: 14 }, collision: true },
  toilet: { frame: 10, footprint: { width: 12, height: 14 }, collision: true },
  tv: { frame: 11, footprint: { width: 18, height: 12 }, collision: true },
  counter: { frame: 12, footprint: { width: 24, height: 12 }, collision: true },
  register: { frame: 13, footprint: { width: 12, height: 10 }, collision: true },
  locker: { frame: 14, footprint: { width: 14, height: 20 }, collision: true },
  desk: { frame: 15, footprint: { width: 22, height: 14 }, collision: true },
  plant: { frame: 16, footprint: { width: 12, height: 18 }, collision: true },
  'crate-goods': { frame: 17, footprint: { width: 14, height: 12 }, collision: true },
  reception: { frame: 18, footprint: { width: 28, height: 14 }, collision: true },
  'kitchen-unit': { frame: 19, footprint: { width: 20, height: 12 }, collision: true },
  'bath-shower': { frame: 20, footprint: { width: 14, height: 16 }, collision: true },
  bookshelf: { frame: 21, footprint: { width: 22, height: 24 }, collision: true },
  rug: { frame: 22, footprint: { width: 26, height: 14 }, collision: false },
  'lamp-floor': { frame: 23, footprint: { width: 10, height: 20 }, collision: true },
});

function entryFor(columns: number, rows: number): InteriorTemplate['entry'] {
  return {
    x: (columns * INTERIOR_TILE_PX) / 2,
    y: rows * INTERIOR_TILE_PX - INTERIOR_WALL_PX - 10,
    facing: 'north',
  };
}

export const INTERIOR_TEMPLATES: Readonly<Record<InteriorTemplateId, InteriorTemplate>> =
  Object.freeze({
    bodega: Object.freeze({
      id: 'bodega',
      label: 'Bodega',
      archetype: 'bodega',
      columns: 20,
      rows: 14,
      floor: 'commercial-tile',
      wallColor: 0x3a2c22,
      entry: entryFor(20, 14),
      furniture: Object.freeze([
        { id: 'counter', x: 430, y: 300 },
        { id: 'register', x: 472, y: 252 },
        { id: 'shelf', x: 90, y: 90 },
        { id: 'shelf', x: 170, y: 90 },
        { id: 'shelf', x: 250, y: 90 },
        { id: 'fridge', x: 560, y: 120 },
        { id: 'crate-goods', x: 520, y: 120 },
        { id: 'locker', x: 60, y: 150 },
        { id: 'table', x: 200, y: 260 },
        { id: 'chair', x: 240, y: 280 },
        { id: 'plant', x: 60, y: 380 },
        { id: 'lamp-floor', x: 590, y: 250 },
      ]),
      interactables: Object.freeze([
        {
          id: 'mostrador-bodega',
          x: 430,
          y: 330,
          radius: 50,
          label: 'Atender el mostrador',
          action: Object.freeze({ kind: 'app', app: 'economy' }),
        },
      ]),
    }),
    mercado: Object.freeze({
      id: 'mercado',
      label: 'Mercado',
      archetype: 'mercado',
      columns: 20,
      rows: 14,
      floor: 'commercial-tile',
      wallColor: 0x3a2c22,
      entry: entryFor(20, 14),
      furniture: Object.freeze([
        { id: 'counter', x: 460, y: 140 },
        { id: 'register', x: 500, y: 180 },
        { id: 'reception', x: 200, y: 120 },
        { id: 'crate-goods', x: 120, y: 240 },
        { id: 'crate-goods', x: 150, y: 240 },
        { id: 'crate-goods', x: 180, y: 240 },
        { id: 'shelf', x: 500, y: 120 },
        { id: 'fridge', x: 580, y: 280 },
        { id: 'table', x: 320, y: 260 },
        { id: 'locker', x: 60, y: 100 },
        { id: 'crate-goods', x: 560, y: 360 },
        { id: 'plant', x: 60, y: 380 },
      ]),
      interactables: Object.freeze([
        {
          id: 'mostrador-mercado',
          x: 460,
          y: 185,
          radius: 50,
          label: 'Atender el mostrador',
          action: Object.freeze({ kind: 'app', app: 'economy' }),
        },
      ]),
    }),
    consultorio: Object.freeze({
      id: 'consultorio',
      label: 'Consultorio',
      archetype: 'consultorio',
      columns: 16,
      rows: 12,
      floor: 'commercial-tile',
      wallColor: 0x33424a,
      entry: entryFor(16, 12),
      furniture: Object.freeze([
        { id: 'desk', x: 200, y: 150 },
        { id: 'chair', x: 160, y: 150 },
        { id: 'shelf', x: 70, y: 100 },
        { id: 'locker', x: 440, y: 110 },
        { id: 'sink', x: 440, y: 300 },
        { id: 'plant', x: 70, y: 330 },
        { id: 'chair', x: 250, y: 150 },
        { id: 'toilet', x: 420, y: 240 },
        { id: 'bed-single', x: 120, y: 280 },
      ]),
      interactables: Object.freeze([
        {
          id: 'consulta-consultorio',
          x: 200,
          y: 200,
          radius: 46,
          label: 'Consultar el expediente',
          action: Object.freeze({ kind: 'app', app: 'profile' }),
        },
      ]),
    }),
    escuela: Object.freeze({
      id: 'escuela',
      label: 'Escuela',
      archetype: 'escuela',
      columns: 18,
      rows: 12,
      floor: 'interior-wood',
      wallColor: 0x4a3624,
      entry: entryFor(18, 12),
      furniture: Object.freeze([
        { id: 'desk', x: 120, y: 180 },
        { id: 'desk', x: 288, y: 180 },
        { id: 'desk', x: 456, y: 180 },
        { id: 'chair', x: 120, y: 215 },
        { id: 'chair', x: 288, y: 215 },
        { id: 'chair', x: 456, y: 215 },
        { id: 'bookshelf', x: 70, y: 90 },
        { id: 'bookshelf', x: 170, y: 90 },
        { id: 'shelf', x: 470, y: 90 },
        { id: 'plant', x: 60, y: 330 },
        { id: 'plant', x: 520, y: 330 },
      ]),
      interactables: Object.freeze([
        {
          id: 'pupitre-escuela',
          x: 288,
          y: 240,
          radius: 46,
          label: 'Revisar las tareas',
          action: Object.freeze({ kind: 'app', app: 'missions' }),
        },
      ]),
    }),
    casa: Object.freeze({
      id: 'casa',
      label: 'Casa de barrio',
      archetype: 'casa',
      columns: 16,
      rows: 12,
      floor: 'interior-wood',
      wallColor: 0x4a3624,
      entry: entryFor(16, 12),
      furniture: Object.freeze([
        { id: 'bed-double', x: 90, y: 130 },
        { id: 'wardrobe', x: 160, y: 100 },
        { id: 'bath-shower', x: 450, y: 240 },
        { id: 'tv', x: 350, y: 100 },
        { id: 'kitchen-unit', x: 430, y: 90 },
        { id: 'stove', x: 460, y: 110 },
        { id: 'fridge', x: 430, y: 160 },
        { id: 'rug', x: 256, y: 220 },
        { id: 'sofa', x: 180, y: 280 },
        { id: 'table', x: 280, y: 280 },
        { id: 'chair', x: 280, y: 320 },
        { id: 'lamp-floor', x: 60, y: 220 },
        { id: 'plant', x: 450, y: 330 },
      ]),
      interactables: Object.freeze([
        {
          id: 'cama-casa',
          x: 90,
          y: 175,
          radius: 46,
          label: 'Descansar en la cama',
          action: Object.freeze({ kind: 'rest' }),
        },
      ]),
    }),
  });

export const INTERIOR_TEMPLATE_IDS = Object.freeze(
  Object.keys(INTERIOR_TEMPLATES) as InteriorTemplateId[],
);

/** Los 24 muebles del atlas tienen al menos una plantilla que los usa. */
export const INTERIORS_FRAME_IDS_USED = Object.freeze(Object.keys(FURNITURE_SPECS));

/** Plantilla de interior para un arquetipo de edificio; `null` si no tiene. */
export function interiorTemplateForArchetype(archetype: string): InteriorTemplateId | null {
  for (const id of INTERIOR_TEMPLATE_IDS) {
    if (INTERIOR_TEMPLATES[id].archetype === archetype) return id;
  }
  return null;
}

export interface InteriorCollider {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface InteriorLayout {
  readonly template: InteriorTemplate;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly wall: number;
  readonly exitRect: InteriorCollider;
  readonly colliders: readonly InteriorCollider[];
}

export function buildInteriorLayout(templateId: InteriorTemplateId): InteriorLayout {
  const template = INTERIOR_TEMPLATES[templateId];
  const widthPx = template.columns * INTERIOR_TILE_PX;
  const heightPx = template.rows * INTERIOR_TILE_PX;
  const gap = INTERIOR_EXIT_GAP_PX;
  const exitRect = {
    x: widthPx / 2 - gap / 2,
    y: heightPx - INTERIOR_WALL_PX,
    width: gap,
    height: INTERIOR_WALL_PX,
  };
  const colliders: InteriorCollider[] = [];
  for (const placement of template.furniture) {
    const spec = FURNITURE_SPECS[placement.id];
    if (spec === undefined || !spec.collision) continue;
    colliders.push({
      x: placement.x - spec.footprint.width / 2,
      y: placement.y - spec.footprint.height,
      width: spec.footprint.width,
      height: spec.footprint.height,
    });
  }
  return { template, widthPx, heightPx, wall: INTERIOR_WALL_PX, exitRect, colliders };
}

function overlaps(collider: InteriorCollider, x: number, y: number, radius: number): boolean {
  return (
    x + radius > collider.x &&
    x - radius < collider.x + collider.width &&
    y + radius > collider.y &&
    y - radius < collider.y + collider.height
  );
}

/** `true` si los pies del jugador pueden ocupar la posición (paredes y muebles). */
export function isWalkable(layout: InteriorLayout, x: number, y: number): boolean {
  const r = INTERIOR_PLAYER_RADIUS;
  if (x < layout.wall + r || x > layout.widthPx - layout.wall - r) return false;
  const exit = layout.exitRect;
  const inDoorway = x > exit.x + r && x < exit.x + exit.width - r;
  if (y < layout.wall + r) return false;
  if (!inDoorway && y > layout.heightPx - layout.wall - r) return false;
  if (inDoorway && y > layout.heightPx - r - 1) return false;
  for (const collider of layout.colliders) {
    if (overlaps(collider, x, y, r)) return false;
  }
  return true;
}

export interface InteriorPoint {
  readonly x: number;
  readonly y: number;
}

/** Movimiento con deslizamiento por ejes: nunca atraviesa pared ni mueble. */
export function moveInInterior(
  layout: InteriorLayout,
  from: InteriorPoint,
  deltaX: number,
  deltaY: number,
): InteriorPoint {
  let x = from.x;
  let y = from.y;
  if (isWalkable(layout, x + deltaX, y)) x += deltaX;
  if (isWalkable(layout, x, y + deltaY)) y += deltaY;
  return { x, y };
}

/** `true` cuando los pies cruzan el vano de salida. */
export function exitTriggered(layout: InteriorLayout, x: number, y: number): boolean {
  const exit = layout.exitRect;
  return y >= exit.y - 2 && x >= exit.x && x <= exit.x + exit.width;
}

export interface InteriorInteractableHit {
  readonly interactable: InteriorInteractable;
  readonly distance: number;
}

/** Interactuable más cercano dentro de su radio; empate resuelto por id. */
export function findInteriorInteractable(
  layout: InteriorLayout,
  position: InteriorPoint,
): InteriorInteractableHit | null {
  let best: InteriorInteractableHit | null = null;
  for (const interactable of layout.template.interactables) {
    const distance = Math.hypot(position.x - interactable.x, position.y - interactable.y);
    if (distance > interactable.radius) continue;
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance && interactable.id < best.interactable.id)
    ) {
      best = { interactable, distance };
    }
  }
  return best;
}

/**
 * Intersección exacta segmento-rectángulo ampliado por el radio del jugador.
 * Un muestreo cada 2 px puede saltarse la esquina de un mueble; Liang–Barsky
 * sobre el rectángulo abierto elimina ese falso positivo.
 */
function segmentCrossesExpandedCollider(
  from: InteriorPoint,
  to: InteriorPoint,
  collider: InteriorCollider,
): boolean {
  const r = INTERIOR_PLAYER_RADIUS;
  const minX = collider.x - r;
  const maxX = collider.x + collider.width + r;
  const minY = collider.y - r;
  const maxY = collider.y + collider.height + r;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  if (!clip(-dx, from.x - minX)) return false;
  if (!clip(dx, maxX - from.x)) return false;
  if (!clip(-dy, from.y - minY)) return false;
  if (!clip(dy, maxY - from.y)) return false;
  if (t1 <= t0) return false;
  // Un tramo sobre el borde del rectángulo es caminable; solo el interior no lo es.
  const mid = (t0 + t1) / 2;
  const x = from.x + dx * mid;
  const y = from.y + dy * mid;
  return x > minX && x < maxX && y > minY && y < maxY;
}

/** `true` si todo el segmento recto entre dos puntos caminables es transitable. */
export function isWalkableSegment(
  layout: InteriorLayout,
  from: InteriorPoint,
  to: InteriorPoint,
): boolean {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const samples = Math.max(1, Math.ceil(distance / 2));
  for (let index = 0; index <= samples; index += 1) {
    const t = index / samples;
    if (!isWalkable(layout, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t)) {
      return false;
    }
  }
  for (const collider of layout.colliders) {
    if (segmentCrossesExpandedCollider(from, to, collider)) return false;
  }
  return true;
}

/**
 * Segmento recto transitable que no cruza el disparador de salida si el origen
 * todavía está dentro, salvo que la ruta apunte explícitamente a la salida
 * (`allowExit`). Una ruta hacia el interior nunca pisa el vano por un waypoint
 * intermedio.
 */
function isSafeInteriorSegment(
  layout: InteriorLayout,
  from: InteriorPoint,
  to: InteriorPoint,
  allowExit = false,
): boolean {
  if (!isWalkableSegment(layout, from, to)) return false;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const samples = Math.max(1, Math.ceil(distance / 2));
  const startedTriggered = allowExit || exitTriggered(layout, from.x, from.y);
  if (startedTriggered) return true;
  for (let index = 0; index <= samples; index += 1) {
    const t = index / samples;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t;
    if (exitTriggered(layout, x, y)) return false;
  }
  return true;
}

/**
 * Ruta local por BFS sobre una rejilla de 8 px.
 *
 * La celda que corresponde a una posición caminable puede estar ocupada (por
 * ejemplo, junto al borde de un mueble). Por eso el origen y el destino se
 * resuelven a la celda transitable más cercana con un segmento recto
 * transitable desde la posición real; la ruta final encadena esos segmentos
 * y nunca cruza paredes ni muebles.
 */
export function findInteriorPath(
  layout: InteriorLayout,
  from: InteriorPoint,
  target: InteriorPoint,
  step = 8,
): readonly InteriorPoint[] | null {
  if (!isWalkable(layout, from.x, from.y)) return null;
  if (!isWalkable(layout, target.x, target.y)) return null;
  const columns = Math.floor(layout.widthPx / step);
  const rows = Math.floor(layout.heightPx / step);
  const key = (column: number, row: number) => row * columns + column;
  const center = (column: number, row: number): InteriorPoint => ({
    x: column * step,
    y: row * step,
  });
  const targetInExit = exitTriggered(layout, target.x, target.y);
  const nearest = (
    point: InteriorPoint,
    allowExit: boolean,
  ): { column: number; row: number; point: InteriorPoint } | null => {
    const baseColumn = Math.min(columns - 1, Math.max(0, Math.round(point.x / step)));
    const baseRow = Math.min(rows - 1, Math.max(0, Math.round(point.y / step)));
    let best: { column: number; row: number; point: InteriorPoint; distance: number } | null = null;
    for (let radius = 0; radius <= 8; radius += 1) {
      for (let row = baseRow - radius; row <= baseRow + radius; row += 1) {
        for (let column = baseColumn - radius; column <= baseColumn + radius; column += 1) {
          if (column < 0 || row < 0 || column >= columns || row >= rows) continue;
          // Solo el anillo exterior de cada radio para no repetir celdas.
          if (
            radius > 0 &&
            Math.abs(column - baseColumn) !== radius &&
            Math.abs(row - baseRow) !== radius
          ) {
            continue;
          }
          const candidate = center(column, row);
          if (!isWalkable(layout, candidate.x, candidate.y)) continue;
          if (!isSafeInteriorSegment(layout, point, candidate, allowExit)) continue;
          const distance = Math.hypot(candidate.x - point.x, candidate.y - point.y);
          if (
            best === null ||
            distance < best.distance ||
            (distance === best.distance && key(column, row) < key(best.column, best.row))
          ) {
            best = { column, row, point: candidate, distance };
          }
        }
      }
      if (best !== null) break;
    }
    return best;
  };
  const start = nearest(from, false);
  const goal = nearest(target, targetInExit);
  if (start === null || goal === null) return null;
  const previous = new Map<number, number>();
  const queue: { column: number; row: number }[] = [start];
  previous.set(key(start.column, start.row), -1);
  let found = false;
  let head = 0;
  while (head < queue.length && head < 20_000) {
    const current = queue[head]!;
    head += 1;
    if (current.column === goal.column && current.row === goal.row) {
      found = true;
      break;
    }
    const currentPoint = center(current.column, current.row);
    for (const [deltaColumn, deltaRow] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const column = current.column + deltaColumn;
      const row = current.row + deltaRow;
      if (column < 0 || row < 0 || column >= columns || row >= rows) continue;
      const id = key(column, row);
      if (previous.has(id)) continue;
      const point = center(column, row);
      if (!isWalkable(layout, point.x, point.y)) continue;
      if (!isSafeInteriorSegment(layout, currentPoint, point, targetInExit)) continue;
      previous.set(id, key(current.column, current.row));
      queue.push({ column, row });
    }
  }
  if (!found) return null;
  const cells: InteriorPoint[] = [];
  let cursor = key(goal.column, goal.row);
  while (cursor !== -1) {
    const column = cursor % columns;
    const row = Math.floor(cursor / columns);
    cells.push(center(column, row));
    cursor = previous.get(cursor) ?? -1;
  }
  cells.reverse();
  const path: InteriorPoint[] = [];
  // Primer punto: el centro de la celda de origen si el jugador no está ya en él.
  if (Math.hypot(start.point.x - from.x, start.point.y - from.y) > 0.001) {
    path.push(start.point);
  }
  for (const cell of cells.slice(1)) {
    const last = path.at(-1) ?? start.point;
    if (Math.hypot(cell.x - last.x, cell.y - last.y) > 0.001) path.push(cell);
  }
  const last = path.at(-1) ?? start.point;
  if (Math.hypot(target.x - last.x, target.y - last.y) > 0.001) {
    if (!isSafeInteriorSegment(layout, last, target, targetInExit)) return null;
    path.push({ x: target.x, y: target.y });
  }
  // Comprobación final de toda la polilínea desde la posición real: cada
  // segmento debe ser transitable y no cruzar el disparador de salida salvo
  // que el destino pedido esté dentro de la salida.
  let priorPoint = from;
  for (const point of path) {
    if (!isSafeInteriorSegment(layout, priorPoint, point, targetInExit)) return null;
    priorPoint = point;
  }
  return path;
}

export interface InteriorFurniturePlan {
  readonly placement: InteriorFurniturePlacement;
  readonly spec: FurnitureSpec;
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  readonly collider: InteriorCollider | null;
}

function depthFor(y: number): number {
  return 10 + y / 1000;
}

export function planInteriorFurniture(
  templateId: InteriorTemplateId,
): readonly InteriorFurniturePlan[] {
  const layout = buildInteriorLayout(templateId);
  return layout.template.furniture.map((placement) => {
    const spec = FURNITURE_SPECS[placement.id] ?? {
      frame: 0,
      footprint: { width: 16, height: 16 },
      collision: false,
    };
    const collider = spec.collision
      ? {
          x: placement.x - spec.footprint.width / 2,
          y: placement.y - spec.footprint.height,
          width: spec.footprint.width,
          height: spec.footprint.height,
        }
      : null;
    return {
      placement,
      spec,
      x: placement.x,
      y: placement.y,
      depth: depthFor(placement.y),
      collider,
    };
  });
}

export interface InteriorFloorStamp {
  readonly column: number;
  readonly row: number;
  readonly frame: string;
}

export interface InteriorFloorPlan {
  readonly material: InteriorFloor;
  readonly columns: number;
  readonly rows: number;
  readonly cellPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly stamps: readonly InteriorFloorStamp[];
}

/** Plan de suelo interior con variantes deterministas del atlas de terreno. */
export function planInteriorFloor(templateId: InteriorTemplateId): InteriorFloorPlan {
  const template = INTERIOR_TEMPLATES[templateId];
  const columns = Math.ceil((template.columns * INTERIOR_TILE_PX) / 32);
  const rows = Math.ceil((template.rows * INTERIOR_TILE_PX) / 32);
  const stamps: InteriorFloorStamp[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const variant = (column * 31 + row * 17 + template.floor.length * 7) % 4;
      stamps.push({ column, row, frame: `${template.floor}:center:${variant}` });
    }
  }
  return {
    material: template.floor,
    columns,
    rows,
    cellPx: 32,
    widthPx: template.columns * INTERIOR_TILE_PX,
    heightPx: template.rows * INTERIOR_TILE_PX,
    stamps,
  };
}

export interface DoorInfo {
  readonly buildingId: string;
  readonly archetype: string;
  readonly templateId: InteriorTemplateId;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly depth: number;
}

/** Puertas reales de una escena: centro inferior de cada edificio con interior. */
export function enterableDoors(config: {
  readonly pixelsPerUnit: number;
  readonly buildings: readonly {
    readonly id: string;
    readonly archetype: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[];
}): readonly DoorInfo[] {
  const doors: DoorInfo[] = [];
  for (const building of config.buildings) {
    const templateId = interiorTemplateForArchetype(building.archetype);
    if (templateId === null) continue;
    const x = (building.x + building.width / 2) * config.pixelsPerUnit;
    const y = (building.y + building.height) * config.pixelsPerUnit;
    doors.push({
      buildingId: building.id,
      archetype: building.archetype,
      templateId,
      label: INTERIOR_TEMPLATES[templateId].label,
      x,
      y,
      depth: depthFor(y),
    });
  }
  return doors;
}

/** Puerta más cercana dentro del radio de interacción; `null` si no hay. */
export function findNearbyDoor(
  doors: readonly DoorInfo[],
  x: number,
  y: number,
  radiusPx = DOOR_INTERACTION_RADIUS_PX,
): DoorInfo | null {
  let best: { door: DoorInfo; distance: number } | null = null;
  for (const door of doors) {
    const distance = Math.hypot(x - door.x, y - door.y);
    if (distance > radiusPx) continue;
    if (
      best === null ||
      distance < best.distance ||
      (distance === best.distance && door.buildingId < best.door.buildingId)
    ) {
      best = { door, distance };
    }
  }
  return best?.door ?? null;
}
