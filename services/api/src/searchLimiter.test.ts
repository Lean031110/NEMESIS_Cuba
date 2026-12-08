import { describe, expect, it } from 'vitest';
import { SearchWindowLimiter } from './searchLimiter.js';

describe('SearchWindowLimiter', () => {
  it('permite 30 solicitudes y rechaza la 31', () => {
    let now = 1_000;
    const limiter = new SearchWindowLimiter({ now: () => now });
    for (let index = 0; index < 30; index += 1) {
      expect(limiter.consume('player-a')).toBe(true);
      now += 10;
    }
    expect(limiter.consume('player-a')).toBe(false);
  });

  it('recupera la cuota al vencer la ventana', () => {
    let now = 1_000;
    const limiter = new SearchWindowLimiter({ now: () => now });
    for (let index = 0; index < 30; index += 1) expect(limiter.consume('a')).toBe(true);
    expect(limiter.consume('a')).toBe(false);
    now += 60_000;
    expect(limiter.consume('a')).toBe(true);
  });

  it('mantiene cuotas independientes por jugador', () => {
    const now = 1_000;
    const limiter = new SearchWindowLimiter({ now: () => now });
    for (let index = 0; index < 30; index += 1) expect(limiter.consume('a')).toBe(true);
    expect(limiter.consume('a')).toBe(false);
    expect(limiter.consume('b')).toBe(true);
  });

  it('acota la memoria y rechaza identidades nuevas cuando está lleno', () => {
    let now = 1_000;
    const limiter = new SearchWindowLimiter({ maxKeys: 2, now: () => now });
    expect(limiter.consume('a')).toBe(true);
    expect(limiter.consume('b')).toBe(true);
    expect(limiter.consume('c')).toBe(false);
    expect(limiter.size).toBe(2);
    expect(limiter.consume('a')).toBe(true);
    now += 60_000;
    expect(limiter.consume('c')).toBe(true);
    expect(limiter.size).toBe(1);
  });

  it('no acumula marcas ilimitadas para una identidad', () => {
    let now = 1_000;
    const limiter = new SearchWindowLimiter({ limit: 3, windowMs: 100, now: () => now });
    expect(limiter.consume('a')).toBe(true);
    now += 10;
    expect(limiter.consume('a')).toBe(true);
    now += 10;
    expect(limiter.consume('a')).toBe(true);
    expect(limiter.consume('a')).toBe(false);
    now += 100;
    expect(limiter.consume('a')).toBe(true);
  });
});
