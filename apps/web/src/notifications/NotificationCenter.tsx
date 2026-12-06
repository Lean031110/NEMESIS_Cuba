import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import './notificationCenter.css';
import {
  createNotifyApi,
  createDismissHandler,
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
  const notifications = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const dismiss = useMemo(() => createDismissHandler(store), [store]);

  useEffect(() => {
    if (suppliedStore) return;
    return () => store.dispose();
  }, [store, suppliedStore]);

  return (
    <NotificationContext.Provider value={notify}>
      {children}
      <aside
        className="notification-center"
        aria-label="Notificaciones temporales"
        aria-live="polite"
      >
        {notifications.map((notification) => (
          <NotificationCard key={notification.id} notification={notification} onDismiss={dismiss} />
        ))}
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
}

function NotificationCard({ notification, onDismiss }: NotificationCardProps) {
  const label = CATEGORY_LABELS[notification.category];
  return (
    <article
      className={`notification-card notification-card--${notification.category.toLowerCase()}`}
      role="status"
    >
      <span className="notification-card__symbol" aria-hidden="true">
        {CATEGORY_SYMBOLS[notification.category]}
      </span>
      <div className="notification-card__body">
        <p className="notification-card__category">{label}</p>
        <h2>{notification.title}</h2>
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
