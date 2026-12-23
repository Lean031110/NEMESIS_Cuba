import assert from 'node:assert/strict';
import test from 'node:test';

import { buildRoadGraph, intersectionNodes } from '../src/geo/index.mjs';
import { gridFeatures, makeBundle, roadFeature } from './geo-helpers.mjs';

function gridGraph() {
  return buildRoadGraph(makeBundle(gridFeatures()));
}

test('el grafo deriva nodos y aristas de la geometría validada', () => {
  const graph = gridGraph();
  assert.equal(graph.nodes.size, 16);
  assert.equal(graph.edges.length, 24);
  assert.equal(graph.stats().intersections, 12);
  assert.equal(intersectionNodes(graph).length, 12);
  for (const edge of graph.edges) {
    assert.ok(edge.distance > 0);
    assert.equal(edge.geometry.length, 2);
  }
});

test('encuentra ruta y alternativas en una rejilla urbana', () => {
  const graph = gridGraph();
  const route = graph.route('osm:grid-n-0-0', 'osm:grid-n-3-3');
  assert.equal(route.found, true);
  assert.equal(route.distance, 600);
  assert.equal(route.nodeIds.length, 7);
  const alternatives = graph.alternatives('osm:grid-n-0-0', 'osm:grid-n-3-3', { k: 3 });
  assert.ok(alternatives.length >= 2);
  assert.deepEqual(alternatives[0].edgeIds, route.edgeIds);
  const distinct = alternatives.filter(
    (alternative) => alternative.edgeIds.join('>') !== route.edgeIds.join('>'),
  );
  assert.ok(distinct.length >= 1);
  for (const alternative of alternatives) assert.equal(alternative.distance, 600);
});

test('una vía de un solo sentido se respeta en vehículo pero no a pie', () => {
  const features = [
    roadFeature({
      id: 'oneway',
      nodeIds: ['a', 'b', 'c'],
      points: [
        [0, 0],
        [100, 0],
        [200, 0],
      ],
      oneway: 'yes',
    }),
  ];
  const graph = buildRoadGraph(makeBundle(features));
  const forward = graph.route('osm:a', 'osm:c', { mode: 'vehicle' });
  assert.equal(forward.found, true);
  const backward = graph.route('osm:c', 'osm:a', { mode: 'vehicle' });
  assert.equal(backward.found, false);
  const walkingBack = graph.route('osm:c', 'osm:a', { mode: 'pedestrian' });
  assert.equal(walkingBack.found, true);
});

test('foot=no excluye la vía de la navegación peatonal', () => {
  const features = [
    roadFeature({
      id: 'nofoot',
      nodeIds: ['a', 'b'],
      points: [
        [0, 0],
        [100, 0],
      ],
      foot: 'no',
    }),
  ];
  const graph = buildRoadGraph(makeBundle(features));
  assert.equal(graph.route('osm:a', 'osm:b', { mode: 'pedestrian' }).found, false);
  assert.equal(graph.route('osm:a', 'osm:b', { mode: 'vehicle' }).found, true);
});

test('dos vías que se cruzan sin nodo compartido no están conectadas', () => {
  const features = [
    roadFeature({
      id: 'horizontal',
      nodeIds: ['h1', 'h2', 'h3'],
      points: [
        [0, 100],
        [100, 100],
        [200, 100],
      ],
    }),
    roadFeature({
      id: 'vertical',
      nodeIds: ['v1', 'v2'],
      points: [
        [100, 0],
        [100, 200],
      ],
    }),
  ];
  const graph = buildRoadGraph(makeBundle(features));
  assert.equal(graph.stats().components, 2);
  assert.equal(graph.route('osm:h1', 'osm:v1').found, false);
  const findings = graph.findings();
  assert.ok(findings.some((entry) => entry.code === 'GRAPH_DISCONNECTED'));
});

test('un puente o túnel no conecta por el simple cruce geométrico', () => {
  const features = [
    roadFeature({
      id: 'surface',
      nodeIds: ['s1', 's2'],
      points: [
        [0, 100],
        [200, 100],
      ],
    }),
    roadFeature({
      id: 'bridge',
      nodeIds: ['b1', 'b2'],
      points: [
        [100, 0],
        [100, 200],
      ],
      bridge: 'yes',
      layer: 1,
    }),
  ];
  const graph = buildRoadGraph(makeBundle(features));
  assert.equal(graph.stats().components, 2);
});

test('cercanía y ajuste a arista funcionan sobre la geometría real', () => {
  const graph = gridGraph();
  const nearest = graph.nearestNode({ x: 5, y: 5 });
  assert.equal(nearest.node.id, 'osm:grid-n-0-0');
  assert.ok(nearest.distance < 10);
  const snapped = graph.snapToEdge({ x: 50, y: 8 });
  assert.ok(snapped.edgeId.startsWith('e:grid-h-0'));
  assert.ok(snapped.distance < 10);
  assert.ok(Math.abs(snapped.point.x - 50) < 0.01);
});

