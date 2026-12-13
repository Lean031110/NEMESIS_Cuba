import { useCallback, useState, type FormEvent, type JSX } from 'react';
import { publicApi, portalErrorMessage } from '../../api/publicApi';
import { useApi } from '../../api/useApi';
import { ActionLink } from '../../app/components/ActionLink';
import { Link, useQuery, useRouter } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { useSession } from '../../session/SessionProvider';
import { Badge, Button, Card, Field, StatusBanner } from '../../ui';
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
  { id: 'jugabilidad', label: 'Jugabilidad' },
  { id: 'mundo', label: 'Mundo' },
  { id: 'economia', label: 'Economía' },
  { id: 'social', label: 'Social' },
  { id: 'accesibilidad', label: 'Accesibilidad' },
  { id: 'rendimiento', label: 'Rendimiento' },
  { id: 'contenido', label: 'Contenido' },
] as const;

const STATUSES = [
  { id: '', label: 'Todos' },
  { id: 'review', label: 'En revisión' },
  { id: 'accepted', label: 'Aceptadas' },
  { id: 'implemented', label: 'Implementadas' },
  { id: 'rejected', label: 'Rechazadas' },
] as const;

const STATUS_LABEL: Record<string, string> = {
  review: 'En revisión',
  accepted: 'Aceptada',
  implemented: 'Implementada',
  rejected: 'Rechazada',
};

const STATUS_TONE: Record<string, 'info' | 'success' | 'warning' | 'danger'> = {
  review: 'info',
  accepted: 'success',
  implemented: 'success',
  rejected: 'danger',
};

