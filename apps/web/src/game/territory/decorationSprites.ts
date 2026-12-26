/**
 * Correspondencia entre decoraciones de la escena y frames reales de los
 * atlas de props y vehículos. Es un módulo puro para poder probar el contrato
 * sin Phaser.
 *
 * La configuración es reutilizable entre barrios: cada `kind` de decoración
 * apunta a un prop del catálogo, con pivote y política de colisión. El
 * contenido solo declara qué objeto va en cada coordenada; el renderizador
 * decide frame, variante determinista, orientación y profundidad.
 */
/** Props consumidos, por tipo de decoración. */
export const PROP_BY_DECORATION: Readonly<Record<string, string>> = Object.freeze({
  palm: 'palm-large',
  lamp: 'street-lamp',
  clothesline: 'laundry-line',
  crates: 'crate',
  cart: 'market-stall',
  domino: 'domino-table',
  bench: 'bench',
  trash: 'trash-can',
  busstop: 'bus-stop',
  sign: 'street-sign',
  hydrant: 'fire-hydrant',
  tree: 'tropical-tree',
  bush: 'bush',
  planter: 'flower-planter',
  pottedplant: 'potted-plant',
  clothesbasket: 'clothes-basket',
  grass: 'grass-tuft',
  rock: 'rock',
  urn: 'colonial-urn',
  table: 'outdoor-table',
  kiosk: 'kiosk',
  fountain: 'fountain',
  newsstand: 'newspaper-stand',
  swing: 'park-swing',
  slide: 'slide',
  picnic: 'picnic-table',
  bikerack: 'bicycle-rack',
  mailbox: 'mailbox',
  fence: 'fence',
});

/** Pivote (origen vertical) y política de colisión por prop. */
export interface PropPlacement {
  /** Origen vertical como fracción de la celda del atlas (pies del objeto). */
  readonly pivotY: number;
  /** `true` si el objeto es sólido cuando exista una capa de colisión local. */
  readonly collision: boolean;
  readonly category: 'vegetation' | 'furniture' | 'ambient' | 'object';
}

/**
 * Última fila con alfa de cada frame en la celda de 48 px del atlas
 * `props-urban-v002` (auditoría del PNG real, no del ancla declarada). El
 * pivote vertical es `(últimaFila + 1) / 48`: los pies visibles quedan en la
 * posición lógica del prop y la profundidad se ordena por ese mismo punto.
 */
export const PROP_ALPHA_BOTTOM_ROW: Readonly<Record<string, number>> = Object.freeze({
  'palm-large': 45,
  'palm-small': 33,
  'tropical-tree': 41,
  bush: 16,
  'flower-planter': 16,
  'potted-plant': 20,
  bench: 13,
  'street-lamp': 43,
  'trash-can': 14,
  'bus-stop': 29,
  'street-sign': 28,
  fence: 14,
  fountain: 29,
  mailbox: 20,
  'outdoor-table': 14,
  chair: 14,
  kiosk: 33,
  'market-stall': 29,
  crate: 12,
  'colonial-urn': 13,
  rock: 11,
  'grass-tuft': 9,
  'laundry-line': 21,
  'domino-table': 16,
  'fire-hydrant': 16,
  'park-swing': 37,
  slide: 35,
  'picnic-table': 19,
  'bicycle-rack': 17,
  'potted-tree': 38,
  'newspaper-stand': 35,
  'clothes-basket': 14,
});

/** Pivote auditado de un prop: origen vertical en la base visible del sprite. */
export function propPivotY(id: string): number {
  const row = PROP_ALPHA_BOTTOM_ROW[id];
  return row === undefined ? 46 / 48 : (row + 1) / 48;
}

/**
 * Tabla reutilizable por barrio. Las colisiones de props en el mundo exterior
 * no las decide el cliente: el servidor solo conoce obstáculos de dominio, así
 * que aquí se documenta la política para interiores y futuras capas.
 */
export const PROP_PLACEMENTS: Readonly<Record<string, PropPlacement>> = Object.freeze(
  Object.fromEntries(
    [...new Set([...Object.values(PROP_BY_DECORATION), 'palm-small', 'potted-tree', 'chair'])].map(
      (id) => [
        id,
        Object.freeze({
          pivotY: propPivotY(id),
          collision: ![
            'grass-tuft',
            'laundry-line',
            'market-stall',
            'crate',
            'domino-table',
            'outdoor-table',
            'newspaper-stand',
          ].includes(id),
          category: [
            'palm-large',
            'palm-small',
            'tropical-tree',
            'bush',
            'flower-planter',
            'grass-tuft',
          ].includes(id)
            ? 'vegetation'
            : [
                  'bench',
                  'chair',
                  'street-lamp',
                  'trash-can',
                  'bus-stop',
                  'fountain',
                  'kiosk',
                ].includes(id)
              ? 'furniture'
              : [
                    'potted-plant',
                    'potted-tree',
                    'laundry-line',
                    'domino-table',
                    'outdoor-table',
                  ].includes(id)
                ? 'ambient'
                : 'object',
        }) as PropPlacement,
      ],
    ),
  ),
);

export function propPlacement(id: string): PropPlacement {
  return (
    PROP_PLACEMENTS[id] ?? {
      pivotY: propPivotY(id),
      collision: false,
      category: 'object',
    }
  );
}

/** Ocho modelos de vehículo del atlas `vehicles-cuban-v001`, por fila. */
export const VEHICLE_MODELS = Object.freeze([
  'almendron',
  'car-modern',
  'motorcycle',
  'bicycle',
  'tricycle',
  'guagua',
  'van',
  'service-vehicle',
] as const);

