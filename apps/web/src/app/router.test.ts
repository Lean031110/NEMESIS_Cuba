import { describe, expect, it } from 'vitest';
import { buildSearch, matchPath, parseSearch } from './router';
import { descriptionFor, ROUTES, titleFor } from './routes';

describe('router — coincidencia de rutas', () => {
  it('extrae parámetros de segmentos dinámicos', () => {
    expect(matchPath('/noticias/:slug', '/noticias/el-portal')).toEqual({
      params: { slug: 'el-portal' },
    });
    expect(matchPath('/comunidad/debates/:slug', '/comunidad/debates/mi-debate-1234abcd')).toEqual({
      params: { slug: 'mi-debate-1234abcd' },
    });
  });

  it('decodifica parámetros y rechaza rutas que no coinciden', () => {
    expect(matchPath('/noticias/:slug', '/noticias/hola%20mundo')?.params['slug']).toBe(
      'hola mundo',
    );
    expect(matchPath('/noticias/:slug', '/noticias')).toBeNull();
    expect(matchPath('/noticias/:slug', '/noticias/a/b')).toBeNull();
    expect(matchPath('/noticias/:slug', '/noticias/%E0%A4%A')).toBeNull();
    expect(matchPath('/mundo', '/noticias')).toBeNull();
    expect(matchPath('/', '/')).toEqual({ params: {} });
    expect(matchPath('/', '/mundo')).toBeNull();
  });

  it('construye y lee cadenas de consulta sin valores vacíos', () => {
    expect(buildSearch({ page: 2, q: 'casa', cat: null, sort: '' })).toBe('?page=2&q=casa');
    expect(buildSearch({})).toBe('');
    const params = parseSearch('?page=2&q=casa');
    expect(params.get('page')).toBe('2');
    expect(parseSearch('page=3').get('page')).toBe('3');
  });

  it('asigna descripciones por ruta', () => {
    expect(descriptionFor(ROUTES.world)).toContain('Provincias');
    expect(descriptionFor('/noticias/una-nota')).toContain('Noticia');
    expect(descriptionFor('/desconocida')).toContain('NÉMESIS CUBA');
  });

  it('asigna títulos por ruta', () => {
    expect(titleFor(ROUTES.home)).toBe('Inicio · NÉMESIS CUBA');
    expect(titleFor('/noticias/una-nota')).toBe('Noticia · NÉMESIS CUBA');
    expect(titleFor('/anuncios/un-aviso')).toBe('Anuncio · NÉMESIS CUBA');
    expect(titleFor('/desconocida')).toBe('NÉMESIS CUBA');
  });
});
