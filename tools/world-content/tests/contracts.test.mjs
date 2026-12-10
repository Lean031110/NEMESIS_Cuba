import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_DIR, loadValidated, validateBundle } from './helpers.mjs';
import { baseCatalog, makeConnection } from '../fixtures/cases.mjs';
import { CONTRACT_VERSION, createWorldService, isValidatedCatalog } from '../src/contracts.mjs';
import { contentHash } from '../src/catalog.mjs';

const validated = await loadValidated(CATALOG_DIR);
const service = createWorldService(validated);

function snapshot() {
  return JSON.stringify({
    location: service.getLocation('demo-casa-familia'),
    hierarchy: service.getHierarchy('demo-casa-familia'),
    descendants: service.getDescendants('demo-distrito-norte'),
    children: service.getChildren('demo-barrio-almendros'),
    list: service.listLocations({ type: 'building' }),
    metadata: service.getBuildingMetadata('demo-mercado'),
    refs: service.getContentRefs('demo-mercado'),
    routes: service.getRoutes('demo-reparto-almendros'),
    scene: service.getSceneDimensions('demo-escena-barrio'),
    entrances: service.getSceneEntrances('demo-escena-barrio'),
    portals: service.getSceneConnections('demo-escena-barrio'),
    path: service.findPath('demo-casa-familia', 'demo-plaza'),
    neighbours: service.getNeighbours('demo-reparto-almendros'),
    incoming: service.getIncoming('demo-reparto-almendros'),
    stats: service.routes.stats(),
  });
}

test('the service is frozen, branded and versioned', () => {
  assert.equal(Object.isFrozen(service), true);
  assert.equal(service.contractVersion, CONTRACT_VERSION);
  assert.equal(CONTRACT_VERSION, '2.0.0');
  assert.equal(service.schemaVersion, 2);
  assert.equal(service.catalogRole, 'playable');
  assert.equal(service.contentHash, validated.hash);
});

test('a raw bundle cannot be turned into a service', () => {
  assert.throws(
    () => createWorldService(validated.bundle),
    (error) => error.code === 'UNVALIDATED_CATALOG' && /loadValidatedCatalog/.test(error.message),
  );
  assert.equal(isValidatedCatalog(validated.bundle), false);
  assert.equal(isValidatedCatalog(validated), true);
});

test('an invalid catalog cannot be turned into a service either', async () => {
  const invalid = baseCatalog();
  invalid.locations.find((location) => location.id === 'fx-house').parentId = 'fx-ghost';
  const bad = await validateBundle(invalid);
  assert.equal(bad.validation.valid, false);
  assert.throws(
    () => createWorldService(bad),
    (error) => error.code === 'UNVALIDATED_CATALOG',
  );
});

test('no getter exposes a mutable reference to the catalog', () => {
  const before = snapshot();
  const hashBefore = contentHash(validated.bundle);

  const location = service.getLocation('demo-casa-familia');
  location.name = 'mutated';
  location.tags.push('mutated');
  if (location.position) location.position.x = 99999;
  location.bounds.width = -1;

  const hierarchy = service.getHierarchy('demo-casa-familia');
  hierarchy.ancestors[0].name = 'mutated';
  hierarchy.path.push('mutated');

  const descendants = service.getDescendants('demo-distrito-norte');
  descendants[0].name = 'mutated';
  descendants.length = 0;

  const children = service.getChildren('demo-barrio-almendros');
  children[0].name = 'mutated';

  const list = service.listLocations({});
  list.forEach((entry) => {
    entry.name = 'mutated';
    entry.tags.length = 0;
  });

  const metadata = service.getBuildingMetadata('demo-mercado');
  metadata.metadata.synthetic = false;
  metadata.metadata.nested = { deep: true };
  metadata.assets[0].reviewStatus = 'approved';
  metadata.assets.length = 0;

  const refs = service.getContentRefs('demo-mercado');
  refs.assets[0].assetId = 'mutated';
  refs.owner.kind = 'mutated';

  const routes = service.getRoutes('demo-reparto-almendros');
  routes[0].from.id = 'mutated';
  routes[0].restrictions.push({ kind: 'other', value: 'mutated' });
  routes.length = 0;

  const dimensions = service.getSceneDimensions('demo-escena-barrio');
  dimensions.bounds.width = -1;
  dimensions.world.pixelsPerUnit = -1;

  const entrances = service.getSceneEntrances('demo-escena-barrio');
  entrances[0].shape.width = -1;
  entrances[0].portalId = 'mutated';

  const portals = service.getSceneConnections('demo-escena-barrio');
  portals[0].toSceneId = 'mutated';

  const path = service.findPath('demo-casa-familia', 'demo-plaza');
  path.path.push('mutated');
  path.connectionIds.length = 0;

  const neighbours = service.getNeighbours('demo-reparto-almendros');
  neighbours.push('mutated');

  const stats = service.routes.stats();
  stats.components[0].ids.push('mutated');
  stats.components.length = 0;

  assert.equal(
    snapshot(),
    before,
    'the catalog answers exactly the same after every returned value was mutated',
  );
  assert.equal(contentHash(validated.bundle), hashBefore, 'the underlying bundle was not modified');
});

