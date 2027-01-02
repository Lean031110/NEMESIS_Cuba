/**
 * Zona jugable derivada del catálogo geográfico.
 *
 * La zona piloto conserva su geometría histórica. Cualquier otro municipio usa
 * el paquete GAME_GENERATED: el servidor mide, colisiona y sitúa al personaje
 * en miliunidades, y el cliente solo dibuja lo que confirma el servidor.
 */
import { FIRST_NEIGHBORHOOD, type MovementZone } from '@nemesis/domain';
import {
  ADMINISTRATIVE_CATALOG,
  SCENE_PIXELS_PER_UNIT,
  municipalityByCode,
  type BuildingRecord,
  type InteriorPlan,
  type InteriorRoom,
  type Point,
  type SettlementPackage,
} from '@nemesis/geography';

export const PILOT_MUNICIPALITY_CODE = '2301';
/**
 * Escala de presentación del municipio: el paquete mide en unidades de ~2 km y
 * 2 px/unidad deja ver una manzana y las avenidas próximas al aparecer. El
 * contenido exportado conserva `SCENE_PIXELS_PER_UNIT = 4`; esta es una
 * decisión de cámara, no de geometría.
 */
export const MUNICIPAL_PIXELS_PER_UNIT = SCENE_PIXELS_PER_UNIT / 2;
export const PILOT_SCENE_ID = FIRST_NEIGHBORHOOD.id;
export const INTERIOR_SCENE_PREFIX = 'interior-';
/** Escala de presentación interior: una habitación de 8×12 u ocupa 192×288 px. */
export const INTERIOR_PIXELS_PER_UNIT = 24;
const INTERIOR_SPEED_PER_SECOND = 3_000;
export const INTERIOR_EXIT_RADIUS_UNITS = 4;
const WALL_MILLI = 140;
const DOOR_GAP_MILLI = 1_400;

export interface GeographyZoneView {
  readonly municipalityCode: string;
  readonly municipalityName: string;
  readonly sceneId: string;
  readonly contentHash: string | null;
  readonly sceneVersion: string;
  /** Dimensiones en miliunidades. */
  readonly width: number;
  readonly height: number;
  /** Punto de aparición en miliunidades. */
  readonly spawn: Point;
  /** Píxeles de mundo por miliunidad. */
  readonly pixelsPerMilliunit: number;
  readonly synthetic: boolean;
  /** Presente solo cuando la escena es el plano interior de un edificio. */
  readonly kind?: 'interior';
  readonly interiorId?: string;
  readonly interiorName?: string;
  readonly buildingId?: string;
  readonly buildingName?: string;
  readonly exit?: Point;
}

export function isPilotScene(sceneId: string): boolean {
  return sceneId === PILOT_SCENE_ID;
}

export function interiorSceneId(interiorId: string): string {
  return `${INTERIOR_SCENE_PREFIX}${interiorId}`;
}

export function interiorIdForScene(sceneId: string): string | null {
  return sceneId.startsWith(INTERIOR_SCENE_PREFIX)
    ? sceneId.slice(INTERIOR_SCENE_PREFIX.length)
    : null;
}

export interface ResolvedInterior {
  readonly pkg: SettlementPackage;
  readonly interior: InteriorPlan;
  readonly building: BuildingRecord;
}

export function resolveInterior(
  municipalityCode: string,
  sceneId: string,
): ResolvedInterior | null {
  const interiorId = interiorIdForScene(sceneId);
  if (interiorId === null) return null;
  const pkg = municipalityByCode(municipalityCode);
  if (pkg === null) return null;
  const interior = pkg.interiors.find((item) => item.id === interiorId);
  if (interior === undefined) return null;
  const building = pkg.buildings.find((item) => item.id === interior.buildingId);
  if (building === undefined) return null;
  return { pkg, interior, building };
}

/** Coordenada absoluta del paquete → miliunidades locales del plano. */
export function interiorLocalPoint(interior: InteriorPlan, point: Point): Point {
  return {
    x: Math.round((point.x - interior.bounds.x) * 1_000),
    y: Math.round((point.y - interior.bounds.y) * 1_000),
  };
}

function localRect(room: InteriorRoom, interior: InteriorPlan): LocalRoom {
  return {
    id: room.id,
    x: (room.x - interior.bounds.x) * 1_000,
    y: (room.y - interior.bounds.y) * 1_000,
    width: room.width * 1_000,
    height: room.height * 1_000,
  };
}

type Edge = 'north' | 'south' | 'west' | 'east';

