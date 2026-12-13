import { describe, expect, it } from 'vitest';
import { isSiestaActive, meterToneFor, moodLabel, siestaRemainingLabel } from './statusView';

describe('player — presentación del estado', () => {
  it('traduce los estados de ánimo del servidor', () => {
    expect(moodLabel('bien')).toBe('Bien');
    expect(moodLabel('hambriento')).toBe('Hambriento');
    expect(moodLabel('')).toBe('Sin datos');
  });

  it('marca energía y saciedad bajas sin depender solo del color', () => {
    expect(meterToneFor(15)).toBe('danger');
    expect(meterToneFor(35)).toBe('warning');
    expect(meterToneFor(80)).toBe('success');
  });

  it('solo considera activa una siesta que no ha terminado', () => {
    const siesta = { startedAtMs: 1_000, endsAtMs: 31_000 };
    expect(isSiestaActive(siesta, 15_000)).toBe(true);
    expect(isSiestaActive(siesta, 31_000)).toBe(false);
    expect(isSiestaActive(null, 15_000)).toBe(false);
  });

  it('muestra el tiempo restante de la siesta en lenguaje legible', () => {
    const siesta = { startedAtMs: 1_000, endsAtMs: 31_000 };
    expect(siestaRemainingLabel(siesta, 1_000)).toBe('30 s');
    expect(siestaRemainingLabel(siesta, 31_000)).toBe('Terminando…');
  });
});
