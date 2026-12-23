import { useEffect, useState } from 'react';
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
  useEffect(() => {
    if (!clock || !active) return;
    const anchor = { worldTimeMs: clock.worldTimeMs, sampledAt: performance.now() };
    const tick = () =>
      setTime((previous) => Math.max(previous ?? 0, projectClock(anchor, performance.now())));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [clock, active]);
  return time;
}
