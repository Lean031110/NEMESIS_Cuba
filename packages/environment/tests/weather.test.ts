import { describe, expect, it } from 'vitest';
import { ambientFor, weatherFor } from '../src/index.js';

const NOON = Date.UTC(2026, 6, 15, 16, 0, 0);
const NIGHT = Date.UTC(2026, 6, 15, 4, 0, 0);
const DRY = Date.UTC(2026, 0, 15, 16, 0, 0);

describe('clima determinista', () => {
  it('repite exactamente el mismo parte para el mismo instante', () => {
    const first = weatherFor({ worldId: 'cuba', nowMs: NOON });
    const second = weatherFor({ worldId: 'cuba', nowMs: NOON });
    expect(second).toEqual(first);
  });

  it('marca temporada lluviosa y seca según el mes', () => {
    expect(weatherFor({ worldId: 'cuba', nowMs: NOON }).season).toBe('rainy');
    expect(weatherFor({ worldId: 'cuba', nowMs: DRY }).season).toBe('dry');
  });

  it('distingue día y noche', () => {
    expect(weatherFor({ worldId: 'cuba', nowMs: NOON }).isDaylight).toBe(true);
    expect(weatherFor({ worldId: 'cuba', nowMs: NIGHT }).isDaylight).toBe(false);
  });

  it('mantiene rangos físicos y texto escrito', () => {
    for (let hour = 0; hour < 24; hour += 1) {
      const state = weatherFor({ worldId: 'cuba', nowMs: Date.UTC(2026, 8, 3, hour) });
      expect(state.temperatureC).toBeGreaterThanOrEqual(12);
      expect(state.temperatureC).toBeLessThanOrEqual(40);
      expect(state.humidity).toBeGreaterThanOrEqual(50);
      expect(state.humidity).toBeLessThanOrEqual(96);
      expect(state.windKph).toBeGreaterThanOrEqual(0);
      expect(state.summary).toContain('°C');
    }
  });

  it('cambia entre mundos sin compartir estado global', () => {
    const a = weatherFor({ worldId: 'cuba', nowMs: NOON });
    const b = weatherFor({ worldId: 'otro-mundo', nowMs: NOON });
    expect(a.dayKey).toBe(b.dayKey);
    expect(typeof a.condition).toBe('string');
    expect(typeof b.condition).toBe('string');
  });
});

describe('ambiente local', () => {
  it('respeta el tipo de lugar y el clima', () => {
    const state = ambientFor({
      worldId: 'cuba',
      placeId: 'bodega-la-esquina',
      placeKind: 'bodega',
      nowMs: NOON,
    });
    expect(state.placeKind).toBe('bodega');
    expect(state.events.length).toBeGreaterThan(0);
    expect(['empty', 'quiet', 'busy']).toContain(state.crowd);
    expect(['low', 'medium', 'high']).toContain(state.noise);
  });

  it('es determinista y no inventa eventos fuera del catálogo', () => {
    const query = {
      worldId: 'cuba',
      placeId: 'parque-central',
      placeKind: 'parque',
      nowMs: NOON,
    } as const;
    expect(ambientFor(query)).toEqual(ambientFor(query));
    for (const event of ambientFor(query).events) {
      expect(event.id.startsWith('amb-')).toBe(true);
      expect(event.label.length).toBeGreaterThan(0);
    }
  });

  it('baja el movimiento de noche', () => {
    const state = ambientFor({
      worldId: 'cuba',
      placeId: 'consultorio',
      placeKind: 'consultorio',
      nowMs: NIGHT,
    });
    expect(state.weather.isDaylight).toBe(false);
    expect(['quiet', 'empty']).toContain(state.crowd);
  });
});
