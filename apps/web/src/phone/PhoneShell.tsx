import { Button } from '../ui';
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type JSX,
} from 'react';
import type { AuthSession } from '../auth/authApi';
import { PhoneApi } from '../api/phoneApi';
import type { SocialSummary } from '../api/types';
import { useNotify } from '../notifications/NotificationCenter';
import { NotificationInboxStore } from '../notifications/inboxStore';
import { createHttpInboxApi, type InboxNotification } from '../notifications/notificationApi';
import { parseNotificationAction } from '../notifications/navigation';
import { ChatApp } from './ChatApp';
import { EconomyApp } from './EconomyApp';
import { HomeApp } from './HomeApp';
import { InstitutionsApp } from './InstitutionsApp';
import { InventoryApp } from './InventoryApp';
import { MissionsApp } from './MissionsApp';
import { ProfileApp } from './ProfileApp';
import { NotificationsApp } from './NotificationsApp';
import { SocialApp } from './SocialApp';
import { WorldApp } from './WorldApp';
import { havanaTime } from './format';

const TerritoryExplorer = lazy(() =>
  import('../territory/TerritoryExplorer').then((module) => ({
    default: module.TerritoryExplorer,
  })),
);

type AppId =
  | 'home'
  | 'social'
  | 'chat'
  | 'world'
  | 'territory'
  | 'economy'
  | 'inventory'
  | 'missions'
  | 'institutions'
  | 'profile'
  | 'notifications';

const DOCK: readonly { id: AppId; label: string; icon: string }[] = [
  { id: 'home', label: 'Inicio', icon: '⌂' },
  { id: 'social', label: 'Gente', icon: '◎' },
  { id: 'chat', label: 'Chat', icon: '✉' },
  { id: 'world', label: 'Mundo', icon: '⌖' },
  { id: 'territory', label: 'País', icon: '⬢' },
  { id: 'economy', label: 'Cartera', icon: '$' },
  { id: 'profile', label: 'Perfil', icon: '☺' },
];

const TITLES: Record<AppId, string> = {
  home: 'NÉMESIS CUBA',
  social: 'Gente',
  chat: 'Mensajes',
  world: 'El mundo',
  territory: 'Territorio nacional',
  economy: 'Economía',
  inventory: 'Inventario',
  missions: 'Misiones',
  institutions: 'Instituciones',
  profile: 'Perfil',
  notifications: 'Avisos',
};

export interface PhoneShellProps {
  readonly session: AuthSession;
  readonly pendingMutations?: Map<string, string>;
  readonly sessionSignal?: AbortSignal;
  readonly onSignOut: () => void;
  readonly onUnauthorized?: () => void;
}

function toastCategory(notification: InboxNotification): 'SUCCESS' | 'INFO' | 'WARNING' | 'ERROR' {
  if (notification.priority === 'urgent' || notification.category === 'system') return 'ERROR';
  if (notification.priority === 'high' || notification.category === 'admin') return 'WARNING';
  if (notification.category === 'economy' || notification.category === 'mission') return 'SUCCESS';
  return 'INFO';
}

