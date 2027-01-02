/**
 * Cargador HTTP de sectores para el streaming del juego.
 *
 * El servidor sirve un sector por solicitud; este cargador verifica que el hash
 * corresponde a la escena conocida y propaga la señal de cancelación.
 */
import {
  sectorHashFor,
  verifySectorPayload,
  type SectorLoader,
  type SectorPayload,
} from '@nemesis/geography';

export interface HttpSectorLoaderOptions {
  readonly municipalityCode: string;
  readonly sceneHash: string;
  readonly baseUrl?: string;
  readonly fetcher?: typeof fetch;
}

export function parseSectorCoordinates(
  sectorId: string,
): { readonly column: number; readonly row: number } | null {
  const match = /#(\d+)-(\d+)$/.exec(sectorId);
  if (match === null) return null;
  return { column: Number(match[1]), row: Number(match[2]) };
}

export function createHttpSectorLoader(options: HttpSectorLoaderOptions): SectorLoader {
  const fetcher = options.fetcher ?? fetch;
  const baseUrl = (options.baseUrl ?? '').replace(/\/$/, '');
  return {
    async load(sectorId: string, signal: AbortSignal): Promise<SectorPayload> {
      const coordinates = parseSectorCoordinates(sectorId);
      if (coordinates === null) throw new Error(`sector sin coordenadas: ${sectorId}`);
      const response = await fetcher(
        `${baseUrl}/public/geography/municipalities/${options.municipalityCode}/sectors/${coordinates.column}/${coordinates.row}`,
        { signal, headers: { accept: 'application/json' } },
      );
      if (!response.ok) {
        throw new Error(`el servidor respondió ${response.status} al cargar ${sectorId}`);
      }
      const payload: unknown = await response.json();
      if (!verifySectorPayload(payload, { sceneHash: options.sceneHash })) {
        throw new Error(`sector inválido o hash incorrecto: ${sectorId}`);
      }
      if (payload.contentHash !== sectorHashFor(options.sceneHash, sectorId)) {
        throw new Error(`hash de sector inesperado: ${sectorId}`);
      }
      return payload;
    },
  };
}
