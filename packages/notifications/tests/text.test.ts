import { describe, expect, it } from 'vitest';
import {
  formatCupMinor,
  safeActionUrl,
  sanitizePreview,
  sanitizeText,
  truncateError,
} from '../src/text.js';
import {
  MANDATORY_NOTIFICATION_TOPICS,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_TOPICS,
} from '../src/types.js';

describe('saneado de contenido', () => {
  it('elimina HTML y caracteres de control', () => {
    expect(sanitizeText('<b>Hola</b>\u0000 mundo\u001b', 100)).toBe('Hola mundo');
  });

  it('normaliza espacios y trunca', () => {
    expect(sanitizeText('  uno   dos \n tres  ', 7)).toBe('uno dos');
  });

  it('no deja etiquetas parciales ejecutables', () => {
    expect(sanitizeText('<img src=x onerror=alert(1)>aviso', 100)).toBe('aviso');
  });

  it('no deja etiquetas reconstruidas por anidamiento', () => {
    for (const payload of [
      '<<script>script>alert(1)<</script>/script>',
      '<scr<script>ipt>alert(1)</script>',
      '<<b>>negrita<</b>>',
    ]) {
      const clean = sanitizeText(payload, 200);
      expect(clean, payload).not.toContain('<');
      expect(clean.toLowerCase(), payload).not.toContain('<script');
    }
  });

  it('descarta aperturas sin cerrar que un `>` posterior convertiría en etiqueta', () => {
    expect(sanitizeText('Hola <img src=x onerror=alert(1)', 100)).toBe('Hola');
    expect(sanitizeText('UN CLIENTE \u003cscript\u003e', 100)).toBe('UN CLIENTE');
    expect(sanitizeText('<b>Hola</b> mundo', 100)).toBe('Hola mundo');
    expect(sanitizeText('precio < 100 CUP y 7 > 4', 100)).toBe('precio 100 CUP y 7 > 4');
  });

  it('recorta la vista previa con elipsis', () => {
    expect(sanitizePreview('abcdefghij', 5)).toBe('abcd…');
  });

  it('sanea entradas patológicas en tiempo lineal', () => {
    const started = Date.now();
    expect(sanitizeText('<'.repeat(200_000), 100)).toBe('');
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

describe('destino de navegación', () => {
  it('acepta rutas internas', () => {
    expect(safeActionUrl('/phone/chat?conversation=11111111-1111-4111-8111-111111111111')).toBe(
      '/phone/chat?conversation=11111111-1111-4111-8111-111111111111',
    );
  });

  it('rechaza esquemas y hosts externos', () => {
    expect(safeActionUrl('javascript:alert(1)')).toBeNull();
    expect(safeActionUrl('//evil.example/path')).toBeNull();
    expect(safeActionUrl('https://evil.example')).toBeNull();
    expect(safeActionUrl('/ok\u0000')).toBeNull();
  });
});

describe('formato y errores', () => {
  it('formatea CUP sin perder centavos', () => {
    expect(formatCupMinor(125_00)).toBe('125,00');
    expect(formatCupMinor(1)).toBe('0,01');
    expect(formatCupMinor(-250)).toBe('-2,50');
  });

  it('trunca errores largos', () => {
    expect(truncateError(new Error('x'.repeat(20)), 10)).toBe('xxxxxxxxxx');
  });
});

describe('catálogo de categorías y temas', () => {
  it('mantiene las categorías y temas acordados', () => {
    expect(NOTIFICATION_CATEGORIES).toContain('institution');
    expect(NOTIFICATION_TOPICS).toContain('chat_private');
    expect(MANDATORY_NOTIFICATION_TOPICS).toEqual(['official', 'system']);
  });
});
