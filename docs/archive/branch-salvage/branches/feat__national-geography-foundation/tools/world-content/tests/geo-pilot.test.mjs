import assert from 'node:assert/strict';
import { buildPilot, renderArtifacts } from '../scripts/import-camaguey-centro.mjs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import {
  GEO_REGISTRY_FORMAT,
  createGeoService,
  validateGeoBundleObject,
  verifyPortalContinuity,
} from '../src/geo/index.mjs';

const PILOT_DIR = new URL('../data/camaguey-centro/', import.meta.url);
const GEO_PATH = new URL('geo.json', PILOT_DIR);
const SCENES_PATH = new URL('scenes-neighborhood.json', PILOT_DIR);
const CITY_SCENES_PATH = new URL('scenes-city.json', PILOT_DIR);
const REPORT_PATH = new URL('report.json', PILOT_DIR);
const REGISTRY_PATH = new URL('../data/geo-registry.json', import.meta.url);

const outputs = await renderArtifacts(await buildPilot());
const readJson = async (url) => JSON.parse(outputs.get(fileURLToPath(url)));

/**
 * Servidor de prueba. No es el servidor del juego: reproduce su contrato para
 * comprobar que la geografía permite aplicarlo. La posición confirmada siempre
 * la decide este objeto, nunca el cliente.
 */
class AuthoritativeWorld {
  constructor(service) {
    this.service = service;
    this.players = new Map();
    this.events = [];
    this.speedMetersPerSecond = 1.4;
  }

  spawn(playerId, nodeId) {
    const graphNode = this.service.node(nodeId);
    if (!graphNode) throw new Error('punto de aparición no autorizado');
    const player = { id: playerId, nodeId, position: { x: graphNode.x, y: graphNode.y } };
    this.players.set(playerId, player);
    this.broadcast({ type: 'spawn', playerId, nodeId, position: player.position });
    return player;
  }

  moveTo(playerId, point, { dtSeconds = 1 } = {}) {
    const player = this.players.get(playerId);
    if (!player) throw new Error('jugador desconocido');
    const result = this.service.routeBetweenPoints(player.position, point);
    if (!result.found) throw new Error(`destino no accesible: ${result.reason ?? 'sin ruta'}`);
    const allowed = this.speedMetersPerSecond * dtSeconds + 0.5;
    if (result.route.distance > allowed) {
      throw new Error(
        `movimiento no autorizado: ${result.route.distance.toFixed(2)} m en ${dtSeconds} s`,
      );
    }
    player.nodeId = result.toNodeId;
    const last = result.route.geometry.at(-1);
    player.position = last ? { x: last[0], y: last[1] } : { ...player.position };
    this.broadcast({
      type: 'position',
      playerId,
      nodeId: player.nodeId,
      position: player.position,
    });
    return player.position;
  }

  enterBuilding(playerId, buildingId) {
    const player = this.players.get(playerId);
    const building = this.service.feature(buildingId);
    if (!building || building.kind !== 'building') throw new Error('edificio inexistente');
    const entrance = entranceOf(building, player.position);
    const distance = Math.hypot(player.position.x - entrance.x, player.position.y - entrance.y);
    if (distance > 40) throw new Error(`entrada fuera de alcance: ${distance.toFixed(1)} m`);
    const interior = {
      sceneId: `interior:${buildingId}`,
      kind: 'interior',
      buildingId,
      template: 'interior-base',
      entrance,
      exteriorScene: sceneAt(this.service, player.position),
    };
    player.interior = interior;
    this.broadcast({ type: 'enter', playerId, buildingId, interior });
    return interior;
  }

  exitBuilding(playerId) {
    const player = this.players.get(playerId);
    if (!player.interior) throw new Error('el jugador no está en un interior');
    const interior = player.interior;
    player.interior = null;
    player.position = { ...interior.entrance };
    this.broadcast({ type: 'exit', playerId, position: player.position });
    return player.position;
  }

  broadcast(event) {
    this.events.push(event);
  }

  snapshot() {
    return [...this.players.values()].map((player) => ({
      id: player.id,
      nodeId: player.nodeId,
      position: player.position,
      interior: player.interior?.sceneId ?? null,
    }));
  }
}

function entranceOf(building, from) {
  const ring = building.normalized.type === 'Polygon' ? building.normalized.coordinates[0] : null;
  if (!ring) throw new Error('edificio sin anillo exterior');
  // Prueba: la entrada se deriva del vértice más cercano. En producción debe
  // venir de un nodo `entrance` de la fuente, no de una heurística.
  let best = ring[0];
  let bestDistance = Infinity;
  for (const position of ring) {
    const distance = Math.hypot(position[0] - from.x, position[1] - from.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = position;
    }
  }
  return { x: best[0], y: best[1] };
}

function sceneAt(service, point) {
  const scenes = service.scenes({ lod: 'neighborhood' });
  return (
    scenes.scenes.find(
      (scene) =>
        point.x >= scene.worldBounds.x &&
        point.x <= scene.worldBounds.x + scene.worldBounds.width &&
        point.y >= scene.worldBounds.y &&
        point.y <= scene.worldBounds.y + scene.worldBounds.height,
    )?.sceneId ?? null
  );
}

