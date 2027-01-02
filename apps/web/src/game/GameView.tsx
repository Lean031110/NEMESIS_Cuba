import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import Phaser from 'phaser';
import type { CharacterAppearance } from '@nemesis/domain';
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
import { perfProbe, publishPerfProbe, type PerfGlobal } from './perfProbe';
import { InteriorScene, type InteriorUiState } from './interiors/InteriorScene';
import {
  closeInteriorScene,
  openInteriorAfterRouteCancel,
  openInteriorScene,
} from './interiors/interiorSession';
import type { DoorInfo } from './interiors/interiorTemplates';
import type { SceneApp } from './territory/sceneModel';
import { loadGeographyZone, type LoadedGeographyZone } from './geography/zoneClient';
import {
  loadMunicipalityDirectory,
  resolveMunicipalityCode,
  type MunicipalityDirectoryEntry,
} from './geography/municipalityDirectory';
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';

/**
 * La huella del edificio incluye sus bordes norte y oeste en la colisión. El
 * acceso está en el perímetro, así que caminar hacia él puede rechazarse como
 * bloqueado. Este punto, dos unidades hacia fuera, queda libre y sigue dentro
 * del radio de acceso que valida el servidor.
 */
function entranceApproach(entrance: {
  readonly x: number;
  readonly y: number;
  readonly side: string;
}): { x: number; y: number } {
  const offset = 2;
  switch (entrance.side) {
    case 'north':
      return { x: entrance.x, y: entrance.y - offset };
    case 'south':
      return { x: entrance.x, y: entrance.y + offset };
    case 'west':
      return { x: entrance.x - offset, y: entrance.y };
    case 'east':
      return { x: entrance.x + offset, y: entrance.y };
    default:
      return { x: entrance.x, y: entrance.y };
  }
}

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
  /** Abre una app del teléfono desde un objeto interactivo del interior. */
  readonly onOpenApp?: (app: SceneApp) => void;
  /** Inicia la siesta real del servidor desde la cama de una vivienda. */
  readonly onRest?: () => void;
  /** Apariencia confirmada por el servidor para el sprite del jugador. */
  readonly appearance?: CharacterAppearance;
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
  onOpenApp = () => undefined,
  onRest = () => undefined,
  appearance,
}: GameViewProps): JSX.Element {
  const { isOnline } = useConnectivity();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const clientRef = useRef<AuthoritativeMovementClient | null>(null);
  const sceneRef = useRef<NeighborhoodScene | null>(null);
  const interiorSceneRef = useRef<InteriorScene | null>(null);
  const openInteriorRef = useRef<((door: DoorInfo) => void) | null>(null);
  const enteringInteriorRef = useRef(false);
  const appearanceRef = useRef(appearance);
  appearanceRef.current = appearance;
  const openAppRef = useRef(onOpenApp);
  openAppRef.current = onOpenApp;
  const restRef = useRef(onRest);
  restRef.current = onRest;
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
  const [nearDoor, setNearDoor] = useState<DoorInfo | null>(null);
  const [assetInterior, setAssetInterior] = useState<InteriorUiState | null>(null);
  const [geography, setGeography] = useState<LoadedGeographyZone | null>(null);
  const [geographyError, setGeographyError] = useState<string | null>(null);
  const [geographyAttempt, setGeographyAttempt] = useState(0);
  const [traveling, setTraveling] = useState(false);
  const [travelError, setTravelError] = useState<string | null>(null);
  const [selectedBuildingId, setSelectedBuildingId] = useState('');
  const [interiorBusy, setInteriorBusy] = useState(false);
  const [interiorError, setInteriorError] = useState<string | null>(null);
  const [directory, setDirectory] = useState<readonly MunicipalityDirectoryEntry[]>([]);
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
      },
      onDestinationRejected: (reason) => {
        if (reason === 'unauthenticated') return;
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

  const zone = state?.zone ?? null;
  const zoneKey = zone?.sceneId ?? 'pilot';
  const needsGeography = zone !== null && zone.sceneId !== FIRST_NEIGHBORHOOD.id;

  useEffect(() => {
    if (!needsGeography || zone === null) {
      setGeography(null);
      setGeographyError(null);
      return;
    }
    let cancelled = false;
    setGeographyError(null);
    void loadGeographyZone(zone)
      .then((loaded) => {
        if (!cancelled) setGeography(loaded);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setGeography(null);
          setGeographyError(error instanceof Error ? error.message : 'zona no disponible');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [needsGeography, zone?.sceneId, zone?.municipalityCode, zone?.contentHash, geographyAttempt]);

  useEffect(() => {
    let cancelled = false;
    void loadMunicipalityDirectory()
      .then((entries) => {
        if (!cancelled) setDirectory(entries);
      })
      .catch(() => {
        // El viaje sigue aceptando códigos aunque el buscador no cargue.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const geographyReady =
    !needsGeography || (geography !== null && geography.zone.id === zone?.sceneId);

  useEffect(() => {
    if (!geographyReady) return;
    const client = clientRef.current;
    const host = hostRef.current;
    if (client === null || host === null) return;

    if (gameRef.current !== null) {
      try {
        gameRef.current.destroy(true);
      } catch {
        // ignorar: el juego ya estaba destruido
      }
      gameRef.current = null;
      while (host.firstChild) host.removeChild(host.firstChild);
    }

    const openInterior = (door: DoorInfo): void => {
      if (enteringInteriorRef.current || scene.resting) return;
      enteringInteriorRef.current = true;
      void openInteriorAfterRouteCancel({
        cancelRoute: () => scene.cancelActiveRoute(door),
        open: () => {
          if (scene.resting) return false;
          const gameInstance = gameRef.current;
          if (gameInstance === null || interiorSceneRef.current === null) return false;
          const opened = openInteriorScene(gameInstance.scene, {
            templateId: door.templateId,
            buildingId: door.buildingId,
            appearance: appearanceRef.current,
          });
          if (!opened) scene.setInteracting(false);
          return opened;
        },
      })
        .then((opened) => {
          if (!opened) scene.setInteracting(false);
        })
        .finally(() => {
          enteringInteriorRef.current = false;
        });
    };
    const scene = new NeighborhoodScene(
      client,
      () => activeRef.current,
      (npc) => selectNpcRef.current(npc),
      npcs,
      (placeId) => selectPlaceRef.current(placeId),
      (nextStatus, point) => setDestination({ status: nextStatus, point }),
      (cameraState) => setCamera(cameraState),
      (door) => setNearDoor(door),
      (door) => openInterior(door),
      geographyReady && geography !== null && zone !== null
        ? {
            zone: geography.zone,
            pixelsPerMilliunit: zone.pixelsPerMilliunit,
            geography: geography.visual ?? undefined,
            interior: geography.interior ?? undefined,
          }
        : {},
    );
    scene.resting = !!life?.siesta;
    sceneRef.current = scene;
    openInteriorRef.current = openInterior;
    const interiorScene = new InteriorScene({
      onState: (next) => setAssetInterior(next),
      onExit: () => {
        setAssetInterior(null);
        const gameInstance = gameRef.current;
        if (gameInstance !== null) closeInteriorScene(gameInstance.scene);
        scene.setInteracting(false);
      },
      onInteract: (action) => {
        if (action.kind === 'rest') restRef.current?.();
        else openAppRef.current?.(action.app);
      },
    });
    interiorSceneRef.current = interiorScene;
    interiorScene.setSuspended(!activeRef.current);
    interiorScene.setResting(!!life?.siesta);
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
      scene: [scene, interiorScene],
    });
    gameRef.current = game;
    // Sonda de solo lectura para la consola de depuración remota en Android.
    const unpublishPerf = publishPerfProbe(
      globalThis as unknown as { __NEMESIS_PERF__?: PerfGlobal },
      perfProbe,
    );

    return () => {
      unpublishPerf();
      gameRef.current = null;
      try {
        game.destroy(true);
      } catch {
        // ignorar: el juego ya estaba destruido
      }
      while (host.firstChild) host.removeChild(host.firstChild);
      sceneRef.current = null;
      interiorSceneRef.current = null;
      openInteriorRef.current = null;
      setNearDoor(null);
      setAssetInterior(null);
    };
    // La escena se reconstruye solo al cambiar de zona; los NPC y lugares se
    // actualizan con sus propios efectos.
  }, [api, zoneKey, geographyReady]);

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
    document.addEventListener('visibilitychange', resume);
    return () => document.removeEventListener('visibilitychange', resume);
  }, [active, isOnline]);

  useEffect(() => {
    if (sceneRef.current) sceneRef.current.resting = !!life?.siesta;
    // La siesta es autoritativa: el interior bloquea movimiento y rutas BFS
    // mientras dure y solo se reanuda cuando el servidor confirma su fin.
    interiorSceneRef.current?.setResting(!!life?.siesta);
  }, [life]);

  // El teléfono abierto es una acción real del jugador: el actor queda con el
  // estado `phone` hasta que se cierra. El interior también se suspende: no
  // procesa teclas, puntero ni interacciones ocultas y conserva su estado.
  useEffect(() => {
    sceneRef.current?.setPhoneOpen(!active);
    interiorSceneRef.current?.setSuspended(!active);
  }, [active]);

  useEffect(() => {
    if (appearance !== undefined) sceneRef.current?.setPlayerAppearance(appearance);
  }, [appearance]);

  useEffect(() => {
    sceneRef.current?.setNpcs(npcs);
  }, [npcs]);

  useEffect(() => {
    sceneRef.current?.setPlaceSelection(selectedPlaceId, placeAvailable);
  }, [selectedPlaceId, placeAvailable]);

  useEffect(() => {
    if (walkRequest === null) return;
    sceneRef.current?.setDestination({ x: walkRequest.x, y: walkRequest.y });
  }, [walkRequest]);

  const buildings = geography?.buildings ?? [];
  const selectedBuilding = buildings.find((building) => building.id === selectedBuildingId) ?? null;
  const insideInterior =
    state?.zone?.kind === 'interior' || state?.zone?.sceneId.startsWith('interior-');
  const distanceToMilli = (point: { x: number; y: number } | undefined): number | null => {
    if (state === null || point === undefined) return null;
    return Math.hypot(state.x - point.x, state.y - point.y);
  };
  const distanceToUnits = (point: { x: number; y: number } | undefined): number | null => {
    if (point === undefined) return null;
    return distanceToMilli({ x: point.x * 1_000, y: point.y * 1_000 });
  };
  const entranceDistance = distanceToUnits(selectedBuilding?.entrance);
  const exitDistance = distanceToMilli(state?.zone?.exit);
  const nearEntrance = entranceDistance !== null && entranceDistance <= 30_000;
  const nearExit = exitDistance !== null && exitDistance <= 4_000;

  useEffect(() => {
    if (buildings.length === 0) {
      if (selectedBuildingId !== '') setSelectedBuildingId('');
      return;
    }
    if (!buildings.some((building) => building.id === selectedBuildingId)) {
      setSelectedBuildingId(buildings[0]?.id ?? '');
    }
  }, [buildings, selectedBuildingId]);

  const enterBuilding = (): void => {
    if (selectedBuilding === null || interiorBusy) return;
    setInteriorBusy(true);
    setInteriorError(null);
    void clientRef.current
      ?.enterInterior(selectedBuilding.id)
      .then((ok) => {
        setInteriorBusy(false);
        if (!ok) setInteriorError('El servidor no autorizó la entrada: acércate al acceso');
      })
      .catch(() => {
        setInteriorBusy(false);
        setInteriorError('Sin conexión con el servidor');
      });
  };

  const leaveInterior = (): void => {
    if (interiorBusy) return;
    setInteriorBusy(true);
    setInteriorError(null);
    void clientRef.current
      ?.exitInterior()
      .then((ok) => {
        setInteriorBusy(false);
        if (!ok) setInteriorError('El servidor no autorizó la salida: acércate a la puerta');
      })
      .catch(() => {
        setInteriorBusy(false);
        setInteriorError('Sin conexión con el servidor');
      });
  };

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
          <span data-testid="hud-location">
            {state?.zone?.kind === 'interior'
              ? (state.zone.interiorName ?? state.zone.buildingName ?? state.zone.municipalityName)
              : state?.zone !== undefined && state.zone.sceneId !== FIRST_NEIGHBORHOOD.id
                ? state.zone.municipalityName
                : locationName}
          </span>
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
          aria-label="Barrio Primer Encuentro: toca o haz clic en la calle para caminar a un destino, toca un marcador para elegir un lugar. WASD y flechas son alternativa de teclado. Junto a una puerta puedes entrar con E o con el botón de entrada; dentro se camina con WASD, flechas o tocando el suelo."
        />
        {assetInterior === null && nearDoor !== null && active && !life?.siesta && (
          <div className="scene-door" data-testid="door-prompt">
            <Button
              type="button"
              className="small"
              data-testid="door-action"
              onClick={() => openInteriorRef.current?.(nearDoor)}
            >
              Entrar en {nearDoor.label}
            </Button>
          </div>
        )}
        {assetInterior !== null && (
          <div className="scene-interior" data-testid="interior-hud">
            <span className="scene-interior-title">
              Interior · <strong data-testid="interior-label">{assetInterior.label}</strong>
            </span>
            {assetInterior.nearby !== null && (
              <Button
                type="button"
                className="small"
                data-testid="interior-action"
                onClick={() => interiorSceneRef.current?.interact()}
              >
                {assetInterior.nearby.label}
              </Button>
            )}
            <Button
              type="button"
              variant="quiet"
              className="small"
              data-testid="interior-exit"
              onClick={() => interiorSceneRef.current?.exitInterior()}
            >
              Salir
            </Button>
          </div>
        )}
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
        {geographyError !== null && (
          <div className="scene-rest" role="alert" data-testid="geography-error">
            <div>
              <strong>No se pudo cargar la zona</strong>
              <span>{geographyError}</span>
              <Button
                type="button"
                variant="quiet"
                className="small"
                onClick={() => {
                  setGeographyError(null);
                  setGeographyAttempt((attempt) => attempt + 1);
                }}
              >
                Reintentar
              </Button>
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

      {insideInterior ? (
        <div className="destination-bar interior-bar" data-testid="interior-bar">
          <span className="destination-state">
            Interior · {state?.zone?.interiorName ?? state?.zone?.buildingName ?? 'edificio'}
          </span>
          <Button
            type="button"
            variant="quiet"
            className="small"
            data-testid="interior-exit"
            disabled={interiorBusy || !nearExit}
            onClick={leaveInterior}
          >
            {interiorBusy ? 'Saliendo…' : nearExit ? 'Salir del interior' : 'Acércate a la salida'}
          </Button>
          {interiorError !== null && (
            <span role="alert" className="travel-error">
              {interiorError}
            </span>
          )}
        </div>
      ) : (
        <div className="destination-bar travel-bar">
          {buildings.length > 0 && (
            <div className="interior-entry" data-testid="interior-entry">
              <label htmlFor="interior-building">Entrar en un edificio</label>
              <select
                id="interior-building"
                data-testid="interior-building"
                value={selectedBuildingId}
                onChange={(event) => {
                  setSelectedBuildingId(event.target.value);
                  setInteriorError(null);
                }}
              >
                {buildings.map((building) => (
                  <option key={building.id} value={building.id}>
                    {building.name}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="quiet"
                className="small"
                data-testid="interior-walk"
                disabled={selectedBuilding === null || interiorBusy}
                onClick={() => {
                  if (selectedBuilding === null) return;
                  setInteriorError(null);
                  const approach = entranceApproach(selectedBuilding.entrance);
                  sceneRef.current?.setDestination({
                    x: approach.x * 1_000,
                    y: approach.y * 1_000,
                  });
                }}
              >
                Ir al acceso
              </Button>
              <Button
                type="button"
                variant="quiet"
                className="small"
                data-testid="interior-enter"
                disabled={!nearEntrance || interiorBusy}
                onClick={enterBuilding}
              >
                {interiorBusy ? 'Entrando…' : 'Entrar'}
              </Button>
              <span className="travel-hint" aria-live="polite">
                {selectedBuilding === null
                  ? 'Selecciona un edificio'
                  : nearEntrance
                    ? 'Acceso confirmado por el servidor'
                    : 'Camina hasta el acceso para entrar'}
              </span>
              {interiorError !== null && (
                <span role="alert" className="travel-error">
                  {interiorError}
                </span>
              )}
            </div>
          )}
          <form
            className="travel-form"
            data-testid="travel-form"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const mode = String(data.get('mode') ?? 'car');
              const destinationCode = resolveMunicipalityCode(
                String(data.get('destination') ?? ''),
                directory,
              );
              if (destinationCode === null) {
                setTravelError('Elige un municipio del directorio');
                return;
              }
              if (traveling) return;
              setTravelError(null);
              setTraveling(true);
              void clientRef.current
                ?.travelToMunicipality(destinationCode, mode)
                .then((ok) => {
                  setTraveling(false);
                  if (!ok) setTravelError('El servidor no pudo completar el viaje');
                })
                .catch(() => {
                  setTraveling(false);
                  setTravelError('Sin conexión con el servidor');
                });
            }}
          >
            <label htmlFor="travel-destination">Viajar a municipio</label>
            <input
              id="travel-destination"
              name="destination"
              list="travel-municipalities"
              autoComplete="off"
              maxLength={64}
              placeholder="Camagüey o 3008"
              aria-describedby="travel-hint"
              required
            />
            <datalist id="travel-municipalities">
              {directory.map((municipality) => (
                <option key={municipality.code} value={municipality.name}>
                  {municipality.code} · {municipality.provinceName}
                </option>
              ))}
            </datalist>
            <select name="mode" defaultValue="car" aria-label="Medio de transporte">
              <option value="walk">Caminando</option>
              <option value="bike">Bicicleta</option>
              <option value="motorcycle">Motocicleta</option>
              <option value="car">Automóvil</option>
              <option value="bus">Autobús</option>
              <option value="train">Tren</option>
              <option value="ferry">Ferri</option>
              <option value="boat">Embarcación</option>
              <option value="air">Avión</option>
            </select>
            <Button type="submit" variant="quiet" className="small" disabled={traveling}>
              {traveling ? 'Viajando…' : 'Viajar'}
            </Button>
            <span id="travel-hint" className="travel-hint">
              Nombre o código de los 168 municipios
            </span>
            {travelError !== null && (
              <span role="alert" className="travel-error">
                {travelError}
              </span>
            )}
          </form>
        </div>
      )}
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
