// Prueba reproducible de navegabilidad D/E2 sin vitest ni PostgreSQL.
//
// El pool simulado reproduce el contrato SQL mínimo que usa
// `PlayerStateStore` (BEGIN/COMMIT/ROLLBACK, INSERT ... ON CONFLICT DO
// NOTHING, SELECT ... FOR UPDATE, UPDATE e INSERT de comandos/rutas/eventos)
// sobre un estado en memoria, para ejercitar la lógica real del store:
//   1. un jugador nuevo aparece en el piloto;
//   2. `changeZone('barrio-camaguey-sintetico')` lo traslada al spawn de
//      Camagüey con versión/secuencia correctas y es idempotente;
//   3. un destino dentro de Camagüey se valida contra su geometría y la ruta
//      avanza con el reloj del servidor hasta llegar;
//   4. un destino fuera de la zona (coordenadas del piloto) es inválido;
//   5. volver al piloto funciona y una zona desconocida se rechaza.
// Ejecutar tras compilar el dominio: `node --test services/api/src/player-store-zones.test.mjs`
// (requiere `services/api/dist`, ver el script `test:zones` del paquete).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PlayerStateStore } from '../dist/player-store.js';
import {
  CAMAGUEY_NEIGHBORHOOD,
  FIRST_NEIGHBORHOOD,
  INTERIOR_BODEGA_CAMAGUEY,
  INTERIOR_CONSULTORIO_CAMAGUEY,
  NUEVITAS_NEIGHBORHOOD,
  CESPEDES_NEIGHBORHOOD,
  findPath,
} from '../../../packages/domain/dist/index.js';

const WORLD = 'mundo-prueba';
const PLAYER = 'jugador-1';
const PRINCIPAL = { playerId: PLAYER, worldIds: [WORLD] };

function createFakePool() {
  const state = { row: null, commands: new Map(), routes: [], events: [] };
  const client = {
    async query(text, params = []) {
      const sql = text.replace(/\s+/g, ' ').trim();
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.startsWith('INSERT INTO world_player_state')) {
        if (state.row === null) {
          state.row = {
            world_id: params[0],
            player_id: params[1],
            zone_id: params[2],
            x_milli: params[3],
            y_milli: params[4],
            facing: 'south',
            version: 1,
            last_sequence: 0,
            last_move_at_ms: params[5],
          };
        }
        return { rows: [] };
      }
      if (sql.startsWith('SELECT world_id, player_id, zone_id')) {
        return { rows: state.row === null ? [] : [{ ...state.row }] };
      }
      if (sql.startsWith('SELECT request_hash, result FROM player_movement_command')) {
        const found = state.commands.get(params[2]);
        return { rows: found === undefined ? [] : [{ ...found }] };
      }
      if (sql.startsWith('UPDATE world_player_state')) {
        Object.assign(state.row, {
          zone_id: params[2],
          x_milli: params[3],
          y_milli: params[4],
          facing: params[5],
          version: params[6],
          last_sequence: params[7],
          last_move_at_ms: params[8],
        });
        return { rows: [] };
      }
      if (sql.startsWith('INSERT INTO player_movement_command')) {
        state.commands.set(params[2], {
          request_hash: params[3],
          result: JSON.parse(params[4]),
        });
        return { rows: [] };
      }
      if (sql.startsWith('SELECT route_id, status')) {
        let rows = state.routes.filter(
          (route) => route.world_id === params[0] && route.player_id === params[1],
        );
        if (sql.includes("status = 'active'")) rows = rows.filter((r) => r.status === 'active');
        if (sql.includes('ORDER BY')) {
          rows = [...rows].sort((a, b) => b.started_at_ms - a.started_at_ms).slice(0, 1);
        }
        return { rows: rows.map((route) => ({ ...route })) };
      }
      if (sql.startsWith('INSERT INTO player_movement_route')) {
        state.routes.push({
          world_id: params[0],
          player_id: params[1],
          route_id: params[2],
          status: params[3],
          destination_x_milli: params[4],
          destination_y_milli: params[5],
          path: JSON.parse(params[6]),
          route_length_milli: params[7],
          travelled_milli: 0,
          started_at_ms: params[8],
          last_advanced_at_ms: params[8],
          arrived_at_ms: params[9],
        });
        return { rows: [] };
      }
      if (sql.startsWith('UPDATE player_movement_route')) {
        for (const route of state.routes) {
          if (route.status === 'active') {
            route.status = params[2];
            route.last_advanced_at_ms = params[3];
            if (params[2] === 'arrived') route.arrived_at_ms = params[3];
            if (params[4] !== null) route.travelled_milli = params[4];
          }
        }
        return { rows: [] };
      }
      if (sql.startsWith('INSERT INTO player_movement_event')) {
        state.events.push(params);
        return { rows: [] };
      }
      throw new Error(`SQL no simulado: ${sql.slice(0, 80)}`);
    },
    release() {},
  };
  return {
    state,
    pool: {
      async connect() {
        return client;
      },
    },
  };
}

