import { useEffect, useRef, useState, type JSX } from 'react';
import Phaser from 'phaser';
import type { LifeSnapshot, NpcView } from '../api/types';
import { havanaTime } from '../phone/format';
import {
  AuthoritativeMovementClient,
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
  onOpenPhone = () => undefined,
}: GameViewProps): JSX.Element {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const clientRef = useRef<AuthoritativeMovementClient | null>(null);
  const sceneRef = useRef<NeighborhoodScene | null>(null);
  const unauthorizedRef = useRef(onUnauthorized);
  const activeRef = useRef(active);
  unauthorizedRef.current = onUnauthorized;
  activeRef.current = active;
  const [state, setState] = useState<AuthoritativeState | null>(null);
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
        setState(next);
        setStatus('conectado · posición del servidor');
      },
      onConflict: (reason, next) => {
        setState(next);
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
        setStatus((current) =>
          current.startsWith('conectado') || current.startsWith('sin conexión')
            ? current
            : 'sin posición confirmada por el servidor',
        );
      }
    });

    const host = hostRef.current;
    if (host === null) return undefined;
    const scene = new NeighborhoodScene(
      client,
      () => activeRef.current,
      (npc) => onSelectNpc(npc),
      npcs,
    );
    sceneRef.current = scene;
    const game = new Phaser.Game({
      type: Phaser.AUTO,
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

    return () => {
      game.destroy(true);
      sceneRef.current = null;
      client.dispose();
      clientRef.current = null;
    };
    // La escena se monta una vez; los NPC llegan por `setNpcs`.
  }, [api]);

  useEffect(() => {
    sceneRef.current?.setNpcs(npcs);
  }, [npcs]);

  const energy = life?.energy ?? null;
  const hunger = life?.hunger ?? null;

  return (
    <section className="game-shell">
      <div className="game-hud" data-testid="game-hud">
        <div className="hud-identity">
          <span className="badge">HUD</span>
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
          <span
            data-testid="hud-life"
            className={
              (energy !== null && energy <= 25) || (hunger !== null && hunger <= 25)
                ? 'is-low'
                : undefined
            }
          >
            ⚡ {energy === null ? '—' : Math.round(energy)} · 🍽{' '}
            {hunger === null ? '—' : Math.round(hunger)}
          </span>
          <button type="button" className="hud-phone" data-testid="hud-phone" onClick={onOpenPhone}>
            ☎ Teléfono
          </button>
        </div>
        <span className="hud-metrics" data-testid="hud-metrics">
          {state === null
            ? 'v— · seq—'
            : `v${state.version} · seq ${state.sequence} · (${state.x}, ${state.y}) · ${state.facing}`}
        </span>
      </div>
      <div ref={hostRef} className="game-canvas" aria-label="Barrio Primer Encuentro" />
      <div className="hud-vitals" aria-hidden="true">
        <div className={energy !== null && energy <= 25 ? 'is-low' : undefined}>
          <span>Energía</span>
          <progress max={100} value={energy ?? 0} />
        </div>
        <div className={hunger !== null && hunger <= 25 ? 'is-low' : undefined}>
          <span>Saciedad</span>
          <progress max={100} value={hunger ?? 0} />
        </div>
      </div>
      {selectedNpc !== null && (
        <div className="npc-selection" data-testid="npc-selection">
          <strong>{selectedNpc.displayName}</strong>
          <span>{selectedNpc.activityLabel}</span>
          <button type="button" className="ghost small" onClick={() => onSelectNpc(null)}>
            Cerrar
          </button>
        </div>
      )}
      <div className="touch-controls" role="group" aria-label="Controles táctiles">
        {CONTROLS.map(({ direction, label, name }) => (
          <button
            key={direction}
            type="button"
            aria-label={name}
            data-testid={`touch-${direction}`}
            onClick={() => {
              void clientRef.current?.intend(direction);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
