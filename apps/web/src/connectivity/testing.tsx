import type { ReactNode } from 'react';
import { ConnectivityContext, type ConnectivityContextValue } from './ConnectivityContext';
import { createInitialConnectivityState } from './machine';

/** Contexto de conectividad fijo para pruebas de componentes. */
export function connectivityValue(online = true): ConnectivityContextValue {
  const state = createInitialConnectivityState(1_000);
  return {
    state: online
      ? { ...state, status: 'online', lastReadyAt: 1_000 }
      : { ...state, status: 'offline', failure: 'offline' },
    isOnline: online,
    isDegraded: !online,
    retry: () => undefined,
    dismissRecovery: () => undefined,
  };
}

export function ConnectivityTestProvider({
  children,
  online = true,
}: {
  readonly children: ReactNode;
  readonly online?: boolean;
}): ReactNode {
  return (
    <ConnectivityContext.Provider value={connectivityValue(online)}>
      {children}
    </ConnectivityContext.Provider>
  );
}