let cached;
async function pilot() {
  if (!cached) {
    const validated = validateGeoBundleObject(await readJson(GEO_PATH));
    cached = { validated, service: createGeoService(validated) };
  }
  return cached;
}

test('el paquete real se carga, valida y conserva la procedencia', async () => {
  const { validated, service } = await pilot();
  const errors = validated.findings.filter((entry) => entry.severity === 'error');
  assert.deepEqual(errors, []);
  assert.equal(service.stats().featureCount, 3595);
  assert.equal(service.stats().byKind.road, 371);
  assert.equal(service.stats().byKind.building, 2821);
  assert.equal(service.sources[0].license, 'ODbL-1.0');
  assert.equal(service.sources[0].kind, 'community');
  assert.equal(service.sources[0].checkedAgainstOfficialSource, false);
  assert.equal(validated.hash, service.contentHash);
  const report = await readJson(REPORT_PATH);
  assert.equal(report.contentHash, service.contentHash);
  assert.equal(report.validation.errors, 0);
  assert.ok(report.validation.warnings > 0);
  assert.ok(report.validation.findings.some((entry) => entry.code === 'SOURCE_SHARE_ALIKE'));
  assert.ok(report.validation.findings.some((entry) => entry.code === 'GEO_BUILDING_OVERLAP'));
});

test('la geometría real contiene calles, plazas e iglesias verificables', async () => {
  const { service } = await pilot();
  const names = new Set(
    service
      .features({ kind: 'road', limit: 2000 })
      .map((feature) => feature.name)
      .filter(Boolean),
  );
  for (const street of ['Maceo', 'República', 'Ignacio Agramonte', 'Avenida 26 de Julio']) {
    assert.ok(names.has(street), `falta la calle ${street}`);
  }
  const pois = new Set(
    service
      .features({ kind: 'poi', limit: 2000 })
      .map((feature) => feature.name)
      .filter(Boolean),
  );
  assert.ok(pois.has('Casa Natal de Nicolás Guillén'));
  const places = new Set(
    service
      .features({ kind: 'place', limit: 2000 })
      .map((feature) => feature.name)
      .filter(Boolean),
  );
  assert.ok(places.has('Plaza de Santa Ana'));
  const buildings = service.features({ kind: 'building', limit: 5000 });
  const named = buildings.filter((building) => building.name);
  assert.ok(named.length > 10);
  assert.ok(named.some((building) => building.name.includes('Iglesia')));
});

test('la red peatonal es conexa en su mayor parte y permite alternativas', async () => {
  const { service } = await pilot();
  const stats = service.graphStats();
  assert.equal(stats.nodes, 1301);
  assert.equal(stats.pedestrianEdges, 1517);
  assert.ok(stats.largestComponent / stats.nodes > 0.9);
  assert.ok(stats.namedRoads > 100);
  assert.ok(stats.totalLengthM > 40_000);

  const intersections = service
    .features({ kind: 'road', limit: 2000 })
    .filter((feature) => feature.sourceNodeIds && feature.sourceNodeIds.length > 2);
  assert.ok(intersections.length > 0);

  const from = 'osm:1529590749';
  const to = 'osm:456205127';
  const route = service.route(from, to);
  assert.equal(route.found, true);
  assert.ok(route.distance > 1000);
  const alternatives = service.alternatives(from, to, { k: 3 });
  assert.ok(alternatives.length >= 2);
  const distinct = new Set(alternatives.map((candidate) => candidate.edgeIds.join('>')));
  assert.ok(distinct.size >= 2);
});

test('las escenas reales son deterministas, continuas y con LOD', async () => {
  const { service } = await pilot();
  const scenes = service.scenes({ lod: 'neighborhood' });
  const fileScenes = await readJson(SCENES_PATH);
  assert.equal(scenes.contentHash, fileScenes.contentHash);
  assert.equal(scenes.scenes.length, 121);
  assert.deepEqual(verifyPortalContinuity(scenes), []);
  const portals = scenes.scenes.reduce((sum, scene) => sum + scene.portals.length, 0);
  assert.ok(portals > 100);

  const city = await readJson(CITY_SCENES_PATH);
  assert.equal(city.scenes.length, 9);
  const cityKinds = new Set(
    city.scenes.flatMap((scene) =>
      scene.layers.flatMap((layer) => layer.features.map((feature) => feature.kind)),
    ),
  );
  assert.equal(cityKinds.has('building'), false);
});

test('registro aislado: versión y hash sin certificar navegación ni publicar', async () => {
  const { service } = await pilot();
  const registry = await readJson(REGISTRY_PATH);
  assert.equal(registry.format, GEO_REGISTRY_FORMAT);
  const entry = registry.packages.find((item) => item.bundleId === 'cuba-camaguey-centro');
  assert.ok(entry);
  assert.equal(entry.contentHash, service.contentHash);
  assert.equal(entry.municipalityId, 'cu-camaguey-camaguey');
  assert.equal(entry.partialMunicipalityCoverage, true);
  // El recorte documentado mide aproximadamente 1,24 × 1,11 km.
  assert.ok(entry.coveredAreaKm2 > 1.35 && entry.coveredAreaKm2 < 1.41);
  assert.equal(entry.coveredAreaKm2, (await readJson(REPORT_PATH)).coverage.coveredAreaKm2);
  assert.deepEqual(entry.states, ['reference-only', 'source-discovered', 'geometry-imported']);
});