test('the graph is only reachable through a read-only facade', () => {
  assert.equal(service.graph, undefined, 'no mutable RouteGraph is exposed');
  assert.equal(Object.isFrozen(service.routes), true);
  assert.deepEqual(Object.keys(service.routes).sort(), [
    'components',
    'findPath',
    'findings',
    'incoming',
    'isTraversable',
    'neighbours',
    'stats',
    'undirectedNeighbours',
  ]);
  const components = service.routes.components();
  components[0].push('mutated');
  assert.ok(!service.routes.components()[0].includes('mutated'));
});

test('getHierarchy returns the full territorial path, root first', () => {
  const hierarchy = service.getHierarchy('demo-casa-familia');
  assert.deepEqual(hierarchy.path, [
    'cu',
    'cu-camaguey',
    'cu-camaguey-camaguey',
    'demo-distrito-norte',
    'demo-barrio-almendros',
    'demo-reparto-almendros',
    'demo-casa-familia',
  ]);
  assert.equal(hierarchy.isTerritorial, false);
  assert.equal(hierarchy.ancestors.at(-1).id, 'demo-reparto-almendros');
});

test('getTerritoryOf finds the nearest territorial ancestor', () => {
  assert.equal(service.getTerritoryOf('demo-casa-familia').id, 'demo-reparto-almendros');
  assert.equal(service.getTerritoryOf('demo-barrio-centro').id, 'demo-barrio-centro');
});

test('getDescendants walks the tree with depth', () => {
  const all = service.getDescendants('demo-distrito-norte');
  assert.ok(all.length >= 15);
  assert.equal(all[0].depth, 1);
  const shallow = service.getDescendants('demo-distrito-norte', { maxDepth: 1 });
  assert.deepEqual(
    shallow.map((entry) => entry.id),
    ['demo-barrio-almendros', 'demo-barrio-centro'],
  );
});

test('listLocations filters by type, scene and tag', () => {
  const buildings = service.listLocations({ type: 'building' });
  assert.ok(buildings.some((entry) => entry.id === 'demo-escuela-primaria'));
  const barrio = service.listLocations({ sceneId: 'demo-escena-barrio' });
  assert.ok(barrio.every((entry) => entry.sceneId === 'demo-escena-barrio'));
  const synthetic = service.listLocations({ tag: 'synthetic' });
  assert.ok(synthetic.length > 0);
  assert.ok(synthetic.every((entry) => entry.tags.includes('synthetic')));
  assert.ok(
    synthetic.length < validated.bundle.locations.length,
    'reference nodes carry different tags',
  );
});

