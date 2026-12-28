import { describe, expect, it } from 'vitest';
import type { NeighborhoodPlaceView } from '../api/types';
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';
import { PILOT_PIXELS_PER_UNIT } from './territory/pilotScene';
import {
  NO_PLACE_SELECTION,
  acceptConfirmedPosition,
  canInteractWithPlace,
  clearPlace,
  describePlaceProximity,
  findNearestPlace,
  findPlaceAtPoint,
  findPlaceAtPosition,
  isNewerConfirmedPosition,
  resolveSelectedPlace,
  selectPlace,
  touchRadiusInWorld,
  type ConfirmedPosition,
} from './placeInteraction';

/** Escena interna de 960 px de ancho sobre un canvas de CSS dado. */
const SCENE_WIDTH_PX = 960;
const TOUCH_CSS_PX = 44;

function place(overrides: Partial<NeighborhoodPlaceView> = {}): NeighborhoodPlaceView {
  return {
    id: 'bodega-la-esquina',
    name: 'Bodega La Esquina',
    kind: 'bodega',
    description: 'Productos de la canasta y compras del barrio.',
    x: 5_500,
    y: 5_700,
    radius: 700,
    app: 'economy',
    actionLabel: 'Abrir la bodega',
    ...overrides,
  };
}

function position(
  x: number,
  y: number,
  overrides: Partial<ConfirmedPosition> = {},
): ConfirmedPosition {
  return { x, y, version: 7, sequence: 3, updatedAtMs: 1_000, ...overrides };
}

const BODEGA = place();
const PARQUE = place({
  id: 'parque-central',
  name: 'Parque Central',
  kind: 'parque',
  x: 11_500,
  y: 8_000,
  radius: 900,
  app: 'social',
  actionLabel: 'Buscar vecinos',
});

describe('resolución del lugar por posición confirmada', () => {
  it('resuelve el lugar cuando el jugador está en su centro', () => {
    const found = findPlaceAtPosition([BODEGA, PARQUE], position(5_500, 5_700));
    expect(found?.place.id).toBe('bodega-la-esquina');
    expect(found?.distance).toBe(0);
    expect(found?.withinRadius).toBe(true);
  });

  it('devuelve nulo fuera del radio, incluido un paso por fuera del borde', () => {
    const outside = findPlaceAtPosition([BODEGA], position(6_201, 5_700));
    expect(outside).toBeNull();
    expect(canInteractWithPlace(BODEGA, position(6_201, 5_700))).toBe(false);
  });

  it('considera dentro el borde exacto del radio', () => {
    const border = position(6_200, 5_700);
    expect(canInteractWithPlace(BODEGA, border)).toBe(true);
    expect(findPlaceAtPosition([BODEGA], border)?.place.id).toBe('bodega-la-esquina');
  });

  it('considera dentro una posición justo por dentro del radio', () => {
    expect(canInteractWithPlace(BODEGA, position(6_199, 5_700))).toBe(true);
  });

  it('elige el lugar más cercano cuando dos se solapan', () => {
    const cercano = place({ id: 'consultorio-28', name: 'Consultorio 28', x: 11_200, y: 8_000 });
    const found = findPlaceAtPosition([PARQUE, cercano], position(11_100, 8_000));
    expect(found?.place.id).toBe('consultorio-28');
  });

  it('desempata por id para que la selección sea determinista', () => {
    const a = place({ id: 'lugar-a', name: 'A', x: 1_000, y: 1_000, radius: 500 });
    const b = place({ id: 'lugar-b', name: 'B', x: 1_000, y: 1_000, radius: 500 });
    const primera = findPlaceAtPosition([b, a], position(1_000, 1_000));
    const segunda = findPlaceAtPosition([a, b], position(1_000, 1_000));
    expect(primera?.place.id).toBe('lugar-a');
    expect(segunda?.place.id).toBe('lugar-a');
    expect(findNearestPlace([b, a], position(0, 0))?.place.id).toBe('lugar-a');
  });

  it('sin posición confirmada no hay lugar ni interacción', () => {
    expect(findPlaceAtPosition([BODEGA], null)).toBeNull();
    expect(findNearestPlace([BODEGA], undefined)).toBeNull();
    expect(describePlaceProximity(BODEGA, null)).toBeNull();
    expect(canInteractWithPlace(BODEGA, null)).toBe(false);
  });

  it('describe la distancia del lugar seleccionado sin habilitar la interacción', () => {
    const proximity = describePlaceProximity(BODEGA, position(5_500, 2_000));
    expect(proximity?.withinRadius).toBe(false);
    expect(proximity?.distance).toBe(3_700);
  });
});

