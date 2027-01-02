import { describe, expect, it, vi } from 'vitest';
import {
  generateSettlement,
  partitionSettlement,
  sectorHashFor,
  sectorPayload,
} from '@nemesis/geography';
import { createHttpSectorLoader, parseSectorCoordinates } from './httpSectorLoader';

const pkg = generateSettlement('cu-camaguey-camaguey');
const partition = partitionSettlement(pkg, 420);
const payload = sectorPayload(pkg, 0, 0, partition)!;

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('cargador HTTP de sectores', () => {
  it('extrae columna y fila del identificador', () => {
    expect(parseSectorCoordinates('geo-3008#3-2')).toEqual({ column: 3, row: 2 });
    expect(parseSectorCoordinates('sin-coordenadas')).toBeNull();
  });

  it('solicita el sector correcto y verifica el hash', async () => {
    const fetcher = vi.fn(async () => jsonResponse(payload));
    const loader = createHttpSectorLoader({
      municipalityCode: '3008',
      sceneHash: pkg.hash,
      baseUrl: 'https://api.test/',
      fetcher: fetcher as unknown as typeof fetch,
    });
    const result = await loader.load('geo-3008#0-0', new AbortController().signal);
    expect(result.sectorId).toBe('geo-3008#0-0');
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledWith(
      'https://api.test/public/geography/municipalities/3008/sectors/0/0',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('rechaza respuestas con hash incorrecto o error HTTP', async () => {
    const badHash = createHttpSectorLoader({
      municipalityCode: '3008',
      sceneHash: pkg.hash,
      fetcher: vi.fn(async () =>
        jsonResponse({ ...payload, contentHash: '0'.repeat(64) }),
      ) as unknown as typeof fetch,
    });
    await expect(badHash.load('geo-3008#0-0', new AbortController().signal)).rejects.toThrow(
      /hash incorrecto/,
    );

    const notFound = createHttpSectorLoader({
      municipalityCode: '3008',
      sceneHash: pkg.hash,
      fetcher: vi.fn(async () =>
        jsonResponse({ error: 'sector_not_found' }, 404),
      ) as unknown as typeof fetch,
    });
    await expect(notFound.load('geo-3008#9-9', new AbortController().signal)).rejects.toThrow(
      /respondió 404/,
    );
  });

  it('propaga la cancelación al fetch', async () => {
    const controller = new AbortController();
    const fetcher = vi.fn(
      async (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const loader = createHttpSectorLoader({
      municipalityCode: '3008',
      sceneHash: pkg.hash,
      fetcher: fetcher as unknown as typeof fetch,
    });
    const pending = loader.load('geo-3008#0-0', controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow(/aborted/);
  });

  it('calcula el hash esperado a partir del hash de escena', () => {
    expect(sectorHashFor(pkg.hash, payload.sectorId)).toBe(payload.contentHash);
  });
});
