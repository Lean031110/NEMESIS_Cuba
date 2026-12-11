import test from 'node:test';
import assert from 'node:assert/strict';
import { baseCatalog, makeConnection } from '../fixtures/cases.mjs';
import { findCodes, validateBundle } from './helpers.mjs';

/** Baseline with a specific connection set, validated (errors ignored on purpose). */
async function graphWith(connections) {
  const bundle = baseCatalog();
  bundle.connections = connections;
  return validateBundle(bundle);
}

test('A -> B lets you travel A to B, and B cannot return without a reverse connection', async () => {
  const { graph, validation } = await graphWith([
    makeConnection('one-way', 'fx-house', 'fx-shop', { bidirectional: false }),
    makeConnection('shop-house2', 'fx-shop', 'fx-house-2'),
    makeConnection('house-hood', 'fx-house', 'fx-neighborhood'),
    makeConnection('hood-scene', 'fx-neighborhood', 'fx-scene'),
  ]);

  const forward = graph.shortestPath('fx-house', 'fx-shop');
  assert.equal(forward.reachable, true);
  assert.deepEqual(forward.path, ['fx-house', 'fx-shop']);

  const backward = graph.shortestPath('fx-shop', 'fx-house');
  assert.equal(backward.reachable, false);
  assert.equal(backward.reason, 'no-directed-path');

  assert.deepEqual(graph.neighbours('fx-shop'), ['fx-house-2']);
  assert.deepEqual(graph.incoming('fx-shop'), ['fx-house', 'fx-house-2']);
  assert.deepEqual(graph.undirectedNeighbours('fx-shop'), ['fx-house', 'fx-house-2']);

  assert.equal(validation.valid, true, 'a one-way connection is not itself an error');
});

test('a bidirectional connection allows both directions', async () => {
  const { graph } = await graphWith([
    makeConnection('two-way', 'fx-house', 'fx-shop'),
    makeConnection('shop-house2', 'fx-shop', 'fx-house-2'),
    makeConnection('house-hood', 'fx-house', 'fx-neighborhood'),
    makeConnection('hood-scene', 'fx-neighborhood', 'fx-scene'),
  ]);
  assert.equal(graph.shortestPath('fx-house', 'fx-shop').reachable, true);
  assert.equal(graph.shortestPath('fx-shop', 'fx-house').reachable, true);
  assert.deepEqual(graph.neighbours('fx-shop').sort(), ['fx-house', 'fx-house-2']);
});

test('closed and planned connections are never navigable', async () => {
  const closed = await graphWith([
    makeConnection('closed-edge', 'fx-house', 'fx-shop', { status: 'closed' }),
    makeConnection('shop-house2', 'fx-shop', 'fx-house-2'),
    makeConnection('house-hood', 'fx-house', 'fx-neighborhood'),
    makeConnection('hood-scene', 'fx-neighborhood', 'fx-scene'),
  ]);
  assert.equal(closed.graph.shortestPath('fx-house', 'fx-shop').reachable, false);
  assert.deepEqual(closed.graph.neighbours('fx-house'), ['fx-neighborhood']);
  assert.ok(findCodes(closed.validation.findings, 'warning').includes('ROUTE_CLOSED'));

  const planned = await graphWith([
    makeConnection('planned-edge', 'fx-house', 'fx-shop', { status: 'planned' }),
    makeConnection('shop-house2', 'fx-shop', 'fx-house-2'),
    makeConnection('house-hood', 'fx-house', 'fx-neighborhood'),
    makeConnection('hood-scene', 'fx-neighborhood', 'fx-scene'),
  ]);
  assert.equal(planned.graph.shortestPath('fx-house', 'fx-shop').reachable, false);
  assert.ok(findCodes(planned.validation.findings, 'pending').includes('ROUTE_PLANNED'));
});

test('a single bidirectional edge is a round trip, not a forbidden cycle', async () => {
  const { graph, validation } = await graphWith([
    makeConnection('two-way', 'fx-house', 'fx-shop'),
    makeConnection('shop-house2', 'fx-shop', 'fx-house-2'),
    makeConnection('house-hood', 'fx-house', 'fx-neighborhood'),
    makeConnection('hood-scene', 'fx-neighborhood', 'fx-scene'),
  ]);
  assert.deepEqual(graph.cycles(), []);
  assert.deepEqual(graph.directedCycles(), []);
  assert.ok(!findCodes(validation.findings, 'error').includes('CYCLE_NOT_ALLOWED'));
});

