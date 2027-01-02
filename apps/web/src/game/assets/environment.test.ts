import { describe, expect, it } from 'vitest';
import {
  DAY_NIGHT,
  ENVIRONMENT,
  ambientColorNumber,
  climateProfile,
  havanaMinuteOfDay,
  lampsLit,
  lightingAt,
  lightingAtMinute,
  seasonAt,
  weatherPresentation,
  weatherSupported,
  windowsLit,
} from './environment';

describe('ciclo de día y noche', () => {
  it('publica 144 muestras de 10 minutos que cubren el día', () => {
    expect(DAY_NIGHT.format).toBe('nemesis.day-night/1');
    expect(DAY_NIGHT.stepMinutes).toBe(10);
    expect(DAY_NIGHT.samples.length).toBe(144);
    expect(DAY_NIGHT.profile).toBe('test-only');
  });

  it('sin reloj confirmado no inventa una hora', () => {
    expect(lightingAt(null)).toBeNull();
    expect(lightingAt(undefined)).toBeNull();
    expect(windowsLit(null)).toBe(false);
    expect(lampsLit(null)).toBe(false);
  });

  it('usa la zona IANA de La Habana, con horario de verano real', () => {
    // Enero UTC-5 y julio UTC-4: ambos instantes son mediodía local.
    expect(havanaMinuteOfDay(Date.UTC(2026, 0, 15, 17, 0))).toBe(720);
    expect(havanaMinuteOfDay(Date.UTC(2026, 6, 15, 16, 0))).toBe(720);
    expect(lightingAt(Date.UTC(2026, 0, 15, 17, 0))?.phase).toBe('midday');
  });

  it('la noche oscurece más que el mediodía y enciende luces', () => {
    const night = lightingAtMinute(0);
    const midday = lightingAtMinute(720);
    expect(night.ambient.alpha).toBeGreaterThan(midday.ambient.alpha);
    expect(windowsLit(night)).toBe(true);
    expect(lampsLit(night)).toBe(true);
    expect(windowsLit(midday)).toBe(false);
    expect(lampsLit(midday)).toBe(false);
    expect(ambientColorNumber(night)).toBeGreaterThanOrEqual(0);
  });

  it('todas las muestras tienen alfa y colores válidos', () => {
    for (const sample of DAY_NIGHT.samples) {
      expect(sample.ambient.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(sample.ambient.alpha).toBeGreaterThanOrEqual(0);
      expect(sample.ambient.alpha).toBeLessThanOrEqual(0.6);
      expect(sample.minuteOfDay).toBeGreaterThanOrEqual(0);
      expect(sample.minuteOfDay).toBeLessThan(1440);
    }
  });
});

describe('entorno y clima', () => {
  it('el clima está desactivado mientras la simulación esté pendiente', () => {
    const presentation = weatherPresentation();
    expect(presentation.enabled).toBe(false);
    expect(presentation.reason).toBe('PENDING_SIMULATION');
    expect(presentation.presets.rain).toBeDefined();
  });

  it('la nieve no se considera aplicable a Cuba', () => {
    expect(weatherSupported('snow')).toBe(false);
    expect(weatherSupported('rain')).toBe(true);
  });

  it('conoce las 16 provincias y su estado de datos', () => {
    expect(ENVIRONMENT.profiles.length).toBe(16);
    const habana = climateProfile('cu-la-habana');
    expect(habana?.name).toBe('La Habana');
    expect(habana?.status).toBe('pending_simulation');
    expect(climateProfile('cu-narnia')).toBeNull();
  });

  it('distingue estación climática de etiqueta de calendario', () => {
    expect(seasonAt(Date.UTC(2026, 7, 1, 16, 0))).toEqual({
      month: 8,
      climateSeason: 'wet',
      calendarSeason: 'summer',
    });
    expect(seasonAt(Date.UTC(2026, 0, 15, 17, 0))).toEqual({
      month: 1,
      climateSeason: 'dry',
      calendarSeason: 'winter',
    });
  });
});

describe('coherencia del tinte que pinta la escena', () => {
  it('el atardecer tiene color cálido, nunca negro', () => {
    const sunset = lightingAtMinute(17 * 60);
    expect(sunset.phase).toBe('sunset');
    expect(ambientColorNumber(sunset)).not.toBe(0);
    expect((ambientColorNumber(sunset) >> 16) & 0xff).toBeGreaterThan(
      ambientColorNumber(sunset) & 0xff,
    );
  });

  it('cada muestra declara un color hexadecimal válido', () => {
    for (const sample of DAY_NIGHT.samples) {
      expect(sample.ambient.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(sample.ambient.alpha).toBeGreaterThanOrEqual(0);
      expect(sample.ambient.alpha).toBeLessThanOrEqual(1);
    }
  });
});
