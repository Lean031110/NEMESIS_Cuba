import { useCallback, useEffect, useMemo, useState, type JSX } from 'react';
import { onboardingApi } from '../character/onboardingApi';
import type { CharacterAppearance } from '@nemesis/domain';
import { useRouter } from '../app/router';
import { ROUTES } from '../app/routes';
import type { AuthSession } from '../auth/authApi';
import { HttpPlayerStatusApi } from '../player/playerStatusApi';
import { PlayerStatusPanel } from '../player/PlayerStatusPanel';
import { ActionLink } from '../app/components/ActionLink';
import { ErrorBoundary } from '../ui';
import { GameView } from './GameView';
import { HttpMovementApi } from './httpMovementApi';

const playerStatusApi = new HttpPlayerStatusApi();

/**
 * Superficie del mundo jugable. Es el único punto que importa Phaser, y solo
 * se carga después de autenticar y entrar a `/juego`.
 */
export function GameSurface({
  session,
  onUnauthorized,
}: {
  readonly session: AuthSession;
  readonly onUnauthorized: () => void;
}): JSX.Element {
  const { navigate } = useRouter();
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [appearance, setAppearance] = useState<CharacterAppearance | null>(null);

  useEffect(() => {
    let active = true;
    void onboardingApi.load(session.character.worldId).then((result) => {
      if (!active) return;
      setNeedsOnboarding(result.ok && !result.data.completed);
      setAppearance(result.ok ? result.data.appearance : null);
    });
    return () => {
      active = false;
    };
  }, [session.character.worldId]);

  const api = useMemo(
    () =>
      new HttpMovementApi({
        baseUrl: import.meta.env['VITE_API_URL'] ?? '',
        worldId: session.character.worldId,
      }),
    [session.character.worldId],
  );

  const unauthorized = useCallback((): void => {
    onUnauthorized();
    navigate(ROUTES.login, { replace: true });
  }, [navigate, onUnauthorized]);

  return (
    <div className="game-surface">
      {needsOnboarding && (
        <div className="game-banner" role="status">
          <span>
            Tu personaje todavía no tiene nombre visible, apariencia ni origen confirmados.
          </span>
          <ActionLink size="sm" variant="primary" to={ROUTES.onboarding}>
            Completar configuración
          </ActionLink>
        </div>
      )}
      <div className="game-layout">
        <div className="game-layout__main">
          <ErrorBoundary title="No se pudo cargar el mundo">
            <GameView
              key={session.character.characterId}
              api={api}
              appearance={appearance}
              onUnauthorized={unauthorized}
            />
          </ErrorBoundary>
        </div>
        <aside className="game-layout__aside" aria-label="Panel del jugador">
          <PlayerStatusPanel
            api={playerStatusApi}
            worldId={session.character.worldId}
            onUnauthorized={unauthorized}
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
  );
}
