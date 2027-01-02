import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { parseRouteBody } from './geography.js';

function fakePool(): Pool {
  return {
    async query() {
      return { rows: [{ ok: 1 }] };
    },
  } as unknown as Pool;
}

function app() {
  return buildApp({
    pool: fakePool(),
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: [],
  });
}

describe('geografía pública', () => {
  it('resume 16 territorios y 168 municipios con hashes', async () => {
    const server = app();
    const response = await server.inject({ method: 'GET', url: '/public/geography/summary' });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.firstLevel).toBe(16);
    expect(body.municipalities).toBe(168);
    expect(body.totals.scenes).toBe(168);
    expect(body.administrativeCatalogHash).toMatch(/^[0-9a-f]{64}$/);
    expect(body.manifestHash).toMatch(/^[0-9a-f]{64}$/);
    expect(body.notice).toContain('GAME_GENERATED');
    expect(response.headers['cache-control']).toContain('max-age');
  });

  it('lista provincias y el municipio especial', async () => {
    const server = app();
    const response = await server.inject({ method: 'GET', url: '/public/geography/provinces' });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.provinces).toHaveLength(16);
    const codes = body.provinces.map((province: { code: string }) => province.code);
    expect(codes).toContain('21');
    expect(codes).toContain('4001');
    const camaguey = body.provinces.find((province: { code: string }) => province.code === '30');
    expect(camaguey.municipalityCount).toBe(13);
    expect(camaguey.polygon.points.length).toBeGreaterThan(2);
  });

  it('lista los 168 municipios para el buscador de viaje', async () => {
    const server = app();
    const response = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities',
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.municipalities).toHaveLength(168);
    const codes = new Set(
      body.municipalities.map((municipality: { code: string }) => municipality.code),
    );
    expect(codes.size).toBe(168);
    const camaguey = body.municipalities.find(
      (municipality: { code: string }) => municipality.code === '3008',
    );
    expect(camaguey.name).toBe('Camagüey');
    expect(camaguey.provinceCode).toBe('30');
    expect(camaguey.sceneId).toBe('geo-3008');
    expect(body.notice).toContain('GAME_GENERATED');
  });

  it('sirve una provincia y rechaza códigos inexistentes', async () => {
    const server = app();
    const ok = await server.inject({ method: 'GET', url: '/public/geography/provinces/35' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().province.municipalities).toHaveLength(10);
    const missing = await server.inject({ method: 'GET', url: '/public/geography/provinces/99' });
    expect(missing.statusCode).toBe(404);
  });

  it('sirve el manifiesto municipal y la escena canónica con ETag', async () => {
    const server = app();
    const manifest = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008',
    });
    expect(manifest.statusCode).toBe(200);
    const body = manifest.json();
    expect(body.manifest.municipalityCode).toBe('3008');
    expect(body.manifest.counts.buildings).toBeGreaterThan(0);
    expect(body.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(body.sceneId).toBe('geo-3008');
    expect(body.services.length).toBeGreaterThan(0);
    expect(body.portals).toHaveLength(4);

    const scene = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008/scene',
    });
    expect(scene.statusCode).toBe(200);
    const sceneBody = scene.json();
    expect(sceneBody.scene.roads.length).toBeGreaterThan(0);
    expect(sceneBody.scene.buildings.length).toBeGreaterThan(0);
    expect(sceneBody.interiors.length).toBeGreaterThan(0);
    const etag = scene.headers['etag'];
    expect(etag).toBe(`"${sceneBody.contentHash}"`);

    const cached = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008/scene',
      headers: { 'if-none-match': etag as string },
    });
    expect(cached.statusCode).toBe(304);

    const missing = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/9999/scene',
    });
    expect(missing.statusCode).toBe(404);
  });

  it('sirve la zona jugable y su partición sin cargar la escena completa', async () => {
    const server = app();
    const response = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008/zone',
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.zone.municipalityCode).toBe('3008');
    expect(body.zone.sceneId).toBe('geo-3008');
    expect(body.zone.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(body.zone.width).toBeGreaterThan(1_000_000);
    expect(body.zone.pixelsPerMilliunit).toBe(0.002);
    expect(body.partition.sceneId).toBe('geo-3008');
    expect(body.partition.sectors.length).toBeGreaterThan(0);
    expect(body.partition.columns * body.partition.rows).toBe(body.partition.sectors.length);
    expect(body.buildings.length).toBeGreaterThan(0);
    expect(body.buildings[0]).toMatchObject({
      id: expect.any(String),
      name: expect.any(String),
      entrance: expect.objectContaining({ x: expect.any(Number) }),
    });
    expect(body.obstacles.length).toBeGreaterThan(0);
    expect(body.obstacles[0]).toEqual(
      expect.objectContaining({
        x: expect.any(Number),
        y: expect.any(Number),
        width: expect.any(Number),
        height: expect.any(Number),
      }),
    );
    const etag = response.headers['etag'];
    const cached = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008/zone',
      headers: { 'if-none-match': etag as string },
    });
    expect(cached.statusCode).toBe(304);
    const missing = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/9999/zone',
    });
    expect(missing.statusCode).toBe(404);
  });

  it('sirve el plano interior con muros, puertas y ETag', async () => {
    const server = app();
    const response = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008/interiors/int-bldg-3008-21',
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.zone.kind).toBe('interior');
    expect(body.zone.sceneId).toBe('interior-int-bldg-3008-21');
    expect(body.zone.buildingId).toBe('bldg-3008-21');
    expect(body.zone.width).toBe(28_000);
    expect(body.zone.height).toBe(22_000);
    expect(body.zone.spawn).toEqual({ x: 14_000, y: 17_000 });
    expect(body.zone.exit).toEqual({ x: 14_000, y: 20_000 });
    expect(body.interior.rooms.length).toBeGreaterThan(0);
    expect(
      body.interior.doors.some((door: { connectsTo: string }) => door.connectsTo === 'exterior'),
    ).toBe(true);
    expect(body.walls.length).toBeGreaterThan(0);
    expect(body.building.name).toBe('Cafetería El Progreso');

    const etag = response.headers['etag'];
    expect(etag).toBe(`"${body.scene.contentHash}-int-bldg-3008-21"`);
    const cached = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008/interiors/int-bldg-3008-21',
      headers: { 'if-none-match': etag },
    });
    expect(cached.statusCode).toBe(304);

    const missing = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008/interiors/int-no-existe',
    });
    expect(missing.statusCode).toBe(404);
  });

  it('sirve un sector concreto con ETag y rechaza sectores inválidos', async () => {
    const server = app();
    const response = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008/sectors/0/0',
    });
    expect(response.statusCode).toBe(200);
    const payload = response.json();
    expect(payload.sceneId).toBe('geo-3008');
    expect(payload.sectorId).toBe('geo-3008#0-0');
    expect(payload.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(payload.data.sector.column).toBe(0);
    expect(payload.data.sector.row).toBe(0);
    const etag = response.headers['etag'];
    expect(etag).toBe(`"${payload.contentHash}"`);
    const cached = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008/sectors/0/0',
      headers: { 'if-none-match': etag as string },
    });
    expect(cached.statusCode).toBe(304);
    const invalid = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008/sectors/x/0',
    });
    expect(invalid.statusCode).toBe(400);
    const outside = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/3008/sectors/999/0',
    });
    expect(outside.statusCode).toBe(404);
    const missingScene = await server.inject({
      method: 'GET',
      url: '/public/geography/municipalities/9999/sectors/0/0',
    });
    expect(missingScene.statusCode).toBe(404);
  });

  it('planifica una ruta nacional validada por el servidor', async () => {
    const server = app();
    const response = await server.inject({
      method: 'POST',
      url: '/public/geography/route',
      payload: { from: '2302', to: '3008', mode: 'car' },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.serverAuthoritative).toBe(true);
    expect(body.plan.from).toBe('cu-la-habana-plaza-de-la-revolucion');
    expect(body.plan.to).toBe('cu-camaguey-camaguey');
    expect(body.plan.totalMinutes).toBeGreaterThan(0);
    expect(body.plan.transportKinds).toContain('road');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('incluye el tramo marítimo hacia la Isla de la Juventud', async () => {
    const server = app();
    const response = await server.inject({
      method: 'POST',
      url: '/public/geography/route',
      payload: { from: '2302', to: '4001', mode: 'car' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().plan.transportKinds).toContain('ferry');
  });

  it('rechaza cuerpos inválidos, modos desconocidos y rutas imposibles', async () => {
    const server = app();
    for (const payload of [
      {},
      { from: '2302', to: '3008' },
      { from: '2302', to: '3008', mode: 'teleport' },
      { from: '23', to: '3008', mode: 'car' },
      { from: '2302', to: '3008', mode: 'car', extra: true },
      { from: '2302', to: '9999', mode: 'car' },
    ]) {
      const response = await server.inject({
        method: 'POST',
        url: '/public/geography/route',
        payload,
      });
      expect(response.statusCode).toBe(400);
    }
    const unreachable = await server.inject({
      method: 'POST',
      url: '/public/geography/route',
      payload: { from: '3008', to: '4001', mode: 'train' },
    });
    expect(unreachable.statusCode).toBe(422);
    expect(unreachable.json().reason).toBe('unreachable');
  });

  it('parsea el cuerpo estrictamente', () => {
    expect(parseRouteBody({ from: '2302', to: '3008', mode: 'car' })).toEqual({
      from: '2302',
      to: '3008',
      mode: 'car',
    });
    expect(parseRouteBody(null)).toBeNull();
    expect(parseRouteBody([])).toBeNull();
    expect(parseRouteBody({ from: '2302', to: '3008', mode: 'car', x: 1 })).toBeNull();
    expect(parseRouteBody({ from: '9999', to: '3008', mode: 'car' })).toBeNull();
  });
});
