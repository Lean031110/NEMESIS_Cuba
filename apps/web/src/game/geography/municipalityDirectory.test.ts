import { describe, expect, it, vi } from 'vitest';
import { loadMunicipalityDirectory, resolveMunicipalityCode } from './municipalityDirectory';

const directory = [
  {
    code: '3008',
    name: 'Camagüey',
    locality: 'Camagüey',
    provinceCode: '03',
    provinceName: 'Camagüey',
  },
  {
    code: '2301',
    name: 'La Habana',
    locality: 'La Habana',
    provinceCode: '23',
    provinceName: 'La Habana',
  },
];

describe('directorio municipal', () => {
  it('carga, valida y ordena los municipios', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => ({ municipalities: [directory[0], directory[1]] }),
    })) as unknown as typeof fetch;
    const result = await loadMunicipalityDirectory({ baseUrl: 'https://api.test', fetcher });
    expect(result.map((entry) => entry.code)).toEqual(['3008', '2301']);
    expect(fetcher).toHaveBeenCalledWith('https://api.test/public/geography/municipalities', {
      headers: { accept: 'application/json' },
    });
  });

  it('resuelve código, nombre exacto y prefijo único', () => {
    expect(resolveMunicipalityCode('3008', directory)).toBe('3008');
    expect(resolveMunicipalityCode(' camagüey ', directory)).toBe('3008');
    expect(resolveMunicipalityCode('La Hab', directory)).toBe('2301');
    expect(resolveMunicipalityCode('Santa', directory)).toBeNull();
    expect(resolveMunicipalityCode('', directory)).toBeNull();
  });

  it('rechaza respuestas que no son un directorio', async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => ({ municipalities: null }),
    })) as unknown as typeof fetch;
    await expect(
      loadMunicipalityDirectory({ baseUrl: 'https://api.test', fetcher }),
    ).rejects.toThrow('directorio municipal inválido');
  });
});
