import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildRoadGraph,
  buildSceneSet,
  createSceneStore,
  createLocalFrame,
  estimateSceneBytes,
  hashScene,
  planTiles,
  selectLod,
  verifyPortalContinuity,
} from '../src/geo/index.mjs';
import { buildingFeature, gridFeatures, makeBundle, parkFeature } from './geo-helpers.mjs';

function sceneFixture(options = {}) {
  const features = [
    ...gridFeatures(),
    buildingFeature({
      id: 'b1',
      ring: [
        [10, 10],
        [40, 10],
        [40, 40],
        [10, 40],
        [10, 10],
      ],
      name: 'Edificio 1',
      street: 'Calle 0',
      number: '1',
    }),
    parkFeature({
      id: 'p1',
      ring: [
        [200, 200],
        [260, 200],
        [260, 260],
        [200, 260],
        [200, 200],
      ],
      name: 'Parque',
    }),
  ];
  const bundle = makeBundle(features);
  const graph = buildRoadGraph(bundle);
  return { bundle, graph, scenes: buildSceneSet(bundle, graph, options) };
}

test('la rejilla de teselas cubre exactamente la extensión declarada', () => {
  const { bundle } = sceneFixture();
  const plan = planTiles(bundle, { lod: 'neighborhood', tileSizeMeters: 100 });
  assert.equal(plan.tiles.length, plan.columns * plan.rows);
  assert.ok(plan.columns >= 4 && plan.rows >= 4);
  for (const tile of plan.tiles) {
    assert.ok(tile.bounds.width <= 100 + 0.001);
    assert.ok(tile.bounds.height <= 100 + 0.001);
  }
  const area = plan.tiles.reduce((sum, tile) => sum + tile.bounds.width * tile.bounds.height, 0);
  const expected =
    (bundle.extent.local.maxX - bundle.extent.local.minX) *
    (bundle.extent.local.maxY - bundle.extent.local.minY);
  assert.ok(Math.abs(area - expected) < 0.001);
});

test('los límites WGS84 incluyen las cuatro esquinas incluso con zona UTM explícita', () => {
  const bundle = makeBundle(gridFeatures());
  for (const zone of [17, 18]) {
    const frame = createLocalFrame({ ...bundle.crs.origin, zone });
    const plan = planTiles({ ...bundle, crs: { ...bundle.crs, zone } }, { tileSizeMeters: 100 });
    for (const { bounds, geoBounds } of plan.tiles) {
      for (const x of [bounds.x, bounds.x + bounds.width]) {
        for (const y of [bounds.y, bounds.y + bounds.height]) {
          const { longitude, latitude } = frame.toGeo({ x, y });
          assert.ok(longitude >= geoBounds.west && longitude <= geoBounds.east);
          assert.ok(latitude >= geoBounds.south && latitude <= geoBounds.north);
        }
      }
    }
  }
});

test('rechaza dimensiones inválidas y rejillas excesivas antes de enumerar teselas', () => {
  const bundle = makeBundle(gridFeatures());
  for (const tileSizeMeters of [0, -1, Infinity, NaN, 0.01]) {
    assert.throws(() => planTiles(bundle, { tileSizeMeters }), RangeError);
  }
  assert.throws(() => planTiles(bundle, { paddingMeters: -1 }), RangeError);
});

test('cada escena recorta su geometría y conserva el mundo global', () => {
  const { bundle, scenes } = sceneFixture({ lod: 'neighborhood', tileSizeMeters: 100 });
  const plan = planTiles(bundle, { lod: 'neighborhood', tileSizeMeters: 100 });
  assert.equal(scenes.scenes.length, plan.tiles.length);
  for (const scene of scenes.scenes) {
    assert.equal(scene.format, 'nemesis.geo-scene/1');
    assert.equal(scene.lod, 'neighborhood');
    for (const layer of scene.layers) {
      for (const feature of layer.features) {
        const box = feature.bbox;
        // Las líneas se recortan a la tesela. Las áreas se incluyen completas
        // cuando la tocan; el recorte visual lo hace el lienzo.
        const linear =
          feature.geometry.type === 'LineString' || feature.geometry.type === 'MultiLineString';
        if (linear) {
          assert.ok(box[0] >= -0.01 && box[1] >= -0.01, feature.id);
          assert.ok(box[2] <= scene.worldBounds.width + 0.01, feature.id);
          assert.ok(box[3] <= scene.worldBounds.height + 0.01, feature.id);
        } else {
          assert.ok(box[0] <= scene.worldBounds.width && box[2] >= 0, feature.id);
          assert.ok(box[1] <= scene.worldBounds.height && box[3] >= 0, feature.id);
        }
      }
    }
  }
});

