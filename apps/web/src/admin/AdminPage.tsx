import { useCallback, useEffect, useState, type FormEvent, type JSX } from 'react';
import { Link } from '../app/router';
import { ROUTES } from '../app/routes';
import {
  adminApi,
  AdminApiError,
  type AdminContent,
  type AdminDebate,
  type AdminReport,
  type AdminSessionView,
  type AdminSuggestion,
} from './adminApi';
import './admin.css';

type Tab = 'overview' | 'reports' | 'suggestions' | 'debates' | 'content' | 'audit';

const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Resumen' },
  { id: 'reports', label: 'Reportes' },
  { id: 'suggestions', label: 'Sugerencias' },
  { id: 'debates', label: 'Debates' },
  { id: 'content', label: 'Contenido' },
  { id: 'audit', label: 'Auditoría' },
];

const CONTENT_KINDS = ['news', 'announcement', 'event', 'release'] as const;
const CONTENT_STATUSES = ['draft', 'scheduled', 'published', 'archived'] as const;
const CONTENT_CATEGORIES: Readonly<Record<string, readonly string[]>> = {
  news: ['anuncio', 'desarrollo', 'comunidad', 'mundo', 'evento', 'mantenimiento'],
  announcement: ['general', 'servicio', 'mantenimiento', 'seguridad', 'cuenta', 'comunidad'],
  event: ['comunidad', 'mundo', 'economia', 'cultura', 'tutorial'],
  release: ['version', 'parche', 'mantenimiento'],
};

interface ContentDraft {
  id: string | null;
  kind: (typeof CONTENT_KINDS)[number];
  slug: string;
  title: string;
  summary: string;
  bodyMarkdown: string;
  category: string;
  tags: string;
  author: string;
  status: (typeof CONTENT_STATUSES)[number];
  publishedAt: string;
  version: number;
  eventStarts: string;
  eventEnds: string;
  territory: string;
  releaseVersion: string;
  coverImageUrl: string;
  metadata: Readonly<Record<string, unknown>>;
}

const EMPTY_DRAFT: ContentDraft = {
  id: null,
  kind: 'news',
  slug: '',
  title: '',
  summary: '',
  bodyMarkdown: '',
  category: 'anuncio',
  tags: '',
  author: 'Equipo NÉMESIS CUBA',
  status: 'draft',
  publishedAt: '',
  version: 1,
  eventStarts: '',
  eventEnds: '',
  territory: '',
  releaseVersion: '',
  coverImageUrl: '',
  metadata: {},
};

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function message(error: unknown): string {
  if (error instanceof AdminApiError) {
    if (error.status === 401) return 'La sesión administrativa caducó. Vuelve a entrar.';
    if (error.status === 403) return 'No tienes permiso para esta acción.';
    if (error.status === 409) return 'Otra persona editó este contenido. Recarga antes de guardar.';
    return `Error ${error.status}: ${error.code}`;
  }
  return 'No se pudo completar la operación.';
}

