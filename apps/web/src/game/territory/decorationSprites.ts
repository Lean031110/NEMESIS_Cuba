/**
 * Correspondencia entre decoraciones de la escena y frames reales de los
 * atlas de props y vehículos. Es un módulo puro para poder probar el contrato
 * sin Phaser.
 */
/** Props consumidos por el piloto. `lamp` usa el PNG `street-lamp`. */
export const PROP_BY_DECORATION: Readonly<Record<string, string>> = Object.freeze({
  palm: 'palm-large',
  lamp: 'street-lamp',
  clothesline: 'laundry-line',
  crates: 'crate',
  cart: 'market-stall',
  domino: 'domino-table',
});

export const VEHICLE_DECORATION_MODEL = 'almendron';

/** Id de frame de props para una decoración, o `null` si conserva fallback. */
export function propIdForDecoration(decoration: {
  readonly kind: string;
  readonly variant?: number;
}): string | null {
  if (decoration.kind === 'car') return null;
  const id = PROP_BY_DECORATION[decoration.kind];
  if (id === undefined) return null;
  if (decoration.kind === 'palm' && Math.abs(decoration.variant ?? 0) % 3 === 0) {
    return 'palm-small';
  }
  return id;
}

/**
 * Columna de orientación del vehículo decorativo: 1 = este, 3 = oeste.
 * El piloto solo usa el almendrón aparcado en calles horizontales; el resto
 * de modelos y orientaciones del atlas quedan preparados.
 */
export function vehicleColumnForDecoration(color: number): number {
  return Math.abs(Math.trunc(color)) % 2 === 0 ? 1 : 3;
}

export interface DecorationSpriteLookup {
  readonly propsAvailable: boolean;
  readonly propFrame: (id: string) => string | null;
  readonly vehiclesAvailable: boolean;
  readonly vehicleRow: (id: string) => number | null;
  readonly vehicleHasFrame: (frame: string) => boolean;
}

export type DecorationSpritePlan =
  | { readonly kind: 'prop'; readonly atlas: 'props'; readonly id: string; readonly frame: string }
  | {
      readonly kind: 'vehicle';
      readonly atlas: 'vehicles';
      readonly model: string;
      readonly column: number;
      readonly frame: string;
    }
  | { readonly kind: 'fallback' };

/**
 * Decide qué sprite real (props o vehículos) usa una decoración y, si falta
 * el atlas, la textura o el frame, devuelve `fallback` para el dibujo
 * geométrico. Es la misma decisión que ejecuta `drawTerritoryScene`.
 */
export function decorationSpritePlan(
  decoration: { readonly kind: string; readonly variant?: number; readonly color?: number },
  lookup: DecorationSpriteLookup,
): DecorationSpritePlan {
  const propId = propIdForDecoration(decoration);
  if (lookup.propsAvailable && propId !== null) {
    const frame = lookup.propFrame(propId);
    if (frame !== null) return { kind: 'prop', atlas: 'props', id: propId, frame };
  }
  if (decoration.kind === 'car' && lookup.vehiclesAvailable) {
    const row = lookup.vehicleRow(VEHICLE_DECORATION_MODEL);
    if (row !== null) {
      const column = vehicleColumnForDecoration(decoration.color ?? 0);
      const frame = `${row}:${column}`;
      if (lookup.vehicleHasFrame(frame)) {
        return {
          kind: 'vehicle',
          atlas: 'vehicles',
          model: VEHICLE_DECORATION_MODEL,
          column,
          frame,
        };
      }
    }
  }
  return { kind: 'fallback' };
}
