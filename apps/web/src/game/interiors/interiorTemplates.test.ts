import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { TerritorySceneConfig } from '../territory/sceneModel';
import {
  DOOR_INTERACTION_RADIUS_PX,
  FURNITURE_SPECS,
  INTERIOR_TEMPLATES,
  INTERIOR_TEMPLATE_IDS,
  buildInteriorLayout,
  enterableDoors,
  exitTriggered,
  findInteriorInteractable,
  findInteriorPath,
  findNearbyDoor,
  interiorTemplateForArchetype,
  isWalkable,
  isWalkableSegment,
  moveInInterior,
  planInteriorFloor,
  planInteriorFurniture,
} from './interiorTemplates';

interface PngImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs') as { PNG: { sync: { read: (bytes: Buffer) => PngImage } } };

const bundle = JSON.parse(
  readFileSync(new URL('../territory/data/playable-scenes.json', import.meta.url), 'utf8'),
) as { scenes: TerritorySceneConfig[] };

function scene(sceneId: string): TerritorySceneConfig {
  const found = bundle.scenes.find((entry) => entry.sceneId === sceneId);
  if (found === undefined) throw new Error(`escena ausente: ${sceneId}`);
  return found;
}

describe('plantillas de interior reutilizables', () => {
  it('todas las plantillas son válidas y usan los 24 muebles reales del atlas', () => {
    const atlas = JSON.parse(
      readFileSync(
        new URL(
          '../../../../../assets/generated/interiors/furniture-atlas-v001.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as {
      assetId: string;
      frames: {
        id: string;
        frame: number;
        footprint: { width: number; height: number };
        collision: boolean;
      }[];
    };
    expect(atlas.assetId).toBe('interiors-furniture-v001');
    expect(atlas.frames).toHaveLength(24);
    for (const frame of atlas.frames) {
      const spec = FURNITURE_SPECS[frame.id];
      expect(spec, `mueble ausente en plantillas: ${frame.id}`).toBeDefined();
      expect(spec!.frame).toBe(frame.frame);
      expect(spec!.footprint).toEqual(frame.footprint);
      expect(spec!.collision).toBe(frame.collision);
    }
    const used = new Set<string>();
    for (const id of INTERIOR_TEMPLATE_IDS) {
      const template = INTERIOR_TEMPLATES[id];
      expect(template.columns).toBeGreaterThanOrEqual(12);
      expect(template.rows).toBeGreaterThanOrEqual(10);
      for (const placement of template.furniture) {
        expect(FURNITURE_SPECS[placement.id], `mueble desconocido: ${placement.id}`).toBeDefined();
        used.add(placement.id);
      }
    }
    expect(used.size).toBe(24);
    expect(new Set(atlas.frames.map((frame) => frame.id))).toEqual(used);
  });

  it('cada interior tiene entrada, salida e interacciones alcanzables y paredes que bloquean', () => {
    for (const id of INTERIOR_TEMPLATE_IDS) {
      const layout = buildInteriorLayout(id);
      const template = layout.template;
      expect(isWalkable(layout, template.entry.x, template.entry.y), `entrada ${id}`).toBe(true);
      // Paredes: no se puede salir por los bordes.
      expect(isWalkable(layout, 4, layout.heightPx / 2)).toBe(false);
      expect(isWalkable(layout, layout.widthPx - 4, layout.heightPx / 2)).toBe(false);
      expect(isWalkable(layout, layout.widthPx / 2, 4)).toBe(false);
      // Salida: ruta local hasta el vano y disparo al cruzar.
      const exit = layout.exitRect;
      const insideExit = { x: exit.x + exit.width / 2, y: exit.y - 12 };
      expect(isWalkable(layout, insideExit.x, insideExit.y), `vano ${id}`).toBe(true);
      const toExit = findInteriorPath(layout, template.entry, insideExit);
      expect(toExit, `sin ruta a la salida en ${id}`).not.toBeNull();
      expect(exitTriggered(layout, exit.x + exit.width / 2, exit.y + 4)).toBe(true);
      expect(exitTriggered(layout, template.entry.x, template.entry.y)).toBe(false);
      // Cada interacción tiene una posición alcanzable desde la entrada.
      expect(template.interactables.length, `interacciones ${id}`).toBeGreaterThan(0);
      for (const interactable of template.interactables) {
        expect(isWalkable(layout, interactable.x, interactable.y), `interacción ${id}`).toBe(true);
        const path = findInteriorPath(layout, template.entry, {
          x: interactable.x,
          y: interactable.y,
        });
        expect(path, `sin ruta a ${interactable.id}`).not.toBeNull();
        const hit = findInteriorInteractable(layout, {
          x: interactable.x,
          y: interactable.y,
        });
        expect(hit?.interactable.id).toBe(interactable.id);
      }
    }
  });

  it('los muebles con colisión bloquean el paso y el movimiento desliza sin atravesarlos', () => {
    const layout = buildInteriorLayout('bodega');
    const counter = layout.colliders.find(
      (collider) => collider.x < 430 && collider.x + collider.width > 430 && collider.y > 250,
    );
    expect(counter).toBeDefined();
    const inside = {
      x: counter!.x + counter!.width / 2,
      y: counter!.y + counter!.height / 2,
    };
    expect(isWalkable(layout, inside.x, inside.y)).toBe(false);
    // Acercarse por debajo se detiene ante el mostrador, sin teletransporte.
    const start = { x: inside.x, y: counter!.y + counter!.height + 20 };
    let position = start;
    for (let step = 0; step < 60; step += 1) {
      position = moveInInterior(layout, position, 0, -4);
    }
    expect(position.y).toBeGreaterThan(counter!.y + counter!.height);
    expect(isWalkable(layout, position.x, position.y)).toBe(true);
    // Deslizamiento: contra una pared, el eje libre sigue avanzando.
    const before = moveInInterior(layout, { x: layout.wall + 10, y: 200 }, -10, 4);
    expect(before.x).toBe(layout.wall + 10);
    expect(before.y).toBe(204);
  });

  it('un segmento que roza la esquina del mostrador no atraviesa el colisionador ampliado', () => {
    const layout = buildInteriorLayout('bodega');
    // Antes pasaba el muestreo cada 2 px y detenía al jugador en la esquina.
    const from = { x: 448.46, y: 307.8 };
    const to = { x: 450.03, y: 304.62 };
    expect(isWalkableSegment(layout, from, to)).toBe(false);
    const path = findInteriorPath(layout, { x: 440, y: 320 }, { x: 455, y: 300 });
    if (path !== null) {
      for (let index = 0; index + 1 < path.length; index += 1) {
        expect(isWalkableSegment(layout, path[index]!, path[index + 1]!)).toBe(true);
      }
    }
  });

  it('las acciones usan solo contratos existentes del juego', () => {
    const apps = new Set(['social', 'chat', 'economy', 'missions', 'profile']);
    for (const id of INTERIOR_TEMPLATE_IDS) {
      for (const interactable of INTERIOR_TEMPLATES[id].interactables) {
        expect(interactable.radius).toBeGreaterThan(0);
        expect(interactable.label.length).toBeGreaterThan(0);
        if (interactable.action.kind === 'app') {
          expect(apps.has(interactable.action.app)).toBe(true);
        } else {
          expect(interactable.action.kind).toBe('rest');
        }
      }
    }
    const rest = Object.values(INTERIOR_TEMPLATES).flatMap((template) =>
      template.interactables.filter((item) => item.action.kind === 'rest'),
    );
    expect(rest).toHaveLength(1);
    expect(INTERIOR_TEMPLATES[rest[0]!.id.split('-')[1] as 'casa']).toBeDefined();
  });

  it('las puertas salen de la geometría real del barrio y coinciden con los lugares', () => {
    const pilot = scene('barrio-primer-encuentro');
    const doors = enterableDoors(pilot);
    expect(doors.map((door) => door.archetype).sort()).toEqual(
      ['bodega', 'casa', 'consultorio', 'escuela', 'mercado'].sort(),
    );
    expect(doors.some((door) => door.archetype === 'delegacion')).toBe(false);
    for (const door of doors) {
      const building = pilot.buildings.find((item) => item.id === door.buildingId)!;
      expect(door.x).toBe((building.x + building.width / 2) * pilot.pixelsPerUnit);
      expect(door.y).toBe((building.y + building.height) * pilot.pixelsPerUnit);
      expect(door.templateId).toBe(interiorTemplateForArchetype(door.archetype));
      expect(door.depth).toBeGreaterThan(0);
      expect(DOOR_INTERACTION_RADIUS_PX).toBeLessThanOrEqual(30);
    }
    // El punto de interacción canónico de la bodega queda dentro del radio de su puerta.
    const bodegaPlace = pilot.interactionPoints.find(
      (point) => point.locationId === 'bodega-la-esquina',
    )!;
    const near = findNearbyDoor(
      doors,
      bodegaPlace.x * pilot.pixelsPerUnit,
      bodegaPlace.y * pilot.pixelsPerUnit,
    );
    expect(near?.buildingId).toBe('edificio-bodega-la-esquina');
    expect(findNearbyDoor(doors, 0, 0)).toBeNull();
    // La prioridad determinista resuelve empates por id.
    const tie = findNearbyDoor(
      [
        { ...doors[0]!, buildingId: 'b', x: 0, y: 0 },
        { ...doors[0]!, buildingId: 'a', x: 0, y: 0 },
      ],
      0,
      0,
    );
    expect(tie?.buildingId).toBe('a');
  });

  it('el suelo y los muebles planificados tienen frames reales en los atlas', () => {
    const terrainMetadata = JSON.parse(
      readFileSync(
        new URL(
          '../../../../../assets/generated/tilesets/caribbean-terrain-v002.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as {
      cell: { width: number; height: number };
      families: { id: string; row: number; centerColumns: number[] }[];
    };
    const terrainPng = PNG.sync.read(
      readFileSync(
        new URL(
          '../../../../../assets/generated/tilesets/caribbean-terrain-v002.png',
          import.meta.url,
        ),
      ),
    );
    const furnitureMetadata = JSON.parse(
      readFileSync(
        new URL(
          '../../../../../assets/generated/interiors/furniture-atlas-v001.json',
          import.meta.url,
        ),
        'utf8',
      ),
    ) as {
      cell: { width: number; height: number };
      grid: { columns: number };
      frames: { id: string; frame: number }[];
    };
    for (const id of INTERIOR_TEMPLATE_IDS) {
      const floor = planInteriorFloor(id);
      expect(['interior-wood', 'commercial-tile']).toContain(floor.material);
      const family = terrainMetadata.families.find((entry) => entry.id === floor.material)!;
      expect(family, `familia de suelo ausente: ${floor.material}`).toBeDefined();
      for (const stamp of floor.stamps) {
        const match = /^([a-z-]+):center:([0-3])$/.exec(stamp.frame);
        expect(match).not.toBeNull();
        const column = family.centerColumns[Number(match![2])]!;
        let opaque = false;
        for (let y = 0; y < 16 && !opaque; y += 1) {
          for (let x = 0; x < 16 && !opaque; x += 1) {
            const offset = ((family.row * 16 + y) * terrainPng.width + column * 16 + x) * 4;
            if (terrainPng.data[offset + 3] !== 0) opaque = true;
          }
        }
        expect(opaque, `celda de suelo vacía ${stamp.frame}`).toBe(true);
      }
      const furniture = planInteriorFurniture(id);
      expect(furniture.length).toBe(INTERIOR_TEMPLATES[id].furniture.length);
      for (const plan of furniture) {
        const entry = furnitureMetadata.frames.find((frame) => frame.id === plan.placement.id)!;
        expect(entry.frame).toBe(plan.spec.frame);
        expect(plan.depth).toBeGreaterThan(0);
        if (plan.spec.collision) expect(plan.collider).not.toBeNull();
        else expect(plan.collider).toBeNull();
      }
      // Profundidad: un mueble más al sur se dibuja por encima.
      const sorted = [...furniture].sort((left, right) => left.depth - right.depth);
      expect(sorted.map((item) => item.y)).toEqual(
        [...furniture].sort((left, right) => left.y - right.y).map((item) => item.y),
      );
    }
  });

  it('findInteriorPath resuelve origen y destino a celdas transitables sin cruzar obstáculos', () => {
    const layout = buildInteriorLayout('bodega');
    const assertValidPath = (
      from: { x: number; y: number },
      target: { x: number; y: number },
      path: readonly { x: number; y: number }[] | null,
    ) => {
      expect(path, `sin ruta de (${from.x},${from.y}) a (${target.x},${target.y})`).not.toBeNull();
      let previous = from;
      for (const point of path!) {
        expect(
          isWalkable(layout, point.x, point.y),
          `punto no transitable (${point.x},${point.y})`,
        ).toBe(true);
        expect(
          isWalkableSegment(layout, previous, point),
          `segmento cruza obstáculo (${previous.x},${previous.y})→(${point.x},${point.y})`,
        ).toBe(true);
        previous = point;
      }
      expect(Math.hypot(previous.x - target.x, previous.y - target.y)).toBeLessThanOrEqual(0.001);
    };

    // (430, 307) es caminable (7 px bajo el mostrador), pero su celda redondeada
    // (432, 304) queda ocupada por la huella del mostrador.
    expect(isWalkable(layout, 430, 307)).toBe(true);
    expect(isWalkable(layout, 432, 304)).toBe(false);
    const fromBelowCounter = { x: 430, y: 307 };
    const toEntry = { x: layout.template.entry.x, y: layout.template.entry.y };
    const path = findInteriorPath(layout, fromBelowCounter, toEntry);
    assertValidPath(fromBelowCounter, toEntry, path);
    expect(path!.length).toBeGreaterThan(0);

    // Posiciones fraccionarias junto al borde del mostrador.
    const fractionalFrom = { x: 430.25, y: 307.4 };
    const fractionalTarget = { x: 429.75, y: 308.6 };
    expect(isWalkable(layout, fractionalFrom.x, fractionalFrom.y)).toBe(true);
    expect(isWalkable(layout, fractionalTarget.x, fractionalTarget.y)).toBe(true);
    assertValidPath(
      fractionalFrom,
      fractionalTarget,
      findInteriorPath(layout, fractionalFrom, fractionalTarget),
    );
    const nearTopCounter = { x: 430.5, y: 307.25 };
    assertValidPath(
      nearTopCounter,
      { x: 200, y: 350 },
      findInteriorPath(layout, nearTopCounter, { x: 200, y: 350 }),
    );

    // Límites de la habitación: posiciones caminables cerca de muros y vano.
    const nearWall = { x: 40, y: 40 };
    const nearExit = { x: 320, y: 408 };
    expect(isWalkable(layout, nearWall.x, nearWall.y)).toBe(true);
    expect(isWalkable(layout, nearExit.x, nearExit.y)).toBe(true);
    assertValidPath(nearWall, nearExit, findInteriorPath(layout, nearWall, nearExit));

    // Destinos bloqueados o fuera de la habitación: sin ruta.
    expect(isWalkable(layout, 430, 295)).toBe(false);
    expect(findInteriorPath(layout, fromBelowCounter, { x: 430, y: 295 })).toBeNull();
    expect(findInteriorPath(layout, fromBelowCounter, { x: 10, y: 10 })).toBeNull();
    expect(findInteriorPath(layout, fromBelowCounter, { x: 700, y: 200 })).toBeNull();
    expect(findInteriorPath(layout, fromBelowCounter, { x: -5, y: 200 })).toBeNull();
    expect(findInteriorPath(layout, { x: 10, y: 10 }, fromBelowCounter)).toBeNull();

    // Regresión: origen caminable junto al umbral de salida (a 0,5 px). La
    // ruta hacia el interior no puede pisar el disparador de salida.
    for (const id of INTERIOR_TEMPLATE_IDS) {
      const room = buildInteriorLayout(id);
      const exit = room.exitRect;
      const fromNearExit = { x: exit.x + exit.width / 2, y: exit.y - 2.5 };
      expect(isWalkable(room, fromNearExit.x, fromNearExit.y), `origen ${id}`).toBe(true);
      expect(exitTriggered(room, fromNearExit.x, fromNearExit.y), `origen ${id}`).toBe(false);
      const target = room.template.entry;
      const safePath = findInteriorPath(room, fromNearExit, target);
      expect(safePath, `sin ruta interior desde el umbral en ${id}`).not.toBeNull();
      let previous = fromNearExit;
      for (const point of safePath!) {
        expect(isWalkableSegment(room, previous, point), `segmento ${id}`).toBe(true);
        const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
        const samples = Math.max(1, Math.ceil(distance / 0.5));
        for (let sample = 0; sample <= samples; sample += 1) {
          const t = sample / samples;
          const x = previous.x + (point.x - previous.x) * t;
          const y = previous.y + (point.y - previous.y) * t;
          expect(exitTriggered(room, x, y), `ruta ${id} cruza la salida en (${x}, ${y})`).toBe(
            false,
          );
        }
        previous = point;
      }
      // Un destino explícito dentro del disparador de salida sí tiene ruta.
      const exitTarget = { x: exit.x + exit.width / 2, y: exit.y + 4 };
      expect(isWalkable(room, exitTarget.x, exitTarget.y), `salida ${id}`).toBe(true);
      expect(exitTriggered(room, exitTarget.x, exitTarget.y), `salida ${id}`).toBe(true);
      const exitPath = findInteriorPath(room, room.template.entry, exitTarget);
      expect(exitPath, `sin ruta a la salida en ${id}`).not.toBeNull();
      const exitEnd = exitPath!.at(-1)!;
      expect(exitEnd).toEqual(exitTarget);
    }

    // Destino inalcanzable: un muro local separa por completo dos zonas.
    const divided = {
      ...layout,
      colliders: [...layout.colliders, { x: 300, y: 32, width: 32, height: 384 }],
    };
    expect(isWalkable(divided, 540, 350)).toBe(true);
    expect(isWalkable(divided, 150, 350)).toBe(true);
    expect(findInteriorPath(divided, { x: 540, y: 350 }, { x: 150, y: 350 })).toBeNull();
  });
});
