import { FIRST_NEIGHBORHOOD, lookupZone, inDoorRange } from '@nemesis/domain';
import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import Phaser from 'phaser';
import { useConnectivity } from '../connectivity';
import { Badge, Button, Section } from '../../../../packages/design-system';
import type { LifeSnapshot, NpcView } from '../api/types';
import { havanaTime } from '../phone/format';
import {
  AuthoritativeMovementClient,
  isNewerState,
  type AuthoritativeState,
  type MovementApi,
} from './movementClient';
import { NeighborhoodScene, type CameraUiState, type DestinationStatus } from './NeighborhoodScene';
import { recalledZoomIndex, zoomLabel } from './cameraView';

export interface GameViewProps {
  readonly api: MovementApi;
  readonly active?: boolean;
  readonly onUnauthorized?: () => void;
  readonly npcs?: readonly NpcView[];
  readonly playerName?: string;
  readonly clockMs?: number | null;
  readonly locationName?: string;
  readonly restSeconds?: number | null;
  readonly life?: LifeSnapshot | null;
  readonly selectedNpc?: NpcView | null;
  readonly onSelectNpc?: (npc: NpcView | null) => void;
  /** Lugar elegido en la escena o en la lista; `null` = ninguno. */
  readonly selectedPlaceId?: string | null;
  /** Posición confirmada dentro del radio del lugar seleccionado. */
  readonly placeAvailable?: boolean;
  readonly onSelectPlace?: (placeId: string | null) => void;
  /**
   * Petición de caminata desde una alternativa DOM (lista de lugares). El
   * `id` distingue dos peticiones al mismo punto.
   */
  readonly walkRequest?: { readonly x: number; readonly y: number; readonly id: number } | null;
  /**
   * Recibe cada posición confirmada por el servidor (y `null` si no hay
   * ninguna). El padre recalcula el lugar actual con este estado.
   */
  readonly onConfirmedPosition?: (state: AuthoritativeState | null) => void;
  readonly onOpenPhone?: () => void;
}

const DESTINATION_LABELS: Readonly<Record<DestinationStatus, string>> = {
  none: 'Sin destino',
  requesting: 'Solicitando ruta…',
  walking: 'Caminando al destino',
  arrived: 'Llegaste al destino',
  cancelling: 'Cancelando destino…',
  cancelled: 'Destino cancelado',
  unreachable: 'No se puede caminar hasta ahí',
  not_synchronized: 'Esperando la posición del servidor',
};

