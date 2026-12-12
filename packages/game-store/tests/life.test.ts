import pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { advanceLife, LifeStore } from '../src/life.js';

describe('vida y siesta', () => {
  it('no pide una conexión si falla el reloj de planificación', async () => {
    const pool = new pg.Pool();
    const connect = vi.spyOn(pool, 'connect').mockImplementation(() => {
      throw new Error('checkout inesperado');
    });
    try {
      const store = new LifeStore({
        pool,
        retryClock() {
          throw new Error('reloj interrumpido');
        },
      });
      await expect(store.processMetabolism('nemesis-cuba', 123)).rejects.toThrow(
        'reloj interrumpido',
      );
      expect(connect).not.toHaveBeenCalled();
    } finally {
      connect.mockRestore();
      await pool.end();
    }
  });

  it('aplica desgaste fuera de la siesta', () => {
    const result = advanceLife({ energy: 100, hunger: 100 }, null, 0, 3_600_000);
    expect(result.state.energy).toBe(97);
    // 100 = saciado; la saciedad perdida por hora se resta.
    expect(result.state.hunger).toBe(96);
  });

  it('la saciedad baja con el tiempo activo y no permanece saciada', () => {
    const first = advanceLife({ energy: 100, hunger: 100 }, null, 0, 3_600_000);
    const second = advanceLife(first.state, first.siesta, first.lastAppliedMs, 2 * 3_600_000);
    expect(first.state.hunger).toBe(96);
    expect(second.state.hunger).toBe(92);
    expect(second.state.hunger).toBeLessThan(first.state.hunger);
  });

  it('no consume vida durante la siesta', () => {
    const siesta = { startedAtMs: 0, endsAtMs: 30_000 };
    const result = advanceLife({ energy: 40, hunger: 50 }, siesta, 0, 20_000);
    expect(result.state).toEqual({ energy: 40, hunger: 50 });
    expect(result.siesta).toEqual(siesta);
  });

  it('recupera 25 de energía al completar los 30 s', () => {
    const siesta = { startedAtMs: 0, endsAtMs: 30_000 };
    const result = advanceLife({ energy: 40, hunger: 50 }, siesta, 0, 30_000);
    expect(result.state.energy).toBe(65);
    expect(result.siesta).toBeNull();
  });

  it('no duplica la recuperación en lecturas repetidas', () => {
    const siesta = { startedAtMs: 0, endsAtMs: 30_000 };
    const first = advanceLife({ energy: 40, hunger: 50 }, siesta, 0, 30_000);
    const second = advanceLife(first.state, first.siesta, first.lastAppliedMs, 31_000);
    expect(second.state.energy).toBeCloseTo(65 - 3 / 3600, 3);
  });

  it('no retrocede el punto de control si el reloj llega con un instante anterior', () => {
    const result = advanceLife({ energy: 80, hunger: 90 }, null, 10_000, 5_000);
    expect(result.state).toEqual({ energy: 80, hunger: 90 });
    expect(result.lastAppliedMs).toBe(10_000);
    expect(result.changed).toBe(false);
  });
});