describe('posición confirmada más nueva', () => {
  it('rechaza una respuesta de versión anterior', () => {
    const newer = position(3_000, 2_000, { version: 8, sequence: 4 });
    const older = position(2_000, 2_000, { version: 7, sequence: 3 });
    expect(acceptConfirmedPosition(newer, older)).toBe(newer);
  });

  it('rechaza una secuencia anterior dentro de la misma versión', () => {
    const current = position(3_000, 2_000, { version: 8, sequence: 4 });
    const stale = position(2_000, 2_000, { version: 8, sequence: 2 });
    expect(isNewerConfirmedPosition(stale, current)).toBe(false);
    expect(acceptConfirmedPosition(current, stale)).toBe(current);
  });

  it('acepta una versión mayor aunque el reloj del cliente sea anterior', () => {
    const current = position(3_000, 2_000, { version: 8, sequence: 4, updatedAtMs: 2_000 });
    const next = position(3_500, 2_000, { version: 9, sequence: 5, updatedAtMs: 1_500 });
    expect(acceptConfirmedPosition(current, next)).toBe(next);
  });

  it('recalcula proximidad durante la misma ruta sin retroceder ante una lectura tardía', () => {
    const start = position(5500, 2000, { route: { status: 'active', travelled: 0 } });
    const near = position(BODEGA.x, BODEGA.y, { route: { status: 'active', travelled: 3700 } });
    expect(canInteractWithPlace(BODEGA, start)).toBe(false);
    const confirmed = acceptConfirmedPosition(start, near);
    expect(canInteractWithPlace(BODEGA, confirmed)).toBe(true);
    expect(
      acceptConfirmedPosition(confirmed, { ...start, updatedAtMs: near.updatedAtMs + 1 }),
    ).toBe(near);
  });

  it('la primera posición confirmada se acepta siempre', () => {
    const first = position(2_000, 2_000);
    expect(acceptConfirmedPosition(null, first)).toBe(first);
  });
});

describe('toque en un marcador de la escena', () => {
  const TOUCH_RADIUS = 64;

  it('resuelve el marcador cuyo centro está dentro del radio táctil', () => {
    expect(findPlaceAtPoint([BODEGA, PARQUE], { x: 5_560, y: 5_700 }, TOUCH_RADIUS)?.id).toBe(
      'bodega-la-esquina',
    );
    expect(findPlaceAtPoint([BODEGA, PARQUE], { x: 11_500, y: 8_040 }, TOUCH_RADIUS)?.id).toBe(
      'parque-central',
    );
  });

  it('no selecciona un lugar lejos del toque', () => {
    expect(findPlaceAtPoint([BODEGA, PARQUE], { x: 7_000, y: 7_000 }, TOUCH_RADIUS)).toBeNull();
    expect(findPlaceAtPoint([BODEGA], { x: 5_500, y: 5_700 }, 0)).toBeNull();
    expect(findPlaceAtPoint([BODEGA], null, TOUCH_RADIUS)).toBeNull();
  });

  it('elige el marcador más cercano cuando dos radios se solapan', () => {
    const consultorio = place({
      id: 'consultorio-28',
      name: 'Consultorio 28',
      x: 11_100,
      y: 8_000,
      radius: 700,
    });
    const cercano = findPlaceAtPoint([PARQUE, consultorio], { x: 11_090, y: 8_000 }, 200);
    expect(cercano?.id).toBe('consultorio-28');
    const otro = findPlaceAtPoint([PARQUE, consultorio], { x: 11_400, y: 8_000 }, 400);
    expect(otro?.id).toBe('parque-central');
  });

  it('desempata por id para que el toque sea determinista', () => {
    const a = place({ id: 'lugar-a', name: 'A', x: 1_000, y: 1_000 });
    const b = place({ id: 'lugar-b', name: 'B', x: 1_000, y: 1_000 });
    expect(findPlaceAtPoint([b, a], { x: 1_000, y: 1_000 }, 50)?.id).toBe('lugar-a');
    expect(findPlaceAtPoint([a, b], { x: 1_000, y: 1_000 }, 50)?.id).toBe('lugar-a');
  });
});

describe('selección de lugares', () => {
  it('selecciona y resuelve un lugar canónico', () => {
    const selection = selectPlace(NO_PLACE_SELECTION, 'parque-central');
    expect(selection.selectedPlaceId).toBe('parque-central');
    expect(resolveSelectedPlace([BODEGA, PARQUE], selection)?.id).toBe('parque-central');
  });

  it('limpia la selección', () => {
    const selection = selectPlace(NO_PLACE_SELECTION, 'parque-central');
    expect(selection.selectedPlaceId).toBe('parque-central');
    expect(clearPlace()).toEqual(NO_PLACE_SELECTION);
    expect(resolveSelectedPlace([BODEGA, PARQUE], clearPlace())).toBeNull();
  });

  it('ignora un id que ya no existe en el catálogo', () => {
    const selection = selectPlace(NO_PLACE_SELECTION, 'lugar-inexistente');
    expect(resolveSelectedPlace([BODEGA], selection)).toBeNull();
  });

  it('conserva el objeto cuando se repite la misma selección', () => {
    const selection = selectPlace(NO_PLACE_SELECTION, 'bodega-la-esquina');
    expect(selectPlace(selection, 'bodega-la-esquina')).toBe(selection);
  });
});

