/**
 * Canal mínimo entre los clientes HTTP y el monitor de conectividad.
 *
 * Vive en `api/` para que `client.ts` no dependa de `connectivity/` y no se
 * cree un ciclo de imports. Los adaptadores informan del resultado real de la
 * petición; el monitor decide si eso demuestra un problema de conexión o no.
 */
export type ApiTransportOutcome =
  | { readonly kind: 'response'; readonly status: number }
  | { readonly kind: 'invalid_response'; readonly status: number }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'transport' }
  | { readonly kind: 'cancelled' };

export type ApiTransportListener = (outcome: ApiTransportOutcome) => void;

const listeners = new Set<ApiTransportListener>();

export function subscribeTransportOutcomes(listener: ApiTransportListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Notifica a los suscriptores sin permitir que un fallo suyo rompa la petición. */
export function reportTransportOutcome(outcome: ApiTransportOutcome): void {
  for (const listener of [...listeners]) {
    try {
      listener(outcome);
    } catch {
      // El monitor es observabilidad pasiva: nunca cambia el resultado HTTP.
    }
  }
}
