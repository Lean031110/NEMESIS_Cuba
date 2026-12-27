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
  type Point,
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
}

export function isPilotScene(sceneId: string): boolean {
  return sceneId === PILOT_SCENE_ID;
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

export function zoneViewFor(municipalityCode: string, sceneId: string): GeographyZoneView | null {
  if (isPilotScene(sceneId)) return pilotZoneView();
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
