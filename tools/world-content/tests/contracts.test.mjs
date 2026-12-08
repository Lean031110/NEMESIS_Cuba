import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_DIR, loadValidated } from './helpers.mjs';
import { CONTRACT_VERSION, createWorldService } from '../src/contracts.mjs';

const { loaded } = await loadValidated(CATALOG_DIR);
const service = createWorldService(loaded.bundle);

test('the service is frozen and versioned', () => {
  assert.equal(Object.isFrozen(service), true);
  assert.equal(service.contractVersion, CONTRACT_VERSION);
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
  assert.deepEqual(shallow.map((d) => d.id), ['demo-barrio-almendros', 'demo-barrio-centro']);
});

test('listLocations filters by type, scene and tag', () => {
  const buildings = service.listLocations({ type: 'building' });
  assert.ok(buildings.some((l) => l.id === 'demo-escuela-primaria'));
  const barrio = service.listLocations({ sceneId: 'demo-escena-barrio' });
  assert.ok(barrio.every((l) => l.sceneId === 'demo-escena-barrio'));
  const synthetic = service.listLocations({ tag: 'synthetic' });
  assert.ok(synthetic.length > 0);
  assert.ok(synthetic.every((l) => l.tags.includes('synthetic')));
  assert.ok(synthetic.length < loaded.bundle.locations.length, 'reference nodes carry different tags');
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
  const resolved = service.resolvePosition(world, 'demo-escena-barrio');
  assert.deepEqual(resolved.pixels, { x: 960, y: 3360 });
});

test('scene entrances and portals are queryable', () => {
  const entrances = service.getSceneEntrances('demo-escena-barrio');
  assert.equal(entrances.length, 3);
  assert.ok(entrances.some((gateway) => gateway.portalId === 'portal-escuela'));
  const connections = service.getSceneConnections('demo-escena-barrio');
  assert.deepEqual(connections.map((c) => c.toSceneId).sort(), ['demo-escena-centro', 'demo-escena-escuela']);
  assert.ok(connections.every((c) => c.ownGatewayId && c.farGatewayId));
});

test('routes and paths are exposed without any travel cost model', () => {
  const routes = service.getRoutes('demo-reparto-almendros');
  assert.ok(routes.length >= 2);
  assert.ok(routes.every((route) => typeof route.distance === 'number'));
  const path = service.findPath('demo-casa-familia', 'demo-plaza');
  assert.equal(path.reachable, true);
  assert.ok(Array.isArray(service.getNeighbours('demo-reparto-almendros')));
});

test('building metadata and content references are defensive copies', () => {
  const metadata = service.getBuildingMetadata('demo-mercado');
  assert.equal(metadata.metadata.synthetic, true);
  metadata.metadata.synthetic = false;
  assert.equal(service.getBuildingMetadata('demo-mercado').metadata.synthetic, true);

  const refs = service.getContentRefs('demo-mercado');
  assert.equal(refs.owner.kind, 'location');
  assert.deepEqual(refs.assets.map((a) => a.assetId), ['asset-icono-mercado']);
  assert.equal(refs.assets[0].reviewStatus, 'pending');
});

test('unknown ids raise a typed contract error', () => {
  assert.throws(() => service.getLocation('nope'), (error) => error.code === 'UNKNOWN_LOCATION');
  assert.throws(() => service.getSceneDimensions('nope'), (error) => error.code === 'UNKNOWN_SCENE');
});
