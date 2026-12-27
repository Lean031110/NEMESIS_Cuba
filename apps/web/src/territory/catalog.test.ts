import { ORIGIN_TERRITORY_IDS, isOriginTerritoryId } from '@nemesis/domain';
import { describe, expect, it } from 'vitest';
import {
  availabilityLabels,
  availabilityOf,
  availabilityOfId,
  countryTerritory,
  fichaOf,
  firstLevelTerritories,
  getTerritory,
  listMunicipalities,
  requireTerritory,
  territoryPath,
  TERRITORY_CATALOG,
  typeLabel,
} from './catalog';

describe('catálogo territorial del cliente', () => {
  it('conserva los conteos administrativos de referencia', () => {
    expect(TERRITORY_CATALOG.counts).toEqual({
      records: 184,
      provinces: 15,
      municipalities: 167,
      specialMunicipalities: 1,
      municipalitiesIncludingSpecial: 168,
      firstLevel: 16,
    });
    expect(TERRITORY_CATALOG.territories).toHaveLength(184);
  });

  it('publica un paquete versionado con hash reproducible', () => {
    expect(TERRITORY_CATALOG.format).toBe('nemesis.territory-client/1');
    expect(TERRITORY_CATALOG.catalogRole).toBe('reference');
    expect(TERRITORY_CATALOG.contentVersion).toBe('1.0.0');
    expect(TERRITORY_CATALOG.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(TERRITORY_CATALOG.source?.accessDate).toBe('2026-12-08');
  });

  it('expone los 16 territorios de primer nivel, con el municipio especial aparte', () => {
    const firstLevel = firstLevelTerritories();
    expect(firstLevel).toHaveLength(16);
    expect(firstLevel.filter((territory) => territory.type === 'province')).toHaveLength(15);
    const special = firstLevel.filter((territory) => territory.type === 'special-municipality');
    expect(special).toHaveLength(1);
    expect(special[0]?.id).toBe('cu-isla-de-la-juventud');
    expect(special[0]?.parentId).toBe('cu');
    expect(typeLabel(special[0]!.type)).toBe('Municipio especial');
  });

  it('no confunde el municipio especial con una provincia', () => {
    const special = requireTerritory('cu-isla-de-la-juventud');
    expect(special.type).not.toBe('province');
    expect(listMunicipalities(special.id)).toEqual([]);
    expect(availabilityOf(special).selectableAsOrigin).toBe(true);
  });

  it('alinea el contrato de origen con los territorios de primer nivel', () => {
    const firstLevel = firstLevelTerritories().map((territory) => territory.id);
    expect([...ORIGIN_TERRITORY_IDS].sort()).toEqual([...firstLevel].sort());
    for (const id of firstLevel) {
      expect(isOriginTerritoryId(id)).toBe(true);
    }
    const municipality = listMunicipalities('cu-camaguey')[0]!;
    expect(isOriginTerritoryId(municipality.id)).toBe(false);
  });

  it('no publica un conteo de municipios para el municipio especial', () => {
    expect(fichaOf('cu-isla-de-la-juventud')?.municipalityCount).toBeNull();
    expect(fichaOf('cu-camaguey')?.municipalityCount).toBe(13);
  });

  it('mantiene ids y códigos administrativos únicos', () => {
    const ids = new Set<string>();
    const codes = new Set<string>();
    for (const territory of TERRITORY_CATALOG.territories) {
      expect(ids.has(territory.id)).toBe(false);
      ids.add(territory.id);
      if (territory.administrativeCode !== null) {
        expect(codes.has(territory.administrativeCode)).toBe(false);
        codes.add(territory.administrativeCode);
      }
    }
    expect(ids.size).toBe(184);
    expect(codes.size).toBe(183);
  });

  it('asigna cada municipio a una provincia y cada provincia al país', () => {
    for (const territory of TERRITORY_CATALOG.territories) {
      if (territory.type === 'municipality') {
        expect(getTerritory(territory.parentId ?? '')?.type).toBe('province');
      }
      if (territory.type === 'province' || territory.type === 'special-municipality') {
        expect(territory.parentId).toBe('cu');
      }
    }
  });

  it('conserva los nombres oficiales con tildes', () => {
    const names = TERRITORY_CATALOG.territories.map((territory) => territory.name);
    for (const name of ['Camagüey', 'Ciego de Ávila', 'Guantánamo', 'Sancti Spíritus', 'Cuba']) {
      expect(names).toContain(name);
    }
  });

  it('lista los municipios reales de una provincia', () => {
    const camaguey = listMunicipalities('cu-camaguey');
    expect(camaguey).toHaveLength(13);
    expect(camaguey.every((municipality) => municipality.parentId === 'cu-camaguey')).toBe(true);
    expect(camaguey.map((municipality) => municipality.name)).toContain('Camagüey');
  });

  it('construye la ruta país › provincia › municipio', () => {
    const municipality = listMunicipalities('cu-camaguey')[0]!;
    const path = territoryPath(municipality.id).map((territory) => territory.id);
    expect(path).toEqual(['cu', 'cu-camaguey', municipality.id]);
    expect(countryTerritory()?.name).toBe('Cuba');
  });

  it('no inventa disponibilidad: el registro no es una escena jugable', () => {
    const camaguey = availabilityOf(requireTerritory('cu-camaguey'));
    expect(camaguey.registered).toBe(true);
    expect(camaguey.selectableAsOrigin).toBe(true);
    expect(camaguey.verifiedPlayableScene).toBe(false);
    expect(camaguey.publishedContent).toBe(false);
    // La provincia no tiene escenas propias ni enlazadas.
    expect(camaguey.contentInDevelopment).toBe(false);
    expect(availabilityLabels(camaguey)).toEqual(['Solo registro administrativo']);

    // D/E1: la escena sintética barrio-camaguey-sintetico tiene geometría
    // autoritativa en el dominio y enlace territorial (ver sceneLinks.ts):
    // el municipio declara contenido en desarrollo, no publicado ni verificado.
    const municipioCamaguey = availabilityOf(requireTerritory('cu-camaguey-camaguey'));
    expect(municipioCamaguey.contentInDevelopment).toBe(true);
    expect(municipioCamaguey.publishedContent).toBe(false);
    expect(municipioCamaguey.verifiedPlayableScene).toBe(false);
    expect(availabilityLabels(municipioCamaguey)).toEqual(['Contenido en desarrollo']);
    const fichaMunicipio = fichaOf('cu-camaguey-camaguey');
    expect(fichaMunicipio?.scenes).toHaveLength(1);
    expect(fichaMunicipio?.scenes[0]?.sceneId).toBe('barrio-camaguey-sintetico');
    expect(fichaMunicipio?.scenes[0]?.synthetic).toBe(true);
    expect(fichaMunicipio?.scenes[0]?.published).toBe(false);
    expect(fichaMunicipio?.scenes[0]?.verified).toBe(false);

    // EXP-2: Carlos Manuel de Céspedes (3001) tiene una zona rural sintética
    // en desarrollo; no se presenta como cartografía verificada.
    const cespedes = availabilityOf(requireTerritory('cu-camaguey-carlos-m-de-cespedes'));
    expect(cespedes.contentInDevelopment).toBe(true);
    expect(cespedes.publishedContent).toBe(false);
    expect(cespedes.verifiedPlayableScene).toBe(false);
    const fichaCespedes = fichaOf('cu-camaguey-carlos-m-de-cespedes');
    expect(fichaCespedes?.scenes).toHaveLength(1);
    expect(fichaCespedes?.scenes[0]?.sceneId).toBe('barrio-cespedes-sintetico');
    expect(fichaCespedes?.scenes[0]?.synthetic).toBe(true);
    expect(fichaCespedes?.scenes[0]?.published).toBe(false);
    expect(fichaCespedes?.scenes[0]?.verified).toBe(false);

    const municipality = availabilityOf(listMunicipalities('cu-camaguey')[0]!);
    expect(municipality.selectableAsOrigin).toBe(false);

    expect(availabilityOfId('no-existe').registered).toBe(false);
  });

  it('declara la zona de prueba como en desarrollo, sintética y no verificada', () => {
    const ficha = fichaOf('cu-la-habana');
    expect(ficha).not.toBeNull();
    expect(ficha?.scenes).toHaveLength(1);
    const scene = ficha!.scenes[0]!;
    expect(scene.sceneId).toBe('barrio-primer-encuentro');
    expect(scene.environmentProfile).toBe('INLAND');
    expect(scene.synthetic).toBe(true);
    expect(scene.inDevelopment).toBe(true);
    expect(scene.published).toBe(false);
    expect(scene.verified).toBe(false);
    expect(ficha?.availability.verifiedPlayableScene).toBe(false);
    expect(availabilityLabels(ficha!.availability)).toEqual(['Contenido en desarrollo']);
  });

  it('devuelve null para territorios desconocidos y lanza al exigirlos', () => {
    expect(fichaOf('cu-narnia')).toBeNull();
    expect(getTerritory('cu-narnia')).toBeNull();
    expect(() => requireTerritory('cu-narnia')).toThrow(/territorio desconocido/);
  });

  it('no transporta geometría al cliente', () => {
    for (const territory of TERRITORY_CATALOG.territories) {
      expect(territory).not.toHaveProperty('bounds');
      expect(territory).not.toHaveProperty('position');
      expect(territory).not.toHaveProperty('sceneId');
      expect(territory).not.toHaveProperty('geometry');
    }
    expect(TERRITORY_CATALOG.notice).toMatch(/No contiene geometría/);
  });
});
