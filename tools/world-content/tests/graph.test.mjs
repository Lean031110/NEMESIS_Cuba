import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG_DIR, fixturePath, findingCodes, loadValidated } from './helpers.mjs';
import { bundleFromObject } from '../src/loader.mjs';
import { compileSchema } from '../src/json-schema.mjs';
import { loadSchema } from '../src/loader.mjs';
import { indexCatalogs, validateCatalogBundle } from '../src/validator.mjs';
import { RouteGraph } from '../src/route-graph.mjs';
import { exportBundle } from '../src/catalog.mjs';

const demo = await loadValidated(CATALOG_DIR);
const schema = compileSchema(await loadSchema());

function validateBundle(bundle) {
  const { catalogs } = bundleFromObject(bundle, { id: bundle.id, name: bundle.name });
  const index = indexCatalogs(catalogs);
  const graph = RouteGraph.fromIndex(index);
  const validation = validateCatalogBundle(catalogs, schema, { graph, index });
  return { validation, graph };
}

test('the demo graph is one component among playable nodes', () => {
  const connectable = demo.graph.connectableIds();
  const componentOf = new Map();
  demo.graph.components().forEach((group, index) => group.forEach((id) => componentOf.set(id, index)));
  assert.equal(new Set(connectable.map((id) => componentOf.get(id))).size, 1);
  assert.ok(connectable.length >= 15);
});

test('shortest path returns a coherent path and distance', () => {
  const result = demo.graph.shortestPath('demo-casa-familia', 'demo-plaza');
  assert.equal(result.reachable, true);
  assert.equal(result.path[0], 'demo-casa-familia');
  assert.equal(result.path.at(-1), 'demo-plaza');
  assert.equal(result.connectionIds.length, result.path.length - 1);
  assert.ok(result.distance > 0);
  assert.equal(result.path.length, new Set(result.path).size, 'path has no repeated nodes');
});

test('unknown nodes and unreachable nodes are reported, not thrown', () => {
  assert.equal(demo.graph.shortestPath('demo-casa-familia', 'no-existe').reachable, false);
  assert.equal(demo.graph.shortestPath('demo-casa-familia', 'no-existe').reason, 'unknown-node');
  assert.equal(demo.graph.shortestPath('demo-casa-familia', 'demo-casa-familia').distance, 0);
});

test('a planned route is not passable', () => {
  const bundle = exportBundle(demo.loaded.bundle);
  bundle.connections = bundle.connections.map((c) =>
    c.id === 'ruta-casa-cultura-taller' ? { ...c, status: 'planned' } : c,
  );
  const { graph } = validateBundle(bundle);
  const direct = graph.shortestPath('demo-casa-cultura', 'demo-taller');
  assert.equal(direct.reachable, true);
  assert.ok(!direct.connectionIds.includes('ruta-casa-cultura-taller'), 'planned edge must not be used');
});

test('a closed route breaks the graph it used to connect', () => {
  const bundle = exportBundle(demo.loaded.bundle);
  const cuts = new Set([
    'ruta-barrio-almendros-escena',
    'ruta-reparto-escena',
    'ruta-casa-familia-reparto',
    'ruta-casa-vecino-bodega',
  ]);
  bundle.connections = bundle.connections.map((c) => (cuts.has(c.id) ? { ...c, status: 'closed' } : c));
  const { graph, validation } = validateBundle(bundle);
  assert.equal(graph.shortestPath('demo-casa-vecino', 'demo-casa-cultura').reachable, false);
  assert.ok(findingCodes(validation.findings, 'error').includes('DISCONNECTED_GRAPH'));
});

test('forbidden cycles are blocking, allowed cycles are not', () => {
  const cycle = validateBundle((() => {
    const bundle = exportBundle(demo.loaded.bundle);
    bundle.connections.push({
      id: 'ruta-extra-casa-vecino-bodega',
      type: 'pedestrian',
      from: { nodeType: 'location', id: 'demo-casa-vecino' },
      to: { nodeType: 'location', id: 'demo-bodega' },
      bidirectional: true,
      distance: 5,
      status: 'open',
    });
    return bundle;
  })());
  assert.ok(findingCodes(cycle.validation.findings, 'error').includes('CYCLE_NOT_ALLOWED'));

  const allowed = validateBundle((() => {
    const bundle = exportBundle(demo.loaded.bundle);
    bundle.connections.push({
      id: 'ruta-extra-casa-vecino-bodega',
      type: 'pedestrian',
      from: { nodeType: 'location', id: 'demo-casa-vecino' },
      to: { nodeType: 'location', id: 'demo-bodega' },
      bidirectional: true,
      distance: 5,
      status: 'open',
      allowCycles: true,
    });
    return bundle;
  })());
  assert.ok(!findingCodes(allowed.validation.findings, 'error').includes('CYCLE_NOT_ALLOWED'));
});

test('unpaired portals and duplicate portal ids are detected', async () => {
  const unpaired = await loadValidated(fixturePath('unpaired-portal'));
  assert.ok(findingCodes(unpaired.validation.findings, 'error').includes('UNPAIRED_PORTAL'));

  const dup = validateBundle((() => {
    const bundle = exportBundle(demo.loaded.bundle);
    bundle.connections = bundle.connections.map((c) =>
      c.id === 'portal-escuela'
        ? { ...c, metadata: { ...c.metadata, portalId: 'portal-barrio-centro' } }
        : c,
    );
    return bundle;
  })());
  const codes = findingCodes(dup.validation.findings, 'error');
  assert.ok(codes.includes('DUPLICATE_PORTAL_ID'));
});

test('duplicate endpoints with the same type warn, not error', () => {
  const bundle = exportBundle(demo.loaded.bundle);
  bundle.connections.push({
    id: 'ruta-duplicada-bodega-panaderia',
    type: 'pedestrian',
    from: { nodeType: 'location', id: 'demo-bodega' },
    to: { nodeType: 'location', id: 'demo-panaderia' },
    bidirectional: true,
    distance: 30,
    status: 'open',
  });
  const { validation } = validateBundle(bundle);
  assert.ok(findingCodes(validation.findings, 'warning').includes('DUPLICATE_ROUTE'));
});

test('graph JSON output is stable', () => {
  assert.equal(JSON.stringify(demo.graph.toJSON()), JSON.stringify(demo.graph.toJSON()));
  assert.ok(demo.graph.toJSON().stats.topDegree.length > 0);
});
