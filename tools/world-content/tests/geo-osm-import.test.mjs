import assert from 'node:assert/strict';
import test from 'node:test';

import { accessibilityOf, osmToFeatures, parseOsmXml } from '../src/geo/index.mjs';

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<osm version="0.6" generator="test">
  <bounds minlat="21.3800" minlon="-77.9180" maxlat="21.3820" maxlon="-77.9160"/>
  <node id="1" lat="21.3800" lon="-77.9180" version="3"/>
  <node id="2" lat="21.3800" lon="-77.9170" version="3"/>
  <node id="3" lat="21.3810" lon="-77.9170" version="3"/>
  <node id="4" lat="21.3810" lon="-77.9180" version="3"/>
  <node id="10" lat="21.3802" lon="-77.9178" version="1">
    <tag k="amenity" v="cafe"/>
    <tag k="name" v="Café &amp; Bar"/>
    <tag k="wheelchair" v="yes"/>
  </node>
  <node id="11" lat="21.3803" lon="-77.9177" version="1">
    <tag k="highway" v="bus_stop"/>
    <tag k="name" v="Parada 1"/>
  </node>
  <node id="20" lat="21.3805" lon="-77.9175" version="1"/>
  <node id="21" lat="21.3805" lon="-77.9165" version="1"/>
  <node id="22" lat="21.3815" lon="-77.9165" version="1"/>
  <node id="23" lat="21.3815" lon="-77.9175" version="1"/>
  <node id="24" lat="21.3808" lon="-77.9172" version="1"/>
  <node id="25" lat="21.3808" lon="-77.9170" version="1"/>
  <node id="26" lat="21.3812" lon="-77.9170" version="1"/>
  <node id="27" lat="21.3812" lon="-77.9172" version="1"/>
  <way id="100" version="7">
    <nd ref="1"/>
    <nd ref="2"/>
    <nd ref="3"/>
    <tag k="highway" v="residential"/>
    <tag k="name" v="Calle Maceo"/>
    <tag k="oneway" v="yes"/>
  </way>
  <way id="101" version="2">
    <nd ref="1"/>
    <nd ref="4"/>
    <nd ref="3"/>
    <tag k="highway" v="footway"/>
    <tag k="foot" v="no"/>
  </way>
  <way id="102" version="4">
    <nd ref="1"/>
    <nd ref="2"/>
    <nd ref="3"/>
    <nd ref="4"/>
    <nd ref="1"/>
    <tag k="building" v="yes"/>
    <tag k="addr:street" v="Calle Maceo"/>
    <tag k="addr:housenumber" v="12"/>
  </way>
  <way id="110" version="1">
    <nd ref="20"/>
    <nd ref="21"/>
    <nd ref="22"/>
    <nd ref="23"/>
    <nd ref="20"/>
  </way>
  <way id="111" version="1">
    <nd ref="24"/>
    <nd ref="25"/>
    <nd ref="26"/>
    <nd ref="27"/>
    <nd ref="24"/>
  </way>
  <relation id="500" version="1">
    <member type="way" ref="110" role="outer"/>
    <member type="way" ref="111" role="inner"/>
    <tag k="type" v="multipolygon"/>
    <tag k="natural" v="water"/>
    <tag k="name" v="Estanque"/>
  </relation>
