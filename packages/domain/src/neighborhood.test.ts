import { describe, expect, it } from 'vitest';
import {
  AUTHORITATIVE_NEIGHBORHOODS,
  DOORS,
  inDoorRange,
  indexZones,
  clearDoorAccess,
  lookupZone,
  FIRST_NEIGHBORHOOD,
} from './neighborhood.js';
import { pathIsClear, moveWithinZone } from './movement.js';

describe('primer barrio jugable', () => {
  it('mantiene el punto de aparición libre y dentro del barrio', () => {
    const spawn = FIRST_NEIGHBORHOOD.spawn;
    expect(spawn.x).toBeGreaterThanOrEqual(0);
    expect(spawn.y).toBeGreaterThanOrEqual(0);
    expect(spawn.x).toBeLessThan(FIRST_NEIGHBORHOOD.width);
    expect(spawn.y).toBeLessThan(FIRST_NEIGHBORHOOD.height);
    for (const obstacle of FIRST_NEIGHBORHOOD.obstacles) {
      const inside =
        spawn.x >= obstacle.x &&
        spawn.x < obstacle.x + obstacle.width &&
        spawn.y >= obstacle.y &&
        spawn.y < obstacle.y + obstacle.height;
      expect(inside).toBe(false);
    }
  });

  it('coloca cada lugar dentro del barrio y fuera de los edificios', () => {
    for (const place of FIRST_NEIGHBORHOOD.places) {
      expect(place.x).toBeGreaterThanOrEqual(0);
      expect(place.y).toBeGreaterThanOrEqual(0);
      expect(place.x).toBeLessThan(FIRST_NEIGHBORHOOD.width);
      expect(place.y).toBeLessThan(FIRST_NEIGHBORHOOD.height);
      for (const obstacle of FIRST_NEIGHBORHOOD.obstacles) {
        const inside =
          place.x >= obstacle.x &&
          place.x < obstacle.x + obstacle.width &&
          place.y >= obstacle.y &&
          place.y < obstacle.y + obstacle.height;
        expect(inside).toBe(false);
      }
    }
  });

  it('permite caminar desde el spawn hasta la bodega por la calle', () => {
    expect(pathIsClear(FIRST_NEIGHBORHOOD, FIRST_NEIGHBORHOOD.spawn, { x: 2_000, y: 5_700 })).toBe(
      true,
    );
    expect(pathIsClear(FIRST_NEIGHBORHOOD, { x: 2_000, y: 5_700 }, { x: 5_500, y: 5_700 })).toBe(
      true,
    );
    expect(moveWithinZone(FIRST_NEIGHBORHOOD, FIRST_NEIGHBORHOOD.spawn, 'south', 1_000).ok).toBe(
      true,
    );
  });
});

it('cada puerta tiene un retorno, acceso local y destino transitables', () => {
  const zones = new Map(AUTHORITATIVE_NEIGHBORHOODS.map((z) => [z.id, z]));
  expect(zones.size).toBe(AUTHORITATIVE_NEIGHBORHOODS.length);
  expect(new Set(DOORS.map((d) => d.id)).size).toBe(DOORS.length);
  for (const door of DOORS) {
    const reverse = DOORS.filter((d) => d.from === door.to && d.to === door.from);
    expect(reverse).toHaveLength(1);
    expect(reverse[0]?.position).toEqual(door.arrival);
    expect(inDoorRange(door, door.position)).toBe(true);
    expect(inDoorRange(door, { x: door.position.x + door.radius + 1, y: door.position.y })).toBe(
      false,
    );
    expect(pathIsClear(zones.get(door.from)!, door.position, door.position)).toBe(true);
  }
});

it('rechaza registros ambiguos y puertas sin destino', () => {
  expect(() => indexZones([FIRST_NEIGHBORHOOD], DOORS)).toThrow();
  expect(() => indexZones(AUTHORITATIVE_NEIGHBORHOODS, [...DOORS, DOORS[0]!])).toThrow();
  expect(lookupZone('localidad-no-habilitada')).toBeUndefined();
});
it('el radio no permite atravesar un muro ni aparecer en un obstáculo', () => {
  const door = DOORS[0]!;
  const target = lookupZone(door.to)!.zone;
  const player = { x: door.position.x - 300, y: door.position.y };
  const wall = { visualId: 'wall', x: player.x + 100, y: player.y - 50, width: 40, height: 100 };
  expect(clearDoorAccess(door, FIRST_NEIGHBORHOOD, target, player)).toBe(true);
  expect(clearDoorAccess(door, { ...FIRST_NEIGHBORHOOD, obstacles: [wall] }, target, player)).toBe(
    false,
  );
  expect(
    clearDoorAccess(
      door,
      FIRST_NEIGHBORHOOD,
      { ...target, obstacles: [{ ...wall, ...door.arrival }] },
      player,
    ),
  ).toBe(false);
});
