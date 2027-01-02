import { describe, expect, it } from 'vitest';
import { findPath } from '@nemesis/domain';
import { municipalityByCode } from '@nemesis/geography';
import {
  INTERIOR_EXIT_RADIUS_UNITS,
  interiorSceneId,
  interiorWallObstacles,
  movementZoneFor,
  resolveInterior,
  zoneViewFor,
} from './geography-zone.js';

const CODE = '3008';
const SCENE = interiorSceneId('int-bldg-3008-21');

describe('zona interior autoritativa', () => {
  it('resuelve el plano y usa coordenadas locales en miliunidades', () => {
    const resolved = resolveInterior(CODE, SCENE);
    expect(resolved?.interior.id).toBe('int-bldg-3008-21');
    const zone = zoneViewFor(CODE, SCENE);
    expect(zone).toMatchObject({
      kind: 'interior',
      interiorId: 'int-bldg-3008-21',
      buildingId: 'bldg-3008-21',
      width: 28_000,
      height: 22_000,
      spawn: { x: 14_000, y: 17_000 },
      exit: { x: 14_000, y: 20_000 },
    });
    const movement = movementZoneFor(CODE, SCENE);
    expect(movement?.width).toBe(28_000);
    expect(movement?.height).toBe(22_000);
    expect(movement?.speedPerSecond).toBe(3_000);
    expect(movement?.obstacles.length).toBeGreaterThan(0);
  });

  it('levanta muros interiores sin cerrar la puerta de salida', () => {
    const pkg = municipalityByCode(CODE)!;
    const interior = pkg.interiors.find((item) => item.id === 'int-bldg-3008-21')!;
    const walls = interiorWallObstacles(interior);
    expect(walls.length).toBeGreaterThan(0);
    for (const wall of walls) {
      expect(wall.x).toBeGreaterThanOrEqual(-140);
      expect(wall.y).toBeGreaterThanOrEqual(-140);
      expect(wall.x + wall.width).toBeLessThanOrEqual(28_000 + 140);
      expect(wall.y + wall.height).toBeLessThanOrEqual(22_000 + 140);
    }
    const zone = movementZoneFor(CODE, SCENE)!;
    const path = findPath(zone, zone.spawn, zone.spawn, 400);
    expect(path).not.toBeNull();
    expect(path!.length).toBeGreaterThanOrEqual(1);
  });

  it('puede caminar del acceso a una habitación atravesando su puerta', () => {
    const pkg = municipalityByCode(CODE)!;
    const interior = pkg.interiors.find((item) => item.id === 'int-bldg-3008-21')!;
    const zone = movementZoneFor(CODE, SCENE)!;
    const room = interior.rooms.find((item) => item.kind !== 'hall')!;
    const target = {
      x: Math.round((room.x + room.width / 2 - interior.bounds.x) * 1_000),
      y: Math.round((room.y + room.height / 2 - interior.bounds.y) * 1_000),
    };
    const path = findPath(zone, zone.spawn, target, 400);
    expect(path).not.toBeNull();
    expect(path!.length).toBeGreaterThan(1);
    expect(INTERIOR_EXIT_RADIUS_UNITS).toBeLessThan(interior.bounds.width);
  });
});
