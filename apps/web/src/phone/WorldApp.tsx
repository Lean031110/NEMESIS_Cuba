import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type JSX } from 'react';
import type { AuthSession } from '../auth/authApi';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type {
  BarrioSnapshotView,
  ClockView,
  LifeSnapshot,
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
}

export function WorldApp({ api, session, active, onUnauthorized }: WorldAppProps): JSX.Element {
  const [clock, setClock] = useState<ClockView | null>(null);
  const [life, setLife] = useState<LifeSnapshot | null>(null);
  const [position, setPosition] = useState<PlayerStateView | null>(null);
  const [barrio, setBarrio] = useState<BarrioSnapshotView | null>(null);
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
      const [nextClock, nextLife, nextPosition, nextEvents, nextBarrio] = await Promise.all([
        api.clock(),
        api.life(),
        api.position(),
        api.events(12),
        api.barrio(),
      ]);
      setClock(nextClock);
      setLife(nextLife);
      setPosition(nextPosition);
      setEvents(nextEvents.items);
      setBarrio(nextBarrio);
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

  const currentLocation = useMemo(() => {
    if (barrio === null || position === null) return barrio?.currentLocation ?? null;
    let best = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const location of barrio.barrio.locations) {
      const distance = Math.round(Math.hypot(location.x - position.x, location.y - position.y));
      if (distance <= location.radius && distance < bestDistance) {
        best = location;
        bestDistance = distance;
      }
    }
    return best;
  }, [barrio, position]);

  async function visitCurrent(): Promise<void> {
    if (currentLocation === null) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const visit = await api.visitBarrio(currentLocation.id);
      const refreshed = await api.barrio();
      setBarrio(refreshed);
      setNotice(
        visit.replayed
          ? `Visita a ${visit.locationName} ya registrada (idempotente).`
          : `Visitaste ${visit.locationName}. Registro guardado en el servidor.`,
      );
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
        <p className="eyebrow">Barrio prototipo · no es el mapa canónico de Cuba</p>
        <h2>{barrio?.barrio.name ?? 'El mundo'}</h2>
        <p className="muted small">
          {barrio?.barrio.description ??
            'Posición, colisiones y tiempo los decide el servidor. El cliente solo envía intenciones de movimiento.'}
        </p>
      </section>

      {barrio !== null && (
        <section className="barrio-panel" data-testid="barrio-panel">
          <div className="panel-heading">
            <h3>Dónde estás</h3>
            <span className="tag">prototipo</span>
          </div>
          <p className="small">
            {currentLocation === null
              ? 'En la calle. Acércate a un punto marcado para interactuar.'
              : `Estás en ${currentLocation.name}.`}
          </p>
          <ul className="barrio-locations" data-testid="barrio-locations">
            {barrio.barrio.locations.map((location) => {
              const distance =
                position === null
                  ? null
                  : Math.round(Math.hypot(location.x - position.x, location.y - position.y));
              const inRange = currentLocation?.id === location.id;
              return (
                <li key={location.id} className={inRange ? 'is-current' : ''}>
                  <div>
                    <strong>{location.name}</strong>
                    <small>{location.description}</small>
                    <small>
                      {distance === null
                        ? ''
                        : inRange
                          ? `a ${distance} miliunidades · dentro del radio`
                          : `a ${distance} miliunidades · radio ${location.radius}`}
                    </small>
                  </div>
                  <button
                    type="button"
                    className={inRange ? 'primary small' : 'ghost small'}
                    disabled={busy || !inRange}
                    onClick={() => void visitCurrent()}
                  >
                    {inRange ? 'Visitar' : 'Acércate'}
                  </button>
                </li>
              );
            })}
          </ul>
          {barrio.recentVisits.length > 0 && (
            <p className="tiny muted">
              Última visita: {barrio.recentVisits[0]?.locationName} ·{' '}
              {relativeTime(
                new Date(barrio.recentVisits[0]?.visitedAtMs ?? Date.now()).toISOString(),
              )}
            </p>
          )}
        </section>
      )}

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

      <section className="game-panel">
        <Suspense fallback={<p className="muted small game-loading">Cargando zona de prueba…</p>}>
          <GameView
            api={movement}
            barrio={barrio?.barrio}
            active={active}
            onUnauthorized={onUnauthorized}
            onPosition={setPosition}
          />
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