export function SuggestionsPage(): JSX.Element {
  const query = useQuery();
  const { navigate } = useRouter();
  const { session } = useSession();
  const category = query.get('cat') ?? '';
  const status = query.get('status') ?? '';
  const sort = (query.get('sort') ?? 'votes') as 'votes' | 'recent';
  const page = Math.max(1, Number(query.get('page') ?? '1') || 1);
  const q = query.get('q') ?? '';
  const [term, setTerm] = useState(q);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const authenticated = session !== null && session !== undefined;

  const load = useCallback(
    (signal: AbortSignal) =>
      publicApi.suggestions(
        {
          category: category === '' ? null : category,
          status: status === '' ? null : status,
          sort,
          page,
          pageSize: 10,
          q: q === '' ? null : q,
        },
        signal,
      ),
    [category, status, sort, page, q],
  );
  const suggestions = useApi(load, [category, status, sort, page, q]);
  const ownLoad = useCallback(
    (signal: AbortSignal) =>
      authenticated
        ? publicApi.ownSuggestions(signal)
        : Promise.resolve({ ok: true as const, data: [] }),
    [authenticated],
  );
  const own = useApi(ownLoad, [authenticated]);

  function update(next: Record<string, string | null>): void {
    const params = new URLSearchParams();
    const merged = { cat: category, status, sort, q, page: String(page), ...next };
    for (const [key, value] of Object.entries(merged)) {
      if (value === null || value === '' || (key === 'page' && value === '1')) continue;
      if (key === 'sort' && value === 'votes') continue;
      params.set(key, value);
    }
    const text = params.toString();
    navigate(`${ROUTES.suggestions}${text === '' ? '' : `?${text}`}`);
  }

  async function create(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await publicApi.createSuggestion({
      category: String(form.get('category') ?? ''),
      title: String(form.get('title') ?? ''),
      body: String(form.get('body') ?? ''),
      consentPublic: form.get('consentPublic') === 'on',
    });
    setBusy(false);
    if (result.ok) {
      setNotice(
        result.data.own
          ? 'Sugerencia registrada. Puedes seguir su estado en «Mis sugerencias».'
          : 'Sugerencia registrada.',
      );
      formElement.reset();
      own.reload();
      suggestions.reload();
    } else {
      setError(portalErrorMessage(result));
    }
  }

  async function vote(suggestionId: string): Promise<void> {
    setError(null);
    const result = await publicApi.vote(suggestionId);
    if (result.ok) suggestions.reload();
    else setError(portalErrorMessage(result));
  }

  async function setConsent(suggestionId: string, consent: boolean): Promise<void> {
    setError(null);
    const result = await publicApi.setConsent(suggestionId, consent);
    if (result.ok) {
      own.reload();
      suggestions.reload();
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
          { label: 'Sugerencias' },
        ]}
      />
      <PageHero
        eyebrow="Sugerencias"
        title="Propón mejoras al juego"
        lead="Las sugerencias nacen privadas. Solo aparecen en el listado público si marcas el consentimiento explícito, que puedes retirar después."
      />

      <Section eyebrow="Nueva" title="Enviar una sugerencia">
        {authenticated ? (
          <Card>
            <form className="form-grid" onSubmit={(event) => void create(event)}>
              {error !== null && <StatusBanner tone="danger">{error}</StatusBanner>}
              {notice !== null && <StatusBanner tone="success">{notice}</StatusBanner>}
              <Field id="suggestion-category" label="Categoría">
                {(control) => (
                  <select {...control} name="category" defaultValue="jugabilidad">
                    {CATEGORIES.filter((entry) => entry.id !== '').map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field id="suggestion-title" label="Título" hint="Entre 6 y 140 caracteres.">
                {(control) => (
                  <input {...control} name="title" required minLength={6} maxLength={140} />
                )}
              </Field>
              <Field id="suggestion-body" label="Propuesta" hint="Entre 20 y 6000 caracteres.">
                {(control) => (
                  <textarea
                    {...control}
                    name="body"
                    rows={6}
                    required
                    minLength={20}
                    maxLength={6000}
                  />
                )}
              </Field>
              <label className="checkbox-field">
                <input type="checkbox" name="consentPublic" />
                <span>
                  Autorizo que esta sugerencia se muestre públicamente con mi nombre de personaje.
                </span>
              </label>
              <Button type="submit" variant="primary" loading={busy}>
                Enviar sugerencia
              </Button>
            </form>
          </Card>
        ) : (
          <EmptyBlock
            title="Inicia sesión para proponer"
            text="Puedes leer las sugerencias públicas sin cuenta. Para enviar una propuesta necesitas una sesión verificada."
            action={
              <ActionLink variant="primary" to={ROUTES.login}>
                Entrar
              </ActionLink>
            }
          />
        )}
      </Section>

      {authenticated && own.state.status === 'ready' && own.state.data.length > 0 && (
        <Section eyebrow="Privado" title="Mis sugerencias" tone="sunken">
          <ul className="suggestion-list">
            {own.state.data.map((suggestion) => (
              <li key={suggestion.suggestionId}>
                <Card>
                  <div className="feature-card__head">
                    <h3>{suggestion.title}</h3>
                    <Badge tone={STATUS_TONE[suggestion.status] ?? 'info'}>
                      {STATUS_LABEL[suggestion.status] ?? suggestion.status}
                    </Badge>
                  </div>
                  <p className="muted">{formatTimestamp(suggestion.createdAt)}</p>
                  <div className="inline-actions">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void setConsent(suggestion.suggestionId, true)}
                    >
                      Hacer pública
                    </Button>
                    <Button
                      size="sm"
                      variant="quiet"
                      onClick={() => void setConsent(suggestion.suggestionId, false)}
                    >
                      Retirar consentimiento
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section eyebrow="Público" title="Sugerencias de la comunidad">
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
              <span className="nc-sr-only">Buscar sugerencias</span>
              <input
                type="search"
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                placeholder="Buscar sugerencias…"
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
          <div className="chip-row" role="group" aria-label="Estado">
            {STATUSES.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={status === entry.id ? 'chip chip--active' : 'chip'}
                aria-pressed={status === entry.id}
                onClick={() => update({ status: entry.id === '' ? null : entry.id, page: '1' })}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </div>

        {suggestions.state.status === 'loading' && <LoadingBlock label="Cargando sugerencias…" />}
        {suggestions.state.status === 'error' && (
          <ErrorBlock failure={suggestions.state.failure} onRetry={suggestions.reload} />
        )}
        {suggestions.state.status === 'ready' &&
          (suggestions.state.data.items.length === 0 ? (
            <EmptyBlock
              title="No hay sugerencias públicas"
              text="Las sugerencias solo aparecen aquí cuando su autor da consentimiento explícito."
            />
          ) : (
            <>
              <ul className="suggestion-list">
                {suggestions.state.data.items.map((suggestion) => (
                  <li key={suggestion.suggestionId}>
                    <Card>
                      <div className="feature-card__head">
                        <div>
                          <h3>{suggestion.title}</h3>
                          <p className="muted">
                            {suggestion.category} · {suggestion.author ?? 'Anónimo'} ·{' '}
                            {formatTimestamp(suggestion.createdAt)}
                          </p>
                        </div>
                        <Badge tone={STATUS_TONE[suggestion.status] ?? 'info'}>
                          {STATUS_LABEL[suggestion.status] ?? suggestion.status}
                        </Badge>
                      </div>
                      <p>{suggestion.body}</p>
                      <div className="inline-actions">
                        <Button
                          size="sm"
                          variant={suggestion.viewerHasVoted ? 'primary' : 'secondary'}
                          aria-pressed={suggestion.viewerHasVoted}
                          disabled={!authenticated || suggestion.own}
                          onClick={() => void vote(suggestion.suggestionId)}
                        >
                          {suggestion.viewerHasVoted ? 'Voto dado' : 'Votar'} ·{' '}
                          {suggestion.voteCount}
                        </Button>
                        {suggestion.own && <span className="muted">Tu propuesta</span>}
                        {!authenticated && <Link to={ROUTES.login}>Entra para votar</Link>}
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>
              <Pagination
                page={suggestions.state.data.page}
                hasMore={suggestions.state.data.hasMore}
                onChange={(next) => update({ page: String(next) })}
              />
            </>
          ))}
      </Section>
    </div>
  );
}
