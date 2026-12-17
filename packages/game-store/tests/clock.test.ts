import { describe, expect, it } from 'vitest';
import { characterWorldTimeAt, tickAt, worldTimeAt, type ClockRow } from '../src/clock.js';

const ROW: ClockRow = {
  worldId: 'w',
  epochMs: 1_000,
  lastRealMs: 10_000,
  tickMs: 60_000,
  pausedAtMs: null,
  pauseReason: null,
  version: 1,
  maxPublishedMs: 1_000,
};

describe('reloj del mundo continuo (NC-101)', () => {
  it('avanza 1:1 con el tiempo real y calcula el tick', () => {
    expect(worldTimeAt(ROW, 70_000)).toBe(61_000);
    expect(tickAt(61_000, 60_000)).toBe(1);
  });

  it('una fila histórica con pausa no congela el reloj', () => {
    expect(worldTimeAt({ ...ROW, pausedAtMs: 20_000, pauseReason: 'evento' }, 90_000)).toBe(81_000);
  });

  it('la siesta no congela ni desplaza la hora del personaje', () => {
    const state = {
      siesta: { startedAtMs: 10_000, endsAtMs: 40_000 },
      timeOffsetMs: 0,
      siestaWorldStartMs: 1_000,
    };
    expect(characterWorldTimeAt(ROW, 40_000, state)).toBe(worldTimeAt(ROW, 40_000));
  });

  it('no aplica compensaciones antiguas de siesta', () => {
    const state = { siesta: null, timeOffsetMs: 30_000, siestaWorldStartMs: null };
    expect(characterWorldTimeAt(ROW, 50_000, state)).toBe(worldTimeAt(ROW, 50_000));
    expect(characterWorldTimeAt(ROW, 350_000, state)).toBe(worldTimeAt(ROW, 350_000));
  });

  it('no permite que un reloj atrasado reste tiempo', () => {
    expect(worldTimeAt(ROW, 5_000)).toBe(1_000);
    expect(characterWorldTimeAt(ROW, 5_000)).toBe(1_000);
  });
});
