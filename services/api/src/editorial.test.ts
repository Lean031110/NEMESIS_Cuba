import { describe, expect, it } from 'vitest';
import { parseEditorialInput } from './editorial.js';

const NOW = new Date('2026-12-10T12:00:00.000Z');

function base(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    slug: 'una-noticia',
    title: 'Una noticia',
    summary: 'Resumen de la noticia',
    bodyMarkdown: '## Hola\n\nTexto',
    category: 'anuncio',
    author: 'Equipo',
    status: 'draft',
    metadata: { featured: true, readingMinutes: 4 },
    ...overrides,
  };
}

describe('editorial — validación', () => {
  it('acepta una noticia en borrador', () => {
    const result = parseEditorialInput('news', base(), NOW);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.input.slug).toBe('una-noticia');
  });

  it('no publica en el futuro ni sin fecha', () => {
    expect(
      parseEditorialInput('news', base({ status: 'published', publishedAt: null }), NOW).ok,
    ).toBe(false);
    expect(
      parseEditorialInput(
        'news',
        base({ status: 'published', publishedAt: '2026-12-11T00:00:00.000Z' }),
        NOW,
      ).ok,
    ).toBe(false);
    expect(
      parseEditorialInput(
        'news',
        base({ status: 'scheduled', publishedAt: '2026-12-11T00:00:00.000Z' }),
        NOW,
      ).ok,
    ).toBe(true);
  });

  it('rechaza categorías y metadatos incoherentes', () => {
    expect(parseEditorialInput('news', base({ category: 'seguridad' }), NOW).ok).toBe(false);
    expect(parseEditorialInput('news', base({ metadata: { readingMinutes: 0 } }), NOW).ok).toBe(
      false,
    );
    expect(
      parseEditorialInput(
        'event',
        base({
          category: 'comunidad',
          metadata: {
            startsAt: '2026-12-12T10:00:00.000Z',
            endsAt: '2026-12-12T09:00:00.000Z',
          },
        }),
        NOW,
      ).ok,
    ).toBe(false);
  });

  it('solo acepta portadas https', () => {
    expect(
      parseEditorialInput('news', base({ coverImageUrl: 'http://ejemplo.test/a.png' }), NOW).ok,
    ).toBe(false);
    expect(
      parseEditorialInput('news', base({ coverImageUrl: 'https://ejemplo.test/a.png' }), NOW).ok,
    ).toBe(true);
  });
});
