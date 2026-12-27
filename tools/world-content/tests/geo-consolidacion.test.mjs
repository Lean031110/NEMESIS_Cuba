import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBundle, gridFeatures, source } from './geo-helpers.mjs';
import { assembleRings } from '../src/geo/osm-import.mjs';
import { validateSources } from '../src/geo/provenance.mjs';
import { createSceneStore } from '../src/geo/scene-store.mjs';
import { validateGeoBundle } from '@nemesis/world-content/geo';
import { buildingOverlapFindings } from '../src/geo/validate.mjs';
import { ringSelfIntersections, validateArealTopology } from '../src/geo/geometry.mjs';
import { validateGeoBundleObject, createGeoService } from '../src/geo/pipeline.mjs';
test('ensambla seis vías con orientaciones alternas', () => {
  const points = [
    [0, 0],
    [1, 0],
    [2, 0],
    [2, 1],
    [1, 1],
    [0, 1],
    [0, 0],
  ];
  assert.equal(
    assembleRings(points.slice(1).map((p, i) => (i % 2 ? [p, points[i]] : [points[i], p])))[0]
      .length,
    7,
  );
});
test('licencias heredadas no pertenecen al catálogo', () => {
  for (const license of ['constructor', 'toString', '__proto__'])
    assert.ok(
      validateSources([source({ license })]).some((x) => x.code === 'SOURCE_LICENSE_UNKNOWN'),
    );
});
test('hueco fuera de polígono cóncavo y cruce ortogonal', () => {
  assert.ok(
    validateArealTopology({
      type: 'Polygon',
      coordinates: [
        [
          [0, 0],
          [5, 0],
          [5, 1],
          [1, 1],
          [1, 5],
          [0, 5],
          [0, 0],
        ],
        [
          [2, 2],
          [3, 2],
          [3, 3],
          [2, 2],
        ],
      ],
    }).length,
  );
  assert.ok(
    ringSelfIntersections([
      [0, 0],
      [4, 0],
      [4, 2],
      [2, 2],
      [2, -1],
      [0, -1],
      [0, 0],
    ]).length,
  );
});
test('límites de complejidad antes de reservar la cuadrícula', () => {
  assert.ok(
    buildingOverlapFindings([{ kind: 'building', bbox: [-1e7, -1e7, 1e7, 1e7] }]).some(
      (x) => x.severity === 'error',
    ),
  );
  assert.throws(
    () => ringSelfIntersections(Array.from({ length: 10000 }, (_, i) => [i % 2, i % 2])),
    /límite/,
  );
});
for (const op of ['invalidate', 'invalidateAll'])
  test(`la respuesta descartada no pisa el reemplazo: ${op}`, async () => {
    const pending = [];
    const store = createSceneStore({
      loadScene: () => new Promise((resolve) => pending.push(resolve)),
    });
    const old = store.get('a');
    await Promise.resolve();
    store[op]('a');
    const current = store.get('a');
    await Promise.resolve();
    const version1 = { sceneId: 'a', v: 1 };
    pending[0]({ ...version1, contentHash: hashScene(version1) });
    await old;
    assert.equal(store.stats().inflight, 1);
    assert.equal(store.has('a'), false);
    const version2 = { sceneId: 'a', v: 2 };
    pending[1]({ ...version2, contentHash: hashScene(version2) });
    await current;
    assert.equal((await store.get('a')).v, 2);
  });
