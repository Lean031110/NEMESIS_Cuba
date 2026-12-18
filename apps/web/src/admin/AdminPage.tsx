import { useCallback, useEffect, useState, type FormEvent, type JSX } from 'react';
import { Button, Card, Field } from '../../../../packages/design-system';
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
import { ChatModeration } from './ChatModeration';
import { WorldStatus } from './WorldStatus';
import { Players } from './Players';
import { SecurityPanel } from './SecurityPanel';
import {
  Empty,
  ErrorNotice,
  Loading,
  Notice,
  Pager,
  adminErrorMessage,
  formatDate,
} from './adminUi';
import './admin.css';

type Tab =
  | 'overview'
  | 'chat'
  | 'status'
  | 'players'
  | 'security'
  | 'reports'
  | 'suggestions'
  | 'debates'
  | 'content'
  | 'audit';

const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Resumen' },
  { id: 'chat', label: 'Moderación de chat' },
  { id: 'status', label: 'Estado del mundo' },
  { id: 'players', label: 'Jugadores' },
  { id: 'security', label: 'Seguridad' },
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
      setError(adminErrorMessage(caught));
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
  const [loading, setLoading] = useState(true);
  const load = useCallback((): void => {
    setLoading(true);
    setError(null);
    void adminApi
      .overview()
      .then((value) => setData(value))
      .catch((caught) => setError(adminErrorMessage(caught)))
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);
  if (error !== null && data === null) return <ErrorNotice error={error} onRetry={load} />;
  if (data === null) return <Loading label="Cargando resumen…" />;
  const cards = [
    ['Cuentas', data['accounts']],
    ['Personajes', data['characters']],
    ['Reportes abiertos', data['reportsOpen']],
    ['Sugerencias en revisión', data['suggestionsInReview']],
    ['Debates ocultos', data['hiddenThreads']],
    ['Jugadores en línea', data['playersOnline']],
  ] as const;
  const recentAudit = Array.isArray(data['recentAudit'])
    ? (data['recentAudit'] as readonly Record<string, unknown>[])
    : [];
  return (
    <div className="admin-stack">
      <div className="admin-toolbar">
        <p className="admin-muted">
          Datos del servidor
          {typeof data['updatedAt'] === 'string' ? ` · ${formatDate(data['updatedAt'])}` : ''}
        </p>
        <Button variant="quiet" size="sm" loading={loading} onClick={load}>
          Refrescar
        </Button>
      </div>
      {error !== null && <ErrorNotice error={error} onRetry={load} />}
      <div className="admin-grid">
        {cards.map(([label, value]) => (
          <article key={label} className="admin-stat">
            <span>{label}</span>
            <strong>{String(value ?? '—')}</strong>
          </article>
        ))}
        <article className="admin-card admin-span">
          <h2>Últimas acciones</h2>
          {recentAudit.length === 0 ? (
            <Empty title="Sin acciones registradas" />
          ) : (
            <ul className="admin-list">
              {recentAudit.map((entry) => (
                <li key={String(entry['id'])}>
                  <strong>{String(entry['action'])}</strong> · {String(entry['targetType'])}
                  <span className="admin-muted">
                    {' '}
                    ·{' '}
                    {typeof entry['createdAt'] === 'string'
                      ? formatDate(entry['createdAt'])
                      : String(entry['createdAt'])}
                  </span>
                  {typeof entry['reason'] === 'string' && entry['reason'] !== '' && (
                    <p className="admin-muted">{entry['reason']}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>
    </div>
  );
}

function Reports(): JSX.Element {
  const [items, setItems] = useState<readonly AdminReport[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [queryDraft, setQueryDraft] = useState('');
  const [query, setQuery] = useState('');
  const [statusDraft, setStatusDraft] = useState<Record<string, string>>({});
  const [resolution, setResolution] = useState<Record<string, string>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});

  const load = useCallback((): void => {
    setLoading(true);
    setError(null);
    void adminApi
      .reports(filter, page, query)
      .then((value) => {
        setItems(value.items);
        setHasMore(value.hasMore);
      })
      .catch((caught) => setError(adminErrorMessage(caught)))
      .finally(() => setLoading(false));
  }, [filter, page, query]);

  useEffect(load, [load]);

  async function update(report: AdminReport): Promise<void> {
    const nextStatus = statusDraft[report.trackingCode] ?? report.status;
    const nextResolution = (resolution[report.trackingCode] ?? report.resolution ?? '').trim();
    if (nextStatus === report.status && nextResolution === (report.resolution ?? '')) {
      setNotice('No hay cambios que guardar en este reporte.');
      return;
    }
    if (nextResolution !== '' && nextResolution.length < 3) {
      setError('La resolución interna debe tener al menos 3 caracteres.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await adminApi.updateReport(report.trackingCode, {
        status: nextStatus,
        resolution: nextResolution === '' ? null : nextResolution,
      });
      setNotice(`Reporte ${report.trackingCode} actualizado a ${nextStatus}.`);
      load();
    } catch (caught) {
      setError(adminErrorMessage(caught));
    }
  }

  async function addNote(report: AdminReport): Promise<void> {
    const text = (noteDraft[report.trackingCode] ?? '').trim();
    if (text.length < 3) {
      setError('La nota interna debe tener al menos 3 caracteres.');
      return;
    }
    setError(null);
    try {
      await adminApi.addReportNote(report.trackingCode, text);
      setNotice(`Nota añadida al reporte ${report.trackingCode}.`);
      setNoteDraft((current) => ({ ...current, [report.trackingCode]: '' }));
      load();
    } catch (caught) {
      setError(adminErrorMessage(caught));
    }
  }

  return (
    <section className="admin-card">
      <div className="admin-toolbar">
        <h2>Reportes privados</h2>
        <div className="admin-actions">
          <Field id="report-filter" label="Estado">
            {(control) => (
              <select
                {...control}
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">Todos</option>
                <option value="open">Abiertos</option>
                <option value="triaged">En triaje</option>
                <option value="resolved">Resueltos</option>
                <option value="closed">Cerrados</option>
              </select>
            )}
          </Field>
          <Field id="report-query" label="Buscar">
            {(control) => (
              <input
                {...control}
                value={queryDraft}
                placeholder="Código, título o descripción"
                onChange={(event) => setQueryDraft(event.target.value)}
              />
            )}
          </Field>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setQuery(queryDraft.trim());
              setPage(1);
            }}
          >
            Buscar
          </Button>
          <Button variant="quiet" size="sm" loading={loading} onClick={load}>
            Refrescar
          </Button>
        </div>
      </div>
      {error !== null && <Notice tone="danger">{error}</Notice>}
      {notice !== null && <Notice tone="success">{notice}</Notice>}
      {loading && items.length === 0 && <Loading label="Cargando reportes…" />}
      {!loading && items.length === 0 && <Empty title="No hay reportes con este filtro." />}
      <div className="admin-stack">
        {items.map((report) => (
          <article key={report.trackingCode} className="admin-item">
            <header>
              <strong>{report.trackingCode}</strong> · {report.title}
              <span className="admin-badge">{report.status}</span>
            </header>
            <p className="admin-muted">
              {report.category} · {report.reporter} · {formatDate(report.createdAt)} ·{' '}
              {report.notes} notas
            </p>
            <p>{report.description}</p>
            <Field id={`report-status-${report.trackingCode}`} label="Estado del reporte">
              {(control) => (
                <select
                  {...control}
                  value={statusDraft[report.trackingCode] ?? report.status}
                  onChange={(event) =>
                    setStatusDraft((current) => ({
                      ...current,
                      [report.trackingCode]: event.target.value,
                    }))
                  }
                >
                  <option value="open">Abierto</option>
                  <option value="triaged">En triaje</option>
                  <option value="resolved">Resuelto</option>
                  <option value="closed">Cerrado</option>
                </select>
              )}
            </Field>
            <Field
              id={`report-resolution-${report.trackingCode}`}
              label="Resolución interna"
              hint="Se guarda solo al pulsar Guardar cambios."
            >
              {(control) => (
                <textarea
                  {...control}
                  rows={2}
                  maxLength={4000}
                  value={resolution[report.trackingCode] ?? report.resolution ?? ''}
                  onChange={(event) =>
                    setResolution((current) => ({
                      ...current,
                      [report.trackingCode]: event.target.value,
                    }))
                  }
                />
              )}
            </Field>
            <div className="admin-actions">
              <Button variant="primary" size="sm" onClick={() => void update(report)}>
                Guardar cambios
              </Button>
            </div>
            <Field id={`report-note-${report.trackingCode}`} label="Añadir nota interna">
              {(control) => (
                <textarea
                  {...control}
                  rows={2}
                  maxLength={4000}
                  value={noteDraft[report.trackingCode] ?? ''}
                  onChange={(event) =>
                    setNoteDraft((current) => ({
                      ...current,
                      [report.trackingCode]: event.target.value,
                    }))
                  }
                />
              )}
            </Field>
            <div className="admin-actions">
              <Button variant="secondary" size="sm" onClick={() => void addNote(report)}>
                Añadir nota
              </Button>
            </div>
          </article>
        ))}
      </div>
      {items.length > 0 && (
        <Pager
          page={page}
          hasMore={hasMore}
          busy={loading}
          onPage={setPage}
          label="reportes privados"
        />
      )}
    </section>
  );
}

function Suggestions(): JSX.Element {
  const [items, setItems] = useState<readonly AdminSuggestion[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const load = useCallback((): void => {
    setLoading(true);
    setError(null);
    void adminApi
      .suggestions(page)
      .then((value) => {
        setItems(value.items);
        setHasMore(value.hasMore);
      })
      .catch((caught) => setError(adminErrorMessage(caught)))
      .finally(() => setLoading(false));
  }, [page]);
  useEffect(load, [load]);
  async function update(item: AdminSuggestion): Promise<void> {
    const status = draft[item.id] ?? item.status;
    if (status === item.status) {
      setNotice('No hay cambios que aplicar en esta sugerencia.');
      return;
    }
    setError(null);
    try {
      await adminApi.updateSuggestion(item.id, status);
      setNotice(`Sugerencia «${item.title}» actualizada a ${status}.`);
      load();
    } catch (caught) {
      setError(adminErrorMessage(caught));
    }
  }
  return (
    <section className="admin-card">
      <div className="admin-toolbar">
        <h2>Sugerencias</h2>
        <Button variant="quiet" size="sm" loading={loading} onClick={load}>
          Refrescar
        </Button>
      </div>
      {error !== null && <Notice tone="danger">{error}</Notice>}
      {notice !== null && <Notice tone="success">{notice}</Notice>}
      {loading && items.length === 0 && <Loading label="Cargando sugerencias…" />}
      {!loading && items.length === 0 && <Empty title="No hay sugerencias registradas" />}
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
            <Field id={`suggestion-status-${item.id}`} label="Estado">
              {(control) => (
                <select
                  {...control}
                  value={draft[item.id] ?? item.status}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, [item.id]: event.target.value }))
                  }
                >
                  <option value="review">En revisión</option>
                  <option value="accepted">Aceptada</option>
                  <option value="rejected">Rechazada</option>
                  <option value="implemented">Implementada</option>
                </select>
              )}
            </Field>
            <div className="admin-actions">
              <Button variant="primary" size="sm" onClick={() => void update(item)}>
                Aplicar estado
              </Button>
            </div>
          </article>
        ))}
      </div>
      {items.length > 0 && (
        <Pager page={page} hasMore={hasMore} busy={loading} onPage={setPage} label="sugerencias" />
      )}
    </section>
  );
}

