/**
 * Carga de la vista municipal que usa Phaser.
 *
 * El endpoint `/public/geography/municipalities/:code/zone` devuelve la misma
 * partición, huellas y obstáculos que valida el servidor. El cliente no genera
 * geometría: solo prepara la escena y el cargador de sectores.
 */
import type { Neighborhood } from '@nemesis/domain';
import type { SectorPartition } from '@nemesis/geography';
import type { GeographyZone } from '../movementClient';
import { createHttpSectorLoader } from './httpSectorLoader';
import type { GeographySceneVisual, InteriorSceneVisual } from '../NeighborhoodScene';

export interface MunicipalBuilding {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly entrance: {
    readonly x: number;
    readonly y: number;
    readonly side: string;
    readonly nodeId: string;
  };
  readonly interiorId: string | null;
  readonly hours: string | null;
  readonly status: 'open' | 'closed';
}

interface ZoneResponse {
  readonly zone: GeographyZone;
  readonly scene: {
    readonly sceneId: string;
    readonly contentHash: string;
    readonly contentVersion: string;
    readonly size: { readonly width: number; readonly height: number };
    readonly pixelsPerUnit: number;
  };
  readonly partition: Omit<SectorPartition, 'byId'>;
  readonly obstacles: readonly {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[];
  readonly buildings?: readonly MunicipalBuilding[];
}

interface InteriorResponse {
  readonly zone: GeographyZone;
  readonly scene: {
    readonly sceneId: string;
    readonly contentHash: string;
    readonly contentVersion: string;
    readonly size: {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    };
    readonly pixelsPerUnit: number;
  };
  readonly building: {
    readonly id: string;
    readonly name: string;
  };
  readonly interior: {
    readonly id: string;
    readonly bounds: {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    };
    readonly rooms: readonly {
      readonly id: string;
      readonly name: string;
      readonly kind: string;
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    }[];
    readonly doors: readonly {
      readonly id: string;
      readonly x: number;
      readonly y: number;
      readonly connectsTo: string;
    }[];
    readonly exit: { readonly x: number; readonly y: number };
  };
  readonly walls: readonly {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[];
}

export interface LoadedGeographyZone {
  readonly zone: Neighborhood;
  readonly visual: GeographySceneVisual | null;
  readonly interior: InteriorSceneVisual | null;
  readonly buildings: readonly MunicipalBuilding[];
}

export interface GeographyZoneClientOptions {
  readonly baseUrl?: string;
  readonly fetcher?: typeof fetch;
}

function apiBase(): string {
  return (
    (import.meta.env.VITE_API_URL as string | undefined) ??
    (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
    ''
  ).replace(/\/$/, '');
}

export async function loadGeographyZone(
  zone: GeographyZone,
  options: GeographyZoneClientOptions = {},
): Promise<LoadedGeographyZone> {
  if (zone.sceneId.startsWith('interior-')) {
    return loadInteriorZone(zone, options);
  }
  const fetcher = options.fetcher ?? fetch;
  const baseUrl = (options.baseUrl ?? apiBase()).replace(/\/$/, '');
  const response = await fetcher(
    `${baseUrl}/public/geography/municipalities/${zone.municipalityCode}/zone`,
    { headers: { accept: 'application/json' } },
  );
  if (!response.ok) {
    throw new Error(`zona municipal no disponible (${response.status})`);
  }
  const payload = (await response.json()) as ZoneResponse;
  if (payload.zone.sceneId !== zone.sceneId || payload.scene.sceneId !== zone.sceneId) {
    throw new Error('la zona del servidor no coincide con la escena confirmada');
  }
  const partition: SectorPartition = {
    ...payload.partition,
    byId: new Map(payload.partition.sectors.map((sector) => [sector.id, sector])),
  };
  return {
    zone: {
      id: zone.sceneId,
      name: zone.municipalityName,
      municipality: zone.municipalityName,
      testOnly: false,
      width: zone.width,
      height: zone.height,
      spawn: zone.spawn,
      speedPerSecond: 30_000,
      maxStepMs: 1_000,
      obstacles: payload.obstacles,
      places: [],
    },
    visual: {
      partition,
      loader: createHttpSectorLoader({
        municipalityCode: zone.municipalityCode,
        sceneHash: payload.scene.contentHash,
        ...(baseUrl === '' ? {} : { baseUrl }),
        fetcher,
      }),
    },
    interior: null,
    buildings: payload.buildings ?? [],
  };
}

async function loadInteriorZone(
  zone: GeographyZone,
  options: GeographyZoneClientOptions,
): Promise<LoadedGeographyZone> {
  const fetcher = options.fetcher ?? fetch;
  const baseUrl = (options.baseUrl ?? apiBase()).replace(/\/$/, '');
  const interiorId = zone.sceneId.slice('interior-'.length);
  const response = await fetcher(
    `${baseUrl}/public/geography/municipalities/${zone.municipalityCode}/interiors/${encodeURIComponent(interiorId)}`,
    { headers: { accept: 'application/json' } },
  );
  if (!response.ok) {
    throw new Error(`interior no disponible (${response.status})`);
  }
  const payload = (await response.json()) as InteriorResponse;
  if (payload.zone.sceneId !== zone.sceneId || payload.interior.id !== interiorId) {
    throw new Error('el interior del servidor no coincide con la escena confirmada');
  }
  if (payload.zone.width !== zone.width || payload.zone.height !== zone.height) {
    throw new Error('las dimensiones del interior no coinciden con la zona confirmada');
  }
  const bounds = payload.interior.bounds;
  const local = (point: { readonly x: number; readonly y: number }) => ({
    x: Math.round((point.x - bounds.x) * 1_000),
    y: Math.round((point.y - bounds.y) * 1_000),
  });
  const rooms = payload.interior.rooms.map((room) => ({
    id: room.id,
    name: room.name,
    kind: room.kind,
    x: Math.round((room.x - bounds.x) * 1_000),
    y: Math.round((room.y - bounds.y) * 1_000),
    width: Math.round(room.width * 1_000),
    height: Math.round(room.height * 1_000),
  }));
  const doors = payload.interior.doors.map((door) => ({
    id: door.id,
    ...local(door),
    connectsTo: door.connectsTo,
    exterior: door.connectsTo === 'exterior',
  }));
  return {
    zone: {
      id: zone.sceneId,
      name: payload.building.name,
      municipality: zone.municipalityName,
      testOnly: false,
      width: zone.width,
      height: zone.height,
      spawn: zone.spawn,
      speedPerSecond: 3_000,
      maxStepMs: 1_000,
      obstacles: payload.walls,
      places: [],
    },
    visual: null,
    interior: {
      buildingId: payload.building.id,
      buildingName: payload.building.name,
      interiorName: payload.building.name,
      rooms,
      doors,
      exit: local(payload.interior.exit),
    },
    buildings: [],
  };
}
