import { useEffect, useState } from 'react';
import { PageLayout } from '../../../packages/design-system';
import { AuthPanel } from './auth/AuthPanel';
import { getSession, logout, type AuthSession } from './auth/authApi';
import { NotificationProvider } from './notifications/NotificationCenter';
import { PhoneShell } from './phone/PhoneShell';

type SessionState = AuthSession | null | undefined;

function readToken(): { kind: 'verify' | 'reset'; value: string } | null {
  const params = new URLSearchParams(window.location.search);
  const verify = params.get('verify');
  if (verify !== null && verify !== '') {
    return { kind: 'verify', value: verify };
  }
  const reset = params.get('reset');
  if (reset !== null && reset !== '') {
    return { kind: 'reset', value: reset };
  }
  return null;
}

export default function App() {
  const [session, setSession] = useState<SessionState>(undefined);
  const [token, setToken] = useState(() => readToken());

  useEffect(() => {
    void getSession().then((result) => {
      setSession(result.ok ? result.data : null);
    });
  }, []);

  function authenticated(next: AuthSession): void {
    setSession(next);
    setToken(null);
    window.history.replaceState({}, '', '/');
  }

  function signedOut(): void {
    setSession(null);
    setToken(null);
    window.history.replaceState({}, '', '/');
  }

  async function signOut(): Promise<void> {
    await logout();
    signedOut();
  }

  return (
    <NotificationProvider>
      <PageLayout className="app app--portal">
        {session === undefined && <p className="loading">Recuperando sesión…</p>}
        {session === null && <AuthPanel token={token} onAuthenticated={authenticated} />}
        {session !== null && session !== undefined && (
          <PhoneShell
            key={session.character.characterId}
            session={session}
            onSignOut={() => void signOut()}
            onUnauthorized={signedOut}
          />
        )}
      </PageLayout>
    </NotificationProvider>
  );
}
