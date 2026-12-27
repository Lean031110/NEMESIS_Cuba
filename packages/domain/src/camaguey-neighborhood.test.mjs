// Pruebas ejecutables con `node --test` (sin vitest) de la geometría
// autoritativa de Camagüey. La suite vitest equivalente vive en
// `camaguey-neighborhood.test.ts`; este archivo permite validar en
// entornos donde vitest no arranca (ver MANIFIESTO §8). Importa el build
// (`dist`), igual que las pruebas del pipeline de contenido.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CAMAGUEY_NEIGHBORHOOD,
  CESPEDES_NEIGHBORHOOD,
  FIRST_NEIGHBORHOOD,
  AUTHORITATIVE_NEIGHBORHOODS,
  isAuthoritativeSceneId,
  authoritativeNeighborhoodById,
  findPath,
  moveWithinZone,
  pathIsClear,
} from '../dist/index.js';

function insideRect(point, rect) {
  return (
    point.x >= rect.x &&
    point.x < rect.x + rect.width &&
    point.y >= rect.y &&
    point.y < rect.y + rect.height
  );
}

test('el spawn de Camagüey está dentro de la zona y fuera de los edificios', () => {
  const zone = CAMAGUEY_NEIGHBORHOOD;
  assert.equal(zone.id, 'barrio-camaguey-sintetico');
  assert.equal(zone.testOnly, true);
  assert.ok(zone.spawn.x >= 0 && zone.spawn.x < zone.width);
  assert.ok(zone.spawn.y >= 0 && zone.spawn.y < zone.height);
  for (const obstacle of zone.obstacles) {
    assert.equal(insideRect(zone.spawn, obstacle), false, obstacle.visualId);
    assert.ok(obstacle.visualId, 'todo obstáculo lleva visualId estable');
  }
});

test('cada lugar está dentro de la zona y fuera de los edificios', () => {
  const zone = CAMAGUEY_NEIGHBORHOOD;
  assert.equal(zone.places.length, 7);
  assert.equal(zone.obstacles.length, 6);
  for (const place of zone.places) {
    assert.ok(place.x >= 0 && place.x < zone.width, place.id);
    assert.ok(place.y >= 0 && place.y < zone.height, place.id);
    assert.ok(place.radius > 0, place.id);
    for (const obstacle of zone.obstacles) {
      assert.equal(insideRect(place, obstacle), false, `${place.id} en ${obstacle.visualId}`);
    }
  }
});

test('el registro autoritativo contiene el piloto, Camagüey, B3, Nuevitas y Céspedes', () => {
  assert.deepEqual(
    AUTHORITATIVE_NEIGHBORHOODS.map((zone) => zone.id).sort(),
    [
      FIRST_NEIGHBORHOOD.id,
      CAMAGUEY_NEIGHBORHOOD.id,
      'interior-bodega-camaguey',
      'interior-consultorio-camaguey',
      'barrio-nuevitas-sintetico',
      CESPEDES_NEIGHBORHOOD.id,
    ].sort(),
  );
  assert.equal(isAuthoritativeSceneId('barrio-camaguey-sintetico'), true);
  assert.equal(isAuthoritativeSceneId('barrio-primer-encuentro'), true);
  assert.equal(isAuthoritativeSceneId('interior-bodega-camaguey'), true);
  assert.equal(isAuthoritativeSceneId('interior-consultorio-camaguey'), true);
  assert.equal(isAuthoritativeSceneId('barrio-nuevitas-sintetico'), true);
  assert.equal(isAuthoritativeSceneId(CESPEDES_NEIGHBORHOOD.id), true);
  assert.equal(isAuthoritativeSceneId('zona-comercial-sintetica'), false);
  assert.equal(authoritativeNeighborhoodById('barrio-camaguey-sintetico'), CAMAGUEY_NEIGHBORHOOD);
  assert.equal(authoritativeNeighborhoodById(CESPEDES_NEIGHBORHOOD.id), CESPEDES_NEIGHBORHOOD);
  assert.equal(authoritativeNeighborhoodById('no-existe'), undefined);
});

test('los interiores B3 tienen ruta del spawn a cada lugar', () => {
  for (const id of ['interior-bodega-camaguey', 'interior-consultorio-camaguey']) {
    const zone = authoritativeNeighborhoodById(id);
    assert.ok(zone, `falta la zona ${id}`);
    assert.equal(zone.obstacles.length, 0);
    assert.equal(zone.places.length, 2);
    for (const place of zone.places) {
      assert.ok(findPath(zone, zone.spawn, { x: place.x, y: place.y }) !== null, place.id);
    }
  }
});

