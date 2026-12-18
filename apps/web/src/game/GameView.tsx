import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import Phaser from 'phaser';
import { Badge, Button, Section } from '../../../../packages/design-system';
import type { LifeSnapshot, NpcView } from '../api/types';
import { havanaTime } from '../phone/format';
import {
  AuthoritativeMovementClient,
  isNewerState,
  type AuthoritativeState,
  type MovementApi,
  type MovementDirection,
} from './movementClient';
import { NeighborhoodScene } from './NeighborhoodScene';

export interface GameViewProps {
  readonly api: MovementApi;
  readonly active?: boolean;
  readonly onUnauthorized?: () => void;
  readonly npcs?: readonly NpcView[];
  readonly playerName?: string;
  readonly clockMs?: number | null;
  readonly locationName?: string;
  readonly life?: LifeSnapshot | null;
  readonly selectedNpc?: NpcView | null;
  readonly onSelectNpc?: (npc: NpcView | null) => void;
  /** Lugar elegido en la escena o en la lista; `null` = ninguno. */
  readonly selectedPlaceId?: string | null;
  /** Posición confirmada dentro del radio del lugar seleccionado. */
  readonly placeAvailable?: boolean;
  readonly onSelectPlace?: (placeId: string | null) => void;
  /**
   * Recibe cada posición confirmada por el servidor (y `null` si no hay
   * ninguna). El padre recalcula el lugar actual con este estado.
   */
  readonly onConfirmedPosition?: (state: AuthoritativeState | null) => void;
  readonly onOpenPhone?: () => void;
}

const CONTROLS: readonly { direction: MovementDirection; label: string; name: string }[] = [
  { direction: 'north', label: '▲', name: 'mover al norte' },
  { direction: 'west', label: '◀', name: 'mover al oeste' },
  { direction: 'south', label: '▼', name: 'mover al sur' },
  { direction: 'east', label: '▶', name: 'mover al este' },
];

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
  selectedNpc = null,
  onSelectNpc = () => undefined,
  selectedPlaceId = null,
  placeAvailable = false,
  onSelectPlace = () => undefined,
  onConfirmedPosition = () => undefined,
  onOpenPhone = () => undefined,
}: GameViewProps): JSX.Element {
  const [following, setFollowing] = useState(true);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const clientRef = useRef<AuthoritativeMovementClient | null>(null);
  const sceneRef = useRef<NeighborhoodScene | null>(null);
  const unauthorizedRef = useRef(onUnauthorized);
  const activeRef = useRef(active);
  const selectPlaceRef = useRef(onSelectPlace);
  const confirmedRef = useRef(onConfirmedPosition);
  const acceptedStateRef = useRef<AuthoritativeState | null>(null);
  unauthorizedRef.current = onUnauthorized;
  activeRef.current = active;
  selectPlaceRef.current = onSelectPlace;
  confirmedRef.current = onConfirmedPosition;
  const [state, setState] = useState<AuthoritativeState | null>(null);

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
        // recibe para recalcular el lugar actual. Solo si es más nueva.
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
      onTransportError: (message) => setStatus(`sin conexión con la API: ${message}`),
    });
    clientRef.current = client;
    void client.sync().then((synced) => {
      if (synced === null) {
        confirmedRef.current(null);
        setStatus((current) =>
          current.startsWith('conectado') || current.startsWith('sin conexión')
            ? current
            : 'sin posición confirmada por el servidor',
        );
      }
    });

    const host = hostRef.current;
    if (host === null) {
      return () => {
        client.dispose();
        clientRef.current = null;
      };
    }

    // Garantiza una única instancia: si ya existía un juego (StrictMode o
    // re-montaje), se destruye antes de crear el nuevo.
    if (gameRef.current !== null) {
      try {
        gameRef.current.destroy(true);
      } catch {
        // ignorar: el juego ya estaba destruido
      }
      gameRef.current = null;
      while (host.firstChild) host.removeChild(host.firstChild);
    }

    const scene = new NeighborhoodScene(
      client,
      () => activeRef.current,
      (npc) => onSelectNpc(npc),
      npcs,
      (placeId) => selectPlaceRef.current(placeId),
    );
    sceneRef.current = scene;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      input: { activePointers: 2 },
      parent: host,
      width: 960,
      height: 640,
      backgroundColor: '#16120f',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene,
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
      client.dispose();
      clientRef.current = null;
    };
    // La escena se monta una vez; los NPC llegan por `setNpcs`.
  }, [api]);

  useEffect(() => {
    sceneRef.current?.setNpcs(npcs);
  }, [npcs]);

  useEffect(() => {
    sceneRef.current?.setPlaceSelection(selectedPlaceId, placeAvailable);
  }, [selectedPlaceId, placeAvailable]);

  useEffect(() => {
    sceneRef.current?.setFollowing(following);
  }, [api, following]);

  const energy = life?.energy ?? null;
  const hunger = life?.hunger ?? null;

  return (
    <Section className="game-shell">
      <div className="game-hud" data-testid="game-hud">
        <div className="hud-identity">
          <Badge>TEST_ONLY</Badge>
          <strong data-testid="hud-player">{playerName}</strong>
          <small data-testid="hud-connection">{status}</small>
          <span className="hud-status" data-testid="movement-status">
            {status}
          </span>
        </div>
        <div className="hud-chips">
          <span data-testid="hud-havana">🇨🇺 {havana}</span>
          <span data-testid="hud-world-clock">{worldClockLabel(clockMs)}</span>
          <span data-testid="hud-location">{locationName}</span>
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
      <div ref={hostRef} className="game-canvas" role="img" aria-label="Barrio Primer Encuentro" />
      <div className="hud-chips" role="group" aria-label="Cámara">
        <Button
          type="button"
          variant="quiet"
          aria-pressed={following}
          onClick={() => {
            setFollowing(!following);
          }}
        >
          {following ? 'Cámara: seguimiento' : 'Cámara: libre'}
        </Button>
        <Button type="button" variant="quiet" onClick={() => sceneRef.current?.zoomBy(-0.25)}>
          Alejar
        </Button>
        <Button type="button" variant="quiet" onClick={() => sceneRef.current?.zoomBy(0.25)}>
          Acercar
        </Button>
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
      {selectedNpc !== null && (
        <div className="npc-selection" data-testid="npc-selection">
          <strong>{selectedNpc.displayName}</strong>
          <span>{selectedNpc.activityLabel}</span>
          <Button type="button" variant="quiet" className="small" onClick={() => onSelectNpc(null)}>
            Cerrar
          </Button>
        </div>
      )}
      <div className="touch-controls" role="group" aria-label="Controles táctiles">
        {CONTROLS.map(({ direction, label, name }) => (
          <Button
            key={direction}
            type="button"
            aria-label={name}
            data-testid={`touch-${direction}`}
            onClick={() => {
              void clientRef.current?.intend(direction);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
    </Section>
  );
}