test('un jugador nuevo aparece en el piloto y puede abrir Camagüey', async () => {
  const { pool } = createFakePool();
  const store = new PlayerStateStore({ pool });

  const initial = await store.getState(WORLD, PLAYER, 1_000);
  assert.equal(initial.zoneId, FIRST_NEIGHBORHOOD.id);
  assert.deepEqual({ x: initial.x, y: initial.y }, FIRST_NEIGHBORHOOD.spawn);
  assert.equal(initial.version, 1);
  assert.equal(initial.sequence, 0);

  const moved = await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: CAMAGUEY_NEIGHBORHOOD.id,
    sequence: 1,
    expectedVersion: 1,
    idempotencyKey: 'zona-camaguey-0001',
    nowMs: 2_000,
  });
  assert.equal(moved.kind, 'ok');
  assert.equal(moved.state.zoneId, CAMAGUEY_NEIGHBORHOOD.id);
  assert.deepEqual({ x: moved.state.x, y: moved.state.y }, CAMAGUEY_NEIGHBORHOOD.spawn);
  assert.equal(moved.state.version, 2);
  assert.equal(moved.state.sequence, 1);

  // La misma clave con la misma intención reproduce sin mover otra vez.
  const replayed = await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: CAMAGUEY_NEIGHBORHOOD.id,
    sequence: 1,
    expectedVersion: 1,
    idempotencyKey: 'zona-camaguey-0001',
    nowMs: 3_000,
  });
  assert.equal(replayed.kind, 'ok');
  assert.equal(replayed.replayed, true);
  assert.equal(replayed.state.version, 2);
});

test('en Camagüey el destino se valida contra su geometría y llega', async () => {
  const { pool } = createFakePool();
  const store = new PlayerStateStore({ pool });
  await store.getState(WORLD, PLAYER, 1_000);
  const zona = await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: CAMAGUEY_NEIGHBORHOOD.id,
    sequence: 1,
    expectedVersion: 1,
    idempotencyKey: 'zona-camaguey-0001',
    nowMs: 2_000,
  });
  assert.equal(zona.kind, 'ok');

  // Fuera de la zona (válido en el piloto, imposible en Camagüey 480×360).
  const fuera = await store.setDestination({
    worldId: WORLD,
    principal: PRINCIPAL,
    destination: { x: 5_000, y: 2_000 },
    sequence: 2,
    expectedVersion: 2,
    idempotencyKey: 'destino-fuera-0001',
    nowMs: 3_000,
  });
  assert.deepEqual(fuera, { kind: 'invalid', reason: 'out_of_bounds' });

  // La plaza de Camagüey (300,90): ruta real del dominio desde el spawn.
  const plaza = CAMAGUEY_NEIGHBORHOOD.places.find((place) => place.id === 'plaza-camaguey');
  const expectedPath = findPath(CAMAGUEY_NEIGHBORHOOD, CAMAGUEY_NEIGHBORHOOD.spawn, {
    x: plaza.x,
    y: plaza.y,
  });
  assert.ok(expectedPath !== null);
  const viaje = await store.setDestination({
    worldId: WORLD,
    principal: PRINCIPAL,
    destination: { x: plaza.x, y: plaza.y },
    sequence: 2,
    expectedVersion: 2,
    idempotencyKey: 'destino-plaza-0001',
    nowMs: 4_000,
  });
  assert.equal(viaje.kind, 'ok');
  assert.deepEqual(viaje.state.route.path, expectedPath);
  assert.equal(viaje.state.route.status, 'active');
  assert.equal(viaje.state.zoneId, CAMAGUEY_NEIGHBORHOOD.id);

  // El avance lo deriva el reloj del servidor: a 3000 u/s la ruta termina.
  const arrived = await store.getState(WORLD, PLAYER, 4_000 + 60_000);
  assert.equal(arrived.zoneId, CAMAGUEY_NEIGHBORHOOD.id);
  assert.equal(arrived.route.status, 'arrived');
  assert.deepEqual({ x: arrived.x, y: arrived.y }, { x: plaza.x, y: plaza.y });
});

