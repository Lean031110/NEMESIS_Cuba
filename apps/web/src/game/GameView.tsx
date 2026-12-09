import { useEffect, useRef, useState, type JSX } from 'react';
import Phaser from 'phaser';
import {
  AuthoritativeMovementClient,
  type AuthoritativeState,
  type MovementApi,
  type MovementDirection,
} from './movementClient';
import { NeighborhoodScene } from './NeighborhoodScene';

export interface GameViewProps {
  readonly api: MovementApi;
  /** El teléfono está mostrando otra app: la escena sigue viva pero no acepta input. */
  readonly active?: boolean;
  /** La sesión dejó de ser válida: vuelve a la pantalla de entrada. */
  readonly onUnauthorized?: () => void;
}

const CONTROLS: readonly { direction: MovementDirection; label: string }[] = [
  { direction: 'north', label: '▲' },
  { direction: 'west', label: '◀' },
  { direction: 'south', label: '▼' },
  { direction: 'east', label: '▶' },
];

export function GameView({ api, active = true, onUnauthorized }: GameViewProps): JSX.Element {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const clientRef = useRef<AuthoritativeMovementClient | null>(null);
  const unauthorizedRef = useRef(onUnauthorized);
  const activeRef = useRef(active);
  unauthorizedRef.current = onUnauthorized;
  activeRef.current = active;
  const [state, setState] = useState<AuthoritativeState | null>(null);
  const [status, setStatus] = useState('sincronizando…');

  useEffect(() => {
    // El cliente se crea dentro del efecto: en StrictMode el montaje se repite
    // y un cliente ya destruido no debe reutilizarse.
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
            ? 'conflicto de versión: reconciliado con el servidor'
            : 'secuencia desordenada: reconciliado con el servidor',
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
    if (host === null) {
      return undefined;
    }
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: host,
      width: 960,
      height: 640,
      backgroundColor: '#0b0f16',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [new NeighborhoodScene(client, () => activeRef.current)],
    });

    return () => {
      game.destroy(true);
      client.dispose();
      clientRef.current = null;
    };
  }, [api]);

  return (
    <section className="game-shell">
      <div className="game-hud">
        <span className="badge">HUD React</span>
        <span data-testid="movement-status">{status}</span>
        <span className="hud-metrics" data-testid="hud-metrics">
          {state === null
            ? 'v— · seq—'
            : `v${state.version} · seq ${state.sequence} · (${state.x}, ${state.y}) · ${state.facing}`}
        </span>
      </div>
      <div ref={hostRef} className="game-canvas" aria-label="Zona de prueba de movimiento" />
      <div className="touch-controls" role="group" aria-label="Controles táctiles">
        {CONTROLS.map(({ direction, label }) => (
          <button
            key={direction}
            type="button"
            aria-label={`mover al ${direction}`}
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