export function PhoneShell({
  session,
  pendingMutations,
  sessionSignal,
  onSignOut,
  onUnauthorized,
}: PhoneShellProps): JSX.Element {
  const activeSignal = useRef<AbortSignal | undefined>(undefined);
  const activeSession = useRef<AuthSession | null>(null);
  const invalidated = useRef<{
    session: AuthSession;
    signal: AbortSignal | undefined;
    at: number;
  } | null>(null);
  useLayoutEffect(() => {
    const prior = invalidated.current;
    if (
      prior?.session === session &&
      activeSignal.current !== sessionSignal &&
      !sessionSignal?.aborted
    )
      prior.at = performance.now();
    activeSession.current = session;
    activeSignal.current = sessionSignal;
    return () => {
      activeSession.current = null;
    };
  }, [session, sessionSignal]);
  const readSignal = useCallback(
    () => (activeSession.current === session ? activeSignal.current : AbortSignal.abort()),
    [session],
  );
  const invalidate = useCallback(() => {
    if (activeSession.current !== session || activeSignal.current?.aborted) return false;
    const prior = invalidated.current;
    const now = performance.now();
    // A failed logout remounts reads; suppress an immediate 401 loop, but allow the next poll.
    if (
      prior?.session === session &&
      (prior.signal === activeSignal.current || now - prior.at < 1000)
    )
      return false;
    invalidated.current = { session, signal: activeSignal.current, at: now };
    (onUnauthorized ?? onSignOut)();
  }, [session, onUnauthorized, onSignOut]);
  const api = useMemo(
    () =>
      new PhoneApi({
        worldId: session.character.worldId,
        characterId: session.character.characterId,
        onUnauthorized: invalidate,
        sessionSignal: readSignal,
        pendingMutations,
      }),
    [
      invalidate,
      readSignal,
      pendingMutations,
      session.character.characterId,
      session.character.worldId,
    ],
  );
  const [app, setApp] = useState<AppId>('home');
  const appRef = useRef<AppId>('home');
  appRef.current = app;
  const [worldMounted, setWorldMounted] = useState(false);
  const [chatTarget, setChatTarget] = useState<string | null>(null);
  const [chatConversation, setChatConversation] = useState<{
    conversationId: string;
    messageId: string | null;
  } | null>(null);
  const [socialTab, setSocialTab] = useState<'amigos' | 'solicitudes' | 'buscar'>('amigos');
  const [notificationTab, setNotificationTab] = useState<'inbox' | 'preferences'>('inbox');
  const [summary, setSummary] = useState<SocialSummary | null>(null);
  const [unread, setUnread] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [clock, setClock] = useState(() => havanaTime());
  const notify = useNotify();
  const seenNotifications = useRef<Set<string> | null>(null);
  const inbox = useMemo(
    () =>
      new NotificationInboxStore({
        api: createHttpInboxApi(readSignal),
        worldId: session.character.worldId,
        ...(onUnauthorized === undefined ? {} : { onSessionInvalidated: invalidate }),
      }),
    [invalidate, onUnauthorized, session.character.worldId, readSignal],
  );
  const inboxState = useSyncExternalStore(inbox.subscribe, inbox.getSnapshot, inbox.getSnapshot);
  const mountedRef = useRef(true);
  const summaryRequestRef = useRef(0);
  const unreadRequestRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshSummary = useCallback(async (): Promise<void> => {
    const requestId = ++summaryRequestRef.current;
    try {
      const next = await api.socialSummary();
      if (mountedRef.current && requestId === summaryRequestRef.current) setSummary(next);
    } catch {
      // El resumen es una ayuda visual; las apps muestran su propio error.
    }
  }, [api]);

  useEffect(() => {
    void refreshSummary();
    const timer = setInterval(() => setClock(havanaTime()), 30_000);
    return () => clearInterval(timer);
  }, [refreshSummary]);

  useEffect(() => {
    if (sessionSignal?.aborted) return;
    inbox.renewSession();
    const cancel = () => inbox.cancelPendingReads();
    sessionSignal?.addEventListener('abort', cancel, { once: true });
    void inbox.syncNew();
    void inbox.loadPreferences();
    return () => {
      sessionSignal?.removeEventListener('abort', cancel);
      cancel();
    };
  }, [inbox, sessionSignal]);

  useEffect(() => {
    const timer = setInterval(() => void inbox.syncNew(), 15_000);
    const onOnline = (): void => void inbox.syncNew();
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') void inbox.syncNew();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      inbox.dispose();
    };
  }, [inbox]);

  useEffect(() => {
    // El worker puede confirmar una notificación justo después de la primera
    // carga. Reintenta una vez si la bandeja llegó vacía.
    if (!inboxState.hydrated || inboxState.loading || inboxState.items.length > 0) return undefined;
    const retry = window.setTimeout(() => void inbox.syncNew(), 1_500);
    return () => window.clearTimeout(retry);
  }, [inbox, inboxState.hydrated, inboxState.items.length, inboxState.loading]);

  useEffect(() => {
    if (!inboxState.hydrated) return;
    if (seenNotifications.current === null) {
      seenNotifications.current = new Set(
        inboxState.items
          .filter((item) => item.sequence <= inboxState.popupFloorSequence)
          .map((item) => item.notificationId),
      );
    }
    const seen = seenNotifications.current;
    for (const item of inboxState.items) {
      if (seen.has(item.notificationId)) continue;
      seen.add(item.notificationId);
      if (item.sequence <= inboxState.popupFloorSequence) continue;
      if (!item.popup || item.readAt !== null) continue;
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
  }, [inboxState.items, inboxState.hydrated, inboxState.popupFloorSequence, notify]);

  useEffect(() => {
    if (toast === null) return undefined;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const openChat = useCallback((targetId: string): void => {
    setChatTarget(targetId);
    setApp('chat');
  }, []);

  const copyId = useCallback((id: string): void => {
    void navigator.clipboard
      .writeText(id)
      .then(() => {
        if (mountedRef.current) setToast('ID copiado. Compártelo con la otra persona.');
      })
      .catch(() => {
        if (mountedRef.current) setToast('No se pudo copiar; selecciona el ID manualmente.');
      });
  }, []);

  const onSummary = useCallback((next: SocialSummary): void => {
    setSummary(next);
  }, []);

  const navigate = useCallback(
    (next: AppId): void => {
      if (next === 'world') setWorldMounted(true);
      if (next === 'notifications') {
        setNotificationTab('inbox');
        void inbox.syncNew();
      }
      setApp(next);
    },
    [inbox],
  );

  const consumeTarget = useCallback((): void => {
    setChatTarget(null);
  }, []);

  const consumeConversationTarget = useCallback((): void => {
    setChatConversation(null);
  }, []);

  const openNotification = useCallback((notification: InboxNotification): void => {
    const destination = parseNotificationAction(notification.actionUrl);
    if (destination === null) return;
    switch (destination.app) {
      case 'social':
        setSocialTab(destination.tab);
        setApp('social');
        break;
      case 'chat':
        if (destination.conversationId !== null) {
          setChatTarget(null);
          setChatConversation({
            conversationId: destination.conversationId,
            messageId: destination.messageId,
          });
          setApp('chat');
        }
        break;
      case 'notifications':
        setNotificationTab(destination.tab);
        setApp('notifications');
        break;
      case 'world':
        setWorldMounted(true);
        setApp('world');
        break;
      default:
        setApp(destination.app);
    }
  }, []);

  useEffect(() => {
    const refreshUnread = (): void => {
      if (appRef.current === 'chat') return;
      const requestId = ++unreadRequestRef.current;
      void api
        .conversations()
        .then((response) => {
          if (!mountedRef.current || requestId !== unreadRequestRef.current) return;
          setUnread(response.items.reduce((total, item) => total + item.unreadCount, 0));
        })
        .catch(() => undefined);
    };
    // El chat abierto ya reporta el contador exacto; este sondeo mantiene el
    // badge cuando otra app está visible y no compite cada pocos segundos.
    refreshUnread();
    const timer = setInterval(refreshUnread, 15_000);
    return () => clearInterval(timer);
  }, [api]);

  return (
    <div className="portal">
      <header className="portal-head">
        <div>
          <p className="portal-kicker">NÉMESIS CUBA · prototipo jugable</p>
          <h1>La Habana, en tu bolsillo</h1>
          <p className="portal-sub">
            Dos personas, un mundo persistente y un teléfono que no promete más de lo que el
            servidor puede cumplir.
          </p>
        </div>
        <div className="portal-account">
          <span data-testid="session-user">
            {session.account.username} · personaje {session.character.name}
          </span>
          <button
            type="button"
            className="ghost small"
            data-testid="logout-button"
            onClick={onSignOut}
          >
            Cerrar sesión
          </button>
        </div>
      </header>

      <div className="phone-stage">
        <div className="phone">
          <div className="phone__notch" aria-hidden="true" />
          <div className="phone__status">
            <span>{clock}</span>
            <span className="phone__carrier">CUBACEL · 4G</span>
            <span>▮▮▮</span>
          </div>
          <div className="phone__bar">
            {app !== 'home' ? (
              <button
                type="button"
                className="phone__back"
                onClick={() => navigate('home')}
                aria-label="Volver"
              >
                ‹
              </button>
            ) : (
              <span className="phone__brand">N</span>
            )}
            <strong>{TITLES[app]}</strong>
            <div className="phone__bar-right">
              <span className="phone__battery">100%</span>
              <button
                type="button"
                className={`phone__bell ${inboxState.unreadCount > 0 ? 'is-unread' : ''}`}
                data-testid="phone-bell"
                aria-label={`Abrir notificaciones. ${inboxState.unreadCount} sin leer`}
                onClick={() => navigate('notifications')}
              >
                <span aria-hidden="true">🔔</span>
                {inboxState.unreadCount > 0 && (
                  <span className="dock-badge" data-testid="notification-badge">
                    {inboxState.unreadCount > 99 ? '99+' : inboxState.unreadCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="phone__screen">
            {app === 'home' && (
              <HomeApp
                sessionSignal={sessionSignal}
                api={api}
                session={session}
                summary={summary}
                onNavigate={navigate}
                onCopyId={copyId}
              />
            )}
            {app === 'social' && (
              <SocialApp
                sessionSignal={sessionSignal}
                api={api}
                session={session}
                initialTab={socialTab}
                onOpenChat={openChat}
                onCopyId={copyId}
                onSummary={onSummary}
              />
            )}
            {app === 'chat' && (
              <ChatApp
                sessionSignal={sessionSignal}
                api={api}
                session={session}
                targetId={chatTarget}
                onTargetConsumed={consumeTarget}
                conversationTarget={chatConversation}
                onConversationConsumed={consumeConversationTarget}
                onUnread={setUnread}
                onSessionRevoked={invalidate}
              />
            )}
            {worldMounted && (
              <div className="keepalive" hidden={app !== 'world'} data-testid="world-keepalive">
                <WorldApp
                  api={api}
                  session={session}
                  sessionSignal={sessionSignal}
                  active={app === 'world'}
                  onUnauthorized={invalidate}
                  onNavigate={navigate}
                />
              </div>
            )}
            {app === 'territory' && (
              <Suspense fallback={<p className="loading">Cargando el catálogo territorial…</p>}>
                <TerritoryExplorer />
              </Suspense>
            )}
            {app === 'economy' && (
              <EconomyApp
                api={api}
                sessionSignal={sessionSignal}
                onChanged={() => void refreshSummary()}
              />
            )}
            {app === 'inventory' && <InventoryApp api={api} sessionSignal={sessionSignal} />}
            {app === 'missions' && (
              <MissionsApp
                api={api}
                sessionSignal={sessionSignal}
                onChanged={() => void refreshSummary()}
              />
            )}
            {app === 'institutions' && <InstitutionsApp api={api} sessionSignal={sessionSignal} />}
            {app === 'profile' && (
              <ProfileApp
                api={api}
                sessionSignal={sessionSignal}
                session={session}
                onCopyId={copyId}
              />
            )}
            {app === 'notifications' && (
              <NotificationsApp
                state={inboxState}
                store={inbox}
                now={Date.now()}
                initialTab={notificationTab}
                onOpen={openNotification}
                onRefresh={() => void inbox.load({ silent: true })}
              />
            )}
          </div>

          <nav className="phone__dock" aria-label="Aplicaciones">
            {DOCK.map((item) => (
              <button
                key={item.id}
                type="button"
                className={app === item.id ? 'is-active' : ''}
                data-testid={`nav-${item.id}`}
                onClick={() => navigate(item.id)}
              >
                <span className="dock-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
                {item.id === 'chat' && unread > 0 && (
                  <i className="dock-badge" data-testid="chat-unread">
                    {unread}
                  </i>
                )}
                {item.id === 'social' && (summary?.pendingIncoming ?? 0) > 0 && (
                  <i className="dock-badge">{summary?.pendingIncoming}</i>
                )}
              </button>
            ))}
          </nav>
        </div>

        <aside className="portal-side">
          <section className="side-card">
            <p className="eyebrow">Tu personaje</p>
            <h2>{session.character.name}</h2>
            <p className="muted small">Mundo {session.character.worldId}</p>
            <div className="side-actions">
              <button type="button" className="primary small" onClick={() => navigate('chat')}>
                Abrir chat
              </button>
              <button type="button" className="ghost small" onClick={() => navigate('inventory')}>
                Inventario
              </button>
              <button type="button" className="ghost small" onClick={() => navigate('missions')}>
                Misiones
              </button>
              <Button size="sm" variant="secondary" onClick={() => navigate('institutions')}>
                Instituciones
              </Button>
            </div>
          </section>
          <section className="side-card side-card--note">
            <p className="eyebrow">Cómo probar con dos personas</p>
            <ol>
              <li>Abre esta web en dos navegadores o dos ventanas privadas.</li>
              <li>Crea una cuenta en cada una y verifica el correo local.</li>
              <li>En Gente, busca a la otra persona por su nombre de personaje o usuario.</li>
              <li>Envía la solicitud, acéptala y abran un privado.</li>
            </ol>
            <p className="tiny muted">
              El chat privado exige amistad bilateral. Los avisos nacionales son de solo lectura.
            </p>
          </section>
          <section className="side-card side-card--warning">
            <p className="eyebrow">Límites reales</p>
            <p className="small">
              Zona de prueba, no mapa de Cuba. El WebSocket es de una instancia. Los NPC y la
              economía siguen siendo sintéticos y auditables, no producción.
            </p>
          </section>
        </aside>
      </div>

      {toast !== null && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
