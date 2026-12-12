import { describe, expect, it } from 'vitest';
import { APPEARANCE_CATEGORIES, DEFAULT_APPEARANCE } from './characterAppearance.js';
import { AVATAR_HEIGHT, AVATAR_WIDTH, composeAvatar } from './avatarSprite.js';

function combinations(): readonly Record<string, string>[] {
  let result: Record<string, string>[] = [{}];
  for (const category of APPEARANCE_CATEGORIES) {
    result = result.flatMap((base) =>
      category.options.map((option) => ({ ...base, [category.id]: option.key })),
    );
  }
  return result;
}

describe('avatar pixel-art', () => {
  it('compone todas las combinaciones del catálogo con la cuadrícula completa', () => {
    for (const combination of combinations()) {
      const sprite = composeAvatar({ ...DEFAULT_APPEARANCE, ...combination });
      expect(sprite.pixels).toHaveLength(AVATAR_HEIGHT);
      for (const row of sprite.pixels) {
        expect(row).toHaveLength(AVATAR_WIDTH);
      }
      expect(sprite.pixels.flat().some((pixel) => pixel !== '.')).toBe(true);
      for (const row of sprite.pixels) {
        for (const pixel of row) {
          if (pixel !== '.') expect(sprite.palette[pixel]).toMatch(/^#[0-9a-f]{6}$/i);
        }
      }
    }
  }, 20_000);

  it('mantiene los ojos visibles con todos los peinados', () => {
    for (const option of APPEARANCE_CATEGORIES.find((entry) => entry.id === 'hairStyle')!.options) {
      const sprite = composeAvatar({ ...DEFAULT_APPEARANCE, hairStyle: option.key });
      expect(sprite.pixels[6]?.[6]).toBe('D');
      expect(sprite.pixels[6]?.[9]).toBe('D');
    }
  });

  it('es determinista y refleja el color de piel y de ropa elegidos', () => {
    const first = composeAvatar(DEFAULT_APPEARANCE);
    const second = composeAvatar(DEFAULT_APPEARANCE);
    expect(first).toEqual(second);
    const other = composeAvatar({
      ...DEFAULT_APPEARANCE,
      skin: 'skin-ebano',
      outfit: 'outfit-vestido',
    });
    expect(other.palette['S']).not.toBe(first.palette['S']);
    expect(other.palette['O']).not.toBe(first.palette['O']);
  });
});
