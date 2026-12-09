import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type JSX } from 'react';
import type { AuthSession } from '../auth/authApi';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type {
  ClockView,
  LifeSnapshot,
  NeighborhoodView,
  PlayerStateView,
  WorldEventView,
} from '../api/types';
import { HttpMovementApi } from '../game/httpMovementApi';
import { havanaTime, relativeTime } from './format';

const GameView = lazy(() =>
  import('../game/GameView').then((module) => ({ default: module.GameView })),
);

export interface WorldAppProps {
  readonly api: PhoneApi;
  readonly session: AuthSession;
  readonly active: boolean;
  readonly onUnauthorized: () => void;
  readonly onNavigate: (app: 'social' | 'chat' | 'economy' | 'missions' | 'profile') => void;
}

export function WorldApp({
  api,
  session,
  active,
  onUnauthorized,
  onNavigate,
}: WorldAppProps): JSX.Element {
  const [clock, setClock] = useState<ClockView | null>(null);
  const [life, setLife] = useState<LifeSnapshot | null>(null);
  const [position, setPosition] = useState<PlayerStateView | null>(null);
  const [neighborhood, setNeighborhood] = useState<NeighborhoodView | null>(null);
  const [events, setEvents] = useState<WorldEventView[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const movement = useMemo(
    () =>
      new HttpMovementApi({
        baseUrl: import.meta.env['VITE_API_URL'] ?? '',
        worldId: session.character.worldId,
      }),
    [session.character.worldId],
  );

  const load = useCallback(async (): Promise<void> => {
    try {
      const [nextClock, nextLife, nextPosition, nextNeighborhood, nextEvents] = await Promise.all([
        api.clock(),
        api.life(),
        api.position(),
        api.neighborhood(),
        api.events(12),
      ]);
      setClock(nextClock);
      setLife(nextLife);
      setPosition(nextPosition);
      setNeighborhood(nextNeighborhood);
      setEvents(nextEvents.items);
    } catch (caught) {
      setError(errorLabel(caught));
    }
  }, [api]);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  const siestaActive =
    life?.siesta !== null && life?.siesta !== undefined && Date.now() < life.siesta.endsAtMs;

  useEffect(() => {
    if (!siestaActive) return undefined;
    const timer = setInterval(() => void load(), 1000);
    return () => clearInterval(timer);
  }, [siestaActive, load]);

  async function rest(): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await api.rest();
      setLife(next);
      setNotice('Siesta iniciada: 30 segundos de recuperación parcial. El mundo sigue su reloj.');
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(false);
    }
  }

  const siestaSeconds =
    siestaActive && life?.siesta !== null && life?.siesta !== undefined
      ? Math.max(0, Math.ceil((life.siesta.endsAtMs - Date.now()) / 1000))
      : null;

  return (
    <div className="app-scroll world-app" data-testid="world-app">
      <section className="page-heading">
        <p className="eyebrow">Zona de prueba · no es el mapa de Cuba</p>
        <h2>El mundo</h2>
        <p className="muted small">
          Posición, colisiones y tiempo los decide el servidor. El cliente solo envía intenciones de
          movimiento.
        </p>
      </section>

      {error !== null && <p className="inline-error">{error}</p>}
      {notice !== null && <p className="inline-notice">{notice}</p>}

      <section className="world-stats">
        <article>
          <span>Hora del mundo</span>
          <strong>
            {clock === null ? '—' : new Date(clock.worldTimeMs).toLocaleTimeString('es-CU')}
          </strong>
          <small>La Habana {havanaTime()}</small>
        </article>
        <article>
          <span>Posición</span>
          <strong>
            {position === null
              ? '—'
              : `${Math.round(position.x / 1000)}, ${Math.round(position.y / 1000)}`}
          </strong>
          <small>versión {position?.version ?? '—'}</small>
        </article>
        <article>
          <span>Energía / saciedad</span>
          <strong>
            {life === null ? '—' : `${Math.round(life.energy)} / ${Math.round(life.hunger)}`}
          </strong>
          <small>ánimo {life?.mood ?? '—'}</small>
        </article>
      </section>

      <section className="rest-card">
        <div>
          <strong>Tomar una siesta</strong>
          <p className="muted small">
            {siestaSeconds === null
              ? '30 segundos. Recupera energía parcial y detiene tu tiempo de personaje.'
              : `Descansando… quedan ${siestaSeconds} s.`}
          </p>
        </div>
        <button
          type="button"
          className="primary"
          disabled={busy || siestaSeconds !== null}
          onClick={() => void rest()}
        >
          {siestaSeconds === null ? 'Descansar' : 'En siesta'}
        </button>
      </section>

      {neighborhood !== null && (
        <section className="panel neighborhood-places" data-testid="neighborhood-places">
          <div className="panel-heading">
            <h3>{neighborhood.name}</h3>
            <span className="tag">{neighborhood.municipality}</span>
          </div>
          <p className="muted small">
            Barrio ficticio de la primera experiencia jugable. Camina por la calle y entra a los
            lugares desde el teléfono.
          </p>
          <ul className="neighborhood-place-list">
            {neighborhood.places.map((place) => (
              <li key={place.id}>
                <div>
                  <strong>{place.name}</strong>
                  <small>{place.description}</small>
                </div>
                <button type="button" className="ghost small" onClick={() => onNavigate(place.app)}>
                  {place.actionLabel}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="game-panel">
        <Suspense fallback={<p className="muted small game-loading">Cargando zona de prueba…</p>}>
          <GameView api={movement} active={active} onUnauthorized={onUnauthorized} />
        </Suspense>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h3>Últimos eventos</h3>
          <span className="tag">{events.length}</span>
        </div>
        {events.length === 0 && <p className="muted small">Todavía no hay eventos registrados.</p>}
        <ul className="event-list">
          {events.map((event) => (
            <li key={event.id}>
              <span>{event.type}</span>
              <small>{relativeTime(event.recordedAt)}</small>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
