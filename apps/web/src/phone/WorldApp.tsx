import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';
import { Badge, Button, Card, ErrorBoundary } from '../../../../packages/design-system';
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
import { useWorldClock } from '../game/worldClock';
import { useConnectivity } from '../connectivity';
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
import { onboardingApi, type CharacterAppearance } from '../character/onboardingApi';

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
  readonly onUnauthorized: () => void;
  readonly onNavigate: (
    app: 'home' | 'social' | 'chat' | 'economy' | 'missions' | 'profile',
  ) => void;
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
  /**
   * Única fuente de verdad de la posición mostrada: la última posición
   * confirmada por el servidor. La lectura inicial y cada movimiento pasan por
   * `acceptConfirmedPosition`, que descarta respuestas más antiguas.
   */
  const { isOnline } = useConnectivity();
  const clockMs = useWorldClock(clock, active);
  const request = useRef(0);
  const [confirmedPosition, setConfirmedPosition] = useState<ConfirmedPosition | null>(null);
  const [neighborhood, setNeighborhood] = useState<NeighborhoodView | null>(null);
  const [events, setEvents] = useState<WorldEventView[]>([]);
  const [npcs, setNpcs] = useState<NpcView[]>([]);
  const [selectedNpc, setSelectedNpc] = useState<NpcView | null>(null);
  const [placeSelection, setPlaceSelection] = useState<PlaceSelection>(NO_PLACE_SELECTION);
  /**
   * Petición de caminata hecha desde la lista de lugares (alternativa DOM al
   * toque en el canvas). `id` distingue dos peticiones al mismo punto.
   */
  const [walkRequest, setWalkRequest] = useState<{
    x: number;
    y: number;
    id: number;
  } | null>(null);
  const walkIdRef = useRef(0);
  const [busy, setBusy] = useState(false);
  const [appearance, setAppearance] = useState<CharacterAppearance | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const movement = useMemo(
    () =>
      new HttpMovementApi({
        baseUrl: import.meta.env['VITE_API_URL'] ?? '',
        worldId: session.character.worldId,
      }),
    [session.character.worldId],
  );

  const load = useCallback(async (): Promise<void> => {
    const id = ++request.current;
    try {
      const [nextClock, nextLife, nextPosition, nextNeighborhood, nextEvents, nextNpcs] =
        await Promise.all([
          api.clock(),
          api.life(),
          api.position(),
          api.neighborhood(),
          api.events(12),
          api.npcs(),
        ]);
      if (id !== request.current) return;
      setLoadError(null);
      setClock(nextClock);
      setLife((previous) =>
        previous && previous.version > nextLife.version ? previous : nextLife,
      );
      // La lectura inicial también es una posición del servidor; se guarda con
      // la misma regla de versiones que las actualizaciones de movimiento.
      setConfirmedPosition((current) => acceptConfirmedPosition(current, nextPosition));
      setNeighborhood(nextNeighborhood);
      setEvents(nextEvents.items);
      setNpcs(nextNpcs.items);
      setSelectedNpc((current) =>
        current === null
          ? null
          : (nextNpcs.items.find((npc) => npc.npcId === current.npcId) ?? null),
      );
    } catch (caught) {
      if (id === request.current) setLoadError(errorLabel(caught));
    }
  }, [api]);

  useEffect(() => {
    if (!active) return;
    const resume = () => {
      if (!document.hidden) void load();
    };
    resume();
    document.addEventListener('visibilitychange', resume);
    return () => {
      request.current++;
      document.removeEventListener('visibilitychange', resume);
    };
  }, [active, load, isOnline]);

  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    // La apariencia es la confirmada por el servidor; si falla, el sprite usa
    // la apariencia por defecto y el mundo sigue jugable.
    void onboardingApi
      .load(session.character.worldId)
      .then((result) => {
        if (!cancelled && result.ok && result.data.appearance !== null) {
          setAppearance(result.data.appearance);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [active, session.character.worldId]);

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

  const gamePanel = useRef<HTMLElement>(null);
  const siesta = life?.siesta;
  const siestaActive = !!siesta;

  useEffect(() => {
    if (!active || !siesta || !isOnline) return;
    // El contador es visual. Hasta que el servidor liquide la ventana seguimos en reposo.
    let stopped = false;
    const confirm = async () => {
      if (!document.hidden) await load();
      if (!stopped) timer = setTimeout(confirm, 5000);
    };
    let timer = setTimeout(confirm, Math.max(0, Math.min(30000, siesta.endsAtMs - Date.now())));
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, siesta?.endsAtMs, isOnline, load]);

  function walkToPlace(place: NeighborhoodPlaceView): void {
    walkIdRef.current += 1;
    setWalkRequest({ x: place.x, y: place.y, id: walkIdRef.current });
  }

  async function rest(): Promise<void> {
    setBusy(true);
    setError(null);

    try {
      const next = await api.rest();
      setLife(next);
      gamePanel.current?.scrollIntoView({ block: 'center' });
    } catch (caught) {
      setError(errorLabel(caught));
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

  // Los lugares del barrio piloto solo existen en su escena. En un municipio
  // generado el servidor sirve la geometría por sectores y no hay tabla local.
  const inPilotZone =
    confirmedPosition?.zone === undefined ||
    confirmedPosition.zone.sceneId === FIRST_NEIGHBORHOOD.id;
  const places = inPilotZone ? (neighborhood?.places ?? []) : [];
  const currentPlace = inPilotZone
    ? (findPlaceAtPosition(places, confirmedPosition)?.place ?? null)
    : null;
  const selectedPlace = resolveSelectedPlace(places, placeSelection);
  const selectedProximity =
    selectedPlace === null ? null : describePlaceProximity(selectedPlace, confirmedPosition);
  const canInteract =
    selectedPlace !== null && canInteractWithPlace(selectedPlace, confirmedPosition);

  const siestaSeconds = siesta
    ? Math.max(0, Math.ceil((siesta.endsAtMs - Date.now()) / 1000))
    : null;

  return (
    <div className="app-scroll world-app" data-testid="world-app">
      <section ref={gamePanel} className="game-panel">
        <ErrorBoundary title="No se pudo cargar el barrio">
          <Suspense fallback={<p className="muted small game-loading">Cargando el barrio…</p>}>
            <GameView
              api={movement}
              active={active}
              onUnauthorized={onUnauthorized}
              npcs={npcs}
              playerName={session.character.name}
              clockMs={clockMs}
              locationName={
                currentPlace?.name ??
                confirmedPosition?.zone?.municipalityName ??
                neighborhood?.name ??
                'Barrio Primer Encuentro'
              }
              life={life}
              restSeconds={siestaSeconds}
              selectedNpc={selectedNpc}
              onSelectNpc={setSelectedNpc}
              selectedPlaceId={placeSelection.selectedPlaceId}
              placeAvailable={canInteract}
              onSelectPlace={(placeId) =>
                setPlaceSelection((current) => selectPlace(current, placeId))
              }
              walkRequest={walkRequest}
              onConfirmedPosition={acceptConfirmed}
              onOpenPhone={() => onNavigate('home')}
              onOpenApp={(app) => onNavigate(app)}
              onRest={() => void rest()}
              appearance={appearance ?? undefined}
            />
          </Suspense>
        </ErrorBoundary>
      </section>

      <section className="page-heading">
        <p className="eyebrow">Zona de prueba · no es el mapa de Cuba</p>
        <h2>El mundo</h2>
        <p className="muted small">
          Posición, colisiones y tiempo los decide el servidor. El cliente solo envía intenciones de
          movimiento.
        </p>
      </section>

      {loadError && <p className="inline-error">{loadError}</p>}
      {error !== null && <p className="inline-error">{error}</p>}
      <div role="status" className="nc-sr-only">
        {siestaActive ? 'Siesta en curso' : life ? 'Personaje despierto' : ''}
      </div>

      <section className="world-stats">
        <article>
          <span>Hora del mundo</span>
          <strong>
            {clockMs === null
              ? '—'
              : new Date(clockMs).toLocaleTimeString('es-CU', { timeZone: 'America/Havana' })}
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
              ? '30 segundos reales. Recupera energía parcial; el mundo sigue su reloj.'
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

      {neighborhood !== null && inPilotZone && (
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
                {/* Alternativa DOM al canvas: elegir es equivalente a tocar el
                    marcador; abrir la app sigue siendo un acceso directo. */}
                <div className="neighborhood-place-actions">
                  <button
                    type="button"
                    className="ghost"
                    aria-pressed={placeSelection.selectedPlaceId === place.id}
                    data-testid={`place-select-${place.id}`}
                    onClick={() => setPlaceSelection((current) => selectPlace(current, place.id))}
                  >
                    {placeSelection.selectedPlaceId === place.id ? 'Elegido' : 'Elegir'}
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    data-testid={`place-open-${place.id}`}
                    onClick={() => onNavigate(place.app)}
                  >
                    {place.actionLabel}
                  </button>
                </div>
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
                {!canInteract && (
                  <Button
                    type="button"
                    variant="secondary"
                    data-testid="place-walk"
                    disabled={siestaActive || busy}
                    onClick={() => walkToPlace(selectedPlace)}
                  >
                    Caminar hasta aquí
                  </Button>
                )}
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
