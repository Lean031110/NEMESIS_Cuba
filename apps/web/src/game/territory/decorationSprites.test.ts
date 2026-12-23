import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PROP_BY_DECORATION,
  VEHICLE_DECORATION_MODEL,
  propIdForDecoration,
  vehicleColumnForDecoration,
} from './decorationSprites';

describe('sprites de decoración urbana', () => {
  it('la farola usa el frame street-lamp del atlas de props', () => {
    expect(PROP_BY_DECORATION.lamp).toBe('street-lamp');
    expect(propIdForDecoration({ kind: 'lamp' })).toBe('street-lamp');
  });

  it('mapea cada decoración del piloto a un frame existente', () => {
    expect(propIdForDecoration({ kind: 'palm', variant: 0 })).toBe('palm-small');
    expect(propIdForDecoration({ kind: 'palm', variant: 1 })).toBe('palm-large');
    expect(propIdForDecoration({ kind: 'clothesline' })).toBe('laundry-line');
    expect(propIdForDecoration({ kind: 'crates' })).toBe('crate');
    expect(propIdForDecoration({ kind: 'cart' })).toBe('market-stall');
    expect(propIdForDecoration({ kind: 'domino' })).toBe('domino-table');
  });

  it('un coche no intenta resolverse como prop y una decoración desconocida conserva fallback', () => {
    expect(propIdForDecoration({ kind: 'car' })).toBeNull();
    expect(propIdForDecoration({ kind: 'desconocida' })).toBeNull();
  });

  it('los vehículos decorativos usan el almendrón en orientación este u oeste', () => {
    expect(VEHICLE_DECORATION_MODEL).toBe('almendron');
    expect(vehicleColumnForDecoration(4169100)).toBe(1);
    expect(vehicleColumnForDecoration(11814719)).toBe(3);
    expect(vehicleColumnForDecoration(14267466)).toBe(1);
  });

  it('los ids mapeados existen en props-urban-v002 y vehicles-cuban-v001', () => {
    const props = JSON.parse(
      readFileSync(
        new URL('../../../../../assets/generated/props/urban-props-v002.json', import.meta.url),
        'utf8',
      ),
    );
    const propIds = new Set((props.frames as { id: string }[]).map((frame) => frame.id));
    for (const id of Object.values(PROP_BY_DECORATION)) {
      expect(propIds.has(id), `el atlas de props no contiene ${id}`).toBe(true);
    }
    expect(props.assetId).toBe('props-urban-v002');
    const vehicles = JSON.parse(
      readFileSync(
        new URL('../../../../../assets/generated/vehicles/vehicles-v001.json', import.meta.url),
        'utf8',
      ),
    );
    expect(vehicles.assetId).toBe('vehicles-cuban-v001');
    const models = new Set((vehicles.frames as { id: string }[]).map((frame) => frame.id));
    expect(models.has(VEHICLE_DECORATION_MODEL)).toBe(true);
  });
});
