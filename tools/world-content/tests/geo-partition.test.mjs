import { resolveInteriorDoor } from '../src/geo/interior.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildRoadGraph,
  buildSceneSet,
  createSceneStore,
  createLocalFrame,
  LOD_PROFILES,
  estimateSceneBytes,
  hashScene,
  planTiles,
  selectLod,
  verifyPortalContinuity,
} from '../src/geo/index.mjs';
import {
  buildingFeature,
  geoGeometry,
  gridFeatures,
  makeBundle,
  parkFeature,
} from './geo-helpers.mjs';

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

// --- Contrato de LOD: cada zoom selecciona un nivel que el motor procesa ---
test('cada transición de zoom produce una escena del LOD seleccionado', () => {
  const settlement = {
    id: 's1',
    kind: 'settlement',
    class: 'town',
    name: 'Asentamiento sintético',
    geometry: geoGeometry({ type: 'Point', coordinates: [[150, 150]] }),
    sourceId: 'src-test-synthetic',
    dataProvenance: 'synthetic',
    sourceFeatureId: 'node/s1',
    sourceVersion: 1,
    sourceNodeIds: null,
    tags: { place: 'town' },
    address: null,
  };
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
    }),
    settlement,
  ];
  const bundle = makeBundle(features);
  const graph = buildRoadGraph(bundle);
  const seen = new Set();
  for (const zoom of [1, 4, 6, 7, 8, 9, 10, 12, 13, 15, 16, 17, 18, 19, 20]) {
    const lod = selectLod(zoom);
    seen.add(lod);
    const profile = LOD_PROFILES[lod];
    assert.ok(profile, `sin perfil para ${lod}`);
    assert.notEqual(profile.mode, 'reserved', `${lod} no debe ser reservado`);
    const set = buildSceneSet(bundle, graph, { lod });
    assert.equal(set.lod, lod);
    assert.equal(set.mode, profile.mode);
    assert.ok(set.scenes.length >= 1, `${lod} sin escenas`);
    for (const scene of set.scenes) {
      assert.equal(scene.lod, lod);
      assert.equal(hashScene(scene), scene.contentHash);
    }
    if (profile.mode === 'tiled') assert.ok(set.tileSizeMeters > 0);
    else assert.equal(set.tileSizeMeters, null);
    if (profile.mode === 'administrative') {
      for (const layer of set.scenes[0].layers) {
        for (const feature of layer.features) {
          assert.ok(profile.kinds.includes(feature.kind), `${lod}: ${feature.kind}`);
        }
      }
    }
  }
  for (const lod of [
    'country',
    'province',
    'municipality',
    'city',
    'neighborhood',
    'street',
    'building',
  ]) {
    assert.ok(seen.has(lod), `el recorrido de zoom no alcanza ${lod}`);
  }
});

test('los niveles administrativos filtran contenido y no usan teselas ni navegación', () => {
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
    }),
  ];
  const bundle = makeBundle(features);
  const graph = buildRoadGraph(bundle);
  const country = buildSceneSet(bundle, graph, { lod: 'country' });
  assert.equal(country.scenes.length, 1);
  assert.equal(country.tileSizeMeters, null);
  assert.equal(country.mode, 'administrative');
  assert.deepEqual(country.scenes[0].navigation.edgeIds, []);
  assert.deepEqual(country.scenes[0].portals, []);
  const countryKinds = country.scenes[0].layers.flatMap((layer) =>
    layer.features.map((feature) => feature.kind),
  );
  assert.equal(countryKinds.includes('building'), false);
  assert.equal(countryKinds.includes('road'), false);

  const province = buildSceneSet(bundle, graph, { lod: 'province' });
  const provinceKinds = province.scenes[0].layers.flatMap((layer) =>
    layer.features.map((feature) => feature.kind),
  );
  assert.equal(provinceKinds.includes('road'), true);
  assert.equal(provinceKinds.includes('building'), false);

  const municipality = buildSceneSet(bundle, graph, { lod: 'municipality' });
  const municipalityKinds = municipality.scenes[0].layers.flatMap((layer) =>
    layer.features.map((feature) => feature.kind),
  );
  assert.equal(municipalityKinds.includes('park'), true);
  assert.equal(municipalityKinds.includes('building'), false);

  for (const lod of ['country', 'province', 'municipality', 'building', 'interior']) {
    assert.throws(() => planTiles(bundle, { lod }), RangeError, lod);
  }
});

