import { describe, expect, it } from 'vitest';
import type { NeighborhoodPlaceView } from '../api/types';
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
  type ConfirmedPosition,
} from './placeInteraction';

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
