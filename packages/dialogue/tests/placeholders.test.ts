import { describe, expect, it } from 'vitest';
import { extractPlaceholders, replacePlaceholders } from '../src/placeholders.js';

describe('placeholders lineales', () => {
  it('resuelve claves permitidas y descarta las desconocidas', () => {
    expect(
      replacePlaceholders('Hola {{npc.name}}, estás en {{place.name}}; {{otra}}', {
        'npc.name': 'Marta',
        'place.name': 'La bodega',
      }),
    ).toBe('Hola Marta, estás en La bodega; ');
  });

  it('conserva texto sin placeholders y no se bloquea con aperturas sin cierre', () => {
    expect(replacePlaceholders('Sin claves', {})).toBe('Sin claves');
    expect(replacePlaceholders('Antes {{sin.cierre', {})).toBe('Antes {{sin.cierre');
  });

  it('extrae claves recortadas y no interpreta llaves anidadas', () => {
    expect(extractPlaceholders('{{ npc.name }} y {{place.name}}')).toEqual([
      'npc.name',
      'place.name',
    ]);
    expect(extractPlaceholders('{{{{npc.name}}')).toEqual(['{{npc.name']);
  });

  it('mantiene un coste lineal con una cadena repetitiva', () => {
    const unclosed = '{{'.repeat(20_000) + 'x';
    const closed = '{{x}}'.repeat(20_000);
    const start = performance.now();
    expect(replacePlaceholders(unclosed, {})).toHaveLength(40_001);
    expect(extractPlaceholders(closed)).toHaveLength(20_000);
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});