test('scene dimensions expose world units and cell size, never pixels as geometry', () => {
  const dimensions = service.getSceneDimensions('demo-escena-barrio');
  assert.equal(dimensions.bounds.width, 420);
  assert.equal(dimensions.bounds.height, 300);
  assert.equal(dimensions.cellSize.width, 4);
  assert.equal(dimensions.world.pixelsPerUnit, 16);
});

test('world and scene coordinates convert exactly', () => {
  const world = { x: 100, y: 250 };
  const local = service.worldToScene('demo-escena-barrio', world);
  assert.deepEqual(local, { x: 60, y: 210 });
  assert.deepEqual(service.sceneToWorld('demo-escena-barrio', local), world);
  assert.deepEqual(service.worldToCell('demo-escena-barrio', world), { column: 15, row: 52 });
  assert.deepEqual(service.resolvePosition(world, 'demo-escena-barrio').pixels, {
    x: 960,
    y: 3360,
  });
});

test('scene entrances and portals are queryable and marked traversable', () => {
  const entrances = service.getSceneEntrances('demo-escena-barrio');
  assert.equal(entrances.length, 3);
  assert.ok(entrances.some((gateway) => gateway.portalId === 'portal-escuela'));
  const connections = service.getSceneConnections('demo-escena-barrio');
  assert.deepEqual(connections.map((entry) => entry.toSceneId).sort(), [
    'demo-escena-centro',
    'demo-escena-escuela',
  ]);
  assert.ok(connections.every((entry) => entry.ownGatewayId && entry.farGatewayId));
  assert.ok(connections.every((entry) => typeof entry.traversable === 'boolean'));
});

test('routes and paths are exposed without any travel cost model', () => {
  const routes = service.getRoutes('demo-reparto-almendros');
  assert.ok(routes.length >= 2);
  assert.ok(routes.every((route) => typeof route.distance === 'number'));
  assert.ok(routes.some((route) => route.canDepart === true));
  const path = service.findPath('demo-casa-familia', 'demo-plaza');
  assert.equal(path.reachable, true);
  assert.ok(Array.isArray(service.getNeighbours('demo-reparto-almendros')));
});

test('an incoming one-way connection is not reported as a departure', async () => {
  const bundle = baseCatalog();
  bundle.connections = [
    makeConnection('one-way', 'fx-house', 'fx-shop', { bidirectional: false }),
    makeConnection('shop-house2', 'fx-shop', 'fx-house-2'),
    makeConnection('house-hood', 'fx-house', 'fx-neighborhood'),
    makeConnection('hood-scene', 'fx-neighborhood', 'fx-scene'),
  ];
  const incoming = await validateBundle(bundle);
  assert.equal(incoming.validation.valid, true);
  const local = createWorldService(incoming);
  assert.deepEqual(local.getNeighbours('fx-shop'), ['fx-house-2']);
  assert.deepEqual(local.getIncoming('fx-shop'), ['fx-house', 'fx-house-2']);
  assert.deepEqual(
    local.getRoutes('fx-shop').find((route) => route.connectionId === 'one-way').canDepart,
    false,
  );
  assert.equal(local.routes.isTraversable('one-way'), true);
  assert.equal(local.findPath('fx-shop', 'fx-house').reachable, false);
});

test('building metadata and content references are defensive copies', () => {
  const metadata = service.getBuildingMetadata('demo-mercado');
  assert.equal(metadata.metadata.synthetic, true);
  metadata.metadata.synthetic = false;
  assert.equal(service.getBuildingMetadata('demo-mercado').metadata.synthetic, true);

  const refs = service.getContentRefs('demo-mercado');
  assert.deepEqual(
    refs.assets.map((asset) => asset.assetId),
    ['asset-icono-mercado'],
  );
  assert.equal(refs.assets[0].reviewStatus, 'pending');
});

test('unknown ids raise a typed contract error', () => {
  assert.throws(
    () => service.getLocation('nope'),
    (error) => error.code === 'UNKNOWN_LOCATION',
  );
  assert.throws(
    () => service.getSceneDimensions('nope'),
    (error) => error.code === 'UNKNOWN_SCENE',
  );
});
