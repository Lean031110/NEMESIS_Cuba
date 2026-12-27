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
import type { GeographySceneVisual } from '../NeighborhoodScene';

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
}

export interface LoadedGeographyZone {
  readonly zone: Neighborhood;
  readonly visual: GeographySceneVisual;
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
  };
}
