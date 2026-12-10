/**
 * Latido de presencia.
 *
 * El servidor es la autoridad: este cliente solo mantiene la conexión y envía
 * heartbeats. No envía identidad ni posición. Si el socket se cae, reintenta
 * con retroceso y se detiene al cerrar sesión.
 */
const HEARTBEAT_MS = 25_000;
const RECONNECT_MIN_MS = 2_000;
const RECONNECT_MAX_MS = 30_000;

export interface PresenceHandle {
  stop(): void;
}

export function startPresence(worldId: string): PresenceHandle {
  let socket: WebSocket | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;
  let stopped = false;

  const clearHeartbeat = (): void => {
    if (heartbeat !== null) {
      clearInterval(heartbeat);
      heartbeat = null;
    }
  };

  const schedule = (): void => {
    if (stopped) return;
    const delay = Math.min(RECONNECT_MIN_MS * 2 ** attempt, RECONNECT_MAX_MS);
    attempt += 1;
    retry = setTimeout(connect, delay);
  };

  const connect = (): void => {
    if (stopped) return;
    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${scheme}://${window.location.host}/ws/presence?worldId=${encodeURIComponent(worldId)}`;
    try {
      socket = new WebSocket(url);
    } catch {
      schedule();
      return;
    }
    socket.addEventListener('open', () => {
      attempt = 0;
      clearHeartbeat();
      heartbeat = setInterval(() => {
        if (socket?.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'heartbeat' }));
        }
      }, HEARTBEAT_MS);
    });
    socket.addEventListener('close', (event) => {
      clearHeartbeat();
      socket = null;
      // 1008 = política/sesión inválida. Reintentar no arregla una cookie
      // revocada y genera ruido; la sesión se restaura en la próxima carga.
      if (event.code === 1008) {
        stopped = true;
        return;
      }
      schedule();
    });
    socket.addEventListener('error', () => {
      socket?.close();
    });
  };

  connect();

  return {
    stop(): void {
      stopped = true;
      clearHeartbeat();
      if (retry !== null) clearTimeout(retry);
      retry = null;
      socket?.close();
      socket = null;
    },
  };
}
