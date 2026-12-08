import { useEffect, useMemo, useState } from 'react';
import { AuthPanel } from './auth/AuthPanel';
import { getSession, logout, type AuthSession } from './auth/authApi';
import { GameView } from './game/GameView';
import { HttpMovementApi } from './game/httpMovementApi';
import { NotificationProvider } from './notifications/NotificationCenter';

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

/**
 * Recorrido completo del jugador: registro, verificación, sesión, mundo y
 * cierre de sesión. La sesión es una cookie HttpOnly; al recargar se recupera
 * con `GET /auth/session` y la posición viene de PostgreSQL.
 */
export default function App() {
  const [session, setSession] = useState<SessionState>(undefined);
  const [token, setToken] = useState(() => readToken());

  useEffect(() => {
    void getSession().then((result) => {
      setSession(result.ok ? result.data : null);
    });
  }, []);

  const api = useMemo(() => {
    if (session === undefined || session === null) {
      return null;
    }
    return new HttpMovementApi({
      baseUrl: import.meta.env['VITE_API_URL'] ?? '',
      worldId: session.character.worldId,
    });
  }, [session]);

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
      <main className="app">
        <header>
          <h1>NÉMESIS CUBA</h1>
          <p className="subtitle">
            Primera experiencia jugable · zona TEST_ONLY (no es el mapa de Cuba ni un valor de
            producción)
          </p>
        </header>

        {session === undefined && <p className="loading">Recuperando sesión…</p>}

        {session === null && <AuthPanel token={token} onAuthenticated={authenticated} />}

        {session !== null && session !== undefined && api !== null && (
          <>
            <div className="session-bar">
              <span data-testid="session-user">
                {session.account.username} · personaje {session.character.name}
              </span>
              <button type="button" onClick={() => void signOut()} data-testid="logout-button">
                Cerrar sesión
              </button>
            </div>
            <GameView
              key={session.character.characterId}
              api={api}
              worldId={session.character.worldId}
              onUnauthorized={signedOut}
            />
          </>
        )}

        <aside className="notes">
          <h2>Qué decide el servidor</h2>
          <ul>
            <li>Posición, velocidad, tiempo transcurrido, límites y colisiones.</li>
            <li>Versión optimista (`If-Match` fuerte) y secuencia de entrada.</li>
            <li>Idempotencia de cada intención (`Idempotency-Key`).</li>
            <li>Tu personaje: el `playerId` sale de la sesión, nunca del cliente.</li>
          </ul>
        </aside>
      </main>
    </NotificationProvider>
  );
}
