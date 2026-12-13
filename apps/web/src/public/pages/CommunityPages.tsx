import { useCallback, useState, type FormEvent, type JSX } from 'react';
import { publicApi, portalErrorMessage } from '../../api/publicApi';
import { useApi } from '../../api/useApi';
import { ActionLink } from '../../app/components/ActionLink';
import { Link, useQuery, useRouter } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { useSession } from '../../session/SessionProvider';
import { Avatar, Badge, Button, Card, Field, StatusBanner } from '../../ui';
import {
  Breadcrumbs,
  EmptyBlock,
  ErrorBlock,
  formatTimestamp,
  LoadingBlock,
  PageHero,
  Pagination,
  Section,
} from '../components/content';

const CATEGORIES = [
  { id: '', label: 'Todas' },
  { id: 'general', label: 'General' },
  { id: 'mundo', label: 'Mundo' },
  { id: 'economia', label: 'Economía' },
  { id: 'vivienda', label: 'Vivienda' },
  { id: 'ayuda', label: 'Ayuda' },
  { id: 'tecnico', label: 'Técnico' },
] as const;

const SORTS = [
  { id: 'active', label: 'Actividad' },
  { id: 'recent', label: 'Recientes' },
  { id: 'popular', label: 'Apoyos' },
] as const;

