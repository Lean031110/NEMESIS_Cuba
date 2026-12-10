import { describe, expect, it } from 'vitest';
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';
import { fichaOf } from '../../territory/catalog';
import { PREFAB_BY_ARCHETYPE, prefabFor } from './prefabs';
import { PILOT_PIXELS_PER_UNIT, pilotNeighborhoodScene } from './pilotScene';
import {
  SCENE_TEMPLATES,
  blockingFindings,
  validateSceneConfig,
  type TerritorySceneConfig,
} from './sceneModel';

describe('plantillas de escena territorial', () => {
  it('solo declara las plantillas justificadas', () => {
    expect(Object.keys(SCENE_TEMPLATES).sort()).toEqual([
      'coastal-base',
      'interior-base',
      'urban-base',
    ]);
  });

  it('separa el conjunto interior del costero', () => {
    expect(SCENE_TEMPLATES['urban-base'].environmentProfile).toBe('INLAND');
    expect(SCENE_TEMPLATES['urban-base'].layers).not.toContain('coastal');
    expect(SCENE_TEMPLATES['urban-base'].allowsCoastalFeatures).toBe(false);
    expect(SCENE_TEMPLATES['coastal-base'].environmentProfile).toBe('COASTAL');
    expect(SCENE_TEMPLATES['coastal-base'].layers).toContain('coastal');
    expect(SCENE_TEMPLATES['coastal-base'].allowsCoastalFeatures).toBe(true);
  });
});

describe('config del barrio piloto', () => {
  const config = pilotNeighborhoodScene();

  it('es válido y usa la plantilla urbana interior', () => {
    expect(blockingFindings(validateSceneConfig(config))).toEqual([]);
    expect(config.templateId).toBe('urban-base');
    expect(config.environmentProfile).toBe('INLAND');
    expect(config.coastal).toEqual([]);
  });

  it('refleja la geometría autoritativa del dominio', () => {
    expect(config.size).toEqual({
      width: FIRST_NEIGHBORHOOD.width,
      height: FIRST_NEIGHBORHOOD.height,
    });
    expect(config.pixelsPerUnit).toBe(PILOT_PIXELS_PER_UNIT);
    expect(config.pixelsPerUnit).toBe(0.04);
    expect(config.buildings).toHaveLength(FIRST_NEIGHBORHOOD.obstacles.length);
    expect(config.interactionPoints).toHaveLength(FIRST_NEIGHBORHOOD.places.length);
    expect(config.interactionPoints.map((point) => point.locationId)).toEqual(
      FIRST_NEIGHBORHOOD.places.map((place) => place.id),
    );
    expect(config.sceneId).toBe(FIRST_NEIGHBORHOOD.id);
  });

  it('se declara sintético y apunta a un territorio existente con escena enlazada', () => {
    expect(config.synthetic).toBe(true);
    const ficha = fichaOf(config.territoryId ?? '');
    expect(ficha).not.toBeNull();
    expect(ficha?.scenes.some((scene) => scene.sceneId === config.sceneId)).toBe(true);
    expect(ficha?.scenes.every((scene) => scene.verified === false)).toBe(true);
  });

  it('no añade playa ni mar a un perfil interior', () => {
    expect(config.decorations.some((decoration) => decoration.kind === 'palm')).toBe(true);
    expect(config.coastal).toHaveLength(0);
    expect(
      validateSceneConfig({
        ...config,
        coastal: [{ kind: 'beach', x: 0, y: 0, width: 10, height: 10 }],
      }),
    ).toContainEqual(expect.objectContaining({ code: 'COASTAL_ELEMENT_IN_INLAND' }));
  });
});

describe('prefabs compartidos', () => {
  it('asigna un prefab estable por arquetipo, igual en cualquier provincia', () => {
    const camaguey: TerritorySceneConfig = {
      ...pilotNeighborhoodScene(),
      sceneId: 'escena-camaguey',
      territoryId: 'cu-camaguey',
      buildings: [
        { id: 'banco-camaguey', archetype: 'bodega', x: 100, y: 100, width: 200, height: 120 },
      ],
    };
    const habana = pilotNeighborhoodScene();
    expect(prefabFor(camaguey.buildings[0]!.archetype)).toBe(
      prefabFor(habana.buildings[0]!.archetype),
    );
    expect(prefabFor('bodega')).toBe('prefab-bodega');
    expect(new Set(Object.values(PREFAB_BY_ARCHETYPE)).size).toBe(
      Object.keys(PREFAB_BY_ARCHETYPE).length,
    );
  });
});

describe('validación de configuraciones', () => {
  const base = pilotNeighborhoodScene();

  it('rechaza una plantilla con perfil distinto', () => {
    const findings = validateSceneConfig({ ...base, templateId: 'coastal-base' });
    expect(findings).toContainEqual(expect.objectContaining({ code: 'TEMPLATE_PROFILE_MISMATCH' }));
  });

  it('rechaza ids duplicados', () => {
    const findings = validateSceneConfig({
      ...base,
      buildings: [...base.buildings, { ...base.buildings[0]! }],
    });
    expect(findings).toContainEqual(expect.objectContaining({ code: 'DUPLICATE_BUILDING_ID' }));
  });

  it('rechaza un edificio fuera de la escena', () => {
    const findings = validateSceneConfig({
      ...base,
      buildings: [
        { id: 'fuera', archetype: 'casa', x: base.size.width - 10, y: 0, width: 500, height: 500 },
      ],
    });
    expect(findings).toContainEqual(expect.objectContaining({ code: 'BUILDING_OUTSIDE_SCENE' }));
    expect(findings.some((finding) => finding.severity === 'error')).toBe(true);
  });

  it('rechaza tamaños no positivos y elementos costeros fuera de la escena', () => {
    expect(validateSceneConfig({ ...base, size: { width: 0, height: 100 } })).toContainEqual(
      expect.objectContaining({ code: 'NON_POSITIVE_SIZE' }),
    );
    expect(
      validateSceneConfig({
        ...base,
        templateId: 'coastal-base',
        environmentProfile: 'COASTAL',
        coastal: [{ kind: 'sea', x: base.size.width, y: 0, width: 10, height: 10 }],
      }),
    ).toContainEqual(expect.objectContaining({ code: 'COASTAL_FEATURE_OUTSIDE_SCENE' }));
  });
});
