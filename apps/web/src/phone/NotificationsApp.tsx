import { useEffect, useState, type JSX } from 'react';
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
import './notifications.css';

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

export interface NotificationsAppProps {
  readonly state: InboxState;
  readonly store: NotificationInboxStore;
  readonly now: number;
  readonly onOpen: (notification: InboxNotification) => void;
  readonly onRefresh: () => void;
  readonly initialTab?: 'inbox' | 'preferences';
}

export function NotificationsApp({
  state,
  store,
  now,
  onOpen,
  onRefresh,
  initialTab = 'inbox',
}: NotificationsAppProps): JSX.Element {
  const [tab, setTab] = useState<'inbox' | 'preferences'>(initialTab);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const selected = state.items.find((item) => item.notificationId === selectedId) ?? null;

  return (
    <div className="app-scroll notif-app" data-testid="notifications-app">
      <nav className="notif-tabs" aria-label="Secciones de notificaciones">
        <button
          type="button"
          aria-current={tab === 'inbox'}
          onClick={() => {
            setTab('inbox');
            setSelectedId(null);
          }}
        >
          Bandeja{' '}
          {state.unreadCount > 0 && <span className="notif-count">{state.unreadCount}</span>}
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
        <p className="notif-banner notif-banner--offline" role="status">
          Sin conexión. La bandeja se sincronizará al recuperar la red.
        </p>
      )}

      {tab === 'inbox' ? (
        selected === null ? (
          <InboxList
            state={state}
            now={now}
            onSelect={(item) => {
              setSelectedId(item.notificationId);
              if (item.readAt === null) void store.markRead(item.notificationId);
            }}
            onArchive={(item) => void store.archive(item.notificationId)}
            onRefresh={onRefresh}
            onFilter={(filter) => void store.setFilter(filter)}
            onCategory={(category) => void store.setCategory(category)}
            onMarkAll={() => void store.markAllRead()}
            onLoadMore={() => void store.loadMore()}
          />
        ) : (
          <NotificationDetail
            notification={selected}
            now={now}
            onBack={() => setSelectedId(null)}
            onArchive={() => {
              void store.archive(selected.notificationId);
              setSelectedId(null);
            }}
            onOpen={() => onOpen(selected)}
          />
        )
      ) : (
        <PreferencesPanel state={state} store={store} />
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
    <>
      <div className="notif-toolbar">
        <div className="notif-segmented" role="group" aria-label="Filtro de lectura">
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
          className="notif-ghost"
          onClick={onRefresh}
          disabled={state.refreshing}
        >
          {state.refreshing ? 'Sincronizando…' : 'Sincronizar'}
        </button>
      </div>

      <div className="notif-categories" role="group" aria-label="Categorías">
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
              <span className="notif-count">{state.unreadByCategory[category]}</span>
            )}
          </button>
        ))}
      </div>

      <div className="notif-actions">
        <button
          type="button"
          className="notif-ghost"
          onClick={onMarkAll}
          disabled={state.unreadCount === 0}
        >
          Marcar todas como leídas
        </button>
      </div>

      {state.loading && <p className="notif-state">Cargando bandeja…</p>}
      {!state.loading && state.error !== null && (
        <div className="notif-state notif-state--error" role="alert">
          <p>{state.error}</p>
          <button type="button" onClick={onRefresh}>
            Reintentar
          </button>
        </div>
      )}
      {!state.loading && state.error === null && state.items.length === 0 && (
        <div className="notif-state notif-state--empty">
          <p>No hay notificaciones{state.filter === 'unread' ? ' sin leer' : ''}.</p>
          <p className="notif-hint">
            Las notificaciones se conservan 24 horas. Los recibos económicos viven en su propio
            registro.
          </p>
        </div>
      )}

      <ul className="notif-list" data-testid="notification-list">
        {state.items.map((item) => (
          <li key={item.notificationId}>
            <article
              className={`notif-item notif-item--${item.category} ${
                item.readAt === null ? 'notif-item--unread' : ''
              }`}
            >
              <button
                type="button"
                className="notif-item-main"
                onClick={() => onSelect(item)}
                aria-label={`${item.readAt === null ? 'No leída: ' : ''}${item.title}`}
              >
                <span className="notif-item-top">
                  <span className="notif-item-category">{CATEGORY_LABELS[item.category]}</span>
                  <span className={`notif-priority notif-priority--${item.priority}`}>
                    {PRIORITY_LABELS[item.priority]}
                  </span>
                  {item.readAt === null && <span className="notif-dot" aria-label="No leída" />}
                </span>
                <strong>{item.title}</strong>
                <span className="notif-item-body">{item.body}</span>
                <span className="notif-item-meta">
                  {relativeAge(item.createdAt, now)} · {remainingTime(item.expiresAt, now)}
                </span>
              </button>
              <button
                type="button"
                className="notif-item-archive"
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
          className="notif-more"
          onClick={onLoadMore}
          disabled={state.loadingMore}
        >
          {state.loadingMore ? 'Cargando…' : 'Cargar más'}
        </button>
      )}
    </>
  );
}

