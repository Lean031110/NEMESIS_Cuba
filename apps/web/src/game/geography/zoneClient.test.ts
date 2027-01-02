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
    buildings: [
      {
        id: 'bldg-3008-21',
        name: 'Cafetería El Progreso',
        category: 'commercial',
        entrance: { x: 342, y: 857, side: 'south', nodeId: 'access-bldg-3008-21' },
        interiorId: 'int-bldg-3008-21',
        hours: '24h',
        status: 'open',
      },
    ],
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
    expect(loaded.visual?.partition.byId.get('geo-3008#0-0')?.column).toBe(0);
    expect(loaded.visual?.partition.sectors).toHaveLength(1);
    expect(loaded.buildings).toHaveLength(1);
    expect(loaded.buildings[0]?.name).toBe('Cafetería El Progreso');
    expect(loaded.interior).toBeNull();
  });

  it('normaliza el plano interior a miliunidades locales y conserva puertas', async () => {
    const interiorZone: GeographyZone = {
      ...zone,
      sceneId: 'interior-int-bldg-3008-21',
      width: 28_000,
      height: 22_000,
      spawn: { x: 14_000, y: 17_000 },
      pixelsPerMilliunit: 0.024,
      kind: 'interior',
      interiorId: 'int-bldg-3008-21',
      interiorName: 'Cafetería El Progreso',
      buildingId: 'bldg-3008-21',
      buildingName: 'Cafetería El Progreso',
      exit: { x: 14_000, y: 20_000 },
    };
    const body = {
      zone: interiorZone,
      scene: {
        sceneId: interiorZone.sceneId,
        contentHash: 'b'.repeat(64),
        contentVersion: '1',
        size: { x: 328, y: 835, width: 28, height: 22 },
        pixelsPerUnit: 24,
      },
      building: { id: 'bldg-3008-21', name: 'Cafetería El Progreso' },
      interior: {
        id: 'int-bldg-3008-21',
        bounds: { x: 328, y: 835, width: 28, height: 22 },
        rooms: [
          {
            id: 'int-bldg-3008-21-hall',
            name: 'Pasillo de acceso',
            kind: 'hall',
            x: 328,
            y: 847,
            width: 28,
            height: 10,
          },
        ],
        doors: [
          {
            id: 'int-bldg-3008-21-door-exterior',
            x: 342,
            y: 855,
            connectsTo: 'exterior',
          },
        ],
        exit: { x: 342, y: 855 },
      },
      walls: [{ x: 0, y: 11_930, width: 28_000, height: 140 }],
    };
    const fetcher = (async () =>
      new Response(JSON.stringify(body), { status: 200 })) as typeof fetch;
    const loaded = await loadGeographyZone(interiorZone, {
      baseUrl: 'https://api.test',
      fetcher,
    });
    expect(loaded.visual).toBeNull();
    expect(loaded.buildings).toEqual([]);
    expect(loaded.interior?.rooms[0]).toMatchObject({ x: 0, y: 12_000, width: 28_000 });
    expect(loaded.interior?.doors[0]).toMatchObject({
      x: 14_000,
      y: 20_000,
      exterior: true,
    });
    expect(loaded.interior?.exit).toEqual({ x: 14_000, y: 20_000 });
    expect(loaded.zone.obstacles).toEqual(body.walls);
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
