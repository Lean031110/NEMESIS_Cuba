import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import './notificationCenter.css';
import {
  createDismissHandler,
  createNotifyApi,
  NotificationStore,
  type Notification,
  type NotifyApi,
} from './notificationStore';

const NotificationContext = createContext<NotifyApi | null>(null);

const CATEGORY_LABELS = {
  SUCCESS: 'Correcto',
  INFO: 'Información',
  WARNING: 'Advertencia',
  ERROR: 'Error',
} as const;

const CATEGORY_SYMBOLS = {
  SUCCESS: '✓',
  INFO: 'i',
  WARNING: '!',
  ERROR: '×',
} as const;

const PRIORITY_LABELS = {
  CRITICAL: 'Crítica',
  HIGH: 'Alta',
  NORMAL: 'Normal',
  LOW: 'Baja',
} as const;

export interface NotificationProviderProps {
  children: ReactNode;
  store?: NotificationStore;
}

export function NotificationProvider({
  children,
  store: suppliedStore,
}: NotificationProviderProps) {
  const store = useMemo(() => suppliedStore ?? new NotificationStore(), [suppliedStore]);
  const notify = useMemo(() => createNotifyApi(store), [store]);
  const state = useSyncExternalStore(store.subscribe, store.getViewState, store.getViewState);
  const dismiss = useMemo(() => createDismissHandler(store), [store]);
  const [showPending, setShowPending] = useState(false);

  useEffect(() => {
    if (suppliedStore) return;
    return () => store.dispose();
  }, [store, suppliedStore]);

  return (
    <NotificationContext.Provider value={notify}>
      {children}
      <aside className="notification-center" aria-label="Notificaciones temporales">
        <div className="notification-center__announcer" aria-live="polite" aria-atomic="true">
          {state.pendingCount > 0
            ? `${state.pendingCount} notificaciones pendientes.`
            : state.overflow.sinceViewed > 0
              ? `Se omitieron ${state.overflow.sinceViewed} notificaciones por límite.`
              : ''}
        </div>
        {state.visible.map((notification) => (
          <NotificationCard
            key={notification.id}
            notification={notification}
            onDismiss={dismiss}
            announce
          />
        ))}
        {state.pendingCount > 0 && (
          <button
            className="notification-center__pending-toggle"
            type="button"
            aria-expanded={showPending}
            aria-controls="notification-pending-list"
            onClick={() => setShowPending((current) => !current)}
          >
            {showPending ? 'Ocultar pendientes' : `Ver ${state.pendingCount} pendientes`}
          </button>
        )}
        {state.overflow.sinceViewed > 0 && (
          <div className="notification-center__overflow" role="status">
            <span>
              Se omitieron {state.overflow.sinceViewed}{' '}
              {state.overflow.sinceViewed === 1 ? 'aviso' : 'avisos'} por límite.
            </span>
            <button type="button" onClick={store.acknowledgeOverflow}>
              Marcar revisado
            </button>
          </div>
        )}
        {showPending && state.pendingCount > 0 && (
          <section
            id="notification-pending-list"
            className="notification-center__pending"
            aria-label="Notificaciones pendientes"
          >
            <h2>Pendientes</h2>
            <div role="list">
              {state.pending.map((notification) => (
                <NotificationCard
                  key={notification.id}
                  notification={notification}
                  onDismiss={dismiss}
                />
              ))}
            </div>
          </section>
        )}
      </aside>
    </NotificationContext.Provider>
  );
}

export function useNotify(): NotifyApi {
  const notify = useContext(NotificationContext);
  if (!notify) throw new Error('useNotify debe utilizarse dentro de NotificationProvider');
  return notify;
}

interface NotificationCardProps {
  notification: Notification;
  onDismiss: (id: string) => void;
  announce?: boolean;
}

function NotificationCard({ notification, onDismiss, announce = false }: NotificationCardProps) {
  const label = CATEGORY_LABELS[notification.category];
  return (
    <article
      className={`notification-card notification-card--${notification.category.toLowerCase()}`}
      role={announce ? 'status' : undefined}
    >
      <span className="notification-card__symbol" aria-hidden="true">
        {CATEGORY_SYMBOLS[notification.category]}
      </span>
      <div className="notification-card__body">
        <p className="notification-card__category">{label}</p>
        <div className="notification-card__heading">
          <h2>{notification.title}</h2>
          <span className="notification-card__priority">
            Prioridad {PRIORITY_LABELS[notification.priority]}
          </span>
        </div>
        <p>{notification.message}</p>
      </div>
      <button
        className="notification-card__close"
        type="button"
        aria-label={`Cerrar notificación: ${notification.title}`}
        onClick={() => onDismiss(notification.id)}
      >
        <span aria-hidden="true">×</span>
      </button>
    </article>
  );
}
