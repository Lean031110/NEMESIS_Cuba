import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNotify } from '../notifications/NotificationCenter';
import {
  INBOX_CATEGORIES,
  INBOX_TOPICS,
  type InboxCategory,
  type InboxNotification,
  type InboxPreference,
  type InboxTopic,
} from '../notifications/notificationApi';
import {
  NotificationInboxStore,
  relativeAge,
  remainingTime,
  type InboxState,
} from '../notifications/inboxStore';
import './phone.css';

const CATEGORY_LABELS: Record<InboxCategory, string> = {
  social: 'Social',
  chat: 'Chat',
  economy: 'Economía',
  mission: 'Misiones',
  world: 'Mundo',
  institution: 'Institución',
  admin: 'Oficial',
  system: 'Sistema',
};

const PRIORITY_LABELS = {
  low: 'Baja',
  normal: 'Normal',
  high: 'Alta',
  urgent: 'Urgente',
} as const;

const TOPIC_LABELS: Record<InboxTopic, string> = {
  chat_private: 'Mensajes privados',
  chat_channels: 'Canales',
  institutions: 'Instituciones',
  economy: 'Economía',
  social: 'Social',
  missions: 'Misiones',
  events: 'Eventos',
  official: 'Avisos oficiales',
  system: 'Sistema',
};

function toastCategory(notification: InboxNotification): 'SUCCESS' | 'INFO' | 'WARNING' | 'ERROR' {
  if (notification.priority === 'urgent' || notification.category === 'system') return 'ERROR';
  if (notification.priority === 'high' || notification.category === 'admin') return 'WARNING';
  if (notification.category === 'economy' || notification.category === 'mission') return 'SUCCESS';
  return 'INFO';
}

export interface PhoneShellProps {
  readonly worldId: string;
  readonly onUnauthorized?: () => void;
}

