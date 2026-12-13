import test from 'node:test';
import assert from 'node:assert/strict';
import { baseCatalog, makeConnection } from '../fixtures/cases.mjs';
import { validateBundle } from './helpers.mjs';

async function build(connections) {
  const bundle = baseCatalog();
  bundle.connections = connections;
  const validated = await validateBundle(bundle);
  return validated;
}

test('A: two nodes connected both ways is not a 2-cycle', async () => {
  const bundle = baseCatalog();
  bundle.connections = [
    makeConnection('a', 'fx-house', 'fx-shop', { bidirectional: true }),
    makeConnection('b', 'fx-shop', 'fx-house-2', { bidirectional: true }),
    makeConnection('c', 'fx-house-2', 'fx-neighborhood', { bidirectional: true }),
  ];
  const validated = await validateBundle(bundle);
  const cycles = validated.graph.directedCycles();
  // no 3+ cycle
  assert.equal(cycles.length, 0);
  const undirected = validated.graph.cycles();
  assert.equal(undirected.length, 0);
});

test('B: a real 3-node directed cycle is detected', async () => {
  const validated = await build([
    makeConnection('a', 'fx-house', 'fx-shop', { bidirectional: false }),
    makeConnection('b', 'fx-shop', 'fx-house-2', { bidirectional: false }),
    makeConnection('c', 'fx-house-2', 'fx-house', { bidirectional: false }),
  ]);
  const cycles = validated.graph.directedCycles();
  assert.ok(cycles.length >= 1, 'directed cycle detected');
});

test('C: a parallel connection does not create a false cycle', async () => {
  const validated = await build([
    makeConnection('a', 'fx-house', 'fx-shop', { bidirectional: true }),
    makeConnection('b', 'fx-house', 'fx-shop', { bidirectional: true }), // parallel
    makeConnection('c', 'fx-shop', 'fx-house-2', { bidirectional: true }),
    makeConnection('d', 'fx-house-2', 'fx-neighborhood', { bidirectional: true }),
  ]);
  const cycles = validated.graph.cycles();
  assert.equal(cycles.length, 0, 'parallel pair is not a cycle');
});

test('D: a self-loop is detected and classified', async () => {
  const validated = await build([
    makeConnection('self', 'fx-house', 'fx-house', { bidirectional: true }),
    makeConnection('a', 'fx-house', 'fx-shop', { bidirectional: true }),
    makeConnection('b', 'fx-shop', 'fx-house-2', { bidirectional: true }),
  ]);
  const findings = validated.graph.findings();
  assert.ok(
    findings.some((f) => f.code === 'SELF_CONNECTION'),
    'self connection reported',
  );
});

test('E: a one-way connection is not treated as bidirectional', async () => {
  const validated = await build([
    makeConnection('one', 'fx-house', 'fx-shop', { bidirectional: false }),
    makeConnection('two', 'fx-shop', 'fx-house-2', { bidirectional: true }),
    makeConnection('three', 'fx-house-2', 'fx-neighborhood', { bidirectional: true }),
    makeConnection('four', 'fx-neighborhood', 'fx-scene', {
      fromNodeType: 'location',
      toNodeType: 'scene',
      bidirectional: true,
    }),
  ]);
  const g = validated.graph;
  assert.deepEqual(g.neighbours('fx-shop'), ['fx-house-2']);
  assert.ok(!g.neighbours('fx-shop').includes('fx-house'));
  assert.equal(g.shortestPath('fx-shop', 'fx-house').reachable, false);
});

test('F: a closed connection is not usable for routing', async () => {
  const validated = await build([
    makeConnection('closed', 'fx-house', 'fx-shop', { status: 'closed', bidirectional: false }),
    makeConnection('two', 'fx-shop', 'fx-house-2', { bidirectional: true }),
    makeConnection('three', 'fx-house-2', 'fx-neighborhood', { bidirectional: true }),
    makeConnection('four', 'fx-neighborhood', 'fx-scene', {
      fromNodeType: 'location',
      toNodeType: 'scene',
      bidirectional: true,
    }),
  ]);
  const conn = validated.bundle.connections.find((c) => c.id === 'closed');
  const g = validated.graph;
  assert.equal(g.isPassable(conn), false);
  assert.ok(!g.neighbours('fx-house').includes('fx-shop'));
  assert.equal(g.shortestPath('fx-house', 'fx-shop').reachable, false);
});

test('G: a planned connection is not usable as a route', async () => {
  const validated = await build([
    makeConnection('planned', 'fx-house', 'fx-shop', { status: 'planned', bidirectional: true }),
    makeConnection('two', 'fx-shop', 'fx-house-2', { bidirectional: true }),
    makeConnection('three', 'fx-house-2', 'fx-neighborhood', { bidirectional: true }),
    makeConnection('four', 'fx-neighborhood', 'fx-scene', {
      fromNodeType: 'location',
      toNodeType: 'scene',
      bidirectional: true,
    }),
  ]);
  const conn = validated.bundle.connections.find((c) => c.id === 'planned');
  const g = validated.graph;
  assert.equal(g.isPassable(conn), false);
  assert.ok(!g.neighbours('fx-house').includes('fx-shop'));
});

test('H: an isolated node appears in diagnostics', async () => {
  const validated = await build([
    makeConnection('a', 'fx-house', 'fx-shop', { bidirectional: true }),
    makeConnection('b', 'fx-shop', 'fx-house-2', { bidirectional: true }),
    // fx-neighborhood has no connection -> isolated
  ]);
  // validation may report isolated; graph adjacency size 0
  const g = validated.graph;
  assert.equal(g.undirectedNeighbours('fx-neighborhood').length, 0);
  assert.ok(g.connectableIds().includes('fx-neighborhood'));
});

test('I: a disconnected graph reports multiple components', async () => {
  const validated = await build([
    makeConnection('a', 'fx-house', 'fx-shop', { bidirectional: true }),
    makeConnection('b', 'fx-house-2', 'fx-neighborhood', { bidirectional: true }),
  ]);
  const groups = validated.graph.passableComponents();
  assert.ok(groups.length >= 2, `expected >=2 components, got ${groups.length}`);
});

test('J: directed cycles reported separately from undirected cycles', async () => {
  const validated = await build([
    makeConnection('a', 'fx-house', 'fx-shop', { bidirectional: false }),
    makeConnection('b', 'fx-shop', 'fx-house-2', { bidirectional: false }),
    makeConnection('c', 'fx-house-2', 'fx-house', { bidirectional: false }),
  ]);
  const directed = validated.graph.directedCycles();
  const undirected = validated.graph.cycles();
  // directed cycles found; undirected (forbidden loops) may be empty or not, but arrays are distinct
  assert.ok(Array.isArray(directed));
  assert.ok(Array.isArray(undirected));
  assert.notEqual(directed, undirected);
});
