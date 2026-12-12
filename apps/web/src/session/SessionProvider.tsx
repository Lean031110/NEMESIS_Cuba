/**
 * Sesión única de la aplicación.
 *
 * `undefined` significa «todavía no sé»; `null`, «sin sesión». La sesión se
 * restaura con `GET /auth/session` y vive en una cookie HttpOnly: este módulo
 * nunca toca `localStorage` ni lee el token de sesión.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import { errorMessage, getSession, logout, type AuthSession } from '../auth/authApi';
import { startPresence } from './presenceClient';

export type SessionState = AuthSession | null | undefined;

interface SessionValue {
  readonly session: SessionState;
  readonly setSession: (session: AuthSession | null) => void;
  readonly refresh: () => Promise<AuthSession | null>;
  readonly signOut: () => Promise<void>;
  readonly signingOut: boolean;
  readonly movementSignal: AbortSignal;
  readonly signOutError: string | null;
  readonly clearSignOutError: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { readonly children: ReactNode }): JSX.Element {
  const [session, setSessionState] = useState<SessionState>(undefined);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const signOutInFlight = useRef(false);
  const [movementLifetime, setMovementLifetime] = useState(() => new AbortController());
  const movement = useRef(movementLifetime);
  const movementSignal = movementLifetime.signal;

  useEffect(() => {
    let active = true;
    void getSession()
      .then((result) => {
        if (!active) return;
        setSessionState(result.ok ? result.data : null);
      })
      .catch(() => {
        if (active) setSessionState(null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (session === null || session === undefined) return;
    const presence = startPresence(session.character.worldId);
    return () => presence.stop();
  }, [session]);

  const setSession = useCallback((next: AuthSession | null): void => {
    setSignOutError(null);
    setSessionState(next);
  }, []);

  const refresh = useCallback(async (): Promise<AuthSession | null> => {
    const result = await getSession();
    const next = result.ok ? result.data : null;
    setSessionState(next);
    return next;
  }, []);

  const clearSignOutError = useCallback((): void => setSignOutError(null), []);

  const signOut = useCallback(async (): Promise<void> => {
    if (signOutInFlight.current) return;
    signOutInFlight.current = true;
    // Stop both pending reads and late Phaser mounts before the server revokes the cookie.
    movement.current.abort();
    setSigningOut(true);
    setSignOutError(null);
    try {
      const result = await logout();
      // Solo se limpia la sesión local si el servidor revocó la cookie. Un fallo
      // de red o de CSRF no debe aparentar un cierre de sesión que no ocurrió.
      if (result.ok || result.status === 401) {
        setSessionState(null);
        return;
      }
      setSignOutError(errorMessage(result.error));
    } catch {
      setSignOutError(errorMessage('transport'));
    } finally {
      movement.current = new AbortController();
      setMovementLifetime(movement.current);
      signOutInFlight.current = false;
      setSigningOut(false);
    }
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      session,
      setSession,
      refresh,
      signOut,
      signingOut,
      movementSignal,
      signOutError,
      clearSignOutError,
    }),
    [
      session,
      setSession,
      refresh,
      signOut,
      signingOut,
      movementSignal,
      signOutError,
      clearSignOutError,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const context = useContext(SessionContext);
  if (context === null) {
    throw new Error('useSession debe usarse dentro de SessionProvider');
  }
  return context;
}
