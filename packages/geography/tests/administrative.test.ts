import { describe, expect, it } from 'vitest';
import {
  ADMINISTRATIVE_CATALOG,
  auditAdministrativeCatalog,
  firstLevelTerritories,
  municipalitiesOfProvince,
  municipalityPlacement,
  provinceCapitalMunicipality,
} from '../src/index.js';

describe('catálogo administrativo', () => {
  it('conserva los 16 territorios de primer nivel', () => {
    const territories = firstLevelTerritories();
    expect(territories).toHaveLength(16);
    expect(territories.filter((territory) => territory.type === 'province')).toHaveLength(15);
    expect(
      territories.filter((territory) => territory.type === 'special-municipality'),
    ).toHaveLength(1);
    expect(territories.map((territory) => territory.administrativeCode)).toEqual([
      '21',
      '22',
      '23',
      '24',
      '25',
      '26',
      '27',
      '28',
      '29',
      '30',
      '31',
      '32',
      '33',
      '34',
      '35',
      '4001',
    ]);
  });

  it('registra los 168 municipios con códigos estables y sin duplicados', () => {
    expect(ADMINISTRATIVE_CATALOG.municipalities).toHaveLength(167);
    expect(ADMINISTRATIVE_CATALOG.allMunicipalities).toHaveLength(168);
    expect(ADMINISTRATIVE_CATALOG.specialMunicipality.administrativeCode).toBe('4001');
    const ids = new Set(ADMINISTRATIVE_CATALOG.allMunicipalities.map((item) => item.id));
    const codes = new Set(
      ADMINISTRATIVE_CATALOG.allMunicipalities.map((item) => item.administrativeCode),
    );
    expect(ids.size).toBe(168);
    expect(codes.size).toBe(168);
  });

  it('no deja municipios sin provincia ni códigos sin registro', () => {
    for (const municipality of ADMINISTRATIVE_CATALOG.allMunicipalities) {
      expect(municipality.parentId).not.toBeNull();
      expect(municipality.administrativeCode).toMatch(/^\d{4}$/);
      const parent = ADMINISTRATIVE_CATALOG.byId.get(municipality.parentId!);
      expect(parent).toBeDefined();
      if (municipality.type === 'municipality') {
        expect(parent?.type).toBe('province');
      } else {
        expect(parent?.type).toBe('country');
      }
    }
  });

  it('asigna una capital dentro de cada territorio', () => {
    for (const territory of firstLevelTerritories()) {
      const capital = provinceCapitalMunicipality(territory.administrativeCode ?? '');
      expect(capital).not.toBeNull();
      if (territory.type === 'province') {
        expect(capital?.parentId).toBe(territory.id);
      } else {
        expect(capital?.id).toBe(territory.id);
      }
    }
  });

  it('cuenta los municipios de cada provincia sin perder ninguno', () => {
    const total = firstLevelTerritories().reduce((sum, territory) => {
      if (territory.type === 'special-municipality') return sum + 1;
      return sum + municipalitiesOfProvince(territory.id).length;
    }, 0);
    expect(total).toBe(168);
  });

  it('pasa la auditoría administrativa', () => {
    expect(auditAdministrativeCatalog()).toEqual([]);
  });

  it('ubica cada municipio en el mapa nacional', () => {
    for (const municipality of ADMINISTRATIVE_CATALOG.allMunicipalities) {
      const placement = municipalityPlacement(municipality.id);
      expect(placement).not.toBeNull();
      expect(Number.isFinite(placement!.anchor.x)).toBe(true);
      expect(Number.isFinite(placement!.anchor.y)).toBe(true);
      expect(placement!.type).not.toBeUndefined();
      expect(placement!.environment.length).toBeGreaterThan(0);
    }
  });
});