export function CommunityPage(): JSX.Element {
  const statsLoad = useCallback((signal: AbortSignal) => publicApi.stats(signal), []);
  const debatesLoad = useCallback(
    (signal: AbortSignal) => publicApi.debates({ sort: 'active', pageSize: 5 }, signal),
    [],
  );
  const stats = useApi(statsLoad, []);
  const debates = useApi(debatesLoad, []);

  return (
    <div className="portal-page">
      <PageHero
        eyebrow="Comunidad"
        title="La calle también opina"
        lead="Debates públicos, sugerencias con consentimiento y reportes privados. Leer es libre; publicar requiere una cuenta verificada."
        actions={
          <>
            <ActionLink variant="primary" to={ROUTES.debates}>
              Ir a debates
            </ActionLink>
            <ActionLink to={ROUTES.suggestions}>Sugerencias</ActionLink>
          </>
        }
      />

      <div className="community-grid">
        <Card className="community-card">
          <h2>Debates</h2>
          <p>
            Conversaciones sobre el mundo, la economía, la vivienda y el desarrollo. Los debates son
            públicos tras validar las reglas de publicación.
          </p>
          <Link to={ROUTES.debates}>Leer y publicar →</Link>
        </Card>
        <Card className="community-card">
          <h2>Sugerencias</h2>
          <p>
            Propón mejoras y consulta su estado. Nacen privadas; solo se publican con consentimiento
            explícito del autor.
          </p>
          <Link to={ROUTES.suggestions}>Proponer una mejora →</Link>
        </Card>
        <Card className="community-card">
          <h2>Reportes</h2>
          <p>
            Errores, problemas de acceso o conducta inapropiada. Son privados y reciben un código de
            seguimiento.
          </p>
          <Link to={ROUTES.report}>Reportar un problema →</Link>
        </Card>
        <Card className="community-card">
          <h2>Reglas</h2>
          <p>
            Convivencia, contenido, juego limpio, seguridad y moderación. Publicar implica aceptar
            estas reglas.
          </p>
          <Link to={ROUTES.rules}>Leer las reglas →</Link>
        </Card>
      </div>

      <Section eyebrow="Actividad" title="La comunidad en cifras" tone="sunken">
        {stats.state.status === 'loading' && <LoadingBlock label="Cargando actividad…" />}
        {stats.state.status === 'error' && (
          <ErrorBlock failure={stats.state.failure} onRetry={stats.reload} />
        )}
        {stats.state.status === 'ready' && (
          <dl className="stat-grid">
            <div>
              <dt>Debates publicados</dt>
              <dd>{stats.state.data.threads}</dd>
            </div>
            <div>
              <dt>Respuestas</dt>
              <dd>{stats.state.data.replies}</dd>
            </div>
            <div>
              <dt>Jugadores en línea</dt>
              <dd>{stats.state.data.onlineNow}</dd>
            </div>
            <div>
              <dt>Cuentas registradas</dt>
              <dd>{stats.state.data.accounts}</dd>
            </div>
          </dl>
        )}
      </Section>

      <Section eyebrow="Ahora" title="Debates recientes">
        {debates.state.status === 'loading' && <LoadingBlock label="Cargando debates…" />}
        {debates.state.status === 'error' && (
          <ErrorBlock failure={debates.state.failure} onRetry={debates.reload} />
        )}
        {debates.state.status === 'ready' &&
          (debates.state.data.items.length === 0 ? (
            <EmptyBlock
              title="Aún no hay debates"
              text="Abre el primero desde la sección de debates. Necesitas una cuenta verificada para publicar."
              action={<ActionLink to={ROUTES.debates}>Abrir un debate</ActionLink>}
            />
          ) : (
            <ul className="debate-list">
              {debates.state.data.items.map((debate) => (
                <li key={debate.slug} className="debate-row">
                  <div>
                    <h3>
                      <Link to={`/comunidad/debates/${debate.slug}`}>{debate.title}</Link>
                    </h3>
                    <p>{debate.excerpt}</p>
                  </div>
                  <div className="debate-row__meta">
                    <Badge tone="info">{debate.category}</Badge>
                    <span>{debate.replyCount} respuestas</span>
                    <span className="muted">{formatTimestamp(debate.lastActivityAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
          ))}
      </Section>
    </div>
  );
}

export function DebatesPage(): JSX.Element {
  const query = useQuery();
  const { navigate } = useRouter();
  const { session } = useSession();
  const category = query.get('cat') ?? '';
  const sort = (query.get('sort') ?? 'active') as 'active' | 'recent' | 'popular';
  const page = Math.max(1, Number(query.get('page') ?? '1') || 1);
  const q = query.get('q') ?? '';
  const [term, setTerm] = useState(q);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    (signal: AbortSignal) =>
      publicApi.debates(
        {
          category: category === '' ? null : category,
          sort,
          page,
          pageSize: 10,
          q: q === '' ? null : q,
        },
        signal,
      ),
    [category, sort, page, q],
  );
  const debates = useApi(load, [category, sort, page, q]);
  const authenticated = session !== null && session !== undefined;

  function update(next: Record<string, string | null>): void {
    const params = new URLSearchParams();
    const merged = { cat: category, sort, q, page: String(page), ...next };
    for (const [key, value] of Object.entries(merged)) {
      if (value === null || value === '' || (key === 'page' && value === '1')) continue;
      if (key === 'sort' && value === 'active') continue;
      params.set(key, value);
    }
    const text = params.toString();
    navigate(`${ROUTES.debates}${text === '' ? '' : `?${text}`}`);
  }

  async function create(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await publicApi.createDebate({
      category: String(form.get('category') ?? ''),
      title: String(form.get('title') ?? ''),
      body: String(form.get('body') ?? ''),
    });
    setBusy(false);
    if (result.ok) {
      setNotice('Debate publicado.');
      navigate(`/comunidad/debates/${result.data.slug}`);
    } else {
      setError(portalErrorMessage(result));
    }
  }

  return (
    <div className="portal-page">
      <Breadcrumbs
        items={[
          { label: 'Inicio', to: ROUTES.home },
          { label: 'Comunidad', to: ROUTES.community },
          { label: 'Debates' },
        ]}
      />
      <PageHero
        eyebrow="Debates"
        title="Conversaciones sobre el juego"
        lead="Lee sin cuenta. Para abrir un debate o responder necesitas una sesión verificada. El contenido público se modera."
      />

      <Section eyebrow="Nuevo" title="Abrir un debate">
        {authenticated ? (
          <Card>
            <form className="form-grid" onSubmit={(event) => void create(event)}>
              {error !== null && <StatusBanner tone="danger">{error}</StatusBanner>}
              {notice !== null && <StatusBanner tone="success">{notice}</StatusBanner>}
              <Field id="debate-category" label="Categoría">
                {(control) => (
                  <select {...control} name="category" defaultValue="general">
                    {CATEGORIES.filter((entry) => entry.id !== '').map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field id="debate-title" label="Título" hint="Entre 6 y 120 caracteres.">
                {(control) => (
                  <input {...control} name="title" required minLength={6} maxLength={120} />
                )}
              </Field>
              <Field
                id="debate-body"
                label="Mensaje"
                hint="Entre 20 y 8000 caracteres. Máximo 3 enlaces."
              >
                {(control) => (
                  <textarea
                    {...control}
                    name="body"
                    rows={6}
                    required
                    minLength={20}
                    maxLength={8000}
                  />
                )}
              </Field>
              <Button type="submit" variant="primary" loading={busy}>
                Publicar debate
              </Button>
            </form>
          </Card>
        ) : (
          <EmptyBlock
            title="Inicia sesión para publicar"
            text="Puedes leer todos los debates sin cuenta. Publicar, responder o reaccionar requiere identidad."
            action={
              <ActionLink variant="primary" to={ROUTES.login}>
                Entrar
              </ActionLink>
            }
          />
        )}
      </Section>

      <Section eyebrow="Listado" title="Debates publicados" tone="sunken">
        <div className="filter-bar">
          <form
            className="search-form"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              update({ q: term.trim() === '' ? null : term.trim(), page: '1' });
            }}
          >
            <label>
              <span className="nc-sr-only">Buscar debates</span>
              <input
                type="search"
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                placeholder="Buscar por título o contenido…"
              />
            </label>
            <Button type="submit" size="sm" variant="secondary">
              Buscar
            </Button>
          </form>
          <div className="chip-row" role="group" aria-label="Categoría">
            {CATEGORIES.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={category === entry.id ? 'chip chip--active' : 'chip'}
                aria-pressed={category === entry.id}
                onClick={() => update({ cat: entry.id === '' ? null : entry.id, page: '1' })}
              >
                {entry.label}
              </button>
            ))}
          </div>
          <div className="chip-row" role="group" aria-label="Ordenar">
            {SORTS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={sort === entry.id ? 'chip chip--active' : 'chip'}
                aria-pressed={sort === entry.id}
                onClick={() => update({ sort: entry.id, page: '1' })}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </div>

        {debates.state.status === 'loading' && <LoadingBlock label="Cargando debates…" />}
        {debates.state.status === 'error' && (
          <ErrorBlock failure={debates.state.failure} onRetry={debates.reload} />
        )}
        {debates.state.status === 'ready' &&
          (debates.state.data.items.length === 0 ? (
            <EmptyBlock
              title="No hay debates con estos filtros"
              text="Prueba otra categoría, otra búsqueda u ordena por actividad."
            />
          ) : (
            <>
              <ul className="debate-list">
                {debates.state.data.items.map((debate) => (
                  <li key={debate.slug} className="debate-row">
                    <div>
                      <h3>
                        {debate.pinned && <Badge tone="warning">Fijado</Badge>}{' '}
                        <Link to={`/comunidad/debates/${debate.slug}`}>{debate.title}</Link>
                      </h3>
                      <p>{debate.excerpt}</p>
                      <p className="muted debate-row__author">
                        <Avatar
                          name={debate.author}
                          appearance={debate.authorAppearance}
                          size="sm"
                        />
                        Por {debate.author} · {formatTimestamp(debate.createdAt)}
                      </p>
                    </div>
                    <div className="debate-row__meta">
                      <Badge tone="info">{debate.category}</Badge>
                      <span>{debate.replyCount} respuestas</span>
                      <span>{debate.reactionCount} apoyos</span>
                    </div>
                  </li>
                ))}
              </ul>
              <Pagination
                page={debates.state.data.page}
                hasMore={debates.state.data.hasMore}
                onChange={(next) => update({ page: String(next) })}
              />
            </>
          ))}
      </Section>
    </div>
  );
}

export function DebateDetailPage({ slug }: { readonly slug: string }): JSX.Element {
  const { session } = useSession();
  const load = useCallback((signal: AbortSignal) => publicApi.debate(slug, signal), [slug]);
  const debate = useApi(load, [slug]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const authenticated = session !== null && session !== undefined;

  async function reply(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const body = String(form.get('body') ?? '');
    setBusy(true);
    setError(null);
    const result = await publicApi.reply(slug, body);
    setBusy(false);
    if (result.ok) {
      formElement.reset();
      debate.reload();
    } else {
      setError(portalErrorMessage(result));
    }
  }

  async function react(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await publicApi.react(slug);
    setBusy(false);
    if (result.ok) debate.reload();
    else setError(portalErrorMessage(result));
  }

  return (
    <div className="portal-page">
      <Breadcrumbs
        items={[
          { label: 'Inicio', to: ROUTES.home },
          { label: 'Comunidad', to: ROUTES.community },
          { label: 'Debates', to: ROUTES.debates },
          { label: 'Debate' },
        ]}
      />

      {debate.state.status === 'loading' && <LoadingBlock label="Cargando debate…" />}
      {debate.state.status === 'error' && (
        <ErrorBlock
          failure={debate.state.failure}
          onRetry={debate.reload}
          title="No se pudo cargar el debate"
        />
      )}
      {debate.state.status === 'ready' && (
        <>
          <article className="debate-detail">
            <header className="debate-detail__head">
              <div className="chip-row">
                <Badge tone="info">{debate.state.data.category}</Badge>
                {debate.state.data.pinned && <Badge tone="warning">Fijado</Badge>}
                {debate.state.data.locked && <Badge tone="danger">Cerrado</Badge>}
              </div>
              <h1>{debate.state.data.title}</h1>
              <p className="muted debate-row__author">
                <Avatar
                  name={debate.state.data.author}
                  appearance={debate.state.data.authorAppearance}
                  size="sm"
                />
                Por {debate.state.data.author} · {formatTimestamp(debate.state.data.createdAt)}
              </p>
            </header>
            <p className="debate-detail__body">{debate.state.data.body}</p>
            <div className="debate-detail__actions">
              <Button
                variant={debate.state.data.viewer.reacted ? 'primary' : 'secondary'}
                size="sm"
                loading={busy}
                disabled={!authenticated}
                onClick={() => void react()}
                aria-pressed={debate.state.data.viewer.reacted}
              >
                {debate.state.data.viewer.reacted ? 'Apoyo dado' : 'Apoyar'} ·{' '}
                {debate.state.data.reactionCount}
              </Button>
              <ActionLink
                to={`${ROUTES.report}?ref=${encodeURIComponent(slug)}`}
                size="sm"
                variant="quiet"
              >
                Reportar este debate
              </ActionLink>
            </div>
            {!authenticated && (
              <StatusBanner tone="info">
                Inicia sesión para apoyar o responder. <Link to={ROUTES.login}>Entrar</Link>
              </StatusBanner>
            )}
            {error !== null && <StatusBanner tone="danger">{error}</StatusBanner>}
          </article>

          <Section eyebrow="Respuestas" title={`${debate.state.data.replies.length} respuestas`}>
            {debate.state.data.replies.length === 0 ? (
              <EmptyBlock
                title="Todavía no hay respuestas"
                text="Sé la primera persona en responder. Necesitas una sesión verificada."
              />
            ) : (
              <ol className="reply-list">
                {debate.state.data.replies.map((replyEntry) => (
                  <li key={replyEntry.id} className="reply-item">
                    <div className="reply-item__head">
                      <Avatar
                        name={replyEntry.author}
                        appearance={replyEntry.authorAppearance}
                        size="sm"
                      />
                      <strong>{replyEntry.author}</strong>
                      <span className="muted">{formatTimestamp(replyEntry.createdAt)}</span>
                    </div>
                    <p>{replyEntry.body}</p>
                  </li>
                ))}
              </ol>
            )}

            {authenticated && !debate.state.data.locked ? (
              <Card>
                <form className="form-grid" onSubmit={(event) => void reply(event)}>
                  <Field id="reply-body" label="Tu respuesta" hint="Entre 2 y 4000 caracteres.">
                    {(control) => (
                      <textarea
                        {...control}
                        name="body"
                        rows={4}
                        required
                        minLength={2}
                        maxLength={4000}
                      />
                    )}
                  </Field>
                  <Button type="submit" variant="primary" loading={busy}>
                    Responder
                  </Button>
                </form>
              </Card>
            ) : (
              <StatusBanner tone="warning">
                {debate.state.data.locked
                  ? 'Este debate está cerrado a nuevas respuestas.'
                  : 'Inicia sesión para responder.'}
              </StatusBanner>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