export type VehicleModel = (typeof VEHICLE_MODELS)[number];

/** Compatibilidad histórica: modelo por defecto si no hay variante ni color. */
export const VEHICLE_DECORATION_MODEL: VehicleModel = 'almendron';

/** Dirección visual del vehículo por columna del atlas. */
export const VEHICLE_DIRECTION_COLUMNS = Object.freeze({
  south: 0,
  east: 1,
  north: 2,
  west: 3,
});

export type VehicleOrientation = 'horizontal' | 'vertical';

/** Id de frame de props para una decoración, o `null` si conserva fallback. */
export function propIdForDecoration(decoration: {
  readonly kind: string;
  readonly variant?: number;
}): string | null {
  if (decoration.kind === 'car') return null;
  const id = PROP_BY_DECORATION[decoration.kind];
  if (id === undefined) return null;
  const variant = Math.abs(Math.trunc(decoration.variant ?? 0));
  if (decoration.kind === 'palm') {
    return variant % 3 === 0 ? 'palm-small' : 'palm-large';
  }
  if (decoration.kind === 'pottedplant' && variant % 2 === 1) return 'potted-tree';
  if (decoration.kind === 'table' && variant % 2 === 1) return 'chair';
  return id;
}

/**
 * Modelo determinista de vehículo. `variant` explícita manda; si no existe se
 * deriva del color declarado en la escena, de modo que el mismo contenido
 * produce siempre el mismo coche.
 */
export function vehicleModelForDecoration(color: number, variant?: number): VehicleModel {
  const seed = variant !== undefined ? variant : color;
  return VEHICLE_MODELS[Math.abs(Math.trunc(seed)) % VEHICLE_MODELS.length] ?? 'almendron';
}

/**
 * Columna de orientación del vehículo decorativo.
 * Horizontal (calle este-oeste): 1 = este, 3 = oeste.
 * Vertical (calle norte-sur): 0 = sur, 2 = norte.
 */
export function vehicleColumnForDecoration(
  color: number,
  orientation: VehicleOrientation = 'horizontal',
): number {
  const eastOrSouth = Math.abs(Math.trunc(color)) % 2 === 0;
  if (orientation === 'vertical') return eastOrSouth ? 0 : 2;
  return eastOrSouth ? 1 : 3;
}

/** Orientación de la calle más cercana a un punto; horizontal si no hay calle. */
export function vehicleOrientationForPoint(
  roads: readonly {
    readonly orientation: 'horizontal' | 'vertical';
    readonly at: number;
    readonly width: number;
    readonly sidewalk: number;
  }[],
  pixelsPerUnit: number,
  x: number,
  y: number,
): VehicleOrientation {
  for (const road of roads) {
    const at = road.at * pixelsPerUnit;
    const size = road.width * pixelsPerUnit;
    const sidewalk = road.sidewalk * pixelsPerUnit;
    if (road.orientation === 'horizontal' && y >= at - sidewalk && y <= at + size + sidewalk) {
      return 'horizontal';
    }
    if (road.orientation === 'vertical' && x >= at - sidewalk && x <= at + size + sidewalk) {
      return 'vertical';
    }
  }
  return 'horizontal';
}

export interface DecorationSpriteLookup {
  readonly propsAvailable: boolean;
  readonly propFrame: (id: string) => string | null;
  readonly vehiclesAvailable: boolean;
  readonly vehicleRow: (id: string) => number | null;
  readonly vehicleHasFrame: (frame: string) => boolean;
}

export type DecorationSpritePlan =
  | {
      readonly kind: 'prop';
      readonly atlas: 'props';
      readonly id: string;
      readonly frame: string;
      readonly placement: PropPlacement;
    }
  | {
      readonly kind: 'vehicle';
      readonly atlas: 'vehicles';
      readonly model: string;
      readonly column: number;
      readonly direction: keyof typeof VEHICLE_DIRECTION_COLUMNS;
      readonly frame: string;
    }
  | { readonly kind: 'fallback' };

const COLUMN_DIRECTIONS: Readonly<Record<number, keyof typeof VEHICLE_DIRECTION_COLUMNS>> =
  Object.freeze({ 0: 'south', 1: 'east', 2: 'north', 3: 'west' });

/**
 * Decide qué sprite real (props o vehículos) usa una decoración y, si falta
 * el atlas, la textura o el frame, devuelve `fallback` para el dibujo
 * geométrico. Es la misma decisión que ejecuta `drawTerritoryScene`.
 */
export function decorationSpritePlan(
  decoration: {
    readonly kind: string;
    readonly variant?: number;
    readonly color?: number;
  },
  lookup: DecorationSpriteLookup,
  orientation: VehicleOrientation = 'horizontal',
): DecorationSpritePlan {
  const propId = propIdForDecoration(decoration);
  if (lookup.propsAvailable && propId !== null) {
    const frame = lookup.propFrame(propId);
    if (frame !== null) {
      return { kind: 'prop', atlas: 'props', id: propId, frame, placement: propPlacement(propId) };
    }
  }
  if (decoration.kind === 'car' && lookup.vehiclesAvailable) {
    const model = vehicleModelForDecoration(decoration.color ?? 0, decoration.variant);
    const row = lookup.vehicleRow(model);
    if (row !== null) {
      const column = vehicleColumnForDecoration(decoration.color ?? 0, orientation);
      const frame = `${row}:${column}`;
      if (lookup.vehicleHasFrame(frame)) {
        return {
          kind: 'vehicle',
          atlas: 'vehicles',
          model,
          column,
          direction: COLUMN_DIRECTIONS[column] ?? 'east',
          frame,
        };
      }
    }
  }
  return { kind: 'fallback' };
}
