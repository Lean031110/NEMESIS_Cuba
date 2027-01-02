/**
 * Superficie pública de geografía.
 *
 * El servidor es la autoridad sobre qué territorios, escenas y rutas existen.
 * Aquí solo hay lectura: catálogo, cobertura, escena canónica de un municipio y
 * planificación de rutas nacionales. No se acepta geometría del cliente, no se
 * guardan datos personales y no se mueve ningún personaje.
 */
import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  ACCESS_MODES,
  ADMINISTRATIVE_CATALOG,
  GEOGRAPHY_CONTENT_VERSION,
  GENERATOR_VERSION,
  buildAtlas,
  exportSettlementScene,
  municipalityByCode,
  nationalManifest,
  partitionSettlement,
  planNationalRoute,
  sectorPayload,
  type AccessMode,
} from '@nemesis/geography';
import {
  INTERIOR_PIXELS_PER_UNIT,
  interiorSceneId,
  interiorWallObstacles,
  MUNICIPAL_PIXELS_PER_UNIT,
  resolveInterior,
  zoneViewFor,
} from './geography-zone.js';

const compareStrings = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const NOTICE =
  'Geografía del mundo de NÉMESIS CUBA. La silueta, las calles y los edificios son ' +
  'GAME_GENERATED; no son cartografía oficial.';

const MODES: ReadonlySet<string> = new Set(ACCESS_MODES);

function isMunicipality(code: string): boolean {
  const record = ADMINISTRATIVE_CATALOG.byCode.get(code);
  return record?.type === 'municipality' || record?.type === 'special-municipality';
}

export function parseRouteBody(
  body: unknown,
): { readonly from: string; readonly to: string; readonly mode: AccessMode } | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  const keys = Object.keys(record).sort(compareStrings);
  if (keys.length !== 3 || keys[0] !== 'from' || keys[1] !== 'mode' || keys[2] !== 'to') {
    return null;
  }
  const from = record['from'];
  const to = record['to'];
  const mode = record['mode'];
  if (typeof from !== 'string' || typeof to !== 'string') return null;
  if (typeof mode !== 'string' || !MODES.has(mode)) return null;
  if (!/^\d{4}$/.test(from) || !/^\d{4}$/.test(to)) return null;
  if (!isMunicipality(from) || !isMunicipality(to)) return null;
  return { from, to, mode: mode as AccessMode };
}

