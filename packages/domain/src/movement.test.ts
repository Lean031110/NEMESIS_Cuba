import { describe, expect, it } from 'vitest';
import {
  TEST_ZONE,
  findPath,
  moveWithinZone,
  pathIsClear,
  positionAlongRoute,
  routeLength,
} from './movement.js';

const spawn = TEST_ZONE.spawn;

describe('movement — zona de prueba', () => {
  it('declara explícitamente que no es un mapa de producción', () => {
    expect(TEST_ZONE.testOnly).toBe(true);
    expect(TEST_ZONE.obstacles.length).toBeGreaterThan(0);
  });

  it('no se mueve sin tiempo transcurrido', () => {
    const result = moveWithinZone(TEST_ZONE, spawn, 'east', 0);

    expect(result).toEqual({
      ok: true,
      position: spawn,
      distance: 0,
      elapsedMs: 0,
    });
  });

  it('calcula la distancia con la velocidad configurada', () => {
    const result = moveWithinZone(TEST_ZONE, spawn, 'east', 500);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.distance).toBe(1_500);
      expect(result.position).toEqual({ x: spawn.x + 1_500, y: spawn.y });
    }
  });

  it('no concede más de una ventana de tiempo por intención', () => {
    const long = moveWithinZone(TEST_ZONE, spawn, 'east', 60_000);
    const capped = moveWithinZone(TEST_ZONE, spawn, 'east', TEST_ZONE.maxStepMs);

    expect(long).toEqual(capped);
  });

  it('un tiempo negativo no retrocede al jugador', () => {
    const result = moveWithinZone(TEST_ZONE, spawn, 'west', -500);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.position).toEqual(spawn);
    }
  });

  it('rechaza salir de los límites del mapa', () => {
    const result = moveWithinZone(TEST_ZONE, { x: 100, y: 2_000 }, 'west', 1_000);

    expect(result).toEqual({ ok: false, reason: 'out_of_bounds' });
  });

  it('rechaza entrar en un obstáculo', () => {
    const result = moveWithinZone(TEST_ZONE, { x: 7_500, y: 4_500 }, 'east', 1_000);

    expect(result).toEqual({ ok: false, reason: 'blocked' });
  });

  it('rechaza atravesar una pared aunque el destino esté libre', () => {
    const from = { x: 7_000, y: 4_500 };
    const to = { x: 13_000, y: 4_500 };

    expect(pathIsClear(TEST_ZONE, from, to)).toBe(false);
    expect(pathIsClear(TEST_ZONE, { x: 2_000, y: 2_000 }, { x: 3_000, y: 2_000 })).toBe(true);
  });

  it('el muestreo se adapta a obstáculos finos al reducir la zona', () => {
    // Una zona de 3 000 miliunidades con un obstáculo de 10 de grosor: el
    // muestreo fijo de 32 pasos lo saltaría y atravesaría la pared.
    const thinZone = {
      ...TEST_ZONE,
      width: 6_000,
      height: 6_000,
      obstacles: [{ x: 2_900, y: 1_000, width: 10, height: 1_000 }],
    };
    const from = { x: 2_000, y: 1_500 };
    const to = { x: 4_000, y: 1_500 };

    expect(pathIsClear(thinZone, from, to, 32)).toBe(true);
    expect(pathIsClear(thinZone, from, to)).toBe(false);
    expect(pathIsClear(thinZone, { x: 1_000, y: 1_500 }, { x: 2_500, y: 1_500 })).toBe(true);
  });

  it('encuentra una ruta transitable alrededor de un obstáculo', () => {
    const from = { x: 7_000, y: 4_500 };
    const to = { x: 13_000, y: 4_500 };
    const route = findPath(TEST_ZONE, from, to, 400);
    expect(route).not.toBeNull();
    expect(route!.length).toBeGreaterThan(2);
    for (let index = 1; index < route!.length; index += 1) {
      expect(pathIsClear(TEST_ZONE, route![index - 1]!, route![index]!)).toBe(true);
    }
    expect(route![0]).toEqual(from);
    expect(route!.at(-1)).toEqual(to);
  });

  it('redondea extremos decimales en vez de rechazarlos', () => {
    // La escena calcula el punto con una división (pantalla → mundo).
    const route = findPath(TEST_ZONE, { x: 2_000.4, y: 2_000.6 }, { x: 5_000.5, y: 2_000.5 }, 400);
    expect(route).not.toBeNull();
    expect(route![0]).toEqual({ x: 2_000, y: 2_001 });
    expect(route!.at(-1)).toEqual({ x: 5_001, y: 2_001 });
  });

  it('no inventa una ruta fuera del mapa', () => {
    expect(findPath(TEST_ZONE, spawn, { x: -400, y: 2_000 }, 400)).toBeNull();
  });

  it('no devuelve diagonales: el servidor interpola sobre cada tramo', () => {
    // Obstáculo no alineado con la cuadrícula. La diagonal entre los dos puntos
    // libres cruza su esquina, así que la ruta debe rodearla en «L» o rechazarse.
    const zone = {
      ...TEST_ZONE,
      width: 8_000,
      height: 8_000,
      obstacles: [{ x: 3_900, y: 3_950, width: 800, height: 800 }],
    };
    const from = { x: 3_800, y: 4_100 };
    const to = { x: 4_100, y: 3_800 };
    const route = findPath(zone, from, to, 400);
    expect(route).not.toBeNull();
    expect(route![0]).toEqual(from);
    expect(route!.at(-1)).toEqual(to);
    for (let index = 1; index < route!.length; index += 1) {
      const previous = route![index - 1]!;
      const current = route![index]!;
      expect(
        previous.x === current.x || previous.y === current.y,
        `tramo diagonal ${JSON.stringify(previous)} → ${JSON.stringify(current)}`,
      ).toBe(true);
      expect(pathIsClear(zone, previous, current)).toBe(true);
    }
  });

  it('acepta un destino libre pegado al borde de un obstáculo sin tocarlo', () => {
    const obstacle = TEST_ZONE.obstacles[0]!;
    const target = { x: obstacle.x - 400, y: obstacle.y + 1_000 };
    expect(pathIsClear(TEST_ZONE, target, target)).toBe(true);
    const route = findPath(TEST_ZONE, spawn, target, 400);
    expect(route).not.toBeNull();
    expect(route![0]).toEqual(spawn);
    expect(route!.at(-1)).toEqual(target);
    for (let index = 1; index < route!.length; index += 1) {
      const previous = route![index - 1]!;
      const current = route![index]!;
      expect(previous.x === current.x || previous.y === current.y).toBe(true);
      expect(
        pathIsClear(TEST_ZONE, previous, current),
        `tramo sobre el edificio ${JSON.stringify(previous)} → ${JSON.stringify(current)}`,
      ).toBe(true);
    }
  });

  it('un destino igual al origen produce una ruta de longitud cero', () => {
    const route = findPath(TEST_ZONE, spawn, spawn, 400);
    expect(route).not.toBeNull();
    expect(routeLength(route!)).toBe(0);
    const at = positionAlongRoute(route!, 0);
    expect(at.travelled).toBe(0);
    expect(at.remaining).toBe(0);
    expect(at.arrived).toBe(true);
    expect(at.position).toEqual(spawn);
  });

  it('la llegada no genera bucles: el progreso se recorta al final de la ruta', () => {
    const route = findPath(TEST_ZONE, spawn, { x: 5_000, y: 2_000 }, 400);
    expect(route).not.toBeNull();
    const length = routeLength(route!);
    const end = route!.at(-1)!;
    const exact = positionAlongRoute(route!, length);
    const beyond = positionAlongRoute(route!, length + 10_000);
    expect(exact.arrived).toBe(true);
    expect(exact.travelled).toBe(length);
    expect(exact.position).toEqual(end);
    expect(beyond.position).toEqual(end);
    expect(beyond.travelled).toBe(length);
    expect(beyond.remaining).toBe(0);
    // Segmentos consecutivos nunca vuelven sobre sí mismos.
    for (let index = 1; index < route!.length; index += 1) {
      expect(route![index]).not.toEqual(route![index - 1]);
    }
  });

  it('todos los tramos de una ruta son ortogonales y libres desde puntos reales', () => {
    const zone = {
      ...TEST_ZONE,
      width: 20_000,
      height: 20_000,
      obstacles: [
        { x: 4_000, y: 4_000, width: 2_200, height: 1_700 },
        { x: 9_100, y: 9_500, width: 3_300, height: 1_100 },
      ],
    };
    const points = [
      { x: 3_800, y: 4_500 },
      { x: 4_500, y: 3_800 },
      { x: 6_600, y: 4_100 },
      { x: 5_000, y: 5_703 },
      { x: 12_999, y: 10_001 },
      { x: 1_234, y: 17_777 },
    ];
    let found = 0;
    for (const from of points) {
      for (const to of points) {
        const route = findPath(zone, from, to, 400);
        if (route === null) continue;
        found += 1;
        expect(route[0]).toEqual(from);
        expect(route.at(-1)).toEqual(to);
        for (let index = 1; index < route.length; index += 1) {
          const previous = route[index - 1]!;
          const current = route[index]!;
          expect(
            previous.x === current.x || previous.y === current.y,
            `tramo diagonal ${JSON.stringify(previous)} → ${JSON.stringify(current)}`,
          ).toBe(true);
          expect(pathIsClear(zone, previous, current)).toBe(true);
        }
      }
    }
    expect(found).toBeGreaterThan(0);
  });

  it('positionAlongRoute avanza por la polilínea, respeta el recorte y confirma llegada', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 1_000, y: 0 },
      { x: 1_000, y: 500 },
    ];
    expect(routeLength(path)).toBe(1_500);
    expect(routeLength([])).toBe(0);
    expect(positionAlongRoute(path, -50)).toMatchObject({
      position: { x: 0, y: 0 },
      facing: 'east',
      travelled: 0,
      remaining: 1_500,
      arrived: false,
    });
    expect(positionAlongRoute(path, 400)).toMatchObject({
      position: { x: 400, y: 0 },
      facing: 'east',
      travelled: 400,
      remaining: 1_100,
      arrived: false,
    });
    expect(positionAlongRoute(path, 1_200)).toMatchObject({
      position: { x: 1_000, y: 200 },
      facing: 'south',
      travelled: 1_200,
      remaining: 300,
      arrived: false,
    });
    expect(positionAlongRoute(path, 9_999)).toMatchObject({
      position: { x: 1_000, y: 500 },
      travelled: 1_500,
      remaining: 0,
      arrived: true,
    });
    expect(positionAlongRoute([], 100)).toMatchObject({
      travelled: 0,
      remaining: 0,
      arrived: true,
    });
  });

  it('varios movimientos acumulan la posición persistida', () => {
    let position = spawn;
    for (let step = 0; step < 3; step += 1) {
      const result = moveWithinZone(TEST_ZONE, position, 'south', 500);
      expect(result.ok).toBe(true);
      if (result.ok) {
        position = result.position;
      }
    }

    expect(position).toEqual({ x: spawn.x, y: spawn.y + 4_500 });
  });
});
