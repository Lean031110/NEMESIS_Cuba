import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  formatHavanaDate,
  formatHavanaTime,
  havanaDayKey,
  havanaParts,
} from './havanaClock.js';

describe('packages/domain — reloj Havana (UTC interno, presentación local)', () => {
  it('presenta la medianoche UTC de La Habana con el día correcto', () => {
    // 2026-01-01 00:00 America/Havana == 2026-01-01 05:00Z (UTC-5, sin horario de verano en enero).
    const midnight = Date.UTC(2026, 0, 1, 5, 0, 0);
    const parts = havanaParts(midnight);

    expect(parts.dayKey).toBe('2026-01-01');
    expect(formatHavanaTime(midnight)).toBe('00:00:00');
    expect(formatHavanaDate(midnight)).toBe('01/01/2026');
  });

  it('cambia de día exactamente en la medianoche de La Habana', () => {
    const before = Date.UTC(2026, 0, 1, 4, 59, 59);
    const atMidnight = Date.UTC(2026, 0, 1, 5, 0, 0);

    expect(havanaDayKey(before)).toBe('2025-12-31');
    expect(havanaDayKey(atMidnight)).toBe('2026-01-01');
  });

  it('usa la zona IANA, no un offset fijo: la misma fecha se presenta distinta en UTC', () => {
    const instant = Date.UTC(2026, 5, 15, 5, 0, 0);

    // El instante es 2026-06-15T05:00Z; en La Habana sigue siendo 15/06 porque UTC-5.
    expect(havanaDayKey(instant)).toBe('2026-06-15');
    // Y un instante 12 horas antes cruza el día en Havana aunque en UTC siga el 14.
    expect(havanaDayKey(instant - 12 * 3600 * 1000)).toBe('2026-06-14');
  });

  it('formatea duraciones con recorte seguro', () => {
    expect(formatDuration(0)).toBe('0 s');
    expect(formatDuration(59.4)).toBe('59 s');
    expect(formatDuration(125)).toBe('2 min 05 s');
    expect(formatDuration(-3)).toBe('0 s');
  });
});
