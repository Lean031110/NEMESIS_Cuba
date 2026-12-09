import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { getPrivateProfile, updatePrivateProfile } from '../auth/authApi';
import type { AuthSession, PrivateProfile } from '../auth/authApi';
import { ApiError } from '../api/client';
import { PhoneApi } from '../api/phoneApi';
import type { SocialSummary } from '../api/types';
import { ChatApp } from './ChatApp';
import { EconomyApp } from './EconomyApp';
import { HomeApp } from './HomeApp';
import { InventoryApp } from './InventoryApp';
import { MissionsApp } from './MissionsApp';
import { NotificationInboxApp } from './NotificationInboxApp';
import { ProfileApp } from './ProfileApp';
import { SocialApp } from './SocialApp';
import { WorldApp } from './WorldApp';
import { havanaTime } from './format';

type AppId =
  | 'home'
  | 'social'
  | 'chat'
  | 'world'
  | 'economy'
  | 'inventory'
  | 'missions'
  | 'profile'
  | 'notifications'
  | 'settings';

const DOCK: readonly { id: AppId; label: string; icon: string }[] = [
  { id: 'home', label: 'Inicio', icon: '⌂' },
  { id: 'social', label: 'Gente', icon: '◎' },
  { id: 'chat', label: 'Chat', icon: '✉' },
  { id: 'world', label: 'Mundo', icon: '⌖' },
  { id: 'economy', label: 'Cartera', icon: '$' },
  { id: 'inventory', label: 'Inventario', icon: '▣' },
  { id: 'missions', label: 'Misiones', icon: '★' },
  { id: 'profile', label: 'Perfil', icon: '☺' },
  { id: 'notifications', label: 'Avisos', icon: '🔔' },
  { id: 'settings', label: 'Ajustes', icon: '⚙' },
];

const TITLES: Record<AppId, string> = {
  home: 'NÉMESIS CUBA',
  social: 'Gente',
  chat: 'Mensajes',
  world: 'El mundo',
  economy: 'Economía',
  inventory: 'Inventario',
  missions: 'Misiones',
  profile: 'Perfil',
  notifications: 'Avisos',
  settings: 'Ajustes',
};

export interface PhoneShellProps {
  readonly session: AuthSession;
  readonly onSignOut: () => void;
}