describe('objetivo táctil del marcador según el zoom', () => {
  const VIEWPORTS = [
    { name: '360x640', cssWidth: 360 },
    { name: '390x844', cssWidth: 390 },
    { name: '1280x720', cssWidth: 1280 },
  ] as const;
  const ZOOMS = [1, 1.5, 2, 3] as const;

  /** Píxeles internos de escena por píxel CSS (zoom 1). */
  function scenePixelsPerCss(cssWidth: number): number {
    return SCENE_WIDTH_PX / cssWidth;
  }

  it('mantiene 44 px CSS de pantalla en los cuatro niveles de zoom', () => {
    for (const viewport of VIEWPORTS) {
      for (const zoom of ZOOMS) {
        const radius = touchRadiusInWorld({
          touchCssPx: TOUCH_CSS_PX,
          scenePixelsPerCssPixel: scenePixelsPerCss(viewport.cssWidth),
          unitsPerScenePixel: PILOT_PIXELS_PER_UNIT,
          zoom,
        });
        // Vuelta al mundo: unidades → px de escena → px CSS con el zoom dado.
        const screenCssPx =
          ((radius * PILOT_PIXELS_PER_UNIT) / SCENE_WIDTH_PX) * viewport.cssWidth * zoom * 2;
        expect(screenCssPx).toBeCloseTo(TOUCH_CSS_PX, 6);
        expect(radius).toBeGreaterThan(0);
      }
    }
  });

  it('rechaza un zoom inválido sin romper el radio', () => {
    expect(
      touchRadiusInWorld({
        touchCssPx: TOUCH_CSS_PX,
        scenePixelsPerCssPixel: 2,
        unitsPerScenePixel: PILOT_PIXELS_PER_UNIT,
        zoom: 0,
      }),
    ).toBeCloseTo(
      touchRadiusInWorld({
        touchCssPx: TOUCH_CSS_PX,
        scenePixelsPerCssPixel: 2,
        unitsPerScenePixel: PILOT_PIXELS_PER_UNIT,
        zoom: 1,
      }),
      6,
    );
    expect(
      touchRadiusInWorld({
        touchCssPx: 0,
        scenePixelsPerCssPixel: 2,
        unitsPerScenePixel: PILOT_PIXELS_PER_UNIT,
        zoom: 1,
      }),
    ).toBe(0);
  });

  it('no confunde Consultorio 28 con Parque Central en ningún zoom', () => {
    const consultorio = FIRST_NEIGHBORHOOD.places.find((place) => place.id === 'consultorio-28')!;
    const parque = FIRST_NEIGHBORHOOD.places.find((place) => place.id === 'parque-central')!;
    const separacion = Math.hypot(consultorio.x - parque.x, consultorio.y - parque.y);
    expect(separacion).toBeGreaterThan(0);
    for (const viewport of VIEWPORTS) {
      for (const zoom of ZOOMS) {
        const radius = touchRadiusInWorld({
          touchCssPx: TOUCH_CSS_PX,
          scenePixelsPerCssPixel: scenePixelsPerCss(viewport.cssWidth),
          unitsPerScenePixel: PILOT_PIXELS_PER_UNIT,
          zoom,
        });
        // Los dos objetivos de 44 px pueden solaparse en pantalla pequeña, pero
        // tocar un centro siempre elige ese marcador: gana el más cercano.
        const tocado = findPlaceAtPoint(
          FIRST_NEIGHBORHOOD.places,
          { x: consultorio.x, y: consultorio.y },
          radius,
        );
        expect(tocado?.id).toBe('consultorio-28');
        const otro = findPlaceAtPoint(
          FIRST_NEIGHBORHOOD.places,
          { x: parque.x, y: parque.y },
          radius,
        );
        expect(otro?.id).toBe('parque-central');
        // Un toque en el punto medio no es ambiguo: o no cae en ningún
        // objetivo o gana el más cercano; nunca un lugar lejano.
        const medio = findPlaceAtPoint(
          FIRST_NEIGHBORHOOD.places,
          { x: (consultorio.x + parque.x) / 2, y: (consultorio.y + parque.y) / 2 },
          radius,
        );
        if (medio !== null) {
          expect(['consultorio-28', 'parque-central']).toContain(medio.id);
        }
      }
    }
    expect(separacion).toBeGreaterThan(1_000);
  });

  it('mide el mismo tamaño de pantalla sin segunda escala arbitraria', () => {
    // Sin zoom y con la escena a escala 1:1 (960 px internos = 960 px CSS).
    expect(
      touchRadiusInWorld({
        touchCssPx: TOUCH_CSS_PX,
        scenePixelsPerCssPixel: 1,
        unitsPerScenePixel: 1,
        zoom: 1,
      }),
    ).toBe(TOUCH_CSS_PX / 2);
  });
});
