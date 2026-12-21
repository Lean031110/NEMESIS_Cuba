import { describe, expect, it } from 'vitest';
import { tickAt, worldTimeAt, type ClockRow } from '../src/clock.js';

const ROW: ClockRow = {
  worldId: 'w',
  epochMs: 1_000,
  lastRealMs: 10_000,
  tickMs: 60_000,
  version: 1,
};

describe('reloj del mundo', () => {
  it('avanza con el tiempo real y calcula el tick', () => {
    expect(worldTimeAt(ROW, 70_000)).toBe(61_000);
    expect(tickAt(61_000, 60_000)).toBe(1);
  });

  it('no permite que un reloj atrasado reste tiempo', () => {
    expect(worldTimeAt(ROW, 5_000)).toBe(1_000);
  });

  it('no expone estado de pausa en el reloj ni en el personaje', () => {
    const row: ClockRow = ROW;
    expect(Object.keys(row).sort()).toEqual([
      'epochMs',
      'lastRealMs',
      'tickMs',
      'version',
      'worldId',
    ]);
    // El único reloj es el mundial: no hay una segunda hora por personaje.
    expect(worldTimeAt(row, 20_000)).toBe(11_000);
  });

  it('el tiempo transcurrido durante una desconexión o reinicio se cuenta completo', () => {
    // Un proceso nuevo lee las mismas anclas: no hay contador en memoria.
    const restarted: ClockRow = { ...ROW, version: 3 };
    expect(worldTimeAt(restarted, 10_000 + 3_600_000)).toBe(1_000 + 3_600_000);
  });
});