export function registerGeographyRoutes(app: FastifyInstance): void {
  app.get('/public/geography/summary', async (_request, reply) => {
    const manifest = nationalManifest();
    return reply.header('cache-control', 'public, max-age=3600').send({
      contentVersion: GEOGRAPHY_CONTENT_VERSION,
      generatorVersion: GENERATOR_VERSION,
      administrativeCatalogHash: ADMINISTRATIVE_CATALOG.contentHash,
      manifestHash: manifest.manifestHash,
      generatedAt: manifest.generatedAt,
      firstLevel: manifest.totals.firstLevel,
      municipalities: manifest.totals.municipalities,
      totals: manifest.totals,
      notice: NOTICE,
    });
  });

  app.get('/public/geography/municipalities', async (_request, reply) => {
    const atlas = buildAtlas();
    return reply.header('cache-control', 'public, max-age=3600').send({
      contentVersion: atlas.contentVersion,
      notice: NOTICE,
      municipalities: atlas.provinces.flatMap((province) =>
        province.municipalities.map((municipality) => ({
          code: municipality.municipalityCode,
          name: municipality.municipalityName,
          locality: municipality.localityName,
          settlementType: municipality.settlementType,
          environmentTags: municipality.environmentTags,
          provinceCode: municipality.provinceCode,
          provinceName: municipality.provinceName,
          sceneId: municipality.sceneId,
        })),
      ),
    });
  });

  app.get('/public/geography/provinces', async (_request, reply) => {
    const atlas = buildAtlas();
    return reply.header('cache-control', 'public, max-age=3600').send({
      contentVersion: atlas.contentVersion,
      notice: NOTICE,
      provinces: atlas.provinces.map((province) => ({
        id: province.id,
        code: province.code,
        name: province.name,
        anchor: province.anchor,
        municipalityCount: province.municipalities.length,
        polygon: province.polygon,
      })),
    });
  });

  app.get<{ Params: { code: string } }>(
    '/public/geography/provinces/:code',
    async (request, reply) => {
      const province = buildAtlas().provinces.find((item) => item.code === request.params.code);
      if (province === undefined) {
        return reply.code(404).send({ error: 'province_not_found' });
      }
      return reply.header('cache-control', 'public, max-age=3600').send({
        contentVersion: GEOGRAPHY_CONTENT_VERSION,
        notice: NOTICE,
        province,
      });
    },
  );

  app.get<{ Params: { code: string } }>(
    '/public/geography/municipalities/:code',
    async (request, reply) => {
      const pkg = municipalityByCode(request.params.code);
      if (pkg === null) return reply.code(404).send({ error: 'municipality_not_found' });
      return reply
        .header('cache-control', 'public, max-age=3600')
        .header('etag', `"${pkg.hash}"`)
        .send({
          contentVersion: pkg.manifest.contentVersion,
          contentHash: pkg.hash,
          sceneId: pkg.manifest.sceneId,
          notice: NOTICE,
          manifest: pkg.manifest,
          portals: pkg.portals,
          services: pkg.services,
        });
    },
  );

  app.get<{ Params: { code: string } }>(
    '/public/geography/municipalities/:code/zone',
    async (request, reply) => {
      const pkg = municipalityByCode(request.params.code);
      if (pkg === null) return reply.code(404).send({ error: 'municipality_not_found' });
      const zone = zoneViewFor(request.params.code, pkg.manifest.sceneId);
      if (zone === null) return reply.code(404).send({ error: 'zone_not_found' });
      const partition = partitionSettlement(pkg);
      const etag = `"${pkg.hash}"`;
      if (request.headers['if-none-match'] === etag) {
        return reply.code(304).header('etag', etag).send();
      }
      return reply
        .header('cache-control', 'public, max-age=31536000, immutable')
        .header('etag', etag)
        .send({
          notice: NOTICE,
          zone,
          scene: {
            sceneId: pkg.manifest.sceneId,
            contentHash: pkg.hash,
            contentVersion: pkg.manifest.contentVersion,
            size: pkg.bounds,
            pixelsPerUnit: MUNICIPAL_PIXELS_PER_UNIT,
          },
          obstacles: pkg.buildings.map((building) => ({
            x: building.x * 1_000,
            y: building.y * 1_000,
            width: building.width * 1_000,
            height: building.height * 1_000,
          })),
          buildings: pkg.buildings
            .filter((building) => building.interactive)
            .map((building) => ({
              id: building.id,
              name: building.name,
              category: building.category,
              entrance: building.entrance,
              interiorId: building.interiorId,
              hours: building.hours,
              status: building.status,
            })),
          partition: {
            sceneId: partition.sceneId,
            sectorSize: partition.sectorSize,
            columns: partition.columns,
            rows: partition.rows,
            sectors: partition.sectors,
          },
        });
    },
  );

  app.get<{ Params: { code: string; interiorId: string } }>(
    '/public/geography/municipalities/:code/interiors/:interiorId',
    async (request, reply) => {
      const sceneId = interiorSceneId(request.params.interiorId);
      const resolved = resolveInterior(request.params.code, sceneId);
      if (resolved === null) return reply.code(404).send({ error: 'interior_not_found' });
      const zone = zoneViewFor(request.params.code, sceneId);
      if (zone === null) return reply.code(404).send({ error: 'zone_not_found' });
      const etag = `"${resolved.pkg.hash}-${resolved.interior.id}"`;
      if (request.headers['if-none-match'] === etag) {
        return reply.code(304).header('etag', etag).send();
      }
      return reply
        .header('cache-control', 'public, max-age=31536000, immutable')
        .header('etag', etag)
        .send({
          notice: NOTICE,
          zone,
          scene: {
            sceneId,
            contentHash: resolved.pkg.hash,
            contentVersion: resolved.pkg.manifest.contentVersion,
            size: resolved.interior.bounds,
            pixelsPerUnit: INTERIOR_PIXELS_PER_UNIT,
          },
          building: resolved.building,
          interior: resolved.interior,
          walls: interiorWallObstacles(resolved.interior),
        });
    },
  );

  app.get<{ Params: { code: string } }>(
    '/public/geography/municipalities/:code/scene',
    async (request, reply) => {
      const pkg = municipalityByCode(request.params.code);
      if (pkg === null) return reply.code(404).send({ error: 'municipality_not_found' });
      const etag = `"${pkg.hash}"`;
      if (request.headers['if-none-match'] === etag) {
        return reply.code(304).header('etag', etag).send();
      }
      const scene = exportSettlementScene(pkg);
      return reply
        .header('cache-control', 'public, max-age=31536000, immutable')
        .header('etag', etag)
        .send({
          sceneId: pkg.manifest.sceneId,
          contentHash: pkg.hash,
          contentVersion: pkg.manifest.contentVersion,
          notice: NOTICE,
          scene,
          interiors: pkg.interiors,
        });
    },
  );

  app.get<{ Params: { code: string; column: string; row: string } }>(
    '/public/geography/municipalities/:code/sectors/:column/:row',
    async (request, reply) => {
      const pkg = municipalityByCode(request.params.code);
      if (pkg === null) return reply.code(404).send({ error: 'municipality_not_found' });
      const column = Number(request.params.column);
      const row = Number(request.params.row);
      if (!Number.isSafeInteger(column) || !Number.isSafeInteger(row) || column < 0 || row < 0) {
        return reply.code(400).send({ error: 'invalid_sector' });
      }
      const partition = partitionSettlement(pkg);
      const payload = sectorPayload(pkg, column, row, partition);
      if (payload === null) return reply.code(404).send({ error: 'sector_not_found' });
      const etag = `"${payload.contentHash}"`;
      if (request.headers['if-none-match'] === etag) {
        return reply.code(304).header('etag', etag).send();
      }
      return reply
        .header('cache-control', 'public, max-age=31536000, immutable')
        .header('etag', etag)
        .send(payload);
    },
  );

  app.post<{ Body: unknown }>('/public/geography/route', async (request, reply: FastifyReply) => {
    const parsed = parseRouteBody(request.body);
    if (parsed === null) {
      return reply.code(400).send({ error: 'invalid_route_request' });
    }
    const from = ADMINISTRATIVE_CATALOG.byCode.get(parsed.from)!;
    const to = ADMINISTRATIVE_CATALOG.byCode.get(parsed.to)!;
    const result = planNationalRoute(from.id, to.id, parsed.mode);
    if (!result.ok) {
      if (result.reason === 'unknown-municipality') {
        return reply.code(404).send({ error: 'municipality_not_found' });
      }
      return reply.code(422).send({ error: 'route_unreachable', reason: result.reason });
    }
    return reply.header('cache-control', 'no-store').send({
      serverAuthoritative: true,
      notice: NOTICE,
      plan: result.plan,
    });
  });
}
