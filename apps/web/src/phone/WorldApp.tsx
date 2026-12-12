import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type JSX } from 'react';
import type { AuthSession } from '../auth/authApi';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type {
  ClockView,
  LifeSnapshot,
  NeighborhoodView,
  NpcView,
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
  readonly sessionSignal?: AbortSignal;
  readonly onUnauthorized: () => void;
  readonly onNavigate: (
    app: 'home' | 'social' | 'chat' | 'economy' | 'missions' | 'profile',
  ) => void;
}

function latestClock(old: ClockView | null, next: ClockView): ClockView {
  return old &&
    (old.version > next.version ||
      (old.version === next.version && old.worldTimeMs > next.worldTimeMs))
    ? old
    : next;
}

export function WorldApp({
  api,
  session,
  active,
  sessionSignal,
  onUnauthorized,
  onNavigate,
}: WorldAppProps): JSX.Element {
  const [clock, setClock] = useState<ClockView | null>(null);
  const [life, setLife] = useState<LifeSnapshot | null>(null);
  const [position, setPosition] = useState<PlayerStateView | null>(null);
  const [neighborhood, setNeighborhood] = useState<NeighborhoodView | null>(null);
  const [events, setEvents] = useState<WorldEventView[]>([]);
  const [npcs, setNpcs] = useState<NpcView[]>([]);
  const [selectedNpc, setSelectedNpc] = useState<NpcView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const movement = useMemo(
    () =>
      new HttpMovementApi({
        baseUrl: import.meta.env['VITE_API_URL'] ?? '',
        worldId: session.character.worldId,
        sessionSignal,
      }),
    [sessionSignal, session.character.worldId],
  );

  const confirmPosition = useCallback((next: PlayerStateView) => {
    setPosition((old) =>
      old &&
      old.worldId === next.worldId &&
      old.playerId === next.playerId &&
      old.version > next.version
        ? old
        : next,
    );
  }, []);
  const load = useCallback(async (): Promise<void> => {
    try {
      const [nextClock, nextLife, nextPosition, nextNeighborhood, nextEvents, nextNpcs] =
        await Promise.all([
          api.clock(),
          api.life(),
          api.position(sessionSignal),
          api.neighborhood(),
          api.events(12),
          api.npcs(),
        ]);
      if (sessionSignal?.aborted) return;
      setClock((old) => latestClock(old, nextClock));
      setLife((old) => (old && old.version > nextLife.version ? old : nextLife));
      confirmPosition(nextPosition);
      setNeighborhood(nextNeighborhood);
      setEvents(nextEvents.items);
      setNpcs(nextNpcs.items);
      setSelectedNpc((current) =>
        current === null
          ? null
          : (nextNpcs.items.find((npc) => npc.npcId === current.npcId) ?? null),
      );
    } catch (caught) {
      if (!sessionSignal?.aborted) setError(errorLabel(caught));
    }
  }, [api, confirmPosition, sessionSignal]);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => {
      void api
        .npcs()
        .then((next) => {
          setNpcs(next.items);
          setSelectedNpc((current) =>
            current === null
              ? null
              : (next.items.find((npc) => npc.npcId === current.npcId) ?? null),
          );
        })
        .catch(() => undefined);
    }, 5_000);
    return () => clearInterval(timer);
  }, [active, api]);

  const siestaActive =
    life?.siesta !== null && life?.siesta !== undefined && Date.now() < life.siesta.endsAtMs;

  useEffect(() => {
    if (!active) return undefined;
    let mounted = true;
    let pending = false;
    const timer = setInterval(
      async () => {
        if (pending || document.hidden) return;
        pending = true;
        try {
          await Promise.allSettled([
            api.life().then((next) => {
              if (mounted) setLife((old) => (old && old.version > next.version ? old : next));
            }),
            api.clock().then((next) => {
              if (mounted) setClock((old) => latestClock(old, next));
            }),
          ]);
        } catch {
          /* Retry on the next poll; keep the last confirmed state. */
        } finally {
          pending = false;
        }
      },
      siestaActive ? 1000 : 5000,
    );
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [active, siestaActive, api]);

  async function rest(): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await api.rest();
      setLife((old) => (old && old.version > next.version ? old : next));
      setNotice('Siesta iniciada: 30 segundos de recuperación parcial. El mundo sigue su reloj.');
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(false);
    }
  }

  const currentPlace =
    position === null || neighborhood === null
      ? null
      : (neighborhood.places.find((place) => {
          const dx = place.x - position.x;
          const dy = place.y - position.y;
          return Math.sqrt(dx * dx + dy * dy) <= place.radius;
        }) ?? null);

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
          <strong data-testid="world-clock-display">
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
        <article
          className={
            life !== null && (life.energy <= 25 || life.hunger <= 25) ? 'is-low' : undefined
          }
          data-testid="world-vitals"
        >
          <span>Energía / saciedad</span>
          <strong>
            {life === null ? '—' : `${Math.round(life.energy)} / ${Math.round(life.hunger)}`}
          </strong>
          <small>
            ánimo {life?.mood ?? '—'}
            {life !== null && (life.energy <= 25 || life.hunger <= 25) ? ' · ¡atención!' : ''}
          </small>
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
        <Suspense fallback={<p className="muted small game-loading">Cargando el barrio…</p>}>
          <GameView
            api={movement}
            onPosition={confirmPosition}
            active={active}
            onUnauthorized={onUnauthorized}
            npcs={npcs}
            playerName={session.character.name}
            clockMs={clock?.worldTimeMs ?? null}
            locationName={currentPlace?.name ?? neighborhood?.name ?? 'Barrio Primer Encuentro'}
            life={life}
            selectedNpc={selectedNpc}
            onSelectNpc={setSelectedNpc}
            onOpenPhone={() => onNavigate('home')}
          />
        </Suspense>
      </section>

      <section className="panel npc-panel" data-testid="npcs-panel">
        <div className="panel-heading">
          <h3>Vecinos en el barrio</h3>
          <span className="tag" data-testid="npcs-count">
            {npcs.length}
          </span>
        </div>
        <p className="muted small">
          La posición y la actividad las decide el servidor. Toca un vecino para seleccionarlo.
        </p>
        <ul className="npc-list">
          {npcs.map((npc) => (
            <li key={npc.npcId}>
              <button
                type="button"
                className={`npc-row ${selectedNpc?.npcId === npc.npcId ? 'selected' : ''}`}
                data-testid={`npc-${npc.npcId}`}
                onClick={() => setSelectedNpc(npc)}
              >
                <span className="npc-avatar" aria-hidden="true">
                  {npc.displayName.slice(0, 1)}
                </span>
                <span>
                  <strong>{npc.displayName}</strong>
                  <small>{npc.activityLabel}</small>
                </span>
                <span className="tag">{npc.simulationLevel ?? 'detailed'}</span>
              </button>
            </li>
          ))}
        </ul>
        {selectedNpc !== null && (
          <article className="npc-detail" data-testid="npc-detail">
            <strong>{selectedNpc.displayName}</strong>
            <p>{selectedNpc.activityLabel}</p>
            <small>
              {selectedNpc.locationId} · rutina {selectedNpc.routineId ?? '—'} v
              {selectedNpc.routineVersion ?? '—'} · semilla {selectedNpc.npcId}
            </small>
          </article>
        )}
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
