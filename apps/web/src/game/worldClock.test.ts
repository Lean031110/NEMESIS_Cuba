// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useWorldClock } from './worldClock';

it('recupera el tiempo pasado en Chat sin red y acepta una nueva lectura al volver', () => {
  vi.useFakeTimers();
  const clock = { worldId: 'test', worldTimeMs: 10000, tick: 10, tickMs: 1000, version: 1 };
  const view = renderHook(({ sample, active }) => useWorldClock(sample, active), {
    initialProps: { sample: clock, active: true },
  });
  try {
    act(() => vi.advanceTimersByTime(2000));
    expect(view.result.current).toBe(12000);
    view.rerender({ sample: clock, active: false });
    act(() => vi.advanceTimersByTime(60000));
    view.rerender({ sample: clock, active: true });
    expect(view.result.current).toBe(72000);
    view.rerender({ sample: { ...clock, worldTimeMs: 74000, version: 2 }, active: true });
    expect(view.result.current).toBe(74000);
  } finally {
    view.unmount();
    vi.useRealTimers();
  }
});
