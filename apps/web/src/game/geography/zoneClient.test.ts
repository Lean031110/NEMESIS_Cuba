import { describe, expect, it } from 'vitest';
import { loadGeographyZone } from './zoneClient';
import type { GeographyZone } from '../movementClient';

const zone: GeographyZone = {
  municipalityCode: '3008',
  municipalityName: 'Camagüey',
  sceneId: 'geo-3008',
  contentHash: 'b'.repeat(64),
  sceneVersion: '1',
  width: 7_600,
  height: 6_000,
  spawn: { x: 3_800, y: 3_000 },
  pixelsPerMilliunit: 0.004,
  synthetic: true,
};

function payload(overrides: Record<string, unknown> = {}) {
  return {
    zone,
    scene: {
      sceneId: 'geo-3008',
      contentHash: 'b'.repeat(64),
      contentVersion: '1',
      size: { width: 1_900, height: 1_500 },
      pixelsPerUnit: 4,
    },
    partition: {
      sceneId: 'geo-3008',
      sectorSize: 420,
      columns: 1,
      rows: 1,
      sectors: [
        {
          id: 'geo-3008#0-0',
          sceneId: 'geo-3008',
          column: 0,
          row: 0,
          bounds: { x: 0, y: 0, width: 1_900, height: 1_500 },
          buildingIds: [],
          roadIds: [],
          streetIds: [],
          parkIds: [],
          portalIds: [],
          nodeIds: [],
        },
      ],
    },
    obstacles: [{ x: 1_000, y: 2_000, width: 3_000, height: 4_000 }],
    ...overrides,
  };
}

describe('zoneClient', () => {
  it('construye la escena y el particionado con los datos del servidor', async () => {
    const fetcher = (async () =>
      new Response(JSON.stringify(payload()), { status: 200 })) as typeof fetch;
    const loaded = await loadGeographyZone(zone, { baseUrl: 'https://api.test', fetcher });

    expect(loaded.zone.id).toBe('geo-3008');
    expect(loaded.zone.obstacles).toEqual([{ x: 1_000, y: 2_000, width: 3_000, height: 4_000 }]);
    expect(loaded.visual.partition.byId.get('geo-3008#0-0')?.column).toBe(0);
    expect(loaded.visual.partition.sectors).toHaveLength(1);
  });

  it('rechaza una zona de otra escena y una respuesta no válida', async () => {
    const mismatch = (async () =>
      new Response(JSON.stringify(payload({ zone: { ...zone, sceneId: 'geo-9999' } })), {
        status: 200,
      })) as typeof fetch;
    await expect(loadGeographyZone(zone, { fetcher: mismatch })).rejects.toThrow(/no coincide/);

    const missing = (async () => new Response('no', { status: 404 })) as typeof fetch;
    await expect(loadGeographyZone(zone, { fetcher: missing })).rejects.toThrow(/404/);
  });
});
