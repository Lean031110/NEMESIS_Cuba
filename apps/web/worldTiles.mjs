import { readFileSync } from 'node:fs';
import {
  FIRST_NEIGHBORHOOD,
  AUTHORITATIVE_NEIGHBORHOODS,
  lookupZone,
  canonicalJson,
  sha256Hex,
  computeSceneContentHash,
  verifyPlayableSceneBundle,
} from '@nemesis/domain';
import {
  hashScene,
  portalsByTile,
  verifyPortalContinuity,
} from '../../tools/world-content/src/geo/partition.mjs';

// Cuadrícula local P2, no coordenadas terrestres. Los portales de dibujo
// no autorizan viajes; únicamente verifican los cruces de las calles.
export function partitionPilot(raw, tileSize = 6000) {
  const checked = verifyPlayableSceneBundle(raw);
  if (!checked.ok) throw new Error('Paquete de origen inválido');
  const original = checked.bundle;
  const pilot = original.scenes.find((s) => s.sceneId === FIRST_NEIGHBORHOOD.id);
  if (!pilot?.synthetic || !Number.isSafeInteger(tileSize) || tileSize <= 0)
    throw new Error('Se requiere un piloto sintético y escala válida');
  const { width, height } = pilot.size;
  const columns = Math.ceil(width / tileSize),
    rows = Math.ceil(height / tileSize);
  if (rows * columns > 256) throw new Error('Demasiados sectores en el piloto');
  const tiles = Array.from({ length: rows * columns }, (_, i) => {
    const x = (i % columns) * tileSize,
      y = Math.floor(i / columns) * tileSize;
    return {
      id: pilot.sceneId + '--' + i,
      bounds: {
        x,
        y,
        width: Math.min(tileSize, width - x),
        height: Math.min(tileSize, height - y),
      },
    };
  });
  const edges = pilot.roads.map((road) => {
    const at = road.at + road.width / 2,
      h = road.orientation === 'horizontal';
    return {
      id: road.id,
      from: road.id + ':a',
      to: road.id + ':b',
      start: h ? { x: 0, y: at } : { x: at, y: 0 },
      end: h ? { x: width, y: at } : { x: at, y: height },
    };
  });
  const nodes = new Map(
    edges.flatMap((e) => [
      [e.from, e.start],
      [e.to, e.end],
    ]),
  );
  const portals = portalsByTile(
    { tiles, columns, rows, tileSize },
    { edges, node: (id) => nodes.get(id) },
  );
  const details = pilot.decorations.filter((d) => d.kind !== 'palm');
  const scenes = tiles.map(({ id, bounds }, i) => {
    const features = details.filter(
      (d) =>
        Math.min(columns - 1, Math.floor(d.x / tileSize)) +
          columns * Math.min(rows - 1, Math.floor(d.y / tileSize)) ===
        i,
    );
    const tile = {
      sceneId: id,
      zoneId: pilot.sceneId,
      version: original.contentVersion,
      source: original.contentHash,
      status: 'TEST_ONLY',
      bounds,
      portals: portals.get(id),
      layers: [{ features }],
    };
    const result = { ...tile, contentHash: hashScene(tile) };
    if (features.length > 32 || Buffer.byteLength(JSON.stringify(result)) > 32768)
      throw new Error('El sector excede el presupuesto del cliente');
    return result;
  });
  if (verifyPortalContinuity({ scenes }).length) throw new Error('Discontinuidad del piloto');
  const baseScenes = original.scenes.map((s) =>
    s === pilot ? { ...s, decorations: s.decorations.filter((d) => d.kind === 'palm') } : s,
  );
  const base = {
    ...original,
    scenes: baseScenes,
    contentHash: computeSceneContentHash(original.contentVersion, baseScenes),
  };
  const zones = AUTHORITATIVE_NEIGHBORHOODS.map((zone) => {
    const { venue, doors } = lookupZone(zone.id);
    if (!zone.testOnly || (!venue && zone.id !== pilot.sceneId))
      throw new Error('Zona sin escena TEST_ONLY: ' + zone.id);
    const descriptor = {
      id: zone.id,
      parentId: venue?.placeId ?? pilot.territoryId,
      kind: venue ? 'interior' : 'neighborhood',
      status: 'TEST_ONLY',
      version: original.contentVersion,
      source: venue ? 'VENUES' : original.contentHash,
    };
    return {
      ...descriptor,
      contentHash: sha256Hex(canonicalJson({ descriptor, zone, doors, venue: venue ?? null })),
    };
  });
  const manifest = {
    zones,
    zoneId: pilot.sceneId,
    version: original.contentVersion,
    columns,
    rows,
    tileSize,
    tiles: scenes.map(({ sceneId, contentHash }) => ({ sceneId, contentHash })),
  };
  return { base, manifest, scenes };
}

export function worldTiles() {
  const source = new URL('./src/game/territory/data/playable-scenes.json', import.meta.url);
  const { base, manifest, scenes } = partitionPilot(JSON.parse(readFileSync(source, 'utf8')));
  const files = new Map(scenes.map((s) => ['world/' + s.contentHash + '.json', JSON.stringify(s)]));
  return {
    name: 'pilot-world-tiles',
    resolveId(id) {
      if (id === 'virtual:pilot-world') return '\0' + id;
    },
    load(id) {
      if (id === '\0virtual:pilot-world')
        return (
          'export default ' +
          JSON.stringify(base) +
          ';export const manifest=' +
          JSON.stringify(manifest)
        );
    },
    generateBundle() {
      for (const [fileName, source] of files) this.emitFile({ type: 'asset', fileName, source });
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const data = files.get(req.url?.slice(1));
        if (!data) return next();
        res.setHeader('Content-Type', 'application/json');
        res.end(data);
      });
    },
  };
}
