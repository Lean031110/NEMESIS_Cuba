import { useCallback, useEffect, type JSX } from 'react';
import { Button, StatusBanner } from '../ui';
import { useConnectivity } from './ConnectivityContext';
import type { ConnectivityState } from './types';
import './connectivity.css';

/** El aviso de recuperación se muestra una sola vez y se cierra solo. */
export const RECOVERY_NOTICE_MS = 8_000;

export function formatServerResponseTime(timestamp: number | null): string {
  if (timestamp === null) return 'sin respuesta registrada en esta sesión';
  try {
    return new Date(timestamp).toLocaleTimeString('es-CU', {
      timeZone: 'America/Havana',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return new Date(timestamp).toISOString();
  }
}

function responseTimeLine(state: ConnectivityState): string {
  return `Última respuesta real del servidor: ${formatServerResponseTime(state.lastServerResponseAt)}. Los datos en pantalla son la última sincronización de cada módulo y pueden ser anteriores.`;
}

export function ConnectivityBanner(): JSX.Element | null {
  const { state, retry, dismissRecovery } = useConnectivity();
  const { recovery, status } = state;
  const recoveryAt = recovery?.at ?? null;

  useEffect(() => {
    if (recoveryAt === null) return undefined;
    const timer = setTimeout(dismissRecovery, RECOVERY_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [recoveryAt, dismissRecovery]);

  const onRetry = useCallback(() => retry(), [retry]);

  if (status === 'online' && recovery !== null) {
    return (
      <ConnectivityBar state={state}>
        <StatusBanner
          tone="success"
          title="Conexión recuperada"
          testId="connectivity-notice"
          action={
            <Button size="sm" variant="secondary" onClick={dismissRecovery}>
              Entendido
            </Button>
          }
        >
          La comunicación con los servicios de NÉMESIS CUBA se restableció. Puedes seguir usando la
          aplicación; cada módulo actualizará sus datos con sus propias herramientas.
        </StatusBanner>
      </ConnectivityBar>
    );
  }

  if (status === 'offline') {
    return (
      <ConnectivityBar state={state}>
        <StatusBanner
          tone="warning"
          title="Sin conexión a Internet"
          testId="connectivity-notice"
          action={
            <Button size="sm" variant="secondary" onClick={onRetry}>
              Reintentar
            </Button>
          }
        >
          <p>
            Este dispositivo perdió la conexión de red. Puedes seguir consultando las pantallas que
            ya están cargadas en memoria, pero las compras, transferencias y demás acciones que
            confirma el servidor no están disponibles.
          </p>
          <p className="connectivity-banner__meta">{responseTimeLine(state)}</p>
        </StatusBanner>
      </ConnectivityBar>
    );
  }

  if (status === 'server_unavailable') {
    return (
      <ConnectivityBar state={state}>
        <StatusBanner
          tone="warning"
          title="Servicios de NÉMESIS CUBA no disponibles"
          testId="connectivity-notice"
          action={
            <Button size="sm" variant="secondary" onClick={onRetry}>
              Reintentar
            </Button>
          }
        >
          <p>
            Tu dispositivo tiene conexión de red, pero no se puede comunicar con la API de NÉMESIS
            CUBA. El problema está en los servicios y no necesariamente en tu conexión. Lo que ya
            está cargado sigue visible; las acciones que necesitan confirmación del servidor no
            están disponibles.
          </p>
          <p className="connectivity-banner__meta">{responseTimeLine(state)}</p>
        </StatusBanner>
      </ConnectivityBar>
    );
  }

  if (status === 'reconnecting') {
    return (
      <ConnectivityBar state={state}>
        <StatusBanner
          tone="info"
          title="Recuperando la conexión"
          testId="connectivity-notice"
          action={
            <Button size="sm" variant="secondary" onClick={onRetry}>
              Reintentar ahora
            </Button>
          }
        >
          <p>
            Estamos intentando recuperar la comunicación con los servicios. Lo que ya está en
            pantalla puede estar desactualizado hasta que termine la comprobación.
          </p>
        </StatusBanner>
      </ConnectivityBar>
    );
  }

  // `checking`: comprobación inicial silenciosa, sin parpadeo ni aviso.
  return null;
}

function ConnectivityBar({
  state,
  children,
}: {
  readonly state: ConnectivityState;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <div
      className="connectivity-banner"
      data-testid="connectivity-banner"
      data-status={state.status}
      data-failure={state.failure ?? ''}
    >
      <div className="connectivity-banner__inner">{children}</div>
    </div>
  );
}
