import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiFailure, ApiResult } from './client';

export type ApiState<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly failure: ApiFailure }
  | { readonly status: 'ready'; readonly data: T };

/**
 * Ejecuta una lectura de la API y cancela la anterior al cambiar de
 * dependencias o desmontar. La función de carga se guarda en una referencia
 * para no reiniciar el efecto en cada render.
 */
export function useApi<T>(
  load: (signal: AbortSignal) => Promise<ApiResult<T>>,
  deps: readonly unknown[],
): { readonly state: ApiState<T>; readonly reload: () => void } {
  const [state, setState] = useState<ApiState<T>>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    void loadRef
      .current(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.ok) {
          setState({ status: 'ready', data: result.data });
        } else {
          setState({ status: 'error', failure: result });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({ status: 'error', failure: { ok: false, status: 0, error: 'transport' } });
        }
      });
    return () => controller.abort();
    // `deps` lo decide el llamador: la lista es dinámica a propósito.
  }, [tick, ...deps]);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  return { state, reload };
}