export function PhoneShell({ session, onSignOut }: PhoneShellProps): JSX.Element {
  const api = useMemo(
    () =>
      new PhoneApi({
        worldId: session.character.worldId,
        characterId: session.character.characterId,
        onUnauthorized: onSignOut,
      }),
    [onSignOut, session.character.characterId, session.character.worldId],
  );
  const [app, setApp] = useState<AppId>('home');
  const appRef = useRef<AppId>('home');
  appRef.current = app;
  const [worldMounted, setWorldMounted] = useState(false);
  const [chatTarget, setChatTarget] = useState<string | null>(null);
  const [summary, setSummary] = useState<SocialSummary | null>(null);
  const [unread, setUnread] = useState(0);
  const [notificationUnread, setNotificationUnread] = useState(0);
  const [privateProfile, setPrivateProfile] = useState<PrivateProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [clock, setClock] = useState(() => havanaTime());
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
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onSignOut();
      // El resumen es una ayuda visual; las apps muestran su propio error.
    }
  }, [api, onSignOut]);

  useEffect(() => {
    void refreshSummary();
    const timer = setInterval(() => setClock(havanaTime()), 30_000);
    return () => clearInterval(timer);
  }, [refreshSummary]);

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

  const navigate = useCallback((next: AppId): void => {
    if (next === 'world') setWorldMounted(true);
    setApp(next);
  }, []);

  const openAction = useCallback(
    (url: string): void => {
      let parsed: URL;
      try {
        parsed = new URL(url, window.location.origin);
      } catch {
        setToast('No se pudo abrir el origen de la notificación.');
        return;
      }
      const path = parsed.pathname.replace(/^\/phone\/?/, '').replace(/\/$/, '');
      const conversation = parsed.searchParams.get('conversation');
      if (path === 'chat' && conversation !== null) {
        setChatTarget(conversation);
        setApp('chat');
        return;
      }
      const destinations: Record<string, AppId> = {
        home: 'home',
        social: 'social',
        chat: 'chat',
        world: 'world',
        economy: 'economy',
        inventory: 'inventory',
        missions: 'missions',
        profile: 'profile',
        notifications: 'notifications',
        settings: 'settings',
      };
      const destination = destinations[path];
      if (destination !== undefined) {
        navigate(destination);
        return;
      }
      setToast('Este aviso no tiene una pantalla asociada todavía.');
    },
    [navigate],
  );

  const consumeTarget = useCallback((): void => {
    setChatTarget(null);
  }, []);

  useEffect(() => {
    if (app !== 'settings') return undefined;
    let cancelled = false;
    setProfileError(null);
    void getPrivateProfile()
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          if (result.status === 401) onSignOut();
          else setProfileError('No se pudieron cargar tus datos privados.');
          return;
        }
        setPrivateProfile(result.data);
        setFullName(result.data.fullName ?? '');
        setPhone(result.data.phone ?? '');
      })
      .catch(() => {
        if (!cancelled) setProfileError('No se pudieron cargar tus datos privados.');
      });
    return () => {
      cancelled = true;
    };
  }, [app, onSignOut]);

  async function savePrivateProfile(): Promise<void> {
    setProfileBusy(true);
    setProfileError(null);
    setProfileNotice(null);
    try {
      const result = await updatePrivateProfile({
        fullName: fullName.trim() === '' ? null : fullName.trim(),
        phone: phone.trim() === '' ? null : phone.trim(),
      });
      if (!result.ok) {
        setProfileError(
          result.status === 401
            ? 'Tu sesión caducó.'
            : result.error === 'invalid_request'
              ? 'Revisa el nombre y el teléfono.'
              : 'No se pudieron guardar los datos privados.',
        );
        if (result.status === 401) onSignOut();
        return;
      }
      setPrivateProfile(result.data);
      setProfileNotice('Datos privados guardados. Solo tú los ves.');
    } catch {
      setProfileError('No se pudieron guardar los datos privados.');
    } finally {
      setProfileBusy(false);
    }
  }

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
        .catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 401) onSignOut();
        });
    };
    // El chat abierto ya reporta el contador exacto; este sondeo mantiene el
    // badge cuando otra app está visible y no compite cada pocos segundos.
    refreshUnread();
    const timer = setInterval(refreshUnread, 15_000);
    return () => clearInterval(timer);
  }, [api, onSignOut]);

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
            <span className="phone__battery">100%</span>
          </div>

          <div className="phone__screen">
            {app === 'home' && (
              <HomeApp
                api={api}
                session={session}
                summary={summary}
                onNavigate={navigate}
                onCopyId={copyId}
              />
            )}
            {app === 'social' && (
              <SocialApp
                api={api}
                session={session}
                onOpenChat={openChat}
                onCopyId={copyId}
                onSummary={onSummary}
              />
            )}
            {app === 'chat' && (
              <ChatApp
                api={api}
                session={session}
                targetId={chatTarget}
                onTargetConsumed={consumeTarget}
                onUnread={setUnread}
                onSessionRevoked={onSignOut}
              />
            )}
            {worldMounted && (
              <div className="keepalive" hidden={app !== 'world'} data-testid="world-keepalive">
                <WorldApp
                  api={api}
                  session={session}
                  active={app === 'world'}
                  onUnauthorized={onSignOut}
                />
              </div>
            )}
            {app === 'economy' && <EconomyApp api={api} onChanged={() => void refreshSummary()} />}
            {app === 'inventory' && <InventoryApp api={api} />}
            {app === 'missions' && (
              <MissionsApp api={api} onChanged={() => void refreshSummary()} />
            )}
            {app === 'profile' && <ProfileApp api={api} session={session} onCopyId={copyId} />}
            {app === 'notifications' && (
              <NotificationInboxApp
                worldId={session.character.worldId}
                onUnauthorized={onSignOut}
                onOpenAction={openAction}
                onUnread={setNotificationUnread}
              />
            )}
            {app === 'settings' && (
              <div className="app-scroll settings-app" data-testid="settings-app">
                <p className="eyebrow">Cuenta</p>
                <h2>Ajustes</h2>
                <p className="muted small">
                  {session.account.username} · personaje {session.character.name}
                </p>
                <p className="muted small">
                  Mundo {session.character.worldId} · ID {session.character.characterId}
                </p>
                <section className="private-profile" data-testid="private-profile">
                  <h3>Identidad privada</h3>
                  <p className="muted tiny">
                    Tu nombre de usuario y tu personaje son públicos. El correo, el nombre completo
                    y el teléfono solo los ves tú y no aparecen en el perfil público.
                  </p>
                  {profileError !== null && <p className="inline-error">{profileError}</p>}
                  {profileNotice !== null && <p className="inline-notice">{profileNotice}</p>}
                  <label>
                    Correo
                    <input
                      value={privateProfile?.email ?? session.account.email}
                      readOnly
                      data-testid="private-email"
                    />
                  </label>
                  <p className="tiny muted">
                    {privateProfile?.emailVerified === true
                      ? 'Correo verificado.'
                      : 'Correo pendiente de verificación.'}
                  </p>
                  <label>
                    Nombre completo (opcional)
                    <input
                      value={fullName}
                      maxLength={120}
                      autoComplete="name"
                      data-testid="private-full-name"
                      onChange={(event) => setFullName(event.target.value)}
                    />
                  </label>
                  <label>
                    Teléfono (opcional)
                    <input
                      value={phone}
                      maxLength={32}
                      autoComplete="tel"
                      inputMode="tel"
                      data-testid="private-phone"
                      onChange={(event) => setPhone(event.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="primary small"
                    disabled={profileBusy}
                    onClick={() => void savePrivateProfile()}
                  >
                    {profileBusy ? 'Guardando…' : 'Guardar datos privados'}
                  </button>
                </section>
                <div className="side-actions">
                  <button
                    type="button"
                    className="primary small"
                    onClick={() => navigate('profile')}
                  >
                    Ver perfil
                  </button>
                  <button
                    type="button"
                    className="ghost small"
                    onClick={() => navigate('notifications')}
                  >
                    Preferencias de avisos
                  </button>
                  <button type="button" className="ghost small danger" onClick={onSignOut}>
                    Cerrar sesión
                  </button>
                </div>
                <p className="tiny muted">
                  El correo y los datos privados no se muestran en la identidad pública.
                </p>
              </div>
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
                {item.id === 'notifications' && notificationUnread > 0 && (
                  <i className="dock-badge" data-testid="notification-badge">
                    {notificationUnread > 99 ? '99+' : notificationUnread}
                  </i>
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