test('volver al piloto funciona y una zona desconocida se rechaza', async () => {
  const { pool } = createFakePool();
  const store = new PlayerStateStore({ pool });
  await store.getState(WORLD, PLAYER, 1_000);
  await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: CAMAGUEY_NEIGHBORHOOD.id,
    sequence: 1,
    expectedVersion: 1,
    idempotencyKey: 'zona-camaguey-0001',
    nowMs: 2_000,
  });

  const desconocida = await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: 'zona-inventada',
    sequence: 2,
    expectedVersion: 2,
    idempotencyKey: 'zona-inventada-01',
    nowMs: 3_000,
  });
  assert.deepEqual(desconocida, { kind: 'invalid', reason: 'unknown_zone' });

  const vuelta = await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: FIRST_NEIGHBORHOOD.id,
    sequence: 2,
    expectedVersion: 2,
    idempotencyKey: 'zona-piloto-00001',
    nowMs: 4_000,
  });
  assert.equal(vuelta.kind, 'ok');
  assert.equal(vuelta.state.zoneId, FIRST_NEIGHBORHOOD.id);
  assert.deepEqual({ x: vuelta.state.x, y: vuelta.state.y }, FIRST_NEIGHBORHOOD.spawn);
});

test('B3: entrar a los interiores de Camagüey por cambio de zona y volver', async () => {
  const { pool } = createFakePool();
  const store = new PlayerStateStore({ pool });
  await store.getState(WORLD, PLAYER, 1_000);
  await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: CAMAGUEY_NEIGHBORHOOD.id,
    sequence: 1,
    expectedVersion: 1,
    idempotencyKey: 'zona-camaguey-0001',
    nowMs: 2_000,
  });

  // La puerta de la bodega lleva al interior: spawn junto a la salida.
  const bodega = await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: INTERIOR_BODEGA_CAMAGUEY.id,
    sequence: 2,
    expectedVersion: 2,
    idempotencyKey: 'zona-int-bodega-01',
    nowMs: 3_000,
  });
  assert.equal(bodega.kind, 'ok');
  assert.equal(bodega.state.zoneId, INTERIOR_BODEGA_CAMAGUEY.id);
  assert.deepEqual({ x: bodega.state.x, y: bodega.state.y }, INTERIOR_BODEGA_CAMAGUEY.spawn);

  // Y la del consultorio, volviendo antes al barrio por su puerta.
  await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: CAMAGUEY_NEIGHBORHOOD.id,
    sequence: 3,
    expectedVersion: 3,
    idempotencyKey: 'zona-camaguey-0003',
    nowMs: 4_000,
  });
  const consultorio = await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: INTERIOR_CONSULTORIO_CAMAGUEY.id,
    sequence: 4,
    expectedVersion: 4,
    idempotencyKey: 'zona-int-consul-1',
    nowMs: 5_000,
  });
  assert.equal(consultorio.kind, 'ok');
  assert.equal(consultorio.state.zoneId, INTERIOR_CONSULTORIO_CAMAGUEY.id);
  assert.deepEqual(
    { x: consultorio.state.x, y: consultorio.state.y },
    INTERIOR_CONSULTORIO_CAMAGUEY.spawn,
  );
});