test('two opposite one-way edges are a two-way street, not a forbidden cycle', async () => {
  const { graph, validation } = await graphWith([
    makeConnection('east', 'fx-house', 'fx-shop', { bidirectional: false }),
    makeConnection('west', 'fx-shop', 'fx-house', { bidirectional: false }),
    makeConnection('shop-house2', 'fx-shop', 'fx-house-2'),
    makeConnection('house-hood', 'fx-house', 'fx-neighborhood'),
    makeConnection('hood-scene', 'fx-neighborhood', 'fx-scene'),
  ]);
  assert.deepEqual(graph.cycles(), []);
  assert.deepEqual(graph.directedCycles(), []);
  assert.ok(!findCodes(validation.findings, 'error').includes('CYCLE_NOT_ALLOWED'));
  assert.equal(validation.valid, true);
});

test('a three-node loop is a forbidden cycle, directed or not', async () => {
  const undirected = await graphWith([
    makeConnection('a', 'fx-house', 'fx-shop'),
    makeConnection('b', 'fx-shop', 'fx-house-2'),
    makeConnection('c', 'fx-house-2', 'fx-house'),
    makeConnection('house-hood', 'fx-house', 'fx-neighborhood'),
    makeConnection('hood-scene', 'fx-neighborhood', 'fx-scene'),
  ]);
  assert.equal(undirected.graph.cycles().length, 1);
  assert.ok(findCodes(undirected.validation.findings, 'error').includes('CYCLE_NOT_ALLOWED'));

  const directed = await graphWith([
    makeConnection('a', 'fx-house', 'fx-shop', { bidirectional: false }),
    makeConnection('b', 'fx-shop', 'fx-house-2', { bidirectional: false }),
    makeConnection('c', 'fx-house-2', 'fx-house', { bidirectional: false }),
    makeConnection('house-hood', 'fx-house', 'fx-neighborhood', { bidirectional: false }),
    makeConnection('hood-scene', 'fx-neighborhood', 'fx-scene', { bidirectional: false }),
  ]);
  assert.equal(directed.graph.cycles().length, 1);
  assert.equal(directed.graph.directedCycles().length, 1);
  assert.ok(findCodes(directed.validation.findings, 'error').includes('CYCLE_NOT_ALLOWED'));
});

test('allowCycles exempts a connection from the loop rule', async () => {
  const { graph, validation } = await graphWith([
    makeConnection('a', 'fx-house', 'fx-shop'),
    makeConnection('b', 'fx-shop', 'fx-house-2'),
    makeConnection('c', 'fx-house-2', 'fx-house', { allowCycles: true }),
    makeConnection('house-hood', 'fx-house', 'fx-neighborhood'),
    makeConnection('hood-scene', 'fx-neighborhood', 'fx-scene'),
  ]);
  assert.deepEqual(graph.cycles(), []);
  assert.ok(!findCodes(validation.findings, 'error').includes('CYCLE_NOT_ALLOWED'));
});

test('connectivity is computed on weak components but reported per walkable node', async () => {
  const { graph } = await graphWith([
    makeConnection('house-hood', 'fx-house', 'fx-neighborhood'),
    makeConnection('hood-scene', 'fx-neighborhood', 'fx-scene'),
  ]);
  // fx-shop and fx-house-2 are playable and now unreachable, so the walkable
  // network is three components: the connected core plus two isolated nodes.
  const groups = graph.passableComponents().map((group) => group.join(','));
  assert.deepEqual(groups, ['fx-house,fx-neighborhood,fx-scene', 'fx-house-2', 'fx-shop']);
  // The four territorial nodes (country, province, municipality, settlement) are
  // not walkable and must not be counted as disconnected content.
  assert.equal(graph.components().length, 3 + 4);
});

test('the demo graph is directed-clean and connected among walkable nodes', async () => {
  const { loadValidated, CATALOG_DIR, findCodes } = await import('./helpers.mjs');
  const demo = await loadValidated(CATALOG_DIR);
  assert.equal(demo.graph.passableComponents().length, 1);
  assert.deepEqual(demo.graph.cycles(), []);
  assert.deepEqual(demo.graph.directedCycles(), []);
  assert.ok(!findCodes(demo.validation.findings, 'error').length);
});

test('graph JSON output is stable and separates directed from weak adjacency', async () => {
  const { loadValidated, CATALOG_DIR } = await import('./helpers.mjs');
  const demo = await loadValidated(CATALOG_DIR);
  assert.equal(JSON.stringify(demo.graph.toJSON()), JSON.stringify(demo.graph.toJSON()));
  const json = demo.graph.toJSON();
  assert.ok(json.directed);
  assert.ok(json.adjacency);
  assert.ok(json.stats.passableComponents.length >= 1);
  assert.equal(
    json.routes.filter((route) => route.traversable).length,
    json.stats.passableConnections,
  );
});
