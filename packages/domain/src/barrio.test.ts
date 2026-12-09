import { describe, expect, it } from 'vitest';
import { BARRIO_PROTOTIPO_01, distanceMilli, findLocation, locationAt } from './barrio.js';

describe('dominio — barrio prototipo', () => {
  it('declara explícitamente que no es geografía canónica', () => {
    expect(BARRIO_PROTOTIPO_01.testOnly).toBe(true);
    expect(BARRIO_PROTOTIPO_01.sourceStatus).toBe('PENDING_SOURCE_VALIDATION');
    expect(BARRIO_PROTOTIPO_01.locations.length).toBeGreaterThanOrEqual(6);
    expect(new Set(BARRIO_PROTOTIPO_01.locations.map((item) => item.id)).size).toBe(
      BARRIO_PROTOTIPO_01.locations.length,
    );
  });

  it('reconoce el punto de llegada en el spawn', () => {
    expect(locationAt(BARRIO_PROTOTIPO_01, BARRIO_PROTOTIPO_01.zone.spawn)?.id).toBe(
      'punto-de-llegada',
    );
  });

  it('no inventa una ubicación fuera de todos los radios', () => {
    expect(locationAt(BARRIO_PROTOTIPO_01, { x: 24_000, y: 16_000 })).toBeNull();
  });

  it('elige la ubicación más cercana cuando dos radios se solapan', () => {
    const barrio = {
      ...BARRIO_PROTOTIPO_01,
      locations: [
        {
          id: 'lejos',
          name: 'Lejos',
          kind: 'park' as const,
          description: '',
          x: 0,
          y: 0,
          radius: 2_000,
        },
        {
          id: 'cerca',
          name: 'Cerca',
          kind: 'park' as const,
          description: '',
          x: 100,
          y: 0,
          radius: 2_000,
        },
      ],
    };
    expect(locationAt(barrio, { x: 90, y: 0 })?.id).toBe('cerca');
  });

  it('calcula distancias enteras y encuentra por id', () => {
    expect(distanceMilli({ x: 0, y: 0 }, { x: 3_000, y: 4_000 })).toBe(5_000);
    expect(findLocation(BARRIO_PROTOTIPO_01, 'cadeca-central')?.name).toContain('CADECA');
    expect(findLocation(BARRIO_PROTOTIPO_01, 'no-existe')).toBeNull();
  });
});
