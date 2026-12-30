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

it('el reloj global sigue avanzando durante un interior y tras volver al barrio', () => {
  vi.useFakeTimers();
  const clock = { worldId: 'test', worldTimeMs: 10000, tick: 10, tickMs: 1000, version: 1 };
  // El interior solo pausa la escena Phaser exterior: la app del mundo sigue
  // activa y el reloj no se reinicia ni se detiene.
  const view = renderHook(({ sample, active }) => useWorldClock(sample, active), {
    initialProps: { sample: clock, active: true },
  });
  try {
    act(() => vi.advanceTimersByTime(3000));
    const beforeInterior = view.result.current;
    expect(beforeInterior).toBe(13000);
    // Estancia en el interior: mismo reloj, sin nueva lectura del servidor.
    act(() => vi.advanceTimersByTime(12000));
    const insideInterior = view.result.current;
    expect(insideInterior).toBe(25000);
    expect(insideInterior).toBeGreaterThan(beforeInterior ?? 0);
    // Vuelta al barrio: el reloj continúa desde el mismo ancla, sin saltar atrás.
    act(() => vi.advanceTimersByTime(4000));
    expect(view.result.current).toBe(29000);
    expect(view.result.current).toBeGreaterThan(insideInterior ?? 0);
    // Una lectura posterior del servidor actualiza la muestra sin retroceso.
    view.rerender({ sample: { ...clock, worldTimeMs: 31000, version: 2 }, active: true });
    expect(view.result.current).toBe(31000);
  } finally {
    view.unmount();
    vi.useRealTimers();
  }
});
