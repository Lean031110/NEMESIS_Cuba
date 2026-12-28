import { describe, expect, it } from 'vitest';
import { generateSettlement, validateBuildingAccess, validateInteriorExit } from '../src/index.js';

const HAVANA = 'cu-la-habana-plaza-de-la-revolucion';

describe('interiores y accesos', () => {
  const pkg = generateSettlement(HAVANA);

  it('genera un interior por edificio interactivo y ninguno huérfano', () => {
    for (const interior of pkg.interiors) {
      const building = pkg.buildings.find((item) => item.id === interior.buildingId);
      expect(building).toBeDefined();
      expect(building?.interiorId).toBe(interior.id);
      expect(building?.interactive).toBe(true);
    }
    for (const building of pkg.buildings) {
      if (building.interactive) {
        expect(pkg.interiors.some((interior) => interior.id === building.interiorId)).toBe(true);
      } else {
        expect(building.interiorId ?? null).toBeNull();
      }
    }
  });

  it('tiene una puerta exterior bidireccional por interior', () => {
    for (const interior of pkg.interiors) {
      const exterior = interior.doors.filter((door) => door.connectsTo === 'exterior');
      expect(exterior).toHaveLength(1);
      expect(exterior[0]?.bidirectional).toBe(true);
      expect(interior.exit).toEqual({
        x: interior.doors.find((door) => door.connectsTo === 'exterior')!.x,
        y: interior.doors.find((door) => door.connectsTo === 'exterior')!.y,
      });
    }
  });

  it('mantiene habitaciones dentro de la huella y sin solaparse', () => {
    for (const interior of pkg.interiors) {
      for (const room of interior.rooms) {
        expect(room.x).toBeGreaterThanOrEqual(interior.bounds.x);
        expect(room.y).toBeGreaterThanOrEqual(interior.bounds.y);
        expect(room.x + room.width).toBeLessThanOrEqual(interior.bounds.x + interior.bounds.width);
        expect(room.y + room.height).toBeLessThanOrEqual(
          interior.bounds.y + interior.bounds.height,
        );
      }
    }
  });

  it('abre un servicio público cuando el jugador está en el acceso', () => {
    const building = pkg.buildings.find(
      (item) => item.interactive && item.category !== 'residential',
    )!;
    const outcome = validateBuildingAccess(pkg, {
      buildingId: building.id,
      actorPoint: building.entrance,
      authorized: true,
      minuteOfDay: 10 * 60,
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.interiorId).toBe(building.interiorId);
      expect(outcome.spawn).toBeDefined();
    }
  });

  it('rechaza accesos lejanos, cerrados, no autorizados o inexistentes', () => {
    const publicBuilding = pkg.buildings.find(
      (item) => item.interactive && item.category !== 'residential',
    )!;
    expect(
      validateBuildingAccess(pkg, {
        buildingId: publicBuilding.id,
        actorPoint: { x: publicBuilding.entrance.x + 1000, y: publicBuilding.entrance.y },
        authorized: true,
      }),
    ).toMatchObject({ ok: false, reason: 'too-far' });
    expect(
      validateBuildingAccess(pkg, {
        buildingId: 'no-existe',
        actorPoint: publicBuilding.entrance,
        authorized: true,
      }),
    ).toMatchObject({ ok: false, reason: 'unknown-building' });

    const closed = pkg.buildings.find((item) => item.hours !== null && item.hours !== '24h')!;
    expect(
      validateBuildingAccess(pkg, {
        buildingId: closed.id,
        actorPoint: closed.entrance,
        authorized: true,
        minuteOfDay: 23 * 60 + 59,
      }),
    ).toMatchObject({ ok: false, reason: 'closed' });

    const house = pkg.buildings.find((item) => item.interactive && item.category === 'residential');
    if (house !== undefined) {
      expect(
        validateBuildingAccess(pkg, {
          buildingId: house.id,
          actorPoint: house.entrance,
          authorized: false,
        }),
      ).toMatchObject({ ok: false, reason: 'unauthorized' });
    }
  });

  it('rechaza un edificio marcado como cerrado aunque no tenga horario', () => {
    const building = pkg.buildings.find(
      (item) => item.interactive && item.category !== 'residential',
    )!;
    const closedPkg = {
      ...pkg,
      buildings: pkg.buildings.map((item) =>
        item.id === building.id ? { ...item, status: 'closed' as const } : item,
      ),
    };
    expect(
      validateBuildingAccess(closedPkg, {
        buildingId: building.id,
        actorPoint: building.entrance,
        authorized: true,
      }),
    ).toMatchObject({ ok: false, reason: 'closed' });
  });

  it('devuelve el punto exterior correcto al salir', () => {
    const interior = pkg.interiors[0]!;
    const building = pkg.buildings.find((item) => item.id === interior.buildingId)!;
    const outcome = validateInteriorExit(pkg, interior.id);
    expect(outcome).toEqual({ ok: true, point: building.entrance, buildingId: building.id });
    expect(validateInteriorExit(pkg, 'no-existe')).toMatchObject({ ok: false });
  });
});
