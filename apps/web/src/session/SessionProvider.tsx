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
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import { getSession, logout, type AuthSession } from '../auth/authApi';
import { startPresence } from './presenceClient';

export type SessionState = AuthSession | null | undefined;

interface SessionValue {
  readonly session: SessionState;
  readonly setSession: (session: AuthSession | null) => void;
  readonly refresh: () => Promise<AuthSession | null>;
  readonly signOut: () => Promise<void>;
  readonly signingOut: boolean;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { readonly children: ReactNode }): JSX.Element {
  const [session, setSessionState] = useState<SessionState>(undefined);
  const [signingOut, setSigningOut] = useState(false);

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
    setSessionState(next);
  }, []);

  const refresh = useCallback(async (): Promise<AuthSession | null> => {
    const result = await getSession();
    const next = result.ok ? result.data : null;
    setSessionState(next);
    return next;
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setSessionState(null);
      setSigningOut(false);
    }
  }, []);

  const value = useMemo<SessionValue>(
    () => ({ session, setSession, refresh, signOut, signingOut }),
    [session, setSession, refresh, signOut, signingOut],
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