interface LocalRoom {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function sharedEdge(a: LocalRoom, b: LocalRoom): { edge: Edge; start: number; end: number } | null {
  const eps = 1;
  if (Math.abs(a.y - (b.y + b.height)) <= eps) {
    const start = Math.max(a.x, b.x);
    const end = Math.min(a.x + a.width, b.x + b.width);
    return end - start > eps ? { edge: 'north', start, end } : null;
  }
  if (Math.abs(a.y + a.height - b.y) <= eps) {
    const start = Math.max(a.x, b.x);
    const end = Math.min(a.x + a.width, b.x + b.width);
    return end - start > eps ? { edge: 'south', start, end } : null;
  }
  if (Math.abs(a.x - (b.x + b.width)) <= eps) {
    const start = Math.max(a.y, b.y);
    const end = Math.min(a.y + a.height, b.y + b.height);
    return end - start > eps ? { edge: 'west', start, end } : null;
  }
  if (Math.abs(a.x + a.width - b.x) <= eps) {
    const start = Math.max(a.y, b.y);
    const end = Math.min(a.y + a.height, b.y + b.height);
    return end - start > eps ? { edge: 'east', start, end } : null;
  }
  return null;
}

/**
 * Muros autoritativos del plano. Las habitaciones son áreas, no muros: se
 * levantan tabiques en sus bordes interiores y se abre un hueco en cada puerta
 * que conecta dos habitaciones. El perímetro exterior lo limita la propia zona.
 */
export function interiorWallObstacles(interior: InteriorPlan): {
  x: number;
  y: number;
  width: number;
  height: number;
}[] {
  const rooms = new Map(interior.rooms.map((room) => [room.id, localRect(room, interior)]));
  const width = interior.bounds.width * 1_000;
  const height = interior.bounds.height * 1_000;
  const walls: { x: number; y: number; width: number; height: number }[] = [];

  for (const room of rooms.values()) {
    const edges: { edge: Edge; start: number; end: number; fixed: number }[] = [
      { edge: 'north', start: room.x, end: room.x + room.width, fixed: room.y },
      { edge: 'south', start: room.x, end: room.x + room.width, fixed: room.y + room.height },
      { edge: 'west', start: room.y, end: room.y + room.height, fixed: room.x },
      { edge: 'east', start: room.y, end: room.y + room.height, fixed: room.x + room.width },
    ];
    for (const edge of edges) {
      const onOuterBoundary =
        (edge.edge === 'north' && Math.abs(edge.fixed) <= 1) ||
        (edge.edge === 'south' && Math.abs(edge.fixed - height) <= 1) ||
        (edge.edge === 'west' && Math.abs(edge.fixed) <= 1) ||
        (edge.edge === 'east' && Math.abs(edge.fixed - width) <= 1);
      if (onOuterBoundary) continue;

      const gaps: { start: number; end: number }[] = [];
      for (const door of interior.doors) {
        const otherId =
          door.roomId === room.id
            ? door.connectsTo
            : door.connectsTo === room.id
              ? door.roomId
              : null;
        if (otherId === null || otherId === 'exterior') continue;
        const other = rooms.get(otherId);
        if (other === undefined) continue;
        const shared = sharedEdge(room, other);
        if (shared === null || shared.edge !== edge.edge) continue;
        const doorAlong =
          edge.edge === 'north' || edge.edge === 'south'
            ? (door.x - interior.bounds.x) * 1_000
            : (door.y - interior.bounds.y) * 1_000;
        const center = Math.min(Math.max(doorAlong, shared.start), shared.end);
        gaps.push({
          start: Math.max(shared.start, center - DOOR_GAP_MILLI / 2),
          end: Math.min(shared.end, center + DOOR_GAP_MILLI / 2),
        });
      }
      gaps.sort((a, b) => a.start - b.start);
      let cursor = edge.start;
      const segments: { start: number; end: number }[] = [];
      for (const gap of gaps) {
        if (gap.start > cursor)
          segments.push({ start: cursor, end: Math.min(gap.start, edge.end) });
        cursor = Math.max(cursor, gap.end);
      }
      if (cursor < edge.end) segments.push({ start: cursor, end: edge.end });

      for (const segment of segments) {
        if (segment.end - segment.start <= 1) continue;
        walls.push(
          edge.edge === 'north' || edge.edge === 'south'
            ? {
                x: segment.start,
                y: edge.fixed - WALL_MILLI / 2,
                width: segment.end - segment.start,
                height: WALL_MILLI,
              }
            : {
                x: edge.fixed - WALL_MILLI / 2,
                y: segment.start,
                width: WALL_MILLI,
                height: segment.end - segment.start,
              },
        );
      }
    }
  }
  return walls;
}

export function pilotZoneView(): GeographyZoneView {
  return {
    municipalityCode: PILOT_MUNICIPALITY_CODE,
    municipalityName: 'La Habana · zona piloto',
    sceneId: PILOT_SCENE_ID,
    contentHash: null,
    sceneVersion: 'pilot-neighborhood/1',
    width: FIRST_NEIGHBORHOOD.width,
    height: FIRST_NEIGHBORHOOD.height,
    spawn: FIRST_NEIGHBORHOOD.spawn,
    pixelsPerMilliunit: 0.04,
    synthetic: true,
  };
}

export function interiorZoneView(
  municipalityCode: string,
  sceneId: string,
): GeographyZoneView | null {
  const resolved = resolveInterior(municipalityCode, sceneId);
  if (resolved === null) return null;
  const { pkg, interior, building } = resolved;
  const record = ADMINISTRATIVE_CATALOG.byCode.get(municipalityCode);
  return {
    municipalityCode,
    municipalityName: record?.name ?? pkg.locality.name,
    sceneId: interiorSceneId(interior.id),
    contentHash: pkg.hash,
    sceneVersion: pkg.manifest.contentVersion,
    width: interior.bounds.width * 1_000,
    height: interior.bounds.height * 1_000,
    spawn: interiorLocalPoint(interior, interior.spawn),
    pixelsPerMilliunit: INTERIOR_PIXELS_PER_UNIT / 1_000,
    synthetic: true,
    kind: 'interior',
    interiorId: interior.id,
    interiorName: building.name,
    buildingId: building.id,
    buildingName: building.name,
    exit: interiorLocalPoint(interior, interior.exit),
  };
}

export function zoneViewFor(municipalityCode: string, sceneId: string): GeographyZoneView | null {
  if (isPilotScene(sceneId)) return pilotZoneView();
  const interiorView = interiorZoneView(municipalityCode, sceneId);
  if (interiorView !== null) return interiorView;
  const pkg = municipalityByCode(municipalityCode);
  if (pkg === null) return null;
  const record = ADMINISTRATIVE_CATALOG.byCode.get(municipalityCode);
  return {
    municipalityCode,
    municipalityName: record?.name ?? pkg.locality.name,
    sceneId: pkg.manifest.sceneId,
    contentHash: pkg.hash,
    sceneVersion: pkg.manifest.contentVersion,
    width: pkg.bounds.width * 1_000,
    height: pkg.bounds.height * 1_000,
    spawn: { x: pkg.spawn.x * 1_000, y: pkg.spawn.y * 1_000 },
    pixelsPerMilliunit: MUNICIPAL_PIXELS_PER_UNIT / 1_000,
    synthetic: true,
  };
}

/** Geometría autoritativa de colisión para el municipio indicado. */
export function movementZoneFor(municipalityCode: string, sceneId: string): MovementZone | null {
  if (isPilotScene(sceneId)) return FIRST_NEIGHBORHOOD;
  const resolved = resolveInterior(municipalityCode, sceneId);
  if (resolved !== null) {
    const { interior } = resolved;
    return {
      id: interiorSceneId(interior.id),
      testOnly: false,
      width: interior.bounds.width * 1_000,
      height: interior.bounds.height * 1_000,
      spawn: interiorLocalPoint(interior, interior.spawn),
      obstacles: interiorWallObstacles(interior),
      speedPerSecond: INTERIOR_SPEED_PER_SECOND,
      maxStepMs: 1_000,
    };
  }
  const pkg = municipalityByCode(municipalityCode);
  if (pkg === null) return null;
  return {
    id: pkg.manifest.sceneId,
    testOnly: false,
    width: pkg.bounds.width * 1_000,
    height: pkg.bounds.height * 1_000,
    spawn: { x: pkg.spawn.x * 1_000, y: pkg.spawn.y * 1_000 },
    obstacles: pkg.buildings.map((building) => ({
      x: building.x * 1_000,
      y: building.y * 1_000,
      width: building.width * 1_000,
      height: building.height * 1_000,
    })),
    // El paquete municipal mide en unidades de escena (~2 km): 30 u/s mantiene
    // un recorrido urbano de ~1 minuto sin teletransportes.
    speedPerSecond: 30_000,
    maxStepMs: 1_000,
  };
}