test('los portales son recíprocos y continuos', () => {
  const { scenes } = sceneFixture({ lod: 'neighborhood', tileSizeMeters: 100 });
  const problems = verifyPortalContinuity(scenes);
  assert.deepEqual(problems, []);
  const withPortals = scenes.scenes.filter((scene) => scene.portals.length > 0);
  assert.ok(withPortals.length > 0);
  for (const scene of withPortals) {
    for (const portal of scene.portals) {
      const far = scenes.scenes.find((candidate) => candidate.sceneId === portal.toSceneId);
      const back = far.portals.find((candidate) => candidate.edgeId === portal.edgeId);
      assert.ok(back, `portal ${portal.id} sin vuelta`);
      assert.deepEqual(back.world, portal.world);
    }
  }
});

test('el LOD de ciudad no carga edificios ni puntos de interés', () => {
  const { scenes } = sceneFixture({ lod: 'city', tileSizeMeters: 2048 });
  assert.equal(scenes.scenes.length, 1);
  const kinds = new Set(
    scenes.scenes[0].layers.flatMap((layer) => layer.features.map((feature) => feature.kind)),
  );
  assert.equal(kinds.has('building'), false);
  assert.equal(kinds.has('poi'), false);
  assert.equal(kinds.has('road'), true);
});

test('el hash de una escena es estable y reproducible', () => {
  const first = sceneFixture({ lod: 'neighborhood', tileSizeMeters: 100 }).scenes;
  const second = sceneFixture({ lod: 'neighborhood', tileSizeMeters: 100 }).scenes;
  assert.equal(first.contentHash, second.contentHash);
  for (const scene of first.scenes) {
    assert.equal(hashScene(scene), scene.contentHash);
  }
});

test('selectLod traduce el zoom de cámara a un nivel de detalle', () => {
  assert.equal(selectLod(4), 'country');
  assert.equal(selectLod(7), 'province');
  assert.equal(selectLod(9), 'municipality');
  assert.equal(selectLod(12), 'city');
  assert.equal(selectLod(15), 'neighborhood');
  assert.equal(selectLod(17), 'street');
  assert.equal(selectLod(19), 'building');
});

test('el almacén deduplica cargas, precarga y desaloja por LRU', async () => {
  const { scenes } = sceneFixture({ lod: 'neighborhood', tileSizeMeters: 100 });
  let loads = 0;
  const store = createSceneStore({
    maxEntries: 2,
    loadScene: async (sceneId) => {
      loads += 1;
      return scenes.scenes.find((scene) => scene.sceneId === sceneId);
    },
    getNeighbors: (sceneId) =>
      scenes.scenes.find((scene) => scene.sceneId === sceneId)?.neighbors ?? [],
    sleep: async () => {},
  });
  const first = scenes.scenes[0];
  const [a, b] = await Promise.all([store.get(first.sceneId), store.get(first.sceneId)]);
  assert.equal(a.sceneId, b.sceneId);
  assert.equal(loads, 1);
  await store.prefetch(first.neighbors);
  assert.ok(store.stats().prefetches >= 1);
  const third = scenes.scenes.find(
    (scene) => scene.sceneId !== first.sceneId && !first.neighbors.includes(scene.sceneId),
  );
  await store.get(third.sceneId);
  assert.equal(store.state(first.sceneId), 'evicted');
  assert.ok(store.stats().evictions >= 1);
  const again = await store.get(first.sceneId);
  assert.equal(again.sceneId, first.sceneId);
  assert.equal(store.state(first.sceneId), 'ready');
});

test('el almacén rechaza una escena manipulada y reintenta fallos transitorios', async () => {
  const { scenes } = sceneFixture({ lod: 'neighborhood', tileSizeMeters: 100 });
  const scene = scenes.scenes[0];
  const tampered = { ...scene, contentHash: 'f'.repeat(64) };
  const store = createSceneStore({
    maxEntries: 2,
    maxRetries: 1,
    sleep: async () => {},
    loadScene: async () => tampered,
  });
  await assert.rejects(store.get(scene.sceneId), /hash de escena inválido/);
  assert.equal(store.state(scene.sceneId), 'error');

  let attempts = 0;
  const flaky = createSceneStore({
    maxEntries: 2,
    maxRetries: 2,
    sleep: async () => {},
    loadScene: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('red intermitente');
      return scene;
    },
  });
  const loaded = await flaky.get(scene.sceneId);
  assert.equal(loaded.sceneId, scene.sceneId);
  assert.equal(flaky.stats().retries, 1);
  assert.equal(flaky.stats().errors, 0);
});

test('el tamaño de escena se estima para el presupuesto de memoria', () => {
  const { scenes } = sceneFixture({ lod: 'neighborhood', tileSizeMeters: 100 });
  const bytes = estimateSceneBytes(scenes.scenes[0]);
  assert.ok(bytes > 0);
  assert.ok(bytes < 24 * 1024 * 1024);
});