test('caja obligatoria, latitud y reproyección independiente del hash', () => {
  for (const alter of [
    (f) => delete f.bbox,
    (f) => (f.geometry.coordinates[0][1] = 95),
    (f) => (f.normalized.coordinates[0][0] += 1),
  ]) {
    const b = makeBundle(gridFeatures());
    alter(b.features[0]);
    assert.ok(validateGeoBundle(b, { checkHash: false }).some((x) => x.severity === 'error'));
  }
});
test('servicio aislado del paquete y grafo públicos', () => {
  const b = makeBundle(gridFeatures());
  const id = b.features[0].id;
  const v = validateGeoBundleObject(b);
  v.graph.nodes.clear();
  v.bundle.features.length = 0;
  b.features.length = 0;
  const service = createGeoService(v);
  assert.equal(service.feature(id).id, id);
  assert.ok(service.graphStats().nodes > 0);
});
import { roadFeature } from './geo-helpers.mjs';
import { buildSceneSet, verifyPortalContinuity, hashScene } from '../src/geo/partition.mjs';
import { buildRoadGraph } from '../src/geo/road-graph.mjs';
import { createSceneStore as browserStore } from '@nemesis/world-content/geo/client';
test('una calle cruza tres teselas y dos fronteras sin saltar la intermedia', async () => {
  const b = makeBundle([
    roadFeature({
      id: 'long',
      nodeIds: ['a', 'b'],
      points: [
        [10, 50],
        [280, 50],
      ],
    }),
  ]);
  b.extent.local = { minX: 0, minY: 0, maxX: 300, maxY: 100 };
  const scenes = buildSceneSet(b, buildRoadGraph(b), { tileSizeMeters: 100 });
  assert.deepEqual(verifyPortalContinuity(scenes), []);
  assert.deepEqual(
    scenes.scenes.map((s) => s.navigation.edgeIds.length),
    [1, 1, 1],
  );
  assert.deepEqual(
    scenes.scenes[1].portals.map((p) => p.world.x).sort((a, b) => a - b),
    [100, 200],
  );
  const scene = scenes.scenes[0];
  assert.equal(scene.contentHash, hashScene(scene));
  assert.equal(await browserStore({ loadScene: async () => scene }).get(scene.sceneId), scene);
});

test('edificios: no descarta intersecciones pequeñas ni estima áreas a partir de cajas', () => {
  const building = (id, x) => ({
    id,
    kind: 'building',
    bbox: [x, 0, x + 10, 10],
    areaM2: 100,
    normalized: {
      type: 'Polygon',
      coordinates: [
        [
          [x, 0],
          [x + 10, 0],
          [x + 10, 10],
          [x, 10],
          [x, 0],
        ],
      ],
    },
  });
  const [warning] = buildingOverlapFindings([building('a', 0), building('b', 9)]);
  assert.equal(warning.count, 1);
  assert.deepEqual(warning.examples, ['a / b']);
  assert.deepEqual(buildingOverlapFindings([building('a', 0), building('b', 10)]), []);
});
test('una celda muy densa detiene la validación sin certificar cobertura parcial', () => {
  const rows = Array.from({ length: 1002 }, (_, id) => ({
    id: String(id),
    kind: 'building',
    bbox: [0, 0, 0, 0],
  }));
  const [issue] = buildingOverlapFindings(rows);
  assert.equal(issue.severity, 'error');
  assert.match(issue.message, /comparaciones/);
});

test('multipolígonos: vértice común e isla interior válidos; arista, cruce y contención inválidos', () => {
  const square = (x, y, w) => [
    [x, y],
    [x + w, y],
    [x + w, y + w],
    [x, y + w],
    [x, y],
  ];
  const pair = (left, right) =>
    validateArealTopology({ type: 'MultiPolygon', coordinates: [left, [right]] });
  const base = square(0, 0, 10);
  assert.deepEqual(pair([base], square(10, 10, 2)), []);
  assert.deepEqual(pair([base, square(1, 1, 8)], square(2, 2, 3)), []);
  for (const other of [square(10, 2, 3), square(3, 3, 1), square(8, 8, 5), base]) {
    assert.equal(pair([base], other)[0].code, 'GEOMETRY_COMPONENT_OVERLAP');
  }
});

test('la caché rechaza respuestas de otra tesela, sin hash o de otra versión', async () => {
  const scene = { sceneId: 'a', v: 1 };
  const signed = { ...scene, contentHash: hashScene(scene) };
  for (const [id, response, expectedHash, reason] of [
    ['b', signed, undefined, /identificador/],
    ['a', scene, undefined, /hash/],
    ['a', signed, () => hashScene({ ...scene, v: 2 }), /manifiesto/],
  ]) {
    const cache = createSceneStore({
      loadScene: async () => response,
      expectedHash,
      maxRetries: 0,
    });
    await assert.rejects(cache.get(id), reason);
    assert.equal(cache.has(id), false);
    assert.equal(cache.stats().bytes, 0);
  }
});

test('un paquete de prueba nunca autoriza viajes aunque se entregue una política permisiva', () => {
  const validated = validateGeoBundleObject(makeBundle(gridFeatures()));
  for (const contentHash of [validated.hash, 'otra-version']) {
    const service = createGeoService(validated, {
      travelPolicy: {
        contentHash,
        inspectEdge: () => ({ verified: true, open: true, loaded: true }),
      },
    });
    assert.deepEqual(service.planTravel('osm:grid-n-0-0', 'osm:grid-n-3-3'), {
      state: 'reference',
      route: null,
    });
  }
});
