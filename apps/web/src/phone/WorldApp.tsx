import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { Badge, Button, Card } from '../../../../packages/design-system';
import type { AuthSession } from '../auth/authApi';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type {
  ClockView,
  LifeSnapshot,
  NeighborhoodPlaceView,
  NeighborhoodView,
  NpcView,
  WorldEventView,
} from '../api/types';
import { HttpMovementApi } from '../game/httpMovementApi';
import type { AuthoritativeState } from '../game/movementClient';
import {
  NO_PLACE_SELECTION,
  acceptConfirmedPosition,
  canInteractWithPlace,
  clearPlace,
  describePlaceProximity,
  findPlaceAtPosition,
  resolveSelectedPlace,
  selectPlace,
  type ConfirmedPosition,
  type PlaceSelection,
} from '../game/placeInteraction';
import { havanaTime, relativeTime } from './format';

const GameView = lazy(() =>
  import('../game/GameView').then((module) => ({ default: module.GameView })),
);

/** Distancia en kilómetros del barrio, con un decimal como máximo. */
function kilometres(units: number): string {
  const value = new Intl.NumberFormat('es-CU', { maximumFractionDigits: 1 }).format(units / 1_000);
  return `${value} km`;
}

/** Nombre visible de la app que abre cada lugar. */
const PLACE_APP_LABELS: Record<NeighborhoodPlaceView['app'], string> = {
  economy: 'Economía',
  missions: 'Misiones',
  social: 'Gente',
  chat: 'Mensajes',
  profile: 'Perfil',
};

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
  /**
   * Única fuente de verdad de la posición mostrada: la última posición
   * confirmada por el servidor. La lectura inicial y cada movimiento pasan por
   * `acceptConfirmedPosition`, que descarta respuestas más antiguas.
   */
  const [confirmedPosition, setConfirmedPosition] = useState<ConfirmedPosition | null>(null);
  const [neighborhood, setNeighborhood] = useState<NeighborhoodView | null>(null);
  const [events, setEvents] = useState<WorldEventView[]>([]);
  const [npcs, setNpcs] = useState<NpcView[]>([]);
  const [selectedNpc, setSelectedNpc] = useState<NpcView | null>(null);
  const [placeSelection, setPlaceSelection] = useState<PlaceSelection>(NO_PLACE_SELECTION);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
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
      setConfirmedPosition((current) => acceptConfirmedPosition(current, nextPosition));
      setLoadError(null);
      setNeighborhood(nextNeighborhood);
      setEvents(nextEvents.items);
      setNpcs(nextNpcs.items);
      setSelectedNpc((current) =>
        current === null
          ? null
          : (nextNpcs.items.find((npc) => npc.npcId === current.npcId) ?? null),
      );
    } catch (caught) {
      if (!sessionSignal?.aborted) setLoadError(errorLabel(caught));
    }
  }, [api, sessionSignal]);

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

  const eventsActive = useRef(false);
  const siestaActive =
    life?.siesta !== null && life?.siesta !== undefined && Date.now() < life.siesta.endsAtMs;

  useEffect(() => {
    eventsActive.current = siestaActive;
  }, [siestaActive]);
  useEffect(() => {
    if (!active || sessionSignal?.aborted) return;
    let mounted = true;
    let pending = false;
    const timer = setInterval(async () => {
      if (pending || !eventsActive.current || document.hidden || sessionSignal?.aborted) return;
      pending = true;
      try {
        const next = await api.events(12);
        if (mounted && !sessionSignal?.aborted) setEvents(next.items);
      } catch {
        /* Preserve the last confirmed events during an outage. */
      } finally {
        pending = false;
      }
    }, 1000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [active, api, sessionSignal]);
  useEffect(() => {
    if (!active) return undefined;
    let mounted = true;
    let pending = false;
    let recovering = false;
    const timer = setInterval(
      async () => {
        if (pending || document.hidden || sessionSignal?.aborted) return;
        pending = true;
        try {
          if (loadError !== null && !recovering) {
            recovering = true;
            void load().finally(() => {
              recovering = false;
            });
          }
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
  }, [active, siestaActive, api, sessionSignal, load, loadError]);

  async function rest(): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await api.rest();
      if (sessionSignal?.aborted) return;
      setLife((old) => (old && old.version > next.version ? old : next));
      setNotice('Siesta iniciada: 30 segundos de recuperación parcial. El mundo sigue su reloj.');
    } catch (caught) {
      if (!sessionSignal?.aborted) setError(errorLabel(caught));
    } finally {
      setBusy(false);
    }
  }

  // Cada confirmación del servidor actualiza el lugar actual. Nunca se usan
  // coordenadas optimistas del cliente.
  const acceptConfirmed = useCallback((state: AuthoritativeState | null) => {
    if (state === null) return;
    setConfirmedPosition((current) => acceptConfirmedPosition(current, state));
  }, []);

  const places = neighborhood?.places ?? [];
  const currentPlace = findPlaceAtPosition(places, confirmedPosition)?.place ?? null;
  const selectedPlace = resolveSelectedPlace(places, placeSelection);
  const selectedProximity =
    selectedPlace === null ? null : describePlaceProximity(selectedPlace, confirmedPosition);
  const canInteract =
    selectedPlace !== null && canInteractWithPlace(selectedPlace, confirmedPosition);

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

      {loadError !== null && <p className="inline-error">{loadError}</p>}
      {error !== null && <p className="inline-error">{error}</p>}
      {notice !== null && <p className="inline-notice">{notice}</p>}

      <section className="world-stats">
        <article>
          <span>Hora del mundo</span>
          <strong data-testid="world-clock-display" data-world-ms={clock?.worldTimeMs}>
            {clock === null ? '—' : new Date(clock.worldTimeMs).toLocaleTimeString('es-CU')}
          </strong>
          <small>La Habana {havanaTime()}</small>
        </article>
        <article>
          <span>Posición</span>
          <strong>
            {confirmedPosition === null
              ? '—'
              : `${Math.round(confirmedPosition.x / 1000)}, ${Math.round(confirmedPosition.y / 1000)}`}
          </strong>
          <small>versión {confirmedPosition?.version ?? '—'}</small>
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
              <li key={place.id} data-testid={`place-item-${place.id}`}>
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

      {/* `data-testid` va en el contenedor: `Card` no reenvía atributos HTML. */}
      <div className="place-panel" data-testid="place-panel">
        <Card>
          <div className="panel-heading">
            <h3>Lugar del barrio</h3>
            <span className="tag" data-testid="place-current">
              {currentPlace?.name ?? 'En la calle'}
            </span>
          </div>
          {selectedPlace === null ? (
            <p className="muted small" data-testid="place-hint">
              Toca un marcador del mapa para seleccionar un lugar. También puedes entrar desde la
              lista de lugares.
            </p>
          ) : (
            <div className="place-interaction" data-testid="place-interaction">
              <div className="place-interaction__body">
                <strong data-testid="place-selected-name">{selectedPlace.name}</strong>
                <p className="muted small">{selectedPlace.description}</p>
              </div>
              <span data-testid="place-proximity">
                <Badge className={`place-state ${canInteract ? 'is-available' : 'is-far'}`}>
                  {canInteract ? 'Puedes interactuar' : 'Fuera de alcance'}
                </Badge>
              </span>
              <p className="small" data-testid="place-proximity-message">
                {canInteract
                  ? `Estás dentro del área de ${selectedPlace.name}.`
                  : `Acércate a ${selectedPlace.name} para interactuar.`}
              </p>
              <p
                className="muted small"
                data-testid="place-destination"
                data-app={selectedPlace.app}
              >
                Te lleva a {PLACE_APP_LABELS[selectedPlace.app]}
              </p>
              {selectedProximity !== null && (
                <p className="muted small" data-testid="place-distance">
                  Estás a {kilometres(selectedProximity.distance)} del centro del lugar (radio{' '}
                  {kilometres(selectedPlace.radius)}).
                </p>
              )}
              <div className="place-interaction__actions">
                <Button
                  type="button"
                  variant="primary"
                  data-testid="place-action"
                  disabled={!canInteract}
                  onClick={() => onNavigate(selectedPlace.app)}
                >
                  {selectedPlace.actionLabel}
                </Button>
                <Button
                  type="button"
                  variant="quiet"
                  data-testid="place-clear"
                  onClick={() => setPlaceSelection(clearPlace())}
                >
                  Cerrar
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>

      <section className="game-panel">
        <Suspense fallback={<p className="muted small game-loading">Cargando el barrio…</p>}>
          <GameView
            api={movement}
            active={active}
            onUnauthorized={onUnauthorized}
            npcs={npcs}
            playerName={session.character.name}
            clockMs={clock?.worldTimeMs ?? null}
            locationName={currentPlace?.name ?? neighborhood?.name ?? 'Barrio Primer Encuentro'}
            life={life}
            selectedNpc={selectedNpc}
            onSelectNpc={setSelectedNpc}
            selectedPlaceId={placeSelection.selectedPlaceId}
            placeAvailable={canInteract}
            onSelectPlace={(placeId) =>
              setPlaceSelection((current) => selectPlace(current, placeId))
            }
            onConfirmedPosition={acceptConfirmed}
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
