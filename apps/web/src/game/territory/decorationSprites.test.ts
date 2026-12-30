import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PROP_ALPHA_BOTTOM_ROW,
  PROP_BY_DECORATION,
  PROP_PLACEMENTS,
  propPivotY,
  VEHICLE_DECORATION_MODEL,
  VEHICLE_DIRECTION_COLUMNS,
  VEHICLE_MODELS,
  propIdForDecoration,
  vehicleColumnForDecoration,
  vehicleModelForDecoration,
  vehicleOrientationForPoint,
} from './decorationSprites';

describe('sprites de decoración urbana', () => {
  it('la farola usa el frame street-lamp del atlas de props', () => {
    expect(PROP_BY_DECORATION.lamp).toBe('street-lamp');
    expect(propIdForDecoration({ kind: 'lamp' })).toBe('street-lamp');
  });

  it('mapea cada decoración del catálogo a un frame existente', () => {
    expect(propIdForDecoration({ kind: 'palm', variant: 0 })).toBe('palm-small');
    expect(propIdForDecoration({ kind: 'palm', variant: 1 })).toBe('palm-large');
    expect(propIdForDecoration({ kind: 'clothesline' })).toBe('laundry-line');
    expect(propIdForDecoration({ kind: 'crates' })).toBe('crate');
    expect(propIdForDecoration({ kind: 'cart' })).toBe('market-stall');
    expect(propIdForDecoration({ kind: 'domino' })).toBe('domino-table');
    expect(propIdForDecoration({ kind: 'bench' })).toBe('bench');
    expect(propIdForDecoration({ kind: 'busstop' })).toBe('bus-stop');
    expect(propIdForDecoration({ kind: 'pottedplant', variant: 0 })).toBe('potted-plant');
    expect(propIdForDecoration({ kind: 'pottedplant', variant: 1 })).toBe('potted-tree');
    expect(propIdForDecoration({ kind: 'table', variant: 0 })).toBe('outdoor-table');
    expect(propIdForDecoration({ kind: 'table', variant: 1 })).toBe('chair');
  });

  it('un coche no intenta resolverse como prop y una decoración desconocida conserva fallback', () => {
    expect(propIdForDecoration({ kind: 'car' })).toBeNull();
    expect(propIdForDecoration({ kind: 'desconocida' })).toBeNull();
  });

  it('los 32 props tienen correspondencia y configuración de pivote', () => {
    const props = JSON.parse(
      readFileSync(
        new URL('../../../../../assets/generated/props/urban-props-v002.json', import.meta.url),
        'utf8',
      ),
    );
    const propIds = new Set((props.frames as { id: string }[]).map((frame) => frame.id));
    expect(propIds.size).toBe(32);
    const mapped = new Set<string>();
    for (const kind of Object.keys(PROP_BY_DECORATION)) {
      for (const variant of [0, 1, 2]) {
        const id = propIdForDecoration({ kind, variant });
        if (id !== null) mapped.add(id);
      }
    }
    for (const id of propIds) {
      expect(mapped.has(id), `el atlas de props no se mapea: ${id}`).toBe(true);
      expect(PROP_PLACEMENTS[id], `sin pivote para ${id}`).toBeDefined();
      expect(PROP_PLACEMENTS[id]!.pivotY).toBeGreaterThan(0);
      expect(PROP_PLACEMENTS[id]!.pivotY).toBeLessThanOrEqual(1);
    }
    expect(mapped.size).toBe(32);
  });

  it('cada pivote coincide con la última fila alfa real del PNG de props', () => {
    const require = createRequire(import.meta.url);
    const { PNG } = require('pngjs') as {
      PNG: {
        sync: { read: (bytes: Buffer) => { width: number; height: number; data: Uint8Array } };
      };
    };
    const metadata = JSON.parse(
      readFileSync(
        new URL('../../../../../assets/generated/props/urban-props-v002.json', import.meta.url),
        'utf8',
      ),
    ) as {
      cell: { width: number; height: number };
      grid: { columns: number };
      frames: { id: string; frame: number }[];
    };
    const png = PNG.sync.read(
      readFileSync(
        new URL('../../../../../assets/generated/props/urban-props-v002.png', import.meta.url),
      ),
    );
    expect(metadata.cell).toEqual({ width: 32, height: 48 });
    for (const frame of metadata.frames) {
      const column = frame.frame % metadata.grid.columns;
      const row = Math.floor(frame.frame / metadata.grid.columns);
      let bottom = -1;
      for (let y = 0; y < metadata.cell.height; y += 1) {
        for (let x = 0; x < metadata.cell.width; x += 1) {
          const offset =
            ((row * metadata.cell.height + y) * png.width + column * metadata.cell.width + x) * 4;
          if ((png.data[offset + 3] ?? 0) > 0) {
            bottom = y;
            break;
          }
        }
      }
      // La fila inferior con alfa del sprite real define el pivote.
      expect(PROP_ALPHA_BOTTOM_ROW[frame.id], `fila alfa ausente: ${frame.id}`).toBe(bottom);
      expect(PROP_PLACEMENTS[frame.id]!.pivotY).toBeCloseTo(
        (bottom + 1) / metadata.cell.height,
        10,
      );
      expect(propPivotY(frame.id)).toBe(PROP_PLACEMENTS[frame.id]!.pivotY);
      expect(PROP_PLACEMENTS[frame.id]!.pivotY * metadata.cell.height - 1).toBe(bottom);
    }
    // Los pivotes no son todos iguales: cada recurso usa su base visible.
    const pivots = new Set(metadata.frames.map((frame) => PROP_PLACEMENTS[frame.id]!.pivotY));
    expect(pivots.size).toBeGreaterThan(10);
  });

  it('los ocho modelos de vehículo se eligen de forma determinista por variante o color', () => {
    expect(VEHICLE_DECORATION_MODEL).toBe('almendron');
    expect(VEHICLE_MODELS).toHaveLength(8);
    for (let variant = 0; variant < VEHICLE_MODELS.length; variant += 1) {
      expect(vehicleModelForDecoration(0, variant)).toBe(VEHICLE_MODELS[variant]);
    }
    expect(vehicleModelForDecoration(4169100)).toBe(vehicleModelForDecoration(4169100));
    expect(vehicleModelForDecoration(11814719)).toBe(
      VEHICLE_MODELS[Math.abs(11814719) % VEHICLE_MODELS.length],
    );
  });

  it('la orientación del vehículo sale de la calle y del eje del atlas', () => {
    expect(vehicleColumnForDecoration(4169100)).toBe(1);
    expect(vehicleColumnForDecoration(11814719)).toBe(3);
    expect(vehicleColumnForDecoration(4169100, 'vertical')).toBe(0);
    expect(vehicleColumnForDecoration(11814719, 'vertical')).toBe(2);
    expect(VEHICLE_DIRECTION_COLUMNS).toEqual({ south: 0, east: 1, north: 2, west: 3 });
    const roads = [
      { orientation: 'horizontal' as const, at: 200, width: 40, sidewalk: 8 },
      { orientation: 'vertical' as const, at: 300, width: 36, sidewalk: 8 },
    ];
    expect(vehicleOrientationForPoint(roads, 1, 150, 220)).toBe('horizontal');
    expect(vehicleOrientationForPoint(roads, 1, 310, 100)).toBe('vertical');
    expect(vehicleOrientationForPoint(roads, 1, 10, 10)).toBe('horizontal');
  });

  it('el atlas vehicles-cuban-v001 contiene los ocho modelos', () => {
    const vehicles = JSON.parse(
      readFileSync(
        new URL('../../../../../assets/generated/vehicles/vehicles-v001.json', import.meta.url),
        'utf8',
      ),
    );
    expect(vehicles.assetId).toBe('vehicles-cuban-v001');
    const models = (vehicles.frames as { id: string }[]).map((frame) => frame.id);
    for (const model of VEHICLE_MODELS) expect(models).toContain(model);
  });
});