export function PhoneShell({ worldId, onUnauthorized }: PhoneShellProps) {
  const store = useMemo(
    () =>
      new NotificationInboxStore({
        worldId,
        ...(onUnauthorized === undefined ? {} : { onSessionInvalidated: onUnauthorized }),
      }),
    [worldId, onUnauthorized],
  );
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const notify = useNotify();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'inbox' | 'preferences'>('inbox');
  const [selected, setSelected] = useState<InboxNotification | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const seenRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    void store.load();
    void store.loadPreferences();
    const interval = window.setInterval(() => void store.syncNew(), 15_000);
    const onOnline = () => void store.syncNew();
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('online', onOnline);
      store.dispose();
    };
  }, [store]);

  useEffect(() => {
    const interval = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!state.hydrated) return;
    if (seenRef.current === null) {
      // La primera hidratación no dispara avisos emergentes por historial; solo
      // las secuencias posteriores al suelo de hidratación son «nuevas».
      seenRef.current = new Set(
        state.items
          .filter((item) => item.sequence <= state.popupFloorSequence)
          .map((item) => item.notificationId),
      );
    }
    const seen = seenRef.current;
    for (const item of state.items) {
      if (seen.has(item.notificationId)) continue;
      seen.add(item.notificationId);
      if (item.sequence <= state.popupFloorSequence) continue;
      if (item.popup && item.readAt === null) {
        const options = {
          durationMs: 7_000,
          dedupeKey: item.notificationId,
          ...(item.priority === 'urgent' ? { priority: 'CRITICAL' as const } : {}),
        };
        switch (toastCategory(item)) {
          case 'SUCCESS':
            notify.success(item.title, item.body, options);
            break;
          case 'WARNING':
            notify.warning(item.title, item.body, options);
            break;
          case 'ERROR':
            notify.error(item.title, item.body, options);
            break;
          default:
            notify.info(item.title, item.body, options);
        }
      }
    }
  }, [state.items, state.hydrated, state.popupFloorSequence, notify]);

  const unread = state.unreadCount;

  return (
    <div className="phone-dock">
      <button
        type="button"
        className={`phone-bell ${unread > 0 ? 'phone-bell--unread' : ''}`}
        aria-label={`Abrir teléfono. ${unread} notificaciones sin leer`}
        data-testid="phone-bell"
        onClick={() => {
          setOpen((value) => !value);
          setSelected(null);
        }}
      >
        <span aria-hidden="true">🔔</span>
        {unread > 0 && (
          <span className="phone-bell__badge" data-testid="notification-badge">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <section className="phone" role="dialog" aria-label="Teléfono del juego">
          <header className="phone__status">
            <span>NÉMESIS</span>
            <span>
              {new Date().toLocaleTimeString('es-CU', { hour: '2-digit', minute: '2-digit' })}
            </span>
          </header>
          <div className="phone__app">
            <div className="phone__app-header">
              <div>
                <p className="phone__eyebrow">Centro de notificaciones</p>
                <h2>Bandeja</h2>
              </div>
              <button
                type="button"
                className="phone__close"
                aria-label="Cerrar teléfono"
                onClick={() => setOpen(false)}
              >
                ×
              </button>
            </div>

            <nav className="phone__tabs" aria-label="Secciones del teléfono">
              <button type="button" aria-current={tab === 'inbox'} onClick={() => setTab('inbox')}>
                Bandeja {unread > 0 && <span className="phone__tab-badge">{unread}</span>}
              </button>
              <button
                type="button"
                aria-current={tab === 'preferences'}
                onClick={() => setTab('preferences')}
              >
                Preferencias
              </button>
            </nav>

            {state.offline && (
              <p className="phone__banner phone__banner--offline" role="status">
                Sin conexión. Se reintentará automáticamente.
              </p>
            )}

            {tab === 'inbox' ? (
              selected === null ? (
                <InboxList
                  state={state}
                  now={clock}
                  onSelect={(item) => {
                    setSelected(item);
                    if (item.readAt === null) void store.markRead(item.notificationId);
                  }}
                  onArchive={(item) => void store.archive(item.notificationId)}
                  onRefresh={() => void store.load({ silent: true })}
                  onFilter={(filter) => void store.setFilter(filter)}
                  onCategory={(category) => void store.setCategory(category)}
                  onMarkAll={() => void store.markAllRead()}
                  onLoadMore={() => void store.loadMore()}
                />
              ) : (
                <NotificationDetail
                  notification={selected}
                  now={clock}
                  onBack={() => setSelected(null)}
                  onArchive={() => {
                    void store.archive(selected.notificationId);
                    setSelected(null);
                  }}
                />
              )
            ) : (
              <PreferencesPanel state={state} store={store} />
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function InboxList({
  state,
  now,
  onSelect,
  onArchive,
  onRefresh,
  onFilter,
  onCategory,
  onMarkAll,
  onLoadMore,
}: {
  state: InboxState;
  now: number;
  onSelect: (item: InboxNotification) => void;
  onArchive: (item: InboxNotification) => void;
  onRefresh: () => void;
  onFilter: (filter: 'all' | 'unread') => void;
  onCategory: (category: InboxCategory | null) => void;
  onMarkAll: () => void;
  onLoadMore: () => void;
}) {
  return (
    <div className="phone__content">
      <div className="phone__toolbar">
        <div className="phone__segmented" role="group" aria-label="Filtro de lectura">
          <button
            type="button"
            aria-pressed={state.filter === 'all'}
            onClick={() => onFilter('all')}
          >
            Todas
          </button>
          <button
            type="button"
            aria-pressed={state.filter === 'unread'}
            onClick={() => onFilter('unread')}
          >
            No leídas
          </button>
        </div>
        <button
          type="button"
          className="phone__ghost"
          onClick={onRefresh}
          disabled={state.refreshing}
        >
          {state.refreshing ? 'Sincronizando…' : 'Sincronizar'}
        </button>
      </div>

      <div className="phone__categories" role="group" aria-label="Categorías">
        <button
          type="button"
          aria-pressed={state.category === null}
          onClick={() => onCategory(null)}
        >
          Todas
        </button>
        {INBOX_CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            aria-pressed={state.category === category}
            onClick={() => onCategory(category)}
          >
            {CATEGORY_LABELS[category]}
            {(state.unreadByCategory[category] ?? 0) > 0 && (
              <span className="phone__count">{state.unreadByCategory[category]}</span>
            )}
          </button>
        ))}
      </div>

      <div className="phone__actions">
        <button
          type="button"
          className="phone__ghost"
          onClick={onMarkAll}
          disabled={state.unreadCount === 0}
        >
          Marcar todas como leídas
        </button>
      </div>

      {state.loading && <p className="phone__state">Cargando bandeja…</p>}
      {!state.loading && state.error !== null && (
        <div className="phone__state phone__state--error" role="alert">
          <p>{state.error}</p>
          <button type="button" onClick={onRefresh}>
            Reintentar
          </button>
        </div>
      )}
      {!state.loading && state.error === null && state.items.length === 0 && (
        <div className="phone__state phone__state--empty">
          <p>No hay notificaciones{state.filter === 'unread' ? ' sin leer' : ''}.</p>
          <p className="phone__hint">
            Las notificaciones se conservan 24 horas. Los recibos económicos viven en su propio
            registro.
          </p>
        </div>
      )}

      <ul className="phone__list" data-testid="notification-list">
        {state.items.map((item) => (
          <li key={item.notificationId}>
            <article
              className={`phone__item phone__item--${item.category} ${
                item.readAt === null ? 'phone__item--unread' : ''
              }`}
            >
              <button
                type="button"
                className="phone__item-main"
                onClick={() => onSelect(item)}
                aria-label={`${item.readAt === null ? 'No leída: ' : ''}${item.title}`}
              >
                <span className="phone__item-top">
                  <span className="phone__item-category">{CATEGORY_LABELS[item.category]}</span>
                  <span className={`phone__priority phone__priority--${item.priority}`}>
                    {PRIORITY_LABELS[item.priority]}
                  </span>
                  {item.readAt === null && <span className="phone__dot" aria-label="No leída" />}
                </span>
                <strong>{item.title}</strong>
                <span className="phone__item-body">{item.body}</span>
                <span className="phone__item-meta">
                  {relativeAge(item.createdAt, now)} · {remainingTime(item.expiresAt, now)}
                </span>
              </button>
              <button
                type="button"
                className="phone__item-archive"
                aria-label={`Descartar notificación: ${item.title}`}
                onClick={() => onArchive(item)}
              >
                ×
              </button>
            </article>
          </li>
        ))}
      </ul>

      {state.hasMore && (
        <button
          type="button"
          className="phone__more"
          onClick={onLoadMore}
          disabled={state.loadingMore}
        >
          {state.loadingMore ? 'Cargando…' : 'Cargar más'}
        </button>
      )}
    </div>
  );
}

function NotificationDetail({
  notification,
  now,
  onBack,
  onArchive,
}: {
  notification: InboxNotification;
  now: number;
  onBack: () => void;
  onArchive: () => void;
}) {
  return (
    <div className="phone__content">
      <button type="button" className="phone__back" onClick={onBack}>
        ← Volver a la bandeja
      </button>
      <article className={`phone__detail phone__detail--${notification.category}`}>
        <p className="phone__item-category">{CATEGORY_LABELS[notification.category]}</p>
        <h3>{notification.title}</h3>
        <p className="phone__detail-body">{notification.body}</p>
        <dl className="phone__meta">
          <div>
            <dt>Prioridad</dt>
            <dd>{PRIORITY_LABELS[notification.priority]}</dd>
          </div>
          <div>
            <dt>Recibida</dt>
            <dd>{relativeAge(notification.createdAt, now)}</dd>
          </div>
          <div>
            <dt>Vigencia</dt>
            <dd>{remainingTime(notification.expiresAt, now)}</dd>
          </div>
          <div>
            <dt>Origen</dt>
            <dd>
              {notification.origin.type} · {notification.origin.id.slice(0, 8)}
            </dd>
          </div>
        </dl>
        {notification.actionUrl !== null && (
          <a className="phone__open-origin" href={notification.actionUrl}>
            Abrir elemento de origen
          </a>
        )}
        <button type="button" className="phone__ghost" onClick={onArchive}>
          Descartar de mi bandeja
        </button>
        <p className="phone__hint">
          Descartar oculta la notificación, pero no borra el mensaje, la transacción ni el hecho de
          dominio que la originó.
        </p>
      </article>
    </div>
  );
}

function PreferencesPanel({ state, store }: { state: InboxState; store: NotificationInboxStore }) {
  const [draft, setDraft] = useState<readonly InboxPreference[]>(state.preferences);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(state.preferences);
  }, [state.preferences]);

  function patch(topic: InboxTopic, change: Partial<InboxPreference>): void {
    setDraft((current) =>
      current.map((item) => (item.topic === topic ? { ...item, ...change } : item)),
    );
  }

  async function save(): Promise<void> {
    setSaving(true);
    setMessage(null);
    const result = await store.updatePreferences(
      draft.map((item) => ({
        topic: item.topic,
        enabled: item.enabled,
        popup: item.popup,
        mode: item.mode,
      })),
    );
    setSaving(false);
    setMessage(result.ok ? 'Preferencias guardadas.' : result.error);
  }

  if (state.preferencesLoading && draft.length === 0) {
    return <p className="phone__state">Cargando preferencias…</p>;
  }

  return (
    <div className="phone__content phone__content--preferences">
      <p className="phone__hint">
        Silenciar un tema detiene los avisos nuevos, pero no borra el historial ni altera tu
        pertenencia a canales o instituciones. Los avisos oficiales y del sistema son obligatorios.
      </p>
      {draft.map((preference) => (
        <section
          key={preference.topic}
          className={`phone__preference ${
            preference.mandatory ? 'phone__preference--mandatory' : ''
          }`}
        >
          <div className="phone__preference-heading">
            <strong>{TOPIC_LABELS[preference.topic]}</strong>
            {preference.mandatory && <span className="phone__mandatory">Obligatorio</span>}
          </div>
          <label className="phone__switch">
            <input
              type="checkbox"
              checked={preference.enabled}
              disabled={preference.mandatory}
              onChange={(event) => patch(preference.topic, { enabled: event.target.checked })}
            />
            <span>Recibir en la bandeja</span>
          </label>
          <label className="phone__switch">
            <input
              type="checkbox"
              checked={preference.popup}
              disabled={preference.mandatory}
              onChange={(event) => patch(preference.topic, { popup: event.target.checked })}
            />
            <span>Aviso emergente</span>
          </label>
          <label className="phone__select">
            <span>Alcance</span>
            <select
              value={preference.mode}
              disabled={preference.mandatory}
              onChange={(event) =>
                patch(preference.topic, {
                  mode: event.target.value as InboxPreference['mode'],
                })
              }
            >
              <option value="all">Todos</option>
              <option value="mentions">Solo menciones</option>
              <option value="none">Ninguno</option>
            </select>
          </label>
        </section>
      ))}
      {message !== null && (
        <p className="phone__banner" role="status">
          {message}
        </p>
      )}
      <button type="button" className="phone__save" onClick={() => void save()} disabled={saving}>
        {saving ? 'Guardando…' : 'Guardar preferencias'}
      </button>
      <p className="phone__hint">
        Temas disponibles: {INBOX_TOPICS.map((topic) => TOPIC_LABELS[topic]).join(' · ')}
      </p>
    </div>
  );
}
