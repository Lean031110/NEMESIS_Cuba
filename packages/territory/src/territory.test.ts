import { describe, expect, it } from 'vitest';
import {
  TERRITORY_CATALOG,
  availabilityOfId,
  fichaOf,
  firstLevelTerritories,
  listMunicipalities,
  originLabel,
  territoryPath,
  validateOrigin,
} from './index.js';

describe('catálogo territorial', () => {
  it('contiene las 15 provincias y el municipio especial', () => {
    const firstLevel = firstLevelTerritories();
    expect(firstLevel).toHaveLength(16);
    expect(firstLevel.filter((t) => t.type === 'province')).toHaveLength(15);
    expect(firstLevel.filter((t) => t.type === 'special-municipality')).toHaveLength(1);
    expect(TERRITORY_CATALOG.counts.records).toBe(184);
  });

  it('cada municipio pertenece a una provincia del catálogo', () => {
    const municipalities = TERRITORY_CATALOG.territories.filter(
      (territory) => territory.type === 'municipality',
    );
    expect(municipalities).toHaveLength(167);
    for (const municipality of municipalities) {
      const path = territoryPath(municipality.id);
      expect(path[0]?.type).toBe('country');
      expect(path[1]?.type).toBe('province');
      expect(path.at(-1)?.id).toBe(municipality.id);
    }
  });

  it('la Isla de la Juventud no admite municipios hijos', () => {
    const special = firstLevelTerritories().find(
      (territory) => territory.type === 'special-municipality',
    );
    expect(special).toBeDefined();
    expect(listMunicipalities(special!.id)).toHaveLength(0);
    expect(validateOrigin(special!.id, null)).toMatchObject({ ok: true });
    expect(validateOrigin(special!.id, 'cu-la-habana')).toMatchObject({
      ok: false,
      reason: 'municipality_not_in_province',
    });
  });

  it('valida provincia y municipio coherentes', () => {
    const province = firstLevelTerritories().find((t) => t.id === 'cu-la-habana');
    expect(province).toBeDefined();
    const municipalities = listMunicipalities('cu-la-habana');
    expect(municipalities.length).toBeGreaterThan(0);
    const municipality = municipalities[0]!;
    expect(validateOrigin('cu-la-habana', municipality.id)).toMatchObject({ ok: true });
    expect(validateOrigin('cu-la-habana', null)).toMatchObject({
      ok: false,
      reason: 'unknown_municipality',
    });
    expect(validateOrigin('no-existe', null)).toMatchObject({
      ok: false,
      reason: 'unknown_province',
    });
    expect(validateOrigin('cu-la-habana', 'cu-pinar-del-rio')).toMatchObject({
      ok: false,
      reason: 'unknown_municipality',
    });
  });

  it('una provincia no es un municipio válido', () => {
    expect(validateOrigin('cu-la-habana', 'cu-artemisa')).toMatchObject({ ok: false });
  });

  it('la disponibilidad se declara por escena, no por provincia', () => {
    const habana = availabilityOfId('cu-la-habana');
    expect(habana.verifiedPlayableScene).toBe(false);
    expect(habana.contentInDevelopment).toBe(true);
    expect(availabilityOfId('cu-artemisa').contentInDevelopment).toBe(false);
    expect(fichaOf('cu-la-habana')?.scenes).toHaveLength(1);
    expect(fichaOf('cu-la-habana')?.municipalityCount).toBeGreaterThan(0);
    expect(fichaOf('no-existe')).toBeNull();
  });

  it('compone una etiqueta legible', () => {
    const municipality = listMunicipalities('cu-la-habana')[0]!;
    expect(originLabel('cu-la-habana', municipality.id)).toBe(`${municipality.name}, La Habana`);
    expect(originLabel('cu-la-habana', null)).toBe('La Habana');
    expect(originLabel('no-existe', null)).toBeNull();
  });
});
