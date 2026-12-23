import { describe, expect, it } from 'vitest';
import { FIRST_NEIGHBORHOOD } from '@nemesis/domain';
import { fichaOf } from '../../territory/catalog';
import { PREFAB_BY_ARCHETYPE, prefabFor } from './prefabs';
import { PILOT_BUILDINGS, PILOT_PIXELS_PER_UNIT, pilotNeighborhoodScene } from './pilotScene';
import { listPlayableSceneIds, loadPlayableScene } from './playableScenes';
import {
  SCENE_TEMPLATES,
  blockingFindings,
  parseSceneConfig,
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

  it('asigna arquetipos por identificador estable, no por índice', () => {
    expect(config.buildings.map((building) => [building.id, building.archetype])).toEqual([
      ['edificio-bodega-la-esquina', 'bodega'],
      ['edificio-consultorio-28', 'consultorio'],
      ['edificio-escuela-republica', 'escuela'],
      ['edificio-mercado-agropecuario', 'mercado'],
      ['edificio-casa-de-barrio', 'casa'],
      ['edificio-delegacion-municipal', 'delegacion'],
    ]);
    expect(PILOT_BUILDINGS).toHaveLength(FIRST_NEIGHBORHOOD.obstacles.length);
    for (const building of config.buildings) {
      expect(building.id).toBe(building.id.toLowerCase());
      expect(building.id).not.toMatch(/^edificio-\d+$/);
    }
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

describe('prefabs compartidos (VIS-001)', () => {
  it('usa el mismo prefab de banco en Camagüey y La Habana', () => {
    const camaguey = {
      ...pilotNeighborhoodScene(),
      sceneId: 'escena-camaguey',
      territoryId: 'cu-camaguey' as const,
      buildings: [
        {
          id: 'banco-camaguey',
          archetype: 'banco' as const,
          x: 1_000,
          y: 1_000,
          width: 200,
          height: 120,
        },
      ],
      parks: [],
      decorations: [],
    };
    const habana = {
      ...pilotNeighborhoodScene(),
      sceneId: 'escena-la-habana',
      territoryId: 'cu-la-habana' as const,
      buildings: [
        {
          id: 'banco-la-habana',
          archetype: 'banco' as const,
          x: 1_000,
          y: 1_000,
          width: 200,
          height: 120,
        },
      ],
      parks: [],
      decorations: [],
    };
    expect(blockingFindings(validateSceneConfig(camaguey))).toEqual([]);
    expect(blockingFindings(validateSceneConfig(habana))).toEqual([]);
    expect(prefabFor(camaguey.buildings[0]!.archetype)).toBe('prefab-banco');
    expect(prefabFor(habana.buildings[0]!.archetype)).toBe('prefab-banco');
    expect(prefabFor(camaguey.buildings[0]!.archetype)).toBe(
      prefabFor(habana.buildings[0]!.archetype),
    );
    expect(PREFAB_BY_ARCHETYPE.banco).toBe('prefab-banco');
  });

  it('asigna un prefab único por arquetipo, sin variantes provinciales', () => {
    expect(new Set(Object.values(PREFAB_BY_ARCHETYPE)).size).toBe(
      Object.keys(PREFAB_BY_ARCHETYPE).length,
    );
    expect(prefabFor('bodega')).toBe('prefab-bodega');
    expect(prefabFor('banco')).toBe('prefab-banco');
  });
});

describe('validación de configuraciones', () => {
  const base = pilotNeighborhoodScene();
  const codes = (patch: Partial<TerritorySceneConfig>): readonly string[] =>
    validateSceneConfig({ ...base, ...patch }).map((finding) => finding.code);
  const empty = {
    roads: [],
    parks: [],
    buildings: [],
    decorations: [],
    coastal: [],
    interactionPoints: [],
  } satisfies Partial<TerritorySceneConfig>;

  it('rechaza una plantilla con perfil distinto', () => {
    expect(codes({ templateId: 'coastal-base' })).toContain('TEMPLATE_PROFILE_MISMATCH');
  });

  it('rechaza una plantilla desconocida', () => {
    const findings = validateSceneConfig({
      ...base,
      templateId: 'provincia-inventada' as TerritorySceneConfig['templateId'],
    });
    expect(findings).toEqual([expect.objectContaining({ code: 'UNKNOWN_SCENE_TEMPLATE' })]);
  });

  it('rechaza valores numéricos no finitos', () => {
    expect(codes({ size: { width: Number.NaN, height: 100 } })).toContain('NON_FINITE_SIZE');
    expect(codes({ size: { width: 100, height: Number.POSITIVE_INFINITY } })).toContain(
      'NON_FINITE_SIZE',
    );
    expect(codes({ pixelsPerUnit: Number.NaN })).toContain('NON_FINITE_SCALE');
    expect(
      codes({
        buildings: [
          {
            id: 'infinito',
            archetype: 'casa',
            x: 10,
            y: 10,
            width: Number.POSITIVE_INFINITY,
            height: 10,
          },
        ],
      }),
    ).toContain('NON_FINITE_BUILDING');
    expect(
      codes({
        interactionPoints: [
          {
            id: 'punto-infinito',
            locationId: 'punto-infinito',
            x: 10,
            y: 10,
            radius: Number.NaN,
            label: 'Punto',
            app: 'social',
          },
        ],
      }),
    ).toContain('NON_POSITIVE_INTERACTION_RADIUS');
  });

  it('rechaza carreteras mal orientadas, sin ancho o fuera de la escena', () => {
    expect(
      codes({
        roads: [
          {
            id: 'diagonal',
            orientation: 'diagonal' as 'horizontal',
            at: 100,
            width: 200,
            sidewalk: 10,
          },
        ],
      }),
    ).toContain('INVALID_ROAD_ORIENTATION');
    expect(
      codes({
        roads: [{ id: 'sin-ancho', orientation: 'horizontal', at: 100, width: 0, sidewalk: 10 }],
      }),
    ).toContain('NON_POSITIVE_ROAD_WIDTH');
    expect(
      codes({
        roads: [
          { id: 'acera-negativa', orientation: 'horizontal', at: 100, width: 50, sidewalk: -1 },
        ],
      }),
    ).toContain('INVALID_ROAD_SIDEWALK');
    expect(
      codes({
        roads: [
          { id: 'fuera', orientation: 'horizontal', at: 15_000, width: 2_000, sidewalk: 100 },
        ],
      }),
    ).toContain('ROAD_OUTSIDE_SCENE');
  });

  it('rechaza parques cuya huella completa sale de la escena', () => {
    expect(codes({ ...empty, parks: [{ id: 'borde', x: 0, y: 0 }] })).toContain(
      'PARK_OUTSIDE_SCENE',
    );
    expect(codes({ ...empty, parks: [{ id: 'lejos', x: 23_980, y: 15_980 }] })).toContain(
      'PARK_OUTSIDE_SCENE',
    );
  });

  it('rechaza decoraciones fuera de los límites o sin medida finita', () => {
    expect(codes({ ...empty, decorations: [{ kind: 'palm', x: 0, y: 0, variant: 1 }] })).toContain(
      'DECORATION_OUTSIDE_SCENE',
    );
    expect(
      blockingFindings(
        validateSceneConfig({
          ...base,
          ...empty,
          decorations: [{ kind: 'car', x: 200, y: 200, color: 0 }],
        }),
      ),
    ).toEqual([]);
    expect(
      codes({
        ...empty,
        decorations: [{ kind: 'palm', x: Number.NaN, y: 20, variant: 0 }],
      }),
    ).toContain('NON_FINITE_DECORATION_POSITION');
  });

  it('rechaza puntos de interacción con radio no positivo o que sale de la escena', () => {
    const point = {
      id: 'punto',
      locationId: 'punto',
      x: 100,
      y: 100,
      radius: 10,
      label: 'Punto',
      app: 'social' as const,
    };
    expect(codes({ ...empty, interactionPoints: [{ ...point, radius: 0 }] })).toContain(
      'NON_POSITIVE_INTERACTION_RADIUS',
    );
    expect(codes({ ...empty, interactionPoints: [{ ...point, radius: -5 }] })).toContain(
      'NON_POSITIVE_INTERACTION_RADIUS',
    );
    expect(codes({ ...empty, interactionPoints: [{ ...point, x: 5, radius: 10 }] })).toContain(
      'INTERACTION_POINT_OUTSIDE_SCENE',
    );
  });

  it('rechaza elementos costeros sin dimensiones positivas o fuera de la escena', () => {
    const coastal: Partial<TerritorySceneConfig> = {
      templateId: 'coastal-base',
      environmentProfile: 'COASTAL',
      ...empty,
    };
    expect(
      codes({ ...coastal, coastal: [{ kind: 'sea', x: 10, y: 10, width: 0, height: 10 }] }),
    ).toContain('NON_POSITIVE_COASTAL_DIMENSION');
    expect(codes({ ...coastal, coastal: [{ kind: 'jetty', x: 10, y: 10, length: -1 }] })).toContain(
      'NON_POSITIVE_COASTAL_DIMENSION',
    );
    expect(
      codes({ ...coastal, coastal: [{ kind: 'beach', x: 23_990, y: 0, width: 100, height: 100 }] }),
    ).toContain('COASTAL_FEATURE_OUTSIDE_SCENE');
  });

  it('rechaza ids duplicados en todas las categorías, incluso entre categorías', () => {
    expect(codes({ buildings: [...base.buildings, { ...base.buildings[0]! }] })).toContain(
      'DUPLICATE_BUILDING_ID',
    );
    expect(
      codes({
        parks: [
          { id: 'parque', x: 1000, y: 1000 },
          { id: 'parque', x: 2000, y: 2000 },
        ],
      }),
    ).toContain('DUPLICATE_PARK_ID');
    expect(
      codes({
        roads: [
          { id: 'via', orientation: 'horizontal', at: 100, width: 100, sidewalk: 10 },
          { id: 'via', orientation: 'vertical', at: 100, width: 100, sidewalk: 10 },
        ],
      }),
    ).toContain('DUPLICATE_ROAD_ID');
    expect(
      codes({
        interactionPoints: [
          {
            id: 'punto',
            locationId: 'a',
            x: 10,
            y: 10,
            radius: 5,
            label: 'A',
            app: 'social',
          },
          {
            id: 'punto',
            locationId: 'b',
            x: 20,
            y: 20,
            radius: 5,
            label: 'B',
            app: 'social',
          },
        ],
      }),
    ).toContain('DUPLICATE_INTERACTION_ID');
    expect(
      codes({
        buildings: [
          {
            id: 'avenida-central',
            archetype: 'casa',
            x: 100,
            y: 100,
            width: 100,
            height: 100,
          },
        ],
      }),
    ).toContain('DUPLICATE_BUILDING_ID');
  });

  it('rechaza arquetipos desconocidos', () => {
    expect(
      codes({
        buildings: [
          {
            id: 'raro',
            archetype: 'castillo' as 'casa',
            x: 100,
            y: 100,
            width: 100,
            height: 100,
          },
        ],
      }),
    ).toContain('UNKNOWN_ARCHETYPE');
  });

  it('rechaza capas y elementos que la plantilla no admite', () => {
    expect(codes({ templateId: 'interior-base' })).toEqual(
      expect.arrayContaining([
        'TEMPLATE_WITHOUT_ROADS',
        'TEMPLATE_WITHOUT_PARKS',
        'TEMPLATE_WITHOUT_BUILDINGS',
        'TEMPLATE_WITHOUT_DECORATIONS',
      ]),
    );
  });

  it('rechaza un edificio fuera de la escena y un tamaño no positivo', () => {
    expect(
      codes({
        buildings: [
          {
            id: 'fuera',
            archetype: 'casa',
            x: base.size.width - 10,
            y: 0,
            width: 500,
            height: 500,
          },
        ],
      }),
    ).toContain('BUILDING_OUTSIDE_SCENE');
    expect(codes({ size: { width: 0, height: 100 } })).toContain('NON_POSITIVE_SIZE');
  });
});

describe('registro de contenido jugable', () => {
  it('exporta el barrio piloto y una configuración por plantilla', () => {
    const ids = listPlayableSceneIds();
    expect(ids).toContain('barrio-primer-encuentro');
    const templates = new Set(ids.map((id) => loadPlayableScene(id).templateId));
    expect([...templates].sort()).toEqual(['coastal-base', 'interior-base', 'urban-base']);
  });

  it('valida cada escena cargada del paquete', () => {
    for (const id of listPlayableSceneIds()) {
      expect(blockingFindings(validateSceneConfig(loadPlayableScene(id)))).toEqual([]);
    }
  });

  it('separa las escenas sintéticas de los territorios reales', () => {
    const comercial = loadPlayableScene('zona-comercial-sintetica');
    const costera = loadPlayableScene('costa-sintetica');
    const interior = loadPlayableScene('interior-bodega-sintetico');
    const camaguey = loadPlayableScene('barrio-camaguey-sintetico');
    expect(comercial.territoryId).toBeNull();
    expect(costera.territoryId).toBeNull();
    expect(interior.territoryId).toBeNull();
    // D/E1: con geometria autoritativa registrada en el dominio, la escena
    // sintetica de Camaguey si declara su territorio (sigue sin ser cartografia).
    expect(camaguey.territoryId).toBe('cu-camaguey-camaguey');
    expect(camaguey.synthetic).toBe(true);
    expect(costera.coastal.length).toBeGreaterThan(0);
    expect(interior.buildings).toHaveLength(0);
  });
});

describe('frontera de parsing de escenas', () => {
  it('rechaza datos que no son un objeto', () => {
    expect(parseSceneConfig(null).ok).toBe(false);
    expect(parseSceneConfig('escena').ok).toBe(false);
    expect(parseSceneConfig([]).ok).toBe(false);
  });

  it('detecta listas y campos obligatorios ausentes antes del validador', () => {
    const parsed = parseSceneConfig({ sceneId: 'x', templateId: 'urban-base' });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.findings.map((finding) => finding.code)).toContain('MALFORMED_SCENE_CONFIG');
    }
  });

  it('acepta una configuración completa', () => {
    const parsed = parseSceneConfig(pilotNeighborhoodScene());
    expect(parsed.ok).toBe(true);
  });
});

describe('huellas visuales de renderizado', () => {
  const base = pilotNeighborhoodScene();

  it('rechaza un edificio cuya sombra o acera sale de la escena', () => {
    const findings = validateSceneConfig({
      ...base,
      buildings: [
        {
          id: 'borde',
          archetype: 'casa',
          x: 0,
          y: 0,
          width: 1_000,
          height: 1_000,
        },
      ],
      parks: [],
      decorations: [],
      interactionPoints: [],
    });
    expect(findings.map((finding) => finding.code)).toContain('BUILDING_VISUAL_OUTSIDE_SCENE');
  });

  it('rechaza una etiqueta de interacción que no cabe', () => {
    const findings = validateSceneConfig({
      ...base,
      buildings: [],
      parks: [],
      decorations: [],
      interactionPoints: [
        {
          id: 'etiqueta-larga',
          locationId: 'etiqueta-larga',
          x: 100,
          y: 1_000,
          radius: 10,
          label: 'x'.repeat(200),
          app: 'social',
        },
      ],
    });
    expect(findings.map((finding) => finding.code)).toContain('INTERACTION_LABEL_TOO_WIDE');
  });

  it('rechaza un muelle cuya altura dibujada sale de la escena', () => {
    const findings = validateSceneConfig({
      ...base,
      templateId: 'coastal-base',
      environmentProfile: 'COASTAL',
      buildings: [],
      parks: [],
      decorations: [],
      interactionPoints: [],
      coastal: [{ kind: 'jetty', x: 10, y: base.size.height - 0.1, length: 10 }],
    });
    expect(findings.map((finding) => finding.code)).toContain('JETTY_OUTSIDE_SCENE');
  });
});
