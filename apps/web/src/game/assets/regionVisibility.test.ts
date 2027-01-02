import { describe, expect, it } from 'vitest';
import {
  REGION_CELL_PX,
  applyRegionVisibility,
  regionKeyFor,
  visibleRegionKeys,
  type RegionObject,
} from './regionVisibility';

describe('regionKeyFor', () => {
  it('usa celdas de 512 px y admite coordenadas negativas', () => {
    expect(REGION_CELL_PX).toBe(512);
    expect(regionKeyFor(0, 0)).toBe('0:0');
    expect(regionKeyFor(511, 511)).toBe('0:0');
    expect(regionKeyFor(512, 512)).toBe('1:1');
    expect(regionKeyFor(-1, -1)).toBe('-1:-1');
  });

  it('rechaza puntos y celdas inválidas', () => {
    expect(() => regionKeyFor(Number.NaN, 0)).toThrow();
    expect(() => regionKeyFor(0, 0, 0)).toThrow();
  });
});

describe('visibleRegionKeys', () => {
  it('no añade la celda siguiente cuando la vista cabe exacta', () => {
    const keys = visibleRegionKeys({ x: 0, y: 0, width: 1024, height: 512 }, 512, 0);
    expect([...keys].sort()).toEqual(['0:0', '1:0']);
  });

  it('incluye anillo de precarga y no pierde bordes negativos', () => {
    const keys = visibleRegionKeys({ x: -10, y: -10, width: 100, height: 100 }, 512, 1);
    // Celdas tocadas: -1 y 0 en ambos ejes; el anillo añade -2 y 1.
    expect(keys.size).toBe(16);
    expect(keys.has('-1:-1')).toBe(true);
    expect(keys.has('-2:-2')).toBe(true);
    expect(keys.has('1:1')).toBe(true);
    expect(keys.has('2:2')).toBe(false);
  });

  it('rechaza vistas vacías o anillos inválidos', () => {
    expect(() => visibleRegionKeys({ x: 0, y: 0, width: 0, height: 10 })).toThrow();
    expect(() => visibleRegionKeys({ x: 0, y: 0, width: 10, height: 10 }, 512, -1)).toThrow();
  });
});

describe('applyRegionVisibility', () => {
  it('oculta y muestra grupos según el plan', () => {
    const shown: boolean[] = [];
    const object = (): RegionObject => ({
      setVisible: (visible: boolean) => {
        shown.push(visible);
        return undefined;
      },
    });
    const groups = new Map([
      ['0:0', [object(), object()]],
      ['9:9', [object()]],
    ]);
    const result = applyRegionVisibility(groups, new Set(['0:0']));
    expect(result).toEqual({ shown: 2, hidden: 1 });
    expect(shown).toEqual([true, true, false]);
  });
});