</osm>`;

test('el parser lee nodos, vías, relaciones y bounds', () => {
  const osm = parseOsmXml(XML);
  assert.equal(osm.nodes.size, 14);
  assert.equal(osm.ways.length, 5);
  assert.equal(osm.relations.length, 1);
  assert.equal(osm.bounds.minLat, 21.38);
  assert.equal(osm.nodes.get('10').tags.name, 'Café & Bar');
  assert.deepEqual(osm.ways[0].nds, ['1', '2', '3']);
});

test('clasifica vías, edificios, puntos de interés y paradas', () => {
  const features = osmToFeatures(parseOsmXml(XML), {
    sourceId: 'src-osm-test',
    territoryId: 'cu-camaguey-camaguey',
    areaId: 'test',
  });
  const byId = new Map(features.map((feature) => [feature.id, feature]));
  const street = byId.get('osm-way-100');
  assert.equal(street.kind, 'road');
  assert.equal(street.class, 'residential');
  assert.deepEqual(street.sourceNodeIds, ['1', '2', '3']);
  assert.equal(street.tags.oneway, 'yes');

  const building = byId.get('osm-way-102');
  assert.equal(building.kind, 'building');
  assert.equal(building.geometry.type, 'Polygon');
  assert.equal(building.address.houseNumber, '12');
  assert.equal(building.address.street, 'Calle Maceo');

  const poi = byId.get('osm-node-10');
  assert.equal(poi.kind, 'poi');
  assert.equal(poi.name, 'Café & Bar');
  assert.equal(poi.geometry.type, 'Point');

  const stop = byId.get('osm-node-11');
  assert.equal(stop.kind, 'transport-stop');
});

test('ensambla multipolígonos con huecos y no duplica sus vías', () => {
  const features = osmToFeatures(parseOsmXml(XML), {
    sourceId: 'src-osm-test',
  });
  const water = features.find((feature) => feature.id === 'osm-relation-500');
  assert.equal(water.kind, 'water');
  assert.equal(water.geometry.type, 'Polygon');
  assert.equal(water.geometry.coordinates.length, 2);
  assert.equal(water.geometry.coordinates[1].length, 5);
  assert.equal(
    features.some((feature) => feature.id === 'osm-way-110' || feature.id === 'osm-way-111'),
    false,
  );
});

test('la accesibilidad se deriva de etiquetas y no se asume por defecto', () => {
  const features = osmToFeatures(parseOsmXml(XML), { sourceId: 'src-osm-test' });
  const street = features.find((feature) => feature.id === 'osm-way-100');
  const footway = features.find((feature) => feature.id === 'osm-way-101');
  const building = features.find((feature) => feature.id === 'osm-way-102');
  const pedestrian = accessibilityOf(street);
  assert.equal(pedestrian.pedestrian, true);
  assert.equal(pedestrian.vehicle, true);
  assert.equal(pedestrian.oneway, 'forward');
  const closedFoot = accessibilityOf(footway);
  assert.equal(closedFoot.pedestrian, false);
  assert.equal(closedFoot.vehicle, false);
  const house = accessibilityOf(building);
  assert.equal(house.pedestrian, false);
  assert.equal(house.vehicle, false);
});

test('preserva la procedencia del objeto sin exportar contactos del importador', () => {
  const privateKeys = [
    'phone',
    'website',
    'email',
    'contact:phone',
    'contact:email',
    'operator',
    'description',
  ];
  const tags = privateKeys.map((k) => `<tag k="${k}" v="interno-${k}"/>`).join('');
  const raw = XML.replace('<node id="10"', '<node user="interno-editor" uid="987654321" id="10"')
    .replaceAll('</way>', `${tags}</way>`)
    .replaceAll('</node>', `${tags}</node>`)
    .replaceAll('</relation>', `${tags}</relation>`);
  const options = { sourceId: 'src-osm-test', territoryId: 'cu-camaguey-camaguey', areaId: 'test' };
  const features = osmToFeatures(parseOsmXml(raw), options);
  assert.deepEqual(features, osmToFeatures(parseOsmXml(XML), options));
  const cafe = features.find((f) => f.id === 'osm-node-10');
  assert.equal(cafe.sourceFeatureId, 'node/10');
  assert.equal(String(cafe.sourceVersion), '1');
});

test('respeta comillas y comentarios del extracto y rechaza etiquetas truncadas', () => {
  const data = parseOsmXml(`<?xml version="1.0"?><osm><!-- <node id="2"/> -->
    <node id='1' lat='21' lon='-77'><tag k = 'name' v="A > B &amp; C"/></node></osm>`);
  assert.equal(data.nodes.size, 1);
  assert.equal(data.nodes.get('1').tags.name, 'A > B & C');
  for (const fragment of [
    '<node',
    '<node id="1',
    '<node id=',
    '<!-- comentario',
    '<node id="1" id="2"/>',
  ]) {
    assert.throws(() => parseOsmXml(fragment), SyntaxError);
  }
});

// --- Endurecimiento del importador ---
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { DEFAULT_OSM_LIMITS, readOsmFile, validateGeometry } from '../src/geo/index.mjs';

function osmDoc({ nodes = '', ways = '', relations = '', bounds = '' } = {}) {
  return `<?xml version="1.0" encoding="UTF-8"?><osm version="0.6">${bounds}${nodes}${ways}${relations}</osm>`;
}
const NODE = (id, lat = 21.38, lon = -77.917, extra = '') =>
  `<node id="${id}" lat="${lat}" lon="${lon}" version="1"${extra ? `>${extra}</node>` : '/>'}`;

test('rechaza coordenadas no finitas, ausentes o fuera de rango', () => {
  for (const node of [
    '<node id="1" lat="NaN" lon="-77"/>',
    '<node id="1" lat="Infinity" lon="-77"/>',
    '<node id="1" lat="" lon="-77"/>',
    '<node id="1" lat="21" lon=""/>',
    '<node id="1" lat="91" lon="-77"/>',
    '<node id="1" lat="-91" lon="-77"/>',
    '<node id="1" lat="21" lon="181"/>',
    '<node id="1" lat="21" lon="-181"/>',
    '<node id="1" lon="-77"/>',
    '<node id="1" lat="21"/>',
  ]) {
    assert.throws(() => parseOsmXml(osmDoc({ nodes: node })), SyntaxError, node);
  }
  assert.throws(
    () =>
      parseOsmXml(
        osmDoc({ bounds: '<bounds minlat="21" minlon="-77" maxlat="20" maxlon="-76"/>' }),
      ),
    SyntaxError,
  );
  assert.throws(
    () =>
      parseOsmXml(
        osmDoc({ bounds: '<bounds minlat="NaN" minlon="-77" maxlat="22" maxlon="-76"/>' }),
      ),
    SyntaxError,
  );
});

test('rechaza identificadores duplicados y referencias inexistentes', () => {
  assert.throws(() => parseOsmXml(osmDoc({ nodes: NODE(1) + NODE(1) })), /duplicado/);
  const way = (id, refs) =>
    `<way id="${id}">${refs.map((ref) => `<nd ref="${ref}"/>`).join('')}</way>`;
  assert.throws(
    () => parseOsmXml(osmDoc({ nodes: NODE(1), ways: way(10, [1]) + way(10, [1]) })),
    /duplicado/,
  );
  assert.throws(
    () => parseOsmXml(osmDoc({ relations: '<relation id="5"/><relation id="5"/>' })),
    /duplicado/,
  );
  assert.throws(
    () => parseOsmXml(osmDoc({ nodes: NODE(1), ways: way(10, [1, 99]) })),
    /nodo inexistente 99/,
  );
  assert.throws(
    () =>
      parseOsmXml(
        osmDoc({
          relations: '<relation id="5"><member type="way" ref="99" role="outer"/></relation>',
        }),
      ),
    /way inexistente 99/,
  );
  assert.throws(
    () =>
      parseOsmXml(
        osmDoc({ relations: '<relation id="5"><member type="node" ref="99" role=""/></relation>' }),
      ),
    /node inexistente 99/,
  );
  assert.throws(
    () =>
      parseOsmXml(
        osmDoc({
          relations: '<relation id="5"><member type="relation" ref="99" role=""/></relation>',
        }),
      ),
    /relation inexistente 99/,
  );
  assert.throws(
    () => parseOsmXml(osmDoc({ nodes: NODE(1), ways: '<way id="10"><nd/></way>' })),
    SyntaxError,
  );
  assert.throws(
    () => parseOsmXml(osmDoc({ nodes: NODE(1, 21.38, -77.917, '<tag k="name"/>') })),
    SyntaxError,
  );
  assert.throws(
    () =>
      parseOsmXml(
        osmDoc({
          relations: '<relation id="5"><member type="banana" ref="1" role=""/></relation>',
        }),
      ),
    SyntaxError,
  );
  assert.throws(
    () => parseOsmXml(osmDoc({ nodes: '<node id="abc" lat="21" lon="-77"/>' })),
    SyntaxError,
  );
});

test('rechaza XML mal formado y estructuras incompletas', () => {
  for (const xml of [
    '',
    '<osm/>extra',
    '<osm><node id="1" lat="21" lon="-77"></way></osm>',
    '<osm><node id="1" lat="21" lon="-77"></osm>',
    '<osm><node id="1" lat="21" lon="-77"><way id="2"/></node></osm>',
    '<osm><node id="1" lat="21" lon="-77"><tag k="a" v="b"/></node>',
    '<osm><mystery/></osm>',
    '<node id="1" lat="21" lon="-77"/>',
    '<osm><bounds minlat="21" minlon="-77" maxlat="22" maxlon="-76"/></osm><osm/>',
    '<osm><node id="1" lat="21" lon="-77"><tag k="a" v="b"/></node></osm><node id="2" lat="21" lon="-77"/>',
  ]) {
    assert.throws(() => parseOsmXml(xml), SyntaxError, xml);
  }
});

test('aplica límites de nodos, vías, relaciones, etiquetas, nodos por vía y miembros', () => {
  const twoNodes = NODE(1) + NODE(2);
  assert.equal(parseOsmXml(osmDoc({ nodes: twoNodes }), { maxNodes: 2 }).nodes.size, 2);
  assert.throws(() => parseOsmXml(osmDoc({ nodes: twoNodes }), { maxNodes: 1 }), RangeError);
  assert.throws(() => parseOsmXml(osmDoc({ nodes: twoNodes }), { maxXmlChars: 10 }), RangeError);
  assert.throws(() => parseOsmXml(osmDoc({ nodes: twoNodes }), { maxNodes: 0 }), RangeError);

  const twoWays = '<way id="10"><nd ref="1"/><nd ref="2"/></way><way id="11"><nd ref="1"/></way>';
  assert.throws(
    () => parseOsmXml(osmDoc({ nodes: twoNodes, ways: twoWays }), { maxWays: 1 }),
    RangeError,
  );
  assert.throws(
    () =>
      parseOsmXml(
        osmDoc({
          nodes: twoNodes,
          ways: '<way id="10"><nd ref="1"/><nd ref="2"/><nd ref="1"/></way>',
        }),
        { maxWayNodes: 2 },
      ),
    RangeError,
  );
  assert.throws(
    () =>
      parseOsmXml(
        osmDoc({ nodes: NODE(1, 21.38, -77.917, '<tag k="a" v="1"/><tag k="b" v="2"/>') }),
        { maxTagsPerElement: 1 },
      ),
    RangeError,
  );
  const twoRelations = '<relation id="5"/><relation id="6"/>';
  assert.throws(
    () => parseOsmXml(osmDoc({ relations: twoRelations }), { maxRelations: 1 }),
    RangeError,
  );
  const members =
    '<relation id="5"><member type="node" ref="1"/><member type="node" ref="1"/></relation>';
  assert.throws(
    () => parseOsmXml(osmDoc({ nodes: NODE(1), relations: members }), { maxRelationMembers: 1 }),
    RangeError,
  );
  assert.ok(DEFAULT_OSM_LIMITS.maxCompressedBytes > 0);
  assert.ok(DEFAULT_OSM_LIMITS.maxUncompressedBytes > DEFAULT_OSM_LIMITS.maxCompressedBytes);
});

test('readOsmFile limita el archivo antes de leerlo y antes de descomprimir', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'nemesis-osm-'));
  try {
    const plain = path.join(directory, 'valid.osm');
    const gz = path.join(directory, 'valid.osm.gz');
    await writeFile(plain, XML);
    await writeFile(gz, gzipSync(Buffer.from(XML)));
    assert.equal((await readOsmFile(plain)).nodes.size, 14);
    assert.equal((await readOsmFile(gz)).ways.length, 5);
    await assert.rejects(() => readOsmFile(plain, { maxUncompressedBytes: 16 }), RangeError);
    await assert.rejects(() => readOsmFile(gz, { maxCompressedBytes: 16 }), RangeError);

    const bomb = path.join(directory, 'bomb.osm.gz');
    await writeFile(bomb, gzipSync(Buffer.from('<osm/>'.repeat(500))));
    await assert.rejects(
      () => readOsmFile(bomb, { maxCompressedBytes: 64 * 1024, maxUncompressedBytes: 64 }),
      RangeError,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

function multipolygonOsm({
  outerWays = [],
  innerWays = [],
  tags = { type: 'multipolygon', natural: 'water' },
} = {}) {
  let nextNode = 1;
  const ids = new Map();
  const nodes = [];
  const ways = [];
  const members = [];
  const nodeId = ([lon, lat]) => {
    const key = `${lon},${lat}`;
    if (!ids.has(key)) {
      const id = nextNode;
      nextNode += 1;
      ids.set(key, id);
      nodes.push(`<node id="${id}" lat="${lat}" lon="${lon}" version="1"/>`);
    }
    return ids.get(key);
  };
  const addWay = (coords, role) => {
    const wayId = 100 + ways.length;
    const refs = coords.map(nodeId);
    ways.push(
      `<way id="${wayId}" version="1">${refs.map((ref) => `<nd ref="${ref}"/>`).join('')}</way>`,
    );
    members.push(`<member type="way" ref="${wayId}" role="${role}"/>`);
  };
  for (const coords of outerWays) addWay(coords, 'outer');
  for (const coords of innerWays) addWay(coords, 'inner');
  const tagXml = Object.entries(tags)
    .map(([k, v]) => `<tag k="${k}" v="${v}"/>`)
    .join('');
  const relation = `<relation id="500" version="1">${members.join('')}${tagXml}</relation>`;
  return osmDoc({ nodes: nodes.join(''), ways: ways.join(''), relations: relation });
}

const ring = (...points) => [...points, points[0]];
const waterOf = (xml) =>
  osmToFeatures(parseOsmXml(xml), { sourceId: 'src-osm-test' }).find(
    (feature) => feature.id === 'osm-relation-500',
  );

test('huecos: la asignación usa contención real y no la caja delimitadora', () => {
  const concave = ring([0, 0], [10, 0], [10, 3], [3, 3], [3, 10], [0, 10]);
  const notchHole = ring([5, 5], [6, 5], [6, 6], [5, 6]);
  assert.equal(
    waterOf(multipolygonOsm({ outerWays: [concave], innerWays: [notchHole] })),
    undefined,
    'un hueco en el hueco cóncavo no puede asignarse por bbox',
  );
  const armHole = ring([1, 1], [2, 1], [2, 2], [1, 2]);
  const valid = waterOf(multipolygonOsm({ outerWays: [concave], innerWays: [armHole] }));
  assert.ok(valid);
  assert.equal(valid.geometry.type, 'Polygon');
  assert.equal(valid.geometry.coordinates.length, 2);
  assert.deepEqual(valid.geometry.coordinates[1], armHole);
});

test('multipolígonos: varias superficies exteriores, huecos por concha y anillos invertidos', () => {
  const outer1 = ring([0, 0], [4, 0], [4, 4], [0, 4]);
  const outer2 = ring([10, 0], [14, 0], [14, 4], [10, 4]);
  const hole1 = ring([1, 1], [2, 1], [2, 2], [1, 2]);
  const hole2 = ring([11, 1], [12, 1], [12, 2], [11, 2]);
  const feature = waterOf(
    multipolygonOsm({ outerWays: [outer1, outer2], innerWays: [hole2, hole1] }),
  );
  assert.ok(feature);
  assert.equal(feature.geometry.type, 'MultiPolygon');
  assert.equal(feature.geometry.coordinates.length, 2);
  assert.equal(feature.geometry.coordinates[0].length, 2);
  assert.equal(feature.geometry.coordinates[1].length, 2);
  assert.deepEqual(feature.geometry.coordinates[0][1], hole1);
  assert.deepEqual(feature.geometry.coordinates[1][1], hole2);

  const splitOuter = [
    [
      [0, 0],
      [4, 0],
      [4, 4],
    ],
    [
      [0, 0],
      [0, 4],
      [4, 4],
    ],
  ];
  const reversedHole = ring([1, 2], [2, 2], [2, 1], [1, 1]);
  const inverted = waterOf(multipolygonOsm({ outerWays: splitOuter, innerWays: [reversedHole] }));
  assert.ok(inverted);
  assert.equal(inverted.geometry.type, 'Polygon');
  assert.equal(inverted.geometry.coordinates.length, 2);
  assert.equal(inverted.geometry.coordinates[1].length, 5);
});

test('geometrías inválidas: hueco fuera o que cruza la concha y anillo autointersectado', () => {
  const shell = ring([0, 0], [4, 0], [4, 4], [0, 4]);
  const outside = ring([6, 6], [7, 6], [7, 7], [6, 7]);
  assert.equal(waterOf(multipolygonOsm({ outerWays: [shell], innerWays: [outside] })), undefined);
  const crossing = ring([3, 1], [5, 1], [5, 2], [3, 2]);
  assert.equal(waterOf(multipolygonOsm({ outerWays: [shell], innerWays: [crossing] })), undefined);
  const sameAsShell = ring([0, 0], [4, 0], [4, 4], [0, 4]);
  assert.equal(
    waterOf(multipolygonOsm({ outerWays: [shell], innerWays: [sameAsShell] })),
    undefined,
  );

  const bowtie = ring([0, 0], [4, 4], [4, 0], [0, 4]);
  const feature = waterOf(multipolygonOsm({ outerWays: [bowtie] }));
  assert.ok(feature);
  const findings = validateGeometry(feature.geometry);
  assert.ok(findings.some((entry) => entry.code === 'GEOMETRY_SELF_INTERSECTION'));
});