function NotificationDetail({
  notification,
  now,
  onBack,
  onArchive,
  onOpen,
}: {
  notification: InboxNotification;
  now: number;
  onBack: () => void;
  onArchive: () => void;
  onOpen: () => void;
}) {
  return (
    <>
      <button type="button" className="notif-back" onClick={onBack}>
        ← Volver a la bandeja
      </button>
      <article className={`notif-detail notif-detail--${notification.category}`}>
        <p className="notif-item-category">{CATEGORY_LABELS[notification.category]}</p>
        <h3>{notification.title}</h3>
        <p className="notif-detail-body">{notification.body}</p>
        <dl className="notif-meta">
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
          <button type="button" className="notif-open-origin" onClick={onOpen}>
            Abrir elemento de origen
          </button>
        )}
        <button type="button" className="notif-ghost" onClick={onArchive}>
          Descartar de mi bandeja
        </button>
        <p className="notif-hint">
          Descartar oculta la notificación, pero no borra el mensaje, la transacción ni el hecho de
          dominio que la originó.
        </p>
      </article>
    </>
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
    return <p className="notif-state">Cargando preferencias…</p>;
  }

  if (state.preferencesError !== null && draft.length === 0) {
    return (
      <div className="notif-state notif-state--error" role="alert">
        <p>{state.preferencesError}</p>
        <button type="button" onClick={() => void store.loadPreferences()}>
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <>
      <p className="notif-hint">
        Silenciar un tema detiene los avisos nuevos, pero no borra el historial ni altera tu
        pertenencia a canales o instituciones. Los avisos oficiales y del sistema son obligatorios.
      </p>
      {draft.map((preference) => (
        <section
          key={preference.topic}
          className={`notif-preference ${preference.mandatory ? 'notif-preference--mandatory' : ''}`}
        >
          <div className="notif-preference-heading">
            <strong>{TOPIC_LABELS[preference.topic]}</strong>
            {preference.mandatory && <span className="notif-mandatory">Obligatorio</span>}
          </div>
          <label className="notif-switch">
            <input
              type="checkbox"
              checked={preference.enabled}
              disabled={preference.mandatory}
              onChange={(event) => patch(preference.topic, { enabled: event.target.checked })}
            />
            <span>Recibir en la bandeja</span>
          </label>
          <label className="notif-switch">
            <input
              type="checkbox"
              checked={preference.popup}
              disabled={preference.mandatory}
              onChange={(event) => patch(preference.topic, { popup: event.target.checked })}
            />
            <span>Aviso emergente</span>
          </label>
          <label className="notif-select">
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
        <p className="notif-banner" role="status">
          {message}
        </p>
      )}
      <button type="button" className="notif-save" onClick={() => void save()} disabled={saving}>
        {saving ? 'Guardando…' : 'Guardar preferencias'}
      </button>
      <p className="notif-hint">
        Temas disponibles: {INBOX_TOPICS.map((topic) => TOPIC_LABELS[topic]).join(' · ')}
      </p>
    </>
  );
}
