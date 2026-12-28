import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createLocalFrame,
  haversineMeters,
  utmEpsg,
  utmScaleError,
  utmToWgs84,
  utmZoneForLongitude,
  webMercatorToWgs84,
  wgs84ToUtm,
  wgs84ToWebMercator,
} from '../src/geo/index.mjs';

const CITIES = [
  { name: 'La Habana', longitude: -82.3666, latitude: 23.1136 },
  { name: 'Camagüey', longitude: -77.9169, latitude: 21.3808 },
  { name: 'Santiago de Cuba', longitude: -75.8219, latitude: 20.0247 },
  { name: 'Guantánamo', longitude: -75.2092, latitude: 20.1444 },
  { name: 'Pinar del Río', longitude: -83.6969, latitude: 22.4122 },
  { name: 'Nueva Gerona', longitude: -82.8058, latitude: 21.8833 },
];

test('las zonas UTM cubanas son 16, 17 y 18', () => {
  assert.equal(utmZoneForLongitude(-84.95), 16);
  assert.equal(utmZoneForLongitude(-82.37), 17);
  assert.equal(utmZoneForLongitude(-77.92), 18);
  assert.equal(utmZoneForLongitude(-74.13), 18);
  assert.equal(utmEpsg(18), 32618);
  assert.equal(utmEpsg(17), 32617);
});

test('ida y vuelta WGS84 -> UTM -> WGS84 en toda Cuba', () => {
  for (const city of CITIES) {
    const zone = utmZoneForLongitude(city.longitude);
    const projected = wgs84ToUtm(city.longitude, city.latitude, zone);
    const back = utmToWgs84(projected.easting, projected.northing, zone);
    const error = haversineMeters(
      { longitude: city.longitude, latitude: city.latitude },
      { longitude: back.longitude, latitude: back.latitude },
    );
    assert.ok(error < 0.002, `${city.name}: error de ida y vuelta ${error} m`);
  }
});

test('el error de escala dentro de una zona UTM es despreciable para navegación', () => {
  for (const city of CITIES) {
    const zone = utmZoneForLongitude(city.longitude);
    const error = Math.abs(utmScaleError(city.longitude, city.latitude, zone));
    assert.ok(error < 0.001, `${city.name}: error de escala ${error}`);
  }
});

test('el marco local ENU es reversible al milímetro', () => {
  const frame = createLocalFrame({ longitude: -77.917, latitude: 21.381 });
  for (const point of [
    { x: 0, y: 0 },
    { x: 632.884, y: 565.499 },
    { x: -632.842, y: -565.47 },
    { x: 1200, y: -300 },
  ]) {
    const geo = frame.toGeo(point);
    const back = frame.toLocal(geo);
    assert.ok(Math.abs(back.x - point.x) < 0.001, `x ${back.x} vs ${point.x}`);
    assert.ok(Math.abs(back.y - point.y) < 0.001, `y ${back.y} vs ${point.y}`);
  }
});

test('el marco local conserva el tipo de geometría y no muta la entrada', () => {
  const frame = createLocalFrame({ longitude: -77.917, latitude: 21.381 });
  const geometry = {
    type: 'Polygon',
    coordinates: [
      [
        [-77.9171, 21.3809],
        [-77.917, 21.3809],
        [-77.917, 21.381],
        [-77.9171, 21.381],
        [-77.9171, 21.3809],
      ],
    ],
  };
  const local = frame.toLocalGeometry(geometry);
  assert.equal(local.type, 'Polygon');
  assert.equal(local.coordinates[0].length, 5);
  assert.deepEqual(geometry.coordinates[0][0], [-77.9171, 21.3809]);
  const back = frame.toGeoGeometry(local);
  assert.ok(Math.abs(back.coordinates[0][0][0] - -77.9171) < 1e-8);
});

test('Web Mercator es reversible y estable para teselas', () => {
  for (const city of CITIES) {
    const projected = wgs84ToWebMercator(city.longitude, city.latitude);
    const back = webMercatorToWgs84(projected.x, projected.y);
    assert.ok(Math.abs(back.longitude - city.longitude) < 1e-9);
    assert.ok(Math.abs(back.latitude - city.latitude) < 1e-9);
  }
});