test('recorrido completo: aparecer, tocar una calle, caminar, entrar y sincronizar', async () => {
  const { service } = await pilot();
  const world = new AuthoritativeWorld(service);

  // 1-3. Abrir el mundo, cargar la geografía y aparecer en un nodo autorizado.
  const startNode = 'osm:1529590749';
  world.spawn('jugador-1', startNode);
  world.spawn('jugador-2', startNode);
  assert.equal(world.snapshot().length, 2);

  // 4-5. Tocar un destino caminable y obtener una ruta válida.
  const building = service
    .features({ kind: 'building', limit: 5000 })
    .find((feature) => feature.name === 'Iglesia de La Soledad');
  assert.ok(building);
  const destination = {
    x: (building.bbox[0] + building.bbox[2]) / 2,
    y: (building.bbox[1] + building.bbox[3]) / 2,
  };
  const start = service.node(startNode);
  const planned = service.routeBetweenPoints({ x: start.x, y: start.y }, destination);
  assert.equal(planned.found, true);
  assert.ok(planned.route.distance > 50);

  // 6-7. Desplazarse por la ruta y cruzar al menos una intersección.
  const geometry = planned.route.geometry;
  const visitedScenes = new Set();
  let steps = 0;
  for (let index = 1; index < geometry.length; index += 1) {
    const [x, y] = geometry[index];
    const [previousX, previousY] = geometry[index - 1];
    const segmentMeters = Math.hypot(x - previousX, y - previousY);
    // Tiempo de simulación suficiente para recorrer el tramo a 1,4 m/s.
    world.moveTo('jugador-1', { x, y }, { dtSeconds: segmentMeters / 1.4 + 1 });
    visitedScenes.add(sceneAt(service, { x, y }));
    steps += 1;
  }
  assert.ok(steps > 1);
  assert.ok(visitedScenes.size >= 1);
  assert.ok([...visitedScenes].every((sceneId) => sceneId !== null));

  // 8. Entrar en otra escena: el recorrido toca más de una tesela si la ruta
  // cruza un borde; se comprueba con las escenas vecinas de la ruta.
  const routeScenes = new Set();
  for (const [x, y] of geometry) routeScenes.add(sceneAt(service, { x, y }));
  assert.ok(routeScenes.size >= 2, 'la ruta debe cruzar al menos dos teselas');

  // 9-10. Llegar al edificio y acceder a su interior.
  const finalPosition = world.players.get('jugador-1').position;
  const distanceToBuilding = Math.hypot(
    finalPosition.x - destination.x,
    finalPosition.y - destination.y,
  );
  assert.ok(distanceToBuilding < 60, `distancia al edificio ${distanceToBuilding}`);
  const interior = world.enterBuilding('jugador-1', building.id);
  assert.equal(interior.kind, 'interior');
  assert.equal(interior.buildingId, building.id);
  assert.ok(interior.entrance);

  // 11. Regresar al exterior en la entrada.
  const outside = world.exitBuilding('jugador-1');
  assert.ok(Math.hypot(outside.x - interior.entrance.x, outside.y - interior.entrance.y) < 0.01);

  // 12. Continuar el desplazamiento.
  const next = service.nearestNode({ x: outside.x, y: outside.y });
  assert.ok(next);
  const nextNode = service.node(next.nodeId);
  world.moveTo('jugador-1', { x: nextNode.x, y: nextNode.y }, { dtSeconds: 5 });

  // 13-14. Encontrarse con el otro jugador y mantener posiciones sincronizadas.
  const snapshot = world.snapshot();
  assert.equal(snapshot.length, 2);
  assert.equal(snapshot[0].interior, null);
  assert.ok(world.events.some((event) => event.type === 'enter'));
  assert.ok(world.events.some((event) => event.type === 'exit'));
  const positions = world.events.filter((event) => event.type === 'position');
  assert.ok(positions.length >= steps);
  for (const event of positions) {
    assert.ok(Number.isFinite(event.position.x) && Number.isFinite(event.position.y));
  }
});

test('el servidor rechaza teletransportes y destinos fuera de la red', async () => {
  const { service } = await pilot();
  const world = new AuthoritativeWorld(service);
  world.spawn('jugador-1', 'osm:1529590749');
  assert.throws(
    () => world.moveTo('jugador-1', { x: 1000, y: 1000 }, { dtSeconds: 1 }),
    /no accesible|no autorizado/,
  );
  assert.throws(() => world.spawn('jugador-3', 'osm:no-existe'), /no autorizado/);
  assert.throws(() => world.enterBuilding('jugador-1', 'osm-way-1'), /inexistente/);
});
