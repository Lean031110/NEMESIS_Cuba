import { lazy, Suspense, useEffect, useMemo, useState, type JSX } from 'react';
import { AuthPanel } from './auth/AuthPanel';
import { getSession, logout, type AuthSession } from './auth/authApi';
import { characterApi } from './character/characterApi';
import { HttpMovementApi } from './game/httpMovementApi';
import { HttpPlayerStatusApi } from './player/playerStatusApi';
import { PlayerStatusPanel } from './player/PlayerStatusPanel';
import { Button, ErrorBoundary, Spinner } from './ui';

type SessionState = AuthSession | null | undefined;

// Phaser pesa más que toda la interfaz: se carga solo después de entrar.
const GameView = lazy(async () => {
  const module = await import('./game/GameView');
  return { default: module.GameView };
});

const CharacterPage = lazy(async () => {
  const module = await import('./character/CharacterPage');
  return { default: module.CharacterPage };
});

const playerStatusApi = new HttpPlayerStatusApi();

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

function SessionLoading(): JSX.Element {
  return (
    <div className="session-loading" role="status" aria-live="polite">
      <Spinner label="Recuperando sesión" />
      <p>Recuperando tu sesión y tu personaje…</p>
    </div>
  );
}

function GameLoading(): JSX.Element {
  return (
    <div className="game-loading" role="status" aria-live="polite">
      <Spinner label="Cargando el mundo" />
      <p>Cargando la escena del mundo…</p>
    </div>
  );
}

function CharacterLoading(): JSX.Element {
  return (
    <div className="game-loading" role="status" aria-live="polite">
      <Spinner label="Cargando Mi personaje" />
      <p>Cargando tu perfil e inventario…</p>
    </div>
  );
}

/**
 * Recorrido completo del jugador: registro, verificación, sesión, mundo y
 * cierre de sesión. La sesión es una cookie HttpOnly; al recargar se recupera
 * con `GET /auth/session` y la posición viene de PostgreSQL.
 */
export default function App(): JSX.Element {
  const [session, setSession] = useState<SessionState>(undefined);
  const [token, setToken] = useState(() => readToken());
  const [signingOut, setSigningOut] = useState(false);
  const [view, setView] = useState<'world' | 'character'>('world');
  const [characterVisited, setCharacterVisited] = useState(false);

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
    setView('world');
    setCharacterVisited(false);
    window.history.replaceState({}, '', '/');
  }

  function signedOut(): void {
    setSession(null);
    setToken(null);
    setView('world');
    setCharacterVisited(false);
    window.history.replaceState({}, '', '/');
  }

  function openCharacter(): void {
    setCharacterVisited(true);
    setView('character');
  }

  async function signOut(): Promise<void> {
    if (signingOut) {
      return;
    }
    setSigningOut(true);
    try {
      await logout();
    } finally {
      signedOut();
      setSigningOut(false);
    }
  }

  const activeSession = session === undefined ? null : session;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Saltar al contenido
      </a>

      <header className="app-header">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">
            NC
          </span>
          <div className="brand__copy">
            <h1 className="brand__title">NÉMESIS CUBA</h1>
            <p className="brand__subtitle">Simulación de vida cubana · prototipo</p>
          </div>
        </div>

        {activeSession !== null && (
          <div className="session-bar">
            <span data-testid="session-user">
              {activeSession.account.username} · personaje {activeSession.character.name}
            </span>
            <Button
              size="sm"
              variant="secondary"
              loading={signingOut}
              onClick={() => void signOut()}
              data-testid="logout-button"
            >
              Cerrar sesión
            </Button>
          </div>
        )}
      </header>

      <main id="main-content" className="app-main">
        {session === undefined && <SessionLoading />}

        {session === null && <AuthPanel token={token} onAuthenticated={authenticated} />}

        {activeSession !== null && api !== null && (
          <>
            <nav className="app-nav" aria-label="Secciones del juego">
              <Button
                size="sm"
                variant={view === 'world' ? 'secondary' : 'quiet'}
                className="app-nav__button"
                aria-current={view === 'world' ? 'page' : undefined}
                onClick={() => setView('world')}
                data-testid="nav-world"
              >
                Mundo
              </Button>
              <Button
                size="sm"
                variant={view === 'character' ? 'secondary' : 'quiet'}
                className="app-nav__button"
                aria-current={view === 'character' ? 'page' : undefined}
                onClick={openCharacter}
                data-testid="nav-character"
              >
                Mi personaje
              </Button>
            </nav>

            <div className="app-view" hidden={view !== 'world'}>
              <div className="game-layout">
                <div className="game-layout__main">
                  <ErrorBoundary title="No se pudo cargar el mundo">
                    <Suspense fallback={<GameLoading />}>
                      <GameView
                        key={activeSession.character.characterId}
                        api={api}
                        onUnauthorized={signedOut}
                      />
                    </Suspense>
                  </ErrorBoundary>
                </div>

                <aside className="game-layout__aside" aria-label="Panel del jugador">
                  <PlayerStatusPanel
                    api={playerStatusApi}
                    worldId={activeSession.character.worldId}
                    onUnauthorized={signedOut}
                  />

                  <details className="protocol-note">
                    <summary>Qué decide el servidor</summary>
                    <ul>
                      <li>Posición, velocidad, tiempo transcurrido, límites y colisiones.</li>
                      <li>Versión optimista (`If-Match` fuerte) y secuencia de entrada.</li>
                      <li>Idempotencia de cada intención (`Idempotency-Key`).</li>
                      <li>Tu personaje: el `playerId` sale de la sesión, nunca del cliente.</li>
                      <li>Saldos, precios, energía e inventario: la UI solo los presenta.</li>
                    </ul>
                  </details>
                </aside>
              </div>
            </div>

            {characterVisited && (
              <div className="app-view" hidden={view !== 'character'}>
                <ErrorBoundary title="No se pudo cargar Mi personaje">
                  <Suspense fallback={<CharacterLoading />}>
                    <CharacterPage
                      profileApi={characterApi}
                      inventoryApi={characterApi}
                      worldId={activeSession.character.worldId}
                      onUnauthorized={signedOut}
                    />
                  </Suspense>
                </ErrorBoundary>
              </div>
            )}
          </>
        )}
      </main>

      <footer className="app-footer">
        <span>Fase A · prototipo</span>
        <span>Zona TEST_ONLY, no es el mapa de Cuba</span>
      </footer>
    </div>
  );
}
