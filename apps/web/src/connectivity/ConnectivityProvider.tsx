import {
  useCallback,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type JSX,
  type ReactNode,
} from 'react';
import { ConnectivityBanner } from './ConnectivityBanner';
import { ConnectivityContext, type ConnectivityContextValue } from './ConnectivityContext';
import { createDefaultConnectivityMonitor } from './defaultMonitor';
import { ConnectivityMonitor } from './monitor';

export interface ConnectivityProviderProps {
  readonly children: ReactNode;
  /** Permite inyectar un monitor con sonda simulada en pruebas. */
  readonly monitor?: ConnectivityMonitor;
}

export function ConnectivityProvider({
  children,
  monitor: suppliedMonitor,
}: ConnectivityProviderProps): JSX.Element {
  const monitor = useMemo(
    () => suppliedMonitor ?? createDefaultConnectivityMonitor(),
    [suppliedMonitor],
  );

  useEffect(() => {
    monitor.start();
    return () => monitor.stop();
  }, [monitor]);

  const state = useSyncExternalStore(monitor.subscribe, monitor.getSnapshot, monitor.getSnapshot);
  const retry = useCallback(() => monitor.retryNow(), [monitor]);
  const dismissRecovery = useCallback(() => monitor.dismissRecovery(), [monitor]);

  const value = useMemo<ConnectivityContextValue>(
    () => ({
      state,
      isOnline: state.status === 'online',
      isDegraded: state.status === 'offline' || state.status === 'server_unavailable',
      retry,
      dismissRecovery,
    }),
    [state, retry, dismissRecovery],
  );

  return (
    <ConnectivityContext.Provider value={value}>
      {children}
      <ConnectivityBanner />
    </ConnectivityContext.Provider>
  );
}