test('routeBetweenPoints ajusta extremos y devuelve la ruta', () => {
  const graph = gridGraph();
  const result = graph.routeBetweenPoints({ x: 0, y: 0 }, { x: 300, y: 300 });
  assert.equal(result.found, true);
  assert.equal(result.route.distance, 600);
  assert.ok(result.fromNodeId);
  assert.ok(result.toNodeId);
});

test('una ruta puede prohibir aristas y nodos concretos', () => {
  const graph = gridGraph();
  const blocked = graph.route('osm:grid-n-0-0', 'osm:grid-n-1-0', {
    bannedEdges: new Set(['e:grid-h-0:0']),
  });
  assert.equal(blocked.found, true);
  assert.ok(blocked.distance > 100);
  const detour = graph.route('osm:grid-n-0-0', 'osm:grid-n-2-0', {
    bannedNodes: new Set(['osm:grid-n-1-0']),
  });
  assert.equal(detour.found, true);
  assert.ok(detour.distance > 200);
});

test('vías con el mismo nodo pero distinta elevación no se conectan', () => {
  const features = [
    roadFeature({
      id: 'ground',
      nodeIds: ['ground-a', 'shared'],
      points: [
        [0, 100],
        [100, 100],
      ],
    }),
    roadFeature({
      id: 'bridge',
      nodeIds: ['shared', 'bridge-b'],
      points: [
        [100, 100],
        [100, 200],
      ],
      bridge: 'yes',
      layer: 1,
    }),
  ];
  const graph = buildRoadGraph(makeBundle(features));
  assert.equal(graph.stats().components, 2);
  assert.equal(graph.route('osm:ground-a', 'osm:bridge-b@1b').found, false);
  assert.ok(graph.node('osm:ground-a'));
  assert.ok(graph.node('osm:bridge-b@1b'));
  assert.ok(graph.node('osm:shared'));
  assert.equal(graph.node('osm:shared@1b') !== null, true);
});

test('un túnel con nodo compartido no conecta con la superficie', () => {
  const features = [
    roadFeature({
      id: 'surface',
      nodeIds: ['surface-a', 'shared'],
      points: [
        [0, 100],
        [100, 100],
      ],
    }),
    roadFeature({
      id: 'tunnel',
      nodeIds: ['shared', 'tunnel-b'],
      points: [
        [100, 100],
        [100, 200],
      ],
      tunnel: 'yes',
      layer: -1,
    }),
  ];
  const graph = buildRoadGraph(makeBundle(features));
  assert.equal(graph.stats().components, 2);
  assert.equal(graph.route('osm:surface-a', 'osm:tunnel-b@-1t').found, false);
});

test('cruces con distinto layer numérico no se conectan; mismo nivel sí', () => {
  const crossing = (layer, id) => [
    roadFeature({
      id: `${id}-a`,
      nodeIds: [`${id}-a-node`, 'shared'],
      points: [
        [0, 100],
        [100, 100],
      ],
    }),
    roadFeature({
      id: `${id}-b`,
      nodeIds: ['shared', `${id}-b-node`],
      points: [
        [100, 100],
        [100, 200],
      ],
      layer,
    }),
  ];
  assert.equal(buildRoadGraph(makeBundle(crossing(2, 'high'))).stats().components, 2);
  assert.equal(buildRoadGraph(makeBundle(crossing(0, 'flat'))).stats().components, 1);
});

test('una ruta disponible evita cierres y requiere todos los tramos cargados', () => {
  const graph = gridGraph();
  const start = 'osm:grid-n-0-0',
    end = 'osm:grid-n-3-3';
  const analytic = graph.planTravel(start, end);
  assert.equal(analytic.state, 'analytical');
  const first = analytic.route.edgeIds[0];
  const plan = (inspectEdge) => graph.planTravel(start, end, { inspectEdge });
  const ready = { verified: true, open: true, loaded: true };
  const alternate = plan((id) => ({ ...ready, open: id !== first }));
  assert.equal(alternate.state, 'available');
  assert.ok(!alternate.route.edgeIds.includes(first));
  assert.deepEqual(
    plan(() => ({ ...ready, open: false })),
    { state: 'blocked', route: null },
  );
  assert.deepEqual(
    plan(() => ({ ...ready, loaded: false })),
    { state: 'verified', route: null },
  );
  assert.deepEqual(
    plan(() => undefined),
    { state: 'unverified', route: null },
  );
});
