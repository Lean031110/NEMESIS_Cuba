import { ConnectivityMonitor } from './monitor';
import { createReadinessProbe } from './probe';

export function createDefaultConnectivityMonitor(): ConnectivityMonitor {
  const baseUrl = import.meta.env['VITE_API_URL'] ?? '';
  return new ConnectivityMonitor({ probe: createReadinessProbe({ baseUrl }) });
}
