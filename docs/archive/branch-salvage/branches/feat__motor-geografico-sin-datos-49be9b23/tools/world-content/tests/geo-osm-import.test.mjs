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
