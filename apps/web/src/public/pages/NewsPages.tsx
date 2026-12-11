import { useCallback, useState, type FormEvent, type JSX } from 'react';
import { useQuery, useRouter, Link } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { publicApi, type EditorialEntry } from '../../api/publicApi';
import { useApi } from '../../api/useApi';
import { Badge, Button, Card } from '../../ui';
import { ActionLink } from '../../app/components/ActionLink';
import {
  Breadcrumbs,
  EmptyBlock,
  ErrorBlock,
  formatContentDate,
  LoadingBlock,
  PageHero,
  Pagination,
  Section,
} from '../components/content';

const PAGE_SIZE = 4;
const CATEGORIES = ['anuncio', 'desarrollo', 'comunidad', 'mundo', 'evento', 'mantenimiento'];

function readingMinutes(entry: EditorialEntry): number {
  const value = entry.metadata['readingMinutes'];
  return typeof value === 'number' ? value : 3;
}

export function NewsListPage(): JSX.Element {
  const query = useQuery();
  const { navigate } = useRouter();
  const category = query.get('cat');
  const page = Math.max(1, Number(query.get('page') ?? '1') || 1);
  const search = query.get('q') ?? '';
  const [term, setTerm] = useState(search);

  const load = useCallback(
    (signal: AbortSignal) =>
      publicApi.editorial('news', { page, pageSize: PAGE_SIZE, category, q: search }, signal),
    [page, category, search],
  );
  const feed = useApi(load, [page, category, search]);

  function setQuery(next: Record<string, string | null>): void {
    const params = new URLSearchParams();
    const merged = { cat: category, q: search, page: String(page), ...next };
    for (const [key, value] of Object.entries(merged)) {
      if (value !== null && value !== '' && !(key === 'page' && value === '1')) {
        params.set(key, value);
      }
    }
    const text = params.toString();
    navigate(`${ROUTES.news}${text === '' ? '' : `?${text}`}`);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setQuery({ q: term.trim() === '' ? null : term.trim(), page: '1' });
  }

  const items = feed.state.status === 'ready' ? feed.state.data.items : [];
  const featured = category === null && search === '' ? items[0] : undefined;

  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Noticias"
        title="Lo que ocurre en NÉMESIS CUBA"
        lead="Noticias editoriales sobre entregas, decisiones de diseño y avances del proyecto. El contenido se publica desde el CMS y cada artículo declara su autor."
      />

      {feed.state.status === 'loading' && <LoadingBlock label="Cargando noticias…" />}
      {feed.state.status === 'error' && (
        <ErrorBlock
          failure={feed.state.failure}
          onRetry={feed.reload}
          title="No se pudieron cargar las noticias"
        />
      )}

      {feed.state.status === 'ready' && featured !== undefined && (
        <Section eyebrow="Destacada" title="Última noticia">
          <Card className="featured-news">
            <p className="summary-card__eyebrow">{featured.category}</p>
            <h2>
              <Link to={`/noticias/${featured.slug}`}>{featured.title}</Link>
            </h2>
            <p>{featured.summary}</p>
            <p className="muted">
              {formatContentDate(featured.publishedAt ?? '')} · {featured.author} ·{' '}
              {readingMinutes(featured)} min de lectura
            </p>
            <ActionLink to={`/noticias/${featured.slug}`}>Leer la noticia</ActionLink>
          </Card>
        </Section>
      )}

      <Section eyebrow="Archivo" title="Todas las noticias" tone="sunken">
        <div className="filter-bar">
          <form className="search-form" onSubmit={onSubmit} role="search">
            <label>
              <span className="nc-sr-only">Buscar noticias</span>
              <input
                type="search"
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                placeholder="Buscar por título o resumen…"
              />
            </label>
            <Button type="submit" variant="secondary" size="sm">
              Buscar
            </Button>
          </form>
          <div className="chip-row" role="group" aria-label="Filtrar por categoría">
            <button
              type="button"
              className={category === null ? 'chip chip--active' : 'chip'}
              aria-pressed={category === null}
              onClick={() => setQuery({ cat: null, page: '1' })}
            >
              Todas
            </button>
            {CATEGORIES.map((entry) => (
              <button
                key={entry}
                type="button"
                className={category === entry ? 'chip chip--active' : 'chip'}
                aria-pressed={category === entry}
                onClick={() => setQuery({ cat: entry, page: '1' })}
              >
                {entry}
              </button>
            ))}
          </div>
        </div>

        {feed.state.status === 'ready' && items.length === 0 ? (
          <EmptyBlock
            title="No hay noticias que coincidan"
            text="Prueba con otra búsqueda o quita el filtro de categoría."
            action={
              <Button
                variant="secondary"
                onClick={() => setQuery({ cat: null, q: null, page: '1' })}
              >
                Limpiar filtros
              </Button>
            }
          />
        ) : (
          <ul className="news-grid">
            {items.map((article) => (
              <li key={article.id}>
                <Card>
                  <Badge tone="info">{article.category}</Badge>
                  <h3>
                    <Link to={`/noticias/${article.slug}`}>{article.title}</Link>
                  </h3>
                  <p>{article.summary}</p>
                  <p className="muted">
                    {formatContentDate(article.publishedAt ?? '')} · {readingMinutes(article)} min
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        )}

        {feed.state.status === 'ready' && (feed.state.data.hasMore || page > 1) && (
          <Pagination
            page={page}
            hasMore={feed.state.data.hasMore}
            onChange={(next) => setQuery({ page: String(next) })}
          />
        )}
      </Section>
    </div>
  );
}

export function NewsArticlePage({ slug }: { readonly slug: string }): JSX.Element {
  const load = useCallback(
    (signal: AbortSignal) => publicApi.editorialEntry('news', slug, signal),
    [slug],
  );
  const article = useApi(load, [slug]);
  const relatedLoad = useCallback(
    (signal: AbortSignal) => publicApi.editorial('news', { page: 1, pageSize: 4 }, signal),
    [],
  );
  const related = useApi(relatedLoad, []);

  if (article.state.status === 'loading') {
    return (
      <div className="portal-page">
        <LoadingBlock label="Cargando la noticia…" />
      </div>
    );
  }
  if (article.state.status === 'error') {
    return (
      <div className="portal-page">
        <Breadcrumbs
          items={[
            { label: 'Inicio', to: ROUTES.home },
            { label: 'Noticias', to: ROUTES.news },
            { label: 'No encontrada' },
          ]}
        />
        <EmptyBlock
          title="Noticia no encontrada"
          text="El enlace no corresponde a ninguna noticia publicada."
          action={<ActionLink to={ROUTES.news}>Ver todas las noticias</ActionLink>}
        />
      </div>
    );
  }

  const entry = article.state.data;
  const relatedItems =
    related.state.status === 'ready'
      ? related.state.data.items.filter((item) => item.slug !== slug).slice(0, 3)
      : [];

  return (
    <div className="portal-page">
      <Breadcrumbs
        items={[
          { label: 'Inicio', to: ROUTES.home },
          { label: 'Noticias', to: ROUTES.news },
          { label: entry.title },
        ]}
      />
      <article className="article">
        <header className="article__head">
          <Badge tone="info">{entry.category}</Badge>
          <h1>{entry.title}</h1>
          <p className="article__lead">{entry.summary}</p>
          <p className="muted">
            <time dateTime={entry.publishedAt ?? ''}>
              {formatContentDate(entry.publishedAt ?? '')}
            </time>{' '}
            · {entry.author} · {readingMinutes(entry)} min de lectura
          </p>
        </header>
        <div className="prose" dangerouslySetInnerHTML={{ __html: entry.bodyHtml }} />
        <p className="muted">Fuente: CMS editorial de NÉMESIS CUBA.</p>
      </article>

      {relatedItems.length > 0 && (
        <Section eyebrow="Sigue leyendo" title="Noticias relacionadas" tone="sunken">
          <ul className="news-grid">
            {relatedItems.map((item) => (
              <li key={item.id}>
                <Card>
                  <Badge tone="info">{item.category}</Badge>
                  <h3>
                    <Link to={`/noticias/${item.slug}`}>{item.title}</Link>
                  </h3>
                  <p>{item.summary}</p>
                </Card>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
