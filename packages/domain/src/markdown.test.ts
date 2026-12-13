import { describe, expect, it } from 'vitest';
import { plainText, renderMarkdown } from './markdown.js';

describe('markdown seguro', () => {
  it('escapa HTML y no permite etiquetas del autor', () => {
    const html = renderMarkdown('<script>alert(1)</script>\n\n**Hola**');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<strong>Hola</strong>');
  });

  it('solo enlaza http y https', () => {
    const html = renderMarkdown('[malo](javascript:alert(1)) [bueno](https://example.com/a)');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('href="https://example.com/a"');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
  });

  it('produce listas, títulos, citas y código', () => {
    const html = renderMarkdown('## Título\n\n- uno\n- dos\n\n> cita\n\n```\nconst x = 1;\n```');
    expect(html).toContain('<h2>Título</h2>');
    expect(html).toContain('<ul>');
    expect(html).toContain('<blockquote>');
    expect(html).toContain('<pre><code>const x = 1;</code></pre>');
  });

  it('genera texto plano para resúmenes', () => {
    expect(plainText('## Hola\n\nEsto es **fuerte** y [un enlace](https://x.test).')).toBe(
      'Hola Esto es fuerte y un enlace.',
    );
  });
});
