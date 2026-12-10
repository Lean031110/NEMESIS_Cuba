import { useMemo, useState, type FormEvent, type JSX } from 'react';
import { useQuery, useRouter, Link } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { NEWS, NEWS_CATEGORIES, newsBySlug, relatedNews } from '../../content/news';
import { Badge, Button, Card } from '../../ui';
import { ActionLink } from '../../app/components/ActionLink';
import {
  Breadcrumbs,
  EmptyBlock,
  formatContentDate,
  PageHero,
  Pagination,
  Prose,
  Section,
} from '../components/content';

const PAGE_SIZE = 4;

export function NewsListPage(): JSX.Element {
  const query = useQuery();
  const { navigate } = useRouter();
  const category = query.get('cat');
  const page = Math.max(1, Number(query.get('page') ?? '1') || 1);
  const search = query.get('q') ?? '';
  const [term, setTerm] = useState(search);

  const filtered = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return NEWS.filter((article) => {
      if (category !== null && article.category !== category) return false;
      if (normalized === '') return true;
      return (
        article.title.toLowerCase().includes(normalized) ||
        article.summary.toLowerCase().includes(normalized)
      );
    }).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }, [category, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const featured = NEWS[0];

  function setQuery(next: Record<string, string | null>): void {
    const params = new URLSearchParams();
    const merged = { cat: category, q: search, page: String(current), ...next };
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

  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Noticias"
        title="Lo que ocurre en NÉMESIS CUBA"
        lead="Noticias editoriales sobre entregas, decisiones de diseño y avances del proyecto. Cada artículo declara su fuente."
      />

      {featured !== undefined && category === null && search === '' && (
        <Section eyebrow="Destacada" title="Última noticia">
          <Card className="featured-news">
            <p className="summary-card__eyebrow">{featured.category}</p>
            <h2>
              <Link to={`/noticias/${featured.slug}`}>{featured.title}</Link>
            </h2>
            <p>{featured.summary}</p>
            <p className="muted">
              {formatContentDate(featured.publishedAt)} · {featured.author} ·{' '}
              {featured.readingMinutes} min de lectura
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
            {NEWS_CATEGORIES.map((entry) => (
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

        {visible.length === 0 ? (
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
            {visible.map((article) => (
              <li key={article.slug}>
                <Card>
                  <Badge tone="info">{article.category}</Badge>
                  <h3>
                    <Link to={`/noticias/${article.slug}`}>{article.title}</Link>
                  </h3>
                  <p>{article.summary}</p>
                  <p className="muted">
                    {formatContentDate(article.publishedAt)} · {article.readingMinutes} min
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        )}

        {filtered.length > PAGE_SIZE && (
          <Pagination
            page={current}
            hasMore={current < pageCount}
            onChange={(next) => setQuery({ page: String(next) })}
          />
        )}
      </Section>
    </div>
  );
}

export function NewsArticlePage({ slug }: { readonly slug: string }): JSX.Element {
  const article = newsBySlug(slug);
  if (article === null) {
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
  return (
    <div className="portal-page">
      <Breadcrumbs
        items={[
          { label: 'Inicio', to: ROUTES.home },
          { label: 'Noticias', to: ROUTES.news },
          { label: article.title },
        ]}
      />
      <article className="article">
        <header className="article__head">
          <Badge tone="info">{article.category}</Badge>
          <h1>{article.title}</h1>
          <p className="article__lead">{article.summary}</p>
          <p className="muted">
            <time dateTime={article.publishedAt}>{formatContentDate(article.publishedAt)}</time> ·{' '}
            {article.author} · {article.readingMinutes} min de lectura
          </p>
        </header>
        <Prose paragraphs={article.body} />
        <p className="muted">Fuente: {article.source}</p>
      </article>

      {relatedNews(slug).length > 0 && (
        <Section eyebrow="Sigue leyendo" title="Noticias relacionadas" tone="sunken">
          <ul className="news-grid">
            {relatedNews(slug).map((related) => (
              <li key={related.slug}>
                <Card>
                  <Badge tone="info">{related.category}</Badge>
                  <h3>
                    <Link to={`/noticias/${related.slug}`}>{related.title}</Link>
                  </h3>
                  <p>{related.summary}</p>
                </Card>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