function Login({
  onSession,
}: {
  readonly onSession: (session: AdminSessionView) => void;
}): JSX.Element {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await adminApi.login({
        username: username.trim(),
        password,
        ...(useRecovery ? { recoveryCode: recoveryCode.trim() } : { totp: totp.trim() }),
      });
      onSession(session);
    } catch (caught) {
      setError(message(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-login">
      <form className="admin-login__card" onSubmit={(event) => void submit(event)}>
        <p className="admin-eyebrow">Administración</p>
        <h1>NÉMESIS CUBA</h1>
        <p className="admin-muted">
          Acceso restringido. Contraseña y segundo factor obligatorios. Cada acción queda auditada.
        </p>
        {error !== null && (
          <p className="admin-alert" role="alert">
            {error}
          </p>
        )}
        <label className="admin-field">
          <span>Usuario</span>
          <input
            name="username"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
            minLength={3}
          />
        </label>
        <label className="admin-field">
          <span>Contraseña</span>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={12}
          />
        </label>
        {useRecovery ? (
          <label className="admin-field">
            <span>Código de recuperación</span>
            <input
              name="recoveryCode"
              value={recoveryCode}
              onChange={(event) => setRecoveryCode(event.target.value)}
              required
              autoComplete="one-time-code"
            />
          </label>
        ) : (
          <label className="admin-field">
            <span>Código TOTP (6 dígitos)</span>
            <input
              name="totp"
              value={totp}
              onChange={(event) => setTotp(event.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              pattern="[0-9]{6}"
              required
              autoComplete="one-time-code"
            />
          </label>
        )}
        <button
          type="button"
          className="admin-link"
          onClick={() => setUseRecovery((value) => !value)}
        >
          {useRecovery ? 'Usar código TOTP' : 'Usar un código de recuperación'}
        </button>
        <button type="submit" className="admin-button" disabled={busy}>
          {busy ? 'Comprobando…' : 'Entrar'}
        </button>
        <Link to={ROUTES.home} className="admin-link">
          Volver al portal
        </Link>
      </form>
    </main>
  );
}

function Overview(): JSX.Element {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void adminApi
      .overview()
      .then((value) => {
        if (active) setData(value);
      })
      .catch((caught) => {
        if (active) setError(message(caught));
      });
    return () => {
      active = false;
    };
  }, []);
  if (error !== null) return <p className="admin-alert">{error}</p>;
  if (data === null) return <p className="admin-muted">Cargando resumen…</p>;
  const cards = [
    ['Cuentas', data['accounts']],
    ['Personajes', data['characters']],
    ['Reportes abiertos', data['reportsOpen']],
    ['Sugerencias en revisión', data['suggestionsInReview']],
    ['Debates ocultos', data['hiddenThreads']],
    ['Jugadores en línea', data['playersOnline']],
  ] as const;
  return (
    <div className="admin-grid">
      {cards.map(([label, value]) => (
        <article key={label} className="admin-stat">
          <span>{label}</span>
          <strong>{String(value ?? '—')}</strong>
        </article>
      ))}
      <article className="admin-card admin-span">
        <h2>Últimas acciones</h2>
        <ul className="admin-list">
          {(data['recentAudit'] as readonly Record<string, unknown>[]).map((entry) => (
            <li key={String(entry['id'])}>
              <strong>{String(entry['action'])}</strong> · {String(entry['targetType'])} /{' '}
              {String(entry['targetId'])} · {String(entry['createdAt'])}
            </li>
          ))}
        </ul>
      </article>
    </div>
  );
}

function Reports(): JSX.Element {
  const [items, setItems] = useState<readonly AdminReport[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [resolution, setResolution] = useState<Record<string, string>>({});

  const load = useCallback((): void => {
    void adminApi
      .reports(filter)
      .then((value) => setItems(value.items))
      .catch((caught) => setError(message(caught)));
  }, [filter]);

  useEffect(load, [load]);

  async function update(report: AdminReport, status: string): Promise<void> {
    setError(null);
    try {
      await adminApi.updateReport(report.trackingCode, {
        status,
        resolution: resolution[report.trackingCode] ?? report.resolution,
      });
      setNotice(`Reporte ${report.trackingCode} actualizado.`);
      load();
    } catch (caught) {
      setError(message(caught));
    }
  }

  return (
    <section className="admin-card">
      <div className="admin-toolbar">
        <h2>Reportes privados</h2>
        <label className="admin-field admin-field--inline">
          <span>Estado</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="">Todos</option>
            <option value="open">Abiertos</option>
            <option value="triaged">En triaje</option>
            <option value="resolved">Resueltos</option>
            <option value="closed">Cerrados</option>
          </select>
        </label>
      </div>
      {error !== null && <p className="admin-alert">{error}</p>}
      {notice !== null && <p className="admin-ok">{notice}</p>}
      {items.length === 0 && <p className="admin-muted">No hay reportes con este filtro.</p>}
      <div className="admin-stack">
        {items.map((report) => (
          <article key={report.trackingCode} className="admin-item">
            <header>
              <strong>{report.trackingCode}</strong> · {report.title}
              <span className="admin-badge">{report.status}</span>
            </header>
            <p className="admin-muted">
              {report.category} · {report.reporter} · {report.createdAt} · {report.notes} notas
            </p>
            <p>{report.description}</p>
            <label className="admin-field">
              <span>Resolución interna</span>
              <textarea
                rows={2}
                value={resolution[report.trackingCode] ?? report.resolution ?? ''}
                onChange={(event) =>
                  setResolution((current) => ({
                    ...current,
                    [report.trackingCode]: event.target.value,
                  }))
                }
              />
            </label>
            <div className="admin-actions">
              <button
                type="button"
                className="admin-button"
                onClick={() => void update(report, 'triaged')}
              >
                En triaje
              </button>
              <button
                type="button"
                className="admin-button"
                onClick={() => void update(report, 'resolved')}
              >
                Resuelto
              </button>
              <button
                type="button"
                className="admin-button"
                onClick={() => void update(report, 'closed')}
              >
                Cerrar
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function Suggestions(): JSX.Element {
  const [items, setItems] = useState<readonly AdminSuggestion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback((): void => {
    void adminApi
      .suggestions()
      .then((value) => setItems(value.items))
      .catch((caught) => setError(message(caught)));
  }, []);
  useEffect(load, [load]);
  async function update(item: AdminSuggestion, status: string): Promise<void> {
    try {
      await adminApi.updateSuggestion(item.id, status);
      load();
    } catch (caught) {
      setError(message(caught));
    }
  }
  return (
    <section className="admin-card">
      <h2>Sugerencias</h2>
      {error !== null && <p className="admin-alert">{error}</p>}
      <div className="admin-stack">
        {items.map((item) => (
          <article key={item.id} className="admin-item">
            <header>
              <strong>{item.title}</strong> <span className="admin-badge">{item.status}</span>
            </header>
            <p className="admin-muted">
              {item.category} · {item.author} · {item.voteCount} apoyos ·{' '}
              {item.consentPublic ? 'pública' : 'privada'}
            </p>
            <p>{item.body}</p>
            <label className="admin-field admin-field--inline">
              <span>Estado</span>
              <select
                value={item.status}
                onChange={(event) => void update(item, event.target.value)}
              >
                <option value="review">En revisión</option>
                <option value="accepted">Aceptada</option>
                <option value="rejected">Rechazada</option>
                <option value="implemented">Implementada</option>
              </select>
            </label>
          </article>
        ))}
      </div>
    </section>
  );
}

function Debates(): JSX.Element {
  const [items, setItems] = useState<readonly AdminDebate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback((): void => {
    void adminApi
      .debates()
      .then((value) => setItems(value.items))
      .catch((caught) => setError(message(caught)));
  }, []);
  useEffect(load, [load]);
  async function act(slug: string, action: string): Promise<void> {
    try {
      await adminApi.moderateDebate(slug, action, null);
      load();
    } catch (caught) {
      setError(message(caught));
    }
  }
  return (
    <section className="admin-card">
      <h2>Moderación de debates</h2>
      {error !== null && <p className="admin-alert">{error}</p>}
      <div className="admin-stack">
        {items.map((item) => (
          <article key={item.slug} className="admin-item">
            <header>
              <strong>{item.title}</strong> <span className="admin-badge">{item.status}</span>
            </header>
            <p className="admin-muted">
              {item.author} · {item.category} · {item.replyCount} respuestas · {item.lastActivityAt}
            </p>
            <div className="admin-actions">
              <button type="button" onClick={() => void act(item.slug, 'hide')}>
                Ocultar
              </button>
              <button type="button" onClick={() => void act(item.slug, 'publish')}>
                Publicar
              </button>
              <button type="button" onClick={() => void act(item.slug, 'lock')}>
                Cerrar
              </button>
              <button type="button" onClick={() => void act(item.slug, 'unlock')}>
                Reabrir
              </button>
              <button
                type="button"
                onClick={() => void act(item.slug, item.pinned ? 'unpin' : 'pin')}
              >
                {item.pinned ? 'Quitar fijado' : 'Fijar'}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function ContentEditor({
  draft,
  onSaved,
}: {
  readonly draft: ContentDraft;
  readonly onSaved: () => void;
}): JSX.Element {
  const [form, setForm] = useState<ContentDraft>(draft);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function set<K extends keyof ContentDraft>(key: K, value: ContentDraft[K]): void {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function metadata(): Record<string, unknown> {
    const base = form.metadata;
    if (form.kind === 'news') {
      return {
        ...base,
        featured: typeof base['featured'] === 'boolean' ? base['featured'] : false,
        readingMinutes: typeof base['readingMinutes'] === 'number' ? base['readingMinutes'] : 3,
      };
    }
    if (form.kind === 'announcement') {
      return {
        ...base,
        priority: typeof base['priority'] === 'string' ? base['priority'] : 'normal',
        audience: typeof base['audience'] === 'string' ? base['audience'] : 'all',
        expiresAt:
          typeof base['expiresAt'] === 'string' || base['expiresAt'] === null
            ? base['expiresAt']
            : null,
      };
    }
    if (form.kind === 'event') {
      return {
        ...base,
        startsAt: new Date(form.eventStarts).toISOString(),
        endsAt: new Date(form.eventEnds).toISOString(),
        territory: form.territory === '' ? null : form.territory,
        requirements: Array.isArray(base['requirements']) ? base['requirements'] : [],
        participation: typeof base['participation'] === 'string' ? base['participation'] : null,
      };
    }
    return {
      ...base,
      version:
        form.releaseVersion || (typeof base['version'] === 'string' ? base['version'] : form.slug),
      features: Array.isArray(base['features']) ? base['features'] : [],
      fixes: Array.isArray(base['fixes']) ? base['fixes'] : [],
      known: Array.isArray(base['known']) ? base['known'] : [],
    };
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const payload = {
      slug: form.slug,
      title: form.title,
      summary: form.summary,
      bodyMarkdown: form.bodyMarkdown,
      category: form.category,
      tags: form.tags
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
      coverImageUrl: form.coverImageUrl.trim() === '' ? null : form.coverImageUrl.trim(),
      author: form.author,
      status: form.status,
      publishedAt: form.publishedAt === '' ? null : new Date(form.publishedAt).toISOString(),
      metadata: metadata(),
    };
    try {
      if (form.id === null) {
        await adminApi.createContent(form.kind, payload);
      } else {
        await adminApi.updateContent(form.id, { ...payload, version: form.version });
      }
      onSaved();
    } catch (caught) {
      setError(message(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="admin-card" onSubmit={(event) => void save(event)}>
      <h2>{form.id === null ? 'Nuevo contenido' : `Editar contenido v${form.version}`}</h2>
      {error !== null && <p className="admin-alert">{error}</p>}
      <div className="admin-form-grid">
        <label className="admin-field">
          <span>Tipo</span>
          <select
            value={form.kind}
            disabled={form.id !== null}
            onChange={(event) => {
              const kind = event.target.value as ContentDraft['kind'];
              setForm((current) => ({
                ...current,
                kind,
                category: CONTENT_CATEGORIES[kind]?.[0] ?? '',
              }));
            }}
          >
            {CONTENT_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {kind}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-field">
          <span>Slug</span>
          <input value={form.slug} onChange={(event) => set('slug', event.target.value)} required />
        </label>
        <label className="admin-field admin-span">
          <span>Título</span>
          <input
            value={form.title}
            onChange={(event) => set('title', event.target.value)}
            required
          />
        </label>
        <label className="admin-field admin-span">
          <span>Resumen</span>
          <input
            value={form.summary}
            onChange={(event) => set('summary', event.target.value)}
            required
          />
        </label>
        <label className="admin-field admin-span">
          <span>Cuerpo Markdown</span>
          <textarea
            rows={10}
            value={form.bodyMarkdown}
            onChange={(event) => set('bodyMarkdown', event.target.value)}
            required
          />
        </label>
        <label className="admin-field">
          <span>Categoría</span>
          <select value={form.category} onChange={(event) => set('category', event.target.value)}>
            {(CONTENT_CATEGORIES[form.kind] ?? []).map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-field">
          <span>Estado</span>
          <select
            value={form.status}
            onChange={(event) => set('status', event.target.value as ContentDraft['status'])}
          >
            {CONTENT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>
        <label className="admin-field">
          <span>Autor</span>
          <input
            value={form.author}
            onChange={(event) => set('author', event.target.value)}
            required
          />
        </label>
        <label className="admin-field">
          <span>Publicado en</span>
          <input
            type="datetime-local"
            value={form.publishedAt}
            onChange={(event) => set('publishedAt', event.target.value)}
          />
        </label>
        <label className="admin-field admin-span">
          <span>Etiquetas (separadas por coma)</span>
          <input value={form.tags} onChange={(event) => set('tags', event.target.value)} />
        </label>
        <label className="admin-field admin-span">
          <span>Imagen de portada (URL HTTPS)</span>
          <input
            type="url"
            value={form.coverImageUrl}
            onChange={(event) => set('coverImageUrl', event.target.value)}
            placeholder="https://…"
          />
        </label>
        {form.kind === 'event' && (
          <>
            <label className="admin-field">
              <span>Inicio</span>
              <input
                type="datetime-local"
                value={form.eventStarts}
                onChange={(event) => set('eventStarts', event.target.value)}
                required
              />
            </label>
            <label className="admin-field">
              <span>Fin</span>
              <input
                type="datetime-local"
                value={form.eventEnds}
                onChange={(event) => set('eventEnds', event.target.value)}
                required
              />
            </label>
            <label className="admin-field">
              <span>Territorio</span>
              <input
                value={form.territory}
                onChange={(event) => set('territory', event.target.value)}
              />
            </label>
          </>
        )}
        {form.kind === 'release' && (
          <label className="admin-field">
            <span>Versión</span>
            <input
              value={form.releaseVersion}
              onChange={(event) => set('releaseVersion', event.target.value)}
              required
            />
          </label>
        )}
      </div>
      <button type="submit" className="admin-button" disabled={busy}>
        {busy ? 'Guardando…' : 'Guardar'}
      </button>
    </form>
  );
}

function Content(): JSX.Element {
  const [items, setItems] = useState<readonly AdminContent[]>([]);
  const [draft, setDraft] = useState<ContentDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback((): void => {
    void adminApi
      .content()
      .then((value) => setItems(value.items))
      .catch((caught) => setError(message(caught)));
  }, []);
  useEffect(load, [load]);

  function edit(item: AdminContent): void {
    const metadata = item.metadata;
    setDraft({
      ...EMPTY_DRAFT,
      id: item.id,
      kind: item.kind,
      slug: item.slug,
      title: item.title,
      summary: item.summary,
      bodyMarkdown: item.bodyMarkdown,
      category: item.category,
      tags: item.tags.join(', '),
      author: item.author,
      status: item.status,
      publishedAt: item.publishedAt === null ? '' : toLocalInput(item.publishedAt),
      version: item.version,
      eventStarts:
        typeof metadata['startsAt'] === 'string' ? toLocalInput(metadata['startsAt']) : '',
      eventEnds: typeof metadata['endsAt'] === 'string' ? toLocalInput(metadata['endsAt']) : '',
      territory: typeof metadata['territory'] === 'string' ? metadata['territory'] : '',
      releaseVersion: typeof metadata['version'] === 'string' ? metadata['version'] : '',
      coverImageUrl: item.coverImageUrl ?? '',
      metadata,
    });
  }

  async function publish(item: AdminContent, status: string): Promise<void> {
    try {
      await adminApi.setContentStatus(item.id, status, item.version);
      load();
    } catch (caught) {
      setError(message(caught));
    }
  }

  return (
    <div className="admin-stack">
      <div className="admin-toolbar">
        <h2>Contenido editorial</h2>
        <button type="button" className="admin-button" onClick={() => setDraft({ ...EMPTY_DRAFT })}>
          Nuevo
        </button>
      </div>
      {error !== null && <p className="admin-alert">{error}</p>}
      {draft !== null && (
        <ContentEditor
          key={draft.id ?? 'new'}
          draft={draft}
          onSaved={() => {
            setDraft(null);
            load();
          }}
        />
      )}
      <section className="admin-card">
        {items.map((item) => (
          <article key={item.id} className="admin-item">
            <header>
              <strong>{item.title}</strong> <span className="admin-badge">{item.status}</span>
            </header>
            <p className="admin-muted">
              {item.kind} / {item.slug} · v{item.version} · {item.updatedAt}
            </p>
            <div className="admin-actions">
              <button type="button" onClick={() => edit(item)}>
                Editar
              </button>
              {item.status !== 'published' && (
                <button type="button" onClick={() => void publish(item, 'published')}>
                  Publicar
                </button>
              )}
              {item.status === 'published' && (
                <button type="button" onClick={() => void publish(item, 'archived')}>
                  Archivar
                </button>
              )}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}

function Audit(): JSX.Element {
  const [items, setItems] = useState<readonly Record<string, unknown>[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void adminApi
      .audit()
      .then((value) => {
        if (active) setItems(value.items);
      })
      .catch((caught) => {
        if (active) setError(message(caught));
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="admin-card">
      <h2>Auditoría</h2>
      {error !== null && <p className="admin-alert">{error}</p>}
      <ul className="admin-list">
        {items.map((entry) => (
          <li key={String(entry['id'])}>
            <strong>{String(entry['action'])}</strong> · {String(entry['actorRole'])} /{' '}
            {String(entry['actorId'])} · {String(entry['targetType'])} / {String(entry['targetId'])}{' '}
            · {String(entry['createdAt'])}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AdminPage(): JSX.Element {
  const [session, setSession] = useState<AdminSessionView | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('overview');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void adminApi
      .session()
      .then((value) => {
        if (active) setSession(value);
      })
      .catch(() => {
        if (active) setSession(null);
      });
    return () => {
      active = false;
    };
  }, []);

  if (session === undefined) {
    return <main className="admin-shell admin-muted">Comprobando sesión administrativa…</main>;
  }
  if (session === null) {
    return <Login onSession={setSession} />;
  }

  async function signOutAdmin(): Promise<void> {
    setError(null);
    try {
      await adminApi.logout();
      setSession(null);
    } catch (caught) {
      if (caught instanceof AdminApiError && caught.status === 401) {
        setSession(null);
        return;
      }
      setError(message(caught));
    }
  }

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div>
          <p className="admin-eyebrow">Administración · {session.admin.role}</p>
          <h1>NÉMESIS CUBA</h1>
        </div>
        <div className="admin-actions">
          <Link to={ROUTES.home} className="admin-link">
            Ver portal
          </Link>
          <button type="button" className="admin-button" onClick={() => void signOutAdmin()}>
            Cerrar sesión
          </button>
        </div>
      </header>
      {error !== null && <p className="admin-alert">{error}</p>}
      <nav className="admin-tabs" aria-label="Secciones de administración">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-current={entry.id === tab ? 'page' : undefined}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </nav>
      {tab === 'overview' && <Overview />}
      {tab === 'reports' && <Reports />}
      {tab === 'suggestions' && <Suggestions />}
      {tab === 'debates' && <Debates />}
      {tab === 'content' && <Content />}
      {tab === 'audit' && <Audit />}
    </main>
  );
}
