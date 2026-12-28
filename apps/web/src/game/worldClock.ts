import { useEffect, useRef, useState } from 'react';
import type { ClockView } from '../api/types';

/** Solo presentación: la simulación y las expiraciones siguen en el servidor. */
export function projectClock(
  anchor: { worldTimeMs: number; sampledAt: number },
  now: number,
): number {
  return anchor.worldTimeMs + Math.max(0, now - anchor.sampledAt);
}

export function useWorldClock(clock: ClockView | null, active: boolean) {
  const [time, setTime] = useState<number | null>(null);
  const sampledAt = useRef(0);
  // Cambiar de aplicación suspende el repintado, no reinicia la muestra.
  useEffect(() => {
    sampledAt.current = performance.now();
  }, [clock]);

  useEffect(() => {
    if (!clock || !active) return;
    const anchor = { worldTimeMs: clock.worldTimeMs, sampledAt: sampledAt.current };
    const tick = () =>
      setTime((previous) => Math.max(previous ?? 0, projectClock(anchor, performance.now())));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [clock, active]);
  return time;
}
