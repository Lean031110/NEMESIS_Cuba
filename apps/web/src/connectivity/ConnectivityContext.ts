import { createContext, useContext } from 'react';
import type { ConnectivityState } from './types';

export interface ConnectivityContextValue {
  readonly state: ConnectivityState;
  readonly isOnline: boolean;
  readonly isDegraded: boolean;
  readonly retry: () => void;
  readonly dismissRecovery: () => void;
}

export const ConnectivityContext = createContext<ConnectivityContextValue | null>(null);

export function useConnectivity(): ConnectivityContextValue {
  const context = useContext(ConnectivityContext);
  if (context === null) {
    throw new Error('useConnectivity debe usarse dentro de ConnectivityProvider');
  }
  return context;
}