function worldClockLabel(clockMs: number | null | undefined): string {
  if (clockMs === null || clockMs === undefined) return '—';
  return new Date(clockMs).toLocaleTimeString('es-CU', {
    timeZone: 'America/Havana',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function GameView({
  api,
  active = true,
  onUnauthorized,
  npcs = [],
  playerName = 'Jugador',
  clockMs = null,
  locationName = 'Barrio Primer Encuentro',
  life = null,
  restSeconds = null,
  selectedNpc = null,
  onSelectNpc = () => undefined,
  selectedPlaceId = null,
  placeAvailable = false,
  onSelectPlace = () => undefined,
  walkRequest = null,
  onConfirmedPosition = () => undefined,
  onOpenPhone = () => undefined,
}: GameViewProps): JSX.Element {
  const { isOnline } = useConnectivity();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const clientRef = useRef<AuthoritativeMovementClient | null>(null);
  const sceneRef = useRef<NeighborhoodScene | null>(null);
  const unauthorizedRef = useRef(onUnauthorized);
  const activeRef = useRef(active);
  const selectNpcRef = useRef(onSelectNpc);
  selectNpcRef.current = onSelectNpc;
  const selectPlaceRef = useRef(onSelectPlace);
  const confirmedRef = useRef(onConfirmedPosition);
  unauthorizedRef.current = onUnauthorized;
  activeRef.current = active;
  selectPlaceRef.current = onSelectPlace;
  confirmedRef.current = onConfirmedPosition;
  const acceptedStateRef = useRef<AuthoritativeState | null>(null);
  const [state, setState] = useState<AuthoritativeState | null>(null);
  const entry = lookupZone(state?.zoneId ?? FIRST_NEIGHBORHOOD.id);
  const venue = entry?.venue;
  const indoor = !!venue;
  const zone = entry?.zone ?? FIRST_NEIGHBORHOOD;
  const door = entry?.doors.find(
    (d) => d.from === zone.id && (indoor || (state && inDoorRange(d, state))),
  );
  const nearDoor = door && state && inDoorRange(door, state);
  const [destination, setDestination] = useState<{
    status: DestinationStatus;
    point: { x: number; y: number } | null;
  }>({ status: 'none', point: null });
  const initialZoomIndex = recalledZoomIndex();
  const [camera, setCamera] = useState<CameraUiState>(() => ({
    mode: 'follow',
    zoom: [1, 1.5, 2, 3][initialZoomIndex] ?? 1,
    zoomIndex: initialZoomIndex,
    zoomLabel: zoomLabel(initialZoomIndex),
    canZoomIn: initialZoomIndex < 3,
    canZoomOut: initialZoomIndex > 0,
  }));

  /**
   * Única puerta de entrada de posiciones del servidor. Una respuesta más
   * antigua que la última confirmada no se muestra ni se propaga al padre.
   */
  const acceptState = useCallback((next: AuthoritativeState) => {
    const current = acceptedStateRef.current;
    if (current !== null && !isNewerState(next, current)) {
      return;
    }
    acceptedStateRef.current = next;
    setState(next);
    confirmedRef.current(next);
  }, []);
  const [status, setStatus] = useState('sincronizando…');
  const [havana, setHavana] = useState(() => havanaTime());

  useEffect(() => {
    const timer = setInterval(() => setHavana(havanaTime()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const client = new AuthoritativeMovementClient({
      api,
      keyFactory: (sequence) => `web-${sequence}-${crypto.randomUUID()}`,
      onState: (next) => {
        acceptState(next);
        setStatus('conectado · posición del servidor');
      },
      onConflict: (reason, next) => {
        // La reconciliación también es una posición confirmada: el padre la
        // recibe para recalcular el lugar actual, pero una respuesta más
        // antigua que la ya aceptada no reemplaza nada.
        acceptState(next);
        setStatus(
          reason === 'version'
            ? 'conflicto de versión: reconciliado'
            : 'secuencia desordenada: reconciliado',
        );
      },
      onRejected: (reason) => {
        if (reason === 'unauthenticated') {
          unauthorizedRef.current?.();
          return;
        }
        setStatus(`movimiento rechazado: ${reason}`);
        sceneRef.current?.notifyDestinationRejected(reason);
      },
      onTransportError: () => setStatus('sin conexión · última posición confirmada'),
    });
    clientRef.current = client;
    void client.refresh().then((synced) => {
      if (clientRef.current !== client) return;
      if (synced === null) {
        confirmedRef.current(null);
        setStatus((current) =>
          current.startsWith('conectado') || current.startsWith('sin conexión')
            ? current
            : 'sin posición confirmada por el servidor',
        );
      }
    });

    return () => {
      client.dispose();
      clientRef.current = null;
    };
  }, [api]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      pixelArt: true,
      input: { activePointers: 2 },
      parent: host,
      width: 960,
      height: 640,
      backgroundColor: '#16120f',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [],
    });
    gameRef.current = game;

    return () => {
      gameRef.current = null;
      // `destroy(true)` es asíncrono: solo marca `pendingDestroy` y el canvas
      // se elimina después en `runDestroy`, que puede no ejecutarse si el bucle
      // ya se detuvo. Por eso se elimina el canvas de forma síncrona aquí.
      try {
        game.destroy(true);
      } catch {
        // ignorar: el juego ya estaba destruido
      }
      while (host.firstChild) host.removeChild(host.firstChild);
      sceneRef.current = null;
    };
  }, [api]);

  // Solo una posición aceptada puede activar una zona. Desmontar la escena
  // libera objetos y descargas, pero conserva renderer, canvas y texturas.
  const confirmedZone = state && (state.zoneId ?? FIRST_NEIGHBORHOOD.id);
  useEffect(() => {
    const game = gameRef.current;
    const client = clientRef.current;
    if (!game || !client || !confirmedZone) return;
    if (confirmedZone !== zone.id) {
      setStatus('Zona no disponible');
      return;
    }
    setDestination({ status: 'none', point: null });
    const scene = new NeighborhoodScene(
      client,
      () => activeRef.current,
      (npc) => selectNpcRef.current(npc),
      indoor ? [] : npcs,
      (placeId) => selectPlaceRef.current(placeId),
      (nextStatus, point) => setDestination({ status: nextStatus, point }),
      (cameraState) => setCamera(cameraState),
      zone,
    );
    scene.resting = !!life?.siesta;
    sceneRef.current = scene;
    const mount = () => {
      game.scene.add('Neighborhood', scene, true);
      if (activeRef.current) hostRef.current?.scrollIntoView?.({ block: 'nearest' });
    };
    if (game.scene.isBooted) mount();
    else game.events.once('ready', mount);
    return () => {
      game.events.off('ready', mount);
      if (game.scene.getScene('Neighborhood') === scene) game.scene.remove('Neighborhood');
      sceneRef.current = null;
    };
  }, [api, zone, confirmedZone]);

  useEffect(() => {
    if (!active) return;
    const resume = () => {
      const client = clientRef.current;
      if (!client || document.hidden) return;
      gameRef.current?.scale.refresh();
      void client.refresh().then((snapshot) => {
        if (snapshot && clientRef.current === client)
          setStatus((current) =>
            current.startsWith('sin conexión') ? 'conectado · posición del servidor' : current,
          );
      });
    };
    resume();
    const landscape = window.matchMedia?.('(orientation: landscape) and (max-height: 540px)');
    const refit = () => {
      gameRef.current?.scale.refresh();
      hostRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    };
    landscape?.addEventListener('change', refit);
    document.addEventListener('visibilitychange', resume);
    return () => {
      landscape?.removeEventListener('change', refit);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [active, isOnline]);

  useEffect(() => {
    if (sceneRef.current) sceneRef.current.resting = !!life?.siesta;
  }, [life]);

  useEffect(() => {
    sceneRef.current?.setNpcs(indoor ? [] : npcs);
  }, [npcs, indoor]);

  useEffect(() => {
    sceneRef.current?.setPlaceSelection(selectedPlaceId, placeAvailable);
  }, [selectedPlaceId, placeAvailable]);

  useEffect(() => {
    if (walkRequest === null) return;
    sceneRef.current?.setDestination({ x: walkRequest.x, y: walkRequest.y });
  }, [walkRequest]);

  const energy = life?.energy ?? null;
  const hunger = life?.hunger ?? null;
  useEffect(() => sceneRef.current?.selectNpc(selectedNpc?.npcId ?? null), [selectedNpc]);
  const walking = destination.status === 'walking' || destination.status === 'requesting';

  return (
    <Section className="game-shell">
      <div className="game-hud" data-testid="game-hud">
        <div className="hud-identity">
          <Badge>TEST_ONLY</Badge>
          <strong data-testid="hud-player">{playerName}</strong>
          <small data-testid="hud-connection">
            <span className="hud-status" data-testid="movement-status">
              {status}
            </span>
          </small>
        </div>
        <div className="hud-chips">
          <span data-testid="hud-havana">🇨🇺 {havana}</span>
          <span data-testid="hud-world-clock">{worldClockLabel(clockMs)}</span>
          <span data-testid="hud-location">{indoor ? zone.name : locationName}</span>
          {door && (
            <Button
              type="button"
              data-testid="zone-door"
              disabled={!nearDoor || walking || !!life?.siesta || !active}
              onClick={() => void clientRef.current?.changeZone(door.to)}
            >
              {nearDoor ? door.label : 'Acércate a la salida'}
            </Button>
          )}
          <span data-testid="hud-life">
            ⚡ {energy === null ? '—' : Math.round(energy)} · 🍽{' '}
            {hunger === null ? '—' : Math.round(hunger)}
          </span>
          <Button type="button" className="hud-phone" data-testid="hud-phone" onClick={onOpenPhone}>
            ☎ Teléfono
          </Button>
        </div>
        <span className="hud-metrics" data-testid="hud-metrics">
          {state === null
            ? 'v— · seq—'
            : `v${state.version} · seq ${state.sequence} · (${state.x}, ${state.y}) · ${state.facing}`}
        </span>
      </div>
      <div className="scene-frame">
        {' '}
        <div
          ref={hostRef}
          className="game-canvas"
          role="img"
          aria-label={
            indoor
              ? `Interior: ${zone.name}. Salida al sur. Usa WASD, flechas o toca el piso.`
              : 'Barrio Primer Encuentro: toca o haz clic en la calle para caminar a un destino, toca un marcador para elegir un lugar. WASD y flechas son alternativa de teclado.'
          }
        />
        {life?.siesta && restSeconds !== null && (
          <div className="scene-rest" data-testid="scene-rest">
            <div>
              <strong>
                <span aria-hidden="true">☾</span> Echando una siesta
              </strong>
              <span>{restSeconds > 0 ? `${restSeconds} s` : 'Confirmando…'}</span>
              <progress
                aria-label="Progreso de la siesta"
                max={life.siesta.endsAtMs - life.siesta.startedAtMs}
                value={Math.max(
                  0,
                  life.siesta.endsAtMs - life.siesta.startedAtMs - restSeconds * 1000,
                )}
              />
            </div>
          </div>
        )}
      </div>
      <div className="hud-vitals" aria-hidden="true">
        <div>
          <span>Energía</span>
          <progress max={100} value={energy ?? 0} />
        </div>
        <div>
          <span>Saciedad</span>
          <progress max={100} value={hunger ?? 0} />
        </div>
      </div>
      <div className="destination-bar" data-testid="destination-bar">
        <span className="destination-state" data-testid="destination-status" aria-live="polite">
          {DESTINATION_LABELS[destination.status]}
          {walking && destination.point !== null
            ? ` (${Math.round(destination.point.x)}, ${Math.round(destination.point.y)})`
            : ''}
        </span>
        <Button
          type="button"
          variant="quiet"
          className="small"
          data-testid="destination-cancel"
          disabled={!walking}
          onClick={() => sceneRef.current?.setDestination(null)}
        >
          Cancelar destino
        </Button>
        <span className="camera-controls">
          <Button
            type="button"
            variant="quiet"
            className="small"
            data-testid="camera-mode"
            aria-pressed={camera.mode === 'free'}
            onClick={() => {
              sceneRef.current?.toggleCameraMode();
            }}
          >
            {camera.mode === 'free' ? 'Seguir personaje' : 'Cámara libre'}
          </Button>
          {camera.mode === 'free' && (
            <Button
              type="button"
              variant="quiet"
              className="small"
              data-testid="camera-follow"
              onClick={() => sceneRef.current?.returnToFollow()}
            >
              Volver al seguimiento
            </Button>
          )}
          <span className="zoom-controls">
            <Button
              type="button"
              variant="quiet"
              className="small"
              aria-label="Alejar la cámara"
              data-testid="zoom-out"
              disabled={!camera.canZoomOut}
              onClick={() => sceneRef.current?.zoomOut()}
            >
              −
            </Button>
            <span className="zoom-level" data-testid="zoom-level" aria-live="polite">
              {camera.zoomLabel}
            </span>
            <Button
              type="button"
              variant="quiet"
              className="small"
              aria-label="Acercar la cámara"
              data-testid="zoom-in"
              disabled={!camera.canZoomIn}
              onClick={() => sceneRef.current?.zoomIn()}
            >
              +
            </Button>
          </span>
        </span>
      </div>
      {selectedNpc !== null && (
        <div className="npc-selection" data-testid="npc-selection">
          <strong>{selectedNpc.displayName}</strong>
          <span>{selectedNpc.activityLabel}</span>
          <Button type="button" variant="quiet" className="small" onClick={() => onSelectNpc(null)}>
            Cerrar
          </Button>
        </div>
      )}
    </Section>
  );
}