test('hay ruta del spawn a cada lugar y el movimiento por intención la respeta', () => {
  const zone = CAMAGUEY_NEIGHBORHOOD;
  for (const place of zone.places) {
    const path = findPath(zone, zone.spawn, { x: place.x, y: place.y });
    assert.ok(path !== null, `sin ruta a ${place.id}`);
    assert.deepEqual(path[0], { x: zone.spawn.x, y: zone.spawn.y });
    assert.deepEqual(path[path.length - 1], { x: place.x, y: place.y });
  }
  // Tramo vertical libre entre la bodega (x 60–150) y el consultorio
  // (x 180–260): x=170 no toca ningún edificio. En cambio x=105 sí cruza
  // la bodega (y 50–110) y debe rechazarse.
  assert.equal(pathIsClear(zone, { x: 170, y: 24 }, { x: 170, y: 130 }), true);
  assert.equal(pathIsClear(zone, { x: 105, y: 24 }, { x: 105, y: 130 }), false);
  const step = moveWithinZone(zone, zone.spawn, 'south', 10);
  assert.equal(step.ok, true);
  // Un paso de 1000 ms a 3000 u/s intentaría 3000 unidades: fuera de la zona.
  const leap = moveWithinZone(zone, zone.spawn, 'south', 1_000);
  assert.equal(leap.ok, false);
  assert.equal(leap.reason, 'out_of_bounds');
});

test('un destino dentro de un edificio no tiene ruta', () => {
  const zone = CAMAGUEY_NEIGHBORHOOD;
  const insideBuilding = { x: 100, y: 80 }; // dentro de edificio-bodega-camaguey
  assert.equal(findPath(zone, zone.spawn, insideBuilding), null);
});

test('Céspedes: spawn libre y ruta del poblado a cada lugar', () => {
  const zone = CESPEDES_NEIGHBORHOOD;
  assert.equal(zone.id, 'barrio-cespedes-sintetico');
  assert.equal(zone.municipality, 'Carlos Manuel de Céspedes');
  assert.equal(zone.testOnly, true);
  assert.equal(zone.places.length, 7);
  assert.equal(zone.obstacles.length, 6);
  for (const obstacle of zone.obstacles) {
    assert.equal(insideRect(zone.spawn, obstacle), false, obstacle.visualId);
  }
  for (const place of zone.places) {
    assert.ok(place.x >= 0 && place.x < zone.width, place.id);
    assert.ok(place.y >= 0 && place.y < zone.height, place.id);
    for (const obstacle of zone.obstacles) {
      assert.equal(insideRect(place, obstacle), false, `${place.id} en ${obstacle.visualId}`);
    }
    const path = findPath(zone, zone.spawn, { x: place.x, y: place.y });
    assert.ok(path !== null, `sin ruta a ${place.id}`);
    assert.deepEqual(path[0], { x: zone.spawn.x, y: zone.spawn.y });
    assert.deepEqual(path[path.length - 1], { x: place.x, y: place.y });
  }
});

test('Nuevitas: spawn libre, lugares fuera de edificios y ruta a cada lugar', () => {
  const zone = authoritativeNeighborhoodById('barrio-nuevitas-sintetico');
  assert.ok(zone, 'falta la zona barrio-nuevitas-sintetico');
  assert.equal(zone.testOnly, true);
  assert.equal(zone.places.length, 7);
  assert.equal(zone.obstacles.length, 6);
  for (const obstacle of zone.obstacles) {
    assert.equal(insideRect(zone.spawn, obstacle), false, obstacle.visualId);
    assert.ok(obstacle.visualId, 'todo obstáculo lleva visualId estable');
  }
  for (const place of zone.places) {
    assert.ok(place.x >= 0 && place.x < zone.width, place.id);
    assert.ok(place.y >= 0 && place.y < zone.height, place.id);
    for (const obstacle of zone.obstacles) {
      assert.equal(insideRect(place, obstacle), false, `${place.id} en ${obstacle.visualId}`);
    }
    const path = findPath(zone, zone.spawn, { x: place.x, y: place.y });
    assert.ok(path !== null, `sin ruta a ${place.id}`);
    assert.deepEqual(path[0], { x: zone.spawn.x, y: zone.spawn.y });
    assert.deepEqual(path[path.length - 1], { x: place.x, y: place.y });
  }
});