function Debates(): JSX.Element {
  const [items, setItems] = useState<readonly AdminDebate[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<{ slug: string; action: string } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback((): void => {
    setLoading(true);
    setError(null);
    void adminApi
      .debates(page)
      .then((value) => {
        setItems(value.items);
        setHasMore(value.hasMore);
      })
      .catch((caught) => setError(adminErrorMessage(caught)))
      .finally(() => setLoading(false));
  }, [page]);
  useEffect(load, [load]);
  async function act(): Promise<void> {
    if (pending === null) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.moderateDebate(
        pending.slug,
        pending.action,
        reason.trim() === '' ? null : reason.trim(),
      );
      setNotice(`Debate ${pending.slug}: acción ${pending.action} confirmada por el servidor.`);
      setPending(null);
      setReason('');
      load();
    } catch (caught) {
      setError(adminErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-card">
      <div className="admin-toolbar">
        <h2>Moderación de debates</h2>
        <Button variant="quiet" size="sm" loading={loading} onClick={load}>
          Refrescar
        </Button>
      </div>
      {error !== null && <Notice tone="danger">{error}</Notice>}
      {notice !== null && <Notice tone="success">{notice}</Notice>}
      {loading && items.length === 0 && <Loading label="Cargando debates…" />}
      {!loading && items.length === 0 && <Empty title="No hay debates registrados" />}
      <div className="admin-stack">
        {items.map((item) => (
          <article key={item.slug} className="admin-item">
            <header>
              <strong>{item.title}</strong> <span className="admin-badge">{item.status}</span>
            </header>
            <p className="admin-muted">
              {item.author} · {item.category} · {item.replyCount} respuestas ·{' '}
              {formatDate(item.lastActivityAt)}
            </p>
            <div className="admin-actions">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPending({ slug: item.slug, action: 'hide' });
                  setReason('');
                }}
              >
                Ocultar
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPending({ slug: item.slug, action: 'publish' });
                  setReason('');
                }}
              >
                Publicar
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPending({ slug: item.slug, action: 'lock' });
                  setReason('');
                }}
              >
                Cerrar
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPending({ slug: item.slug, action: 'unlock' });
                  setReason('');
                }}
              >
                Reabrir
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPending({ slug: item.slug, action: item.pinned ? 'unpin' : 'pin' });
                  setReason('');
                }}
              >
                {item.pinned ? 'Quitar fijado' : 'Fijar'}
              </Button>
            </div>
            {pending !== null && pending.slug === item.slug && (
              <div className="admin-confirm" role="group" aria-labelledby="debate-confirm-title">
                <h4 id="debate-confirm-title">Confirmar acción: {pending.action}</h4>
                <Field
                  id={`debate-reason-${item.slug}`}
                  label="Motivo (opcional, máximo 500 caracteres)"
                  hint="Se guarda en la auditoría administrativa."
                >
                  {(control) => (
                    <textarea
                      {...control}
                      rows={2}
                      maxLength={500}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                    />
                  )}
                </Field>
                <div className="admin-actions">
                  <Button variant="danger" size="sm" loading={busy} onClick={() => void act()}>
                    Confirmar
                  </Button>
                  <Button
                    variant="quiet"
                    size="sm"
                    disabled={busy}
                    onClick={() => setPending(null)}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
      {items.length > 0 && (
        <Pager page={page} hasMore={hasMore} busy={loading} onPage={setPage} label="debates" />
      )}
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
      setError(adminErrorMessage(caught));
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
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<ContentDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<{ item: AdminContent; status: string } | null>(null);
  const [kindFilter, setKindFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const load = useCallback((): void => {
    setLoading(true);
    setError(null);
    void adminApi
      .content(page, kindFilter, statusFilter)
      .then((value) => {
        setItems(value.items);
        setHasMore(value.hasMore);
      })
      .catch((caught) => setError(adminErrorMessage(caught)))
      .finally(() => setLoading(false));
  }, [page, kindFilter, statusFilter]);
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

  async function publish(): Promise<void> {
    if (pending === null) return;
    setError(null);
    try {
      await adminApi.setContentStatus(pending.item.id, pending.status, pending.item.version);
      setNotice(`Contenido «${pending.item.title}» marcado como ${pending.status}.`);
      setPending(null);
      load();
    } catch (caught) {
      setError(adminErrorMessage(caught));
    }
  }

  return (
    <div className="admin-stack">
      <div className="admin-toolbar">
        <h2>Contenido editorial</h2>
        <div className="admin-actions">
          <Field id="content-filter-kind" label="Tipo">
            {(control) => (
              <select
                {...control}
                value={kindFilter}
                onChange={(event) => {
                  setKindFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">Todos</option>
                {CONTENT_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field id="content-filter-status" label="Estado">
            {(control) => (
              <select
                {...control}
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">Todos</option>
                {CONTENT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Button variant="quiet" size="sm" loading={loading} onClick={load}>
            Refrescar
          </Button>
          <Button variant="primary" size="sm" onClick={() => setDraft({ ...EMPTY_DRAFT })}>
            Nuevo
          </Button>
        </div>
      </div>
      {error !== null && <Notice tone="danger">{error}</Notice>}
      {notice !== null && <Notice tone="success">{notice}</Notice>}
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
      {loading && items.length === 0 && <Loading label="Cargando contenido…" />}
      {!loading && items.length === 0 && <Empty title="No hay contenido editorial" />}
      <section className="admin-card">
        {items.map((item) => (
          <article key={item.id} className="admin-item">
            <header>
              <strong>{item.title}</strong> <span className="admin-badge">{item.status}</span>
            </header>
            <p className="admin-muted">
              {item.kind} / {item.slug} · v{item.version} · {formatDate(item.updatedAt)}
            </p>
            <div className="admin-actions">
              <Button variant="secondary" size="sm" onClick={() => edit(item)}>
                Editar
              </Button>
              {item.status !== 'published' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setPending({ item, status: 'published' });
                    setNotice(null);
                  }}
                >
                  Publicar
                </Button>
              )}
              {item.status === 'published' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setPending({ item, status: 'archived' });
                    setNotice(null);
                  }}
                >
                  Archivar
                </Button>
              )}
            </div>
            {pending !== null && pending.item.id === item.id && (
              <div className="admin-confirm" role="group" aria-labelledby="content-confirm-title">
                <h4 id="content-confirm-title">
                  Confirmar: {pending.status === 'published' ? 'publicar' : 'archivar'} «
                  {item.title}»
                </h4>
                <p className="admin-muted">
                  {pending.status === 'published'
                    ? 'El contenido será visible en el portal público.'
                    : 'El contenido dejará de mostrarse en el portal público.'}
                </p>
                <div className="admin-actions">
                  <Button
                    variant={pending.status === 'published' ? 'primary' : 'danger'}
                    size="sm"
                    onClick={() => void publish()}
                  >
                    Confirmar
                  </Button>
                  <Button variant="quiet" size="sm" onClick={() => setPending(null)}>
                    Cancelar
                  </Button>
                </div>
              </div>
            )}
          </article>
        ))}
      </section>
      {items.length > 0 && (
        <Pager
          page={page}
          hasMore={hasMore}
          busy={loading}
          onPage={setPage}
          label="contenido editorial"
        />
      )}
    </div>
  );
}

function Audit(): JSX.Element {
  const [items, setItems] = useState<readonly Record<string, unknown>[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportForm, setExportForm] = useState({ from: '', to: '', action: '' });
  const load = useCallback((): void => {
    setLoading(true);
    setError(null);
    void adminApi
      .audit(page)
      .then((value) => {
        setItems(value.items);
        setHasMore(value.hasMore);
      })
      .catch((caught) => setError(adminErrorMessage(caught)))
      .finally(() => setLoading(false));
  }, [page]);
  useEffect(load, [load]);
  return (
    <section className="admin-card">
      <div className="admin-toolbar">
        <h2>Auditoría</h2>
        <Button variant="quiet" size="sm" loading={loading} onClick={load}>
          Refrescar
        </Button>
      </div>
      <Card title="Exportar" subtitle="CSV con filtros; la exportación también se audita">
        <div className="admin-form-grid">
          <Field id="audit-export-from" label="Desde">
            {(control) => (
              <input
                {...control}
                type="date"
                value={exportForm.from}
                onChange={(event) =>
                  setExportForm((value) => ({ ...value, from: event.target.value }))
                }
              />
            )}
          </Field>
          <Field id="audit-export-to" label="Hasta">
            {(control) => (
              <input
                {...control}
                type="date"
                value={exportForm.to}
                onChange={(event) =>
                  setExportForm((value) => ({ ...value, to: event.target.value }))
                }
              />
            )}
          </Field>
          <Field id="audit-export-action" label="Acción contiene">
            {(control) => (
              <input
                {...control}
                value={exportForm.action}
                onChange={(event) =>
                  setExportForm((value) => ({ ...value, action: event.target.value }))
                }
              />
            )}
          </Field>
          <a className="admin-button" href={adminApi.auditExportUrl(exportForm)} download>
            Descargar CSV
          </a>
        </div>
      </Card>
      {error !== null && <Notice tone="danger">{error}</Notice>}
      {loading && items.length === 0 && <Loading label="Cargando auditoría…" />}
      {!loading && items.length === 0 && <Empty title="Sin acciones registradas" />}
      <ul className="admin-list">
        {items.map((entry) => (
          <li key={String(entry['id'])}>
            <strong>{String(entry['action'])}</strong> · {String(entry['actorRole'])} /{' '}
            {String(entry['actorId'])} · {String(entry['targetType'])} / {String(entry['targetId'])}
            <span className="admin-muted">
              {' '}
              ·{' '}
              {typeof entry['createdAt'] === 'string'
                ? formatDate(entry['createdAt'])
                : String(entry['createdAt'])}
            </span>
            {typeof entry['reason'] === 'string' && entry['reason'] !== '' ? (
              <p className="admin-muted">{entry['reason']}</p>
            ) : null}
          </li>
        ))}
      </ul>
      {items.length > 0 && (
        <Pager page={page} hasMore={hasMore} busy={loading} onPage={setPage} label="auditoría" />
      )}
    </section>
  );
}

const TAB_PERMISSIONS: Readonly<Record<Tab, string | null>> = {
  overview: null,
  chat: 'moderation.read',
  status: 'audit.read',
  players: 'moderation.read',
  security: 'admin.manage',
  reports: 'reports.read',
  suggestions: 'suggestions.read',
  debates: 'moderation.read',
  content: 'content.read',
  audit: 'audit.read',
};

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
      setError(adminErrorMessage(caught));
    }
  }

  const visibleTabs = TABS.filter((entry) => {
    const required = TAB_PERMISSIONS[entry.id];
    return required === null || session.admin.permissions.includes(required);
  });
  const activeTab = visibleTabs.some((entry) => entry.id === tab) ? tab : 'overview';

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
          <Button variant="secondary" onClick={() => void signOutAdmin()}>
            Cerrar sesión
          </Button>
        </div>
      </header>
      {error !== null && <Notice tone="danger">{error}</Notice>}
      <nav className="admin-tabs" aria-label="Secciones de administración">
        {visibleTabs.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-current={entry.id === activeTab ? 'page' : undefined}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </nav>
      {activeTab === 'overview' && <Overview />}
      {activeTab === 'chat' && <ChatModeration permissions={session.admin.permissions} />}
      {activeTab === 'status' && <WorldStatus />}
      {activeTab === 'players' && <Players />}
      {activeTab === 'security' && <SecurityPanel currentId={session.admin.id} />}
      {activeTab === 'reports' && <Reports />}
      {activeTab === 'suggestions' && <Suggestions />}
      {activeTab === 'debates' && <Debates />}
      {activeTab === 'content' && <Content />}
      {activeTab === 'audit' && <Audit />}
    </main>
  );
}
