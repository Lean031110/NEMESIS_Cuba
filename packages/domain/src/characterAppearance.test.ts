import { describe, expect, it } from 'vitest';
import {
  APPEARANCE_CATEGORIES,
  DEFAULT_APPEARANCE,
  appearanceOption,
  isAppearanceOption,
  validateAppearance,
} from './characterAppearance.js';

describe('catálogo de apariencia', () => {
  it('cada categoría tiene opciones únicas y una por defecto válida', () => {
    for (const category of APPEARANCE_CATEGORIES) {
      const keys = category.options.map((option) => option.key);
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys).toContain(DEFAULT_APPEARANCE[category.id]);
    }
  });

  it('acepta la apariencia por defecto', () => {
    expect(validateAppearance(DEFAULT_APPEARANCE)).toMatchObject({ ok: true });
  });

  it('rechaza claves desconocidas y campos que faltan', () => {
    expect(validateAppearance({ ...DEFAULT_APPEARANCE, skin: 'skin-inventada' })).toMatchObject({
      ok: false,
      field: 'skin',
    });
    const { outfit: _outfit, ...withoutOutfit } = DEFAULT_APPEARANCE;
    expect(validateAppearance(withoutOutfit)).toMatchObject({ ok: false, field: 'outfit' });
    expect(validateAppearance(null)).toMatchObject({ ok: false, field: 'skin' });
  });

  it('resuelve una opción para la vista previa', () => {
    expect(appearanceOption('skin', 'skin-canela')?.label).toBe('Canela');
    expect(appearanceOption('skin', 'no-existe')).toBeNull();
    expect(isAppearanceOption('accessory', 'accessory-gorra')).toBe(true);
    expect(isAppearanceOption('accessory', 42)).toBe(false);
  });
});