test('el LOD building genera una escena por huella y no una rejilla', () => {
  const { bundle, graph } = sceneFixture();
  const set = buildSceneSet(bundle, graph, { lod: 'building' });
  assert.equal(set.mode, 'feature');
  assert.equal(set.tileSizeMeters, null);
  assert.equal(set.scenes.length, 1);
  const [scene] = set.scenes;
  assert.equal(scene.mode, 'feature');
  assert.deepEqual(scene.portals, []);
  assert.deepEqual(scene.neighbors, []);
  assert.equal(scene.layers.length, 1);
  assert.equal(scene.layers[0].kind, 'buildings');
  assert.equal(scene.layers[0].features[0].id, 'b1');
  assert.equal(hashScene(scene), scene.contentHash);
});

test('los LOD desconocidos o reservados fallan de forma explícita', () => {
  const { bundle, graph } = sceneFixture();
  assert.throws(() => buildSceneSet(bundle, graph, { lod: 'interior' }), RangeError);
  assert.throws(() => buildSceneSet(bundle, graph, { lod: 'galaxia' }), /LOD desconocido/);
  const street = buildSceneSet(bundle, graph, { lod: 'street' });
  assert.equal(street.mode, 'tiled');
  assert.equal(street.tileSizeMeters, 256);
});

test('dos interiores explícitos por huella: caché, acceso peatonal y obstáculos P2', async () => {
  const { bundle, graph } = sceneFixture();
  const plan = {
    id: 'sala',
    sourceId: 'src-test-synthetic',
    buildingId: 'b1',
    entryNodeId: 'osm:grid-n-0-0',
    width: 8000,
    height: 6000,
    spawn: { x: 400, y: 2800 },
    service: { x: 7200, y: 2800 },
    obstacles: [{ x: 3600, y: 0, width: 800, height: 4000 }],
  };
  const build = (...plans) => buildSceneSet(bundle, graph, { lod: 'interior', plans });
  const { scenes } = build(plan, { ...plan, id: 'almacen' });
  const cache = createSceneStore({
    maxEntries: 1,
    loadScene: async (id) => scenes.find((s) => s.sceneId === id),
  });
  for (const scene of scenes) {
    const loaded = await cache.get(scene.sceneId);
    assert.equal(loaded.interior.entry.nodeId, plan.entryNodeId);
    const outside = { bundleId: bundle.bundleId, nodeId: plan.entryNodeId };
    const access = { allowed: true, available: true };
    assert.equal(resolveInteriorDoor(loaded, outside), null);
    assert.equal(resolveInteriorDoor(loaded, { ...outside, nodeId: 'elsewhere' }, access), null);
    const inside = resolveInteriorDoor(loaded, outside, access);
    assert.deepEqual(inside, { sceneId: loaded.sceneId, ...plan.spawn });
    assert.equal(resolveInteriorDoor(loaded, { ...inside, ...plan.service }, access), null);
    assert.deepEqual(resolveInteriorDoor(loaded, inside, access), outside);
    assert.equal(loaded.status, 'draft');
    assert.equal(loaded.interior.zone.testOnly, true);
    assert.equal(loaded.layers[0].features.length, 1);
  }
  assert.equal(cache.stats().evictions, 1);
  assert.throws(() => build(plan, plan), /duplicado/);
  assert.throws(() => build({ ...plan, entryNodeId: 'osm:grid-n-3-3' }), /alcance/);
  assert.throws(
    () => build({ ...plan, obstacles: [{ ...plan.obstacles[0], height: 6000 }] }),
    /inaccesible/,
  );
});