test('EXP-1: Nuevitas es alcanzable por cambio de zona y el malecón por ruta', async () => {
  const { pool } = createFakePool();
  const store = new PlayerStateStore({ pool });
  await store.getState(WORLD, PLAYER, 1_000);

  const zona = await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: NUEVITAS_NEIGHBORHOOD.id,
    sequence: 1,
    expectedVersion: 1,
    idempotencyKey: 'zona-nuevitas-0001',
    nowMs: 2_000,
  });
  assert.equal(zona.kind, 'ok');
  assert.equal(zona.state.zoneId, NUEVITAS_NEIGHBORHOOD.id);
  assert.deepEqual({ x: zona.state.x, y: zona.state.y }, NUEVITAS_NEIGHBORHOOD.spawn);

  // Fuera de la zona costera 480×360: inválido.
  const fuera = await store.setDestination({
    worldId: WORLD,
    principal: PRINCIPAL,
    destination: { x: 5_000, y: 2_000 },
    sequence: 2,
    expectedVersion: 2,
    idempotencyKey: 'destino-fuera-nuev01',
    nowMs: 3_000,
  });
  assert.deepEqual(fuera, { kind: 'invalid', reason: 'out_of_bounds' });

  // El malecón de Nuevitas: ruta real del dominio desde el spawn.
  const malecon = NUEVITAS_NEIGHBORHOOD.places.find((place) => place.id === 'malecon-nuevitas');
  assert.ok(malecon, 'falta el lugar malecon-nuevitas');
  const expectedPath = findPath(NUEVITAS_NEIGHBORHOOD, NUEVITAS_NEIGHBORHOOD.spawn, {
    x: malecon.x,
    y: malecon.y,
  });
  assert.ok(expectedPath !== null);
  const viaje = await store.setDestination({
    worldId: WORLD,
    principal: PRINCIPAL,
    destination: { x: malecon.x, y: malecon.y },
    sequence: 2,
    expectedVersion: 2,
    idempotencyKey: 'destino-malecon-01',
    nowMs: 4_000,
  });
  assert.equal(viaje.kind, 'ok');
  assert.deepEqual(viaje.state.route.path, expectedPath);
  assert.equal(viaje.state.zoneId, NUEVITAS_NEIGHBORHOOD.id);

  const arrived = await store.getState(WORLD, PLAYER, 4_000 + 60_000);
  assert.equal(arrived.zoneId, NUEVITAS_NEIGHBORHOOD.id);
  assert.equal(arrived.route.status, 'arrived');
  assert.deepEqual({ x: arrived.x, y: arrived.y }, { x: malecon.x, y: malecon.y });
});

test('EXP-2: Céspedes se abre como zona y permite llegar al mercado agropecuario', async () => {
  const { pool } = createFakePool();
  const store = new PlayerStateStore({ pool });
  await store.getState(WORLD, PLAYER, 1_000);

  const zone = await store.changeZone({
    worldId: WORLD,
    principal: PRINCIPAL,
    zoneId: CESPEDES_NEIGHBORHOOD.id,
    sequence: 1,
    expectedVersion: 1,
    idempotencyKey: 'zona-cespedes-0001',
    nowMs: 2_000,
  });
  assert.equal(zone.kind, 'ok');
  assert.equal(zone.state.zoneId, CESPEDES_NEIGHBORHOOD.id);
  assert.deepEqual({ x: zone.state.x, y: zone.state.y }, CESPEDES_NEIGHBORHOOD.spawn);

  const market = CESPEDES_NEIGHBORHOOD.places.find((place) => place.id === 'mercado-cespedes');
  assert.ok(market, 'falta el mercado agropecuario');
  const path = findPath(CESPEDES_NEIGHBORHOOD, CESPEDES_NEIGHBORHOOD.spawn, {
    x: market.x,
    y: market.y,
  });
  assert.ok(path !== null);
  const trip = await store.setDestination({
    worldId: WORLD,
    principal: PRINCIPAL,
    destination: { x: market.x, y: market.y },
    sequence: 2,
    expectedVersion: 2,
    idempotencyKey: 'destino-mercado-cespedes',
    nowMs: 3_000,
  });
  assert.equal(trip.kind, 'ok');
  assert.deepEqual(trip.state.route.path, path);
  const arrived = await store.getState(WORLD, PLAYER, 63_000);
  assert.equal(arrived.zoneId, CESPEDES_NEIGHBORHOOD.id);
  assert.equal(arrived.route.status, 'arrived');
  assert.deepEqual({ x: arrived.x, y: arrived.y }, { x: market.x, y: market.y });
});
