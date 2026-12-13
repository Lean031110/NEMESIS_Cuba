// Fixture definitions: one valid baseline plus the minimal mutation that turns
// it into each expected defect.
//
// Nothing here is a hand-maintained copy of a catalog. `baseCatalog()` returns a
// fresh, valid object every call, each case mutates exactly what the defect
// needs, and `generate-fixtures.mjs` writes the resulting JSON. The fixture test
// rebuilds every case in memory and asserts that it still equals the committed
// file, so the fixtures cannot drift from the code that produces them.
//
// Real geography is never involved: this is a five-node synthetic hierarchy.

export const BASE_ID = 'fixtures-base';

const PROVENANCE_NOTE =
  'Synthetic baseline for validation fixtures. Not geography, not an official dataset, no approved art.';

export function baseCatalog() {
  return {
    bundleFormat: 'nemesis.world-bundle/2',
    schemaVersion: 2,
    id: BASE_ID,
    name: 'World Content — fixtures baseline',
    description:
      'Smallest catalog that exercises the territorial chain, one scene and a connected route graph.',
    contentVersion: '1.0.0',
    status: 'draft',
    dataProvenance: 'synthetic',
    catalogRole: 'playable',
    provenanceNotes: PROVENANCE_NOTE,
    worlds: [
      {
        id: 'fx-world',
        name: 'Fixture world',
        description: 'Abstract 400x400 world used only by validation fixtures.',
        contentVersion: '1.0.0',
        status: 'draft',
        dataProvenance: 'synthetic',
        coordinateSystem: {
          units: 'world-unit',
          pixelsPerUnit: 8,
          origin: 'top-left',
          bounds: { width: 400, height: 400 },
        },
      },
    ],
    locations: [
      makeLocation('fx-country', 'country', null, 'Fixture country'),
      makeLocation('fx-province', 'province', 'fx-country', 'Fixture province'),
      makeLocation('fx-municipality', 'municipality', 'fx-province', 'Fixture municipality'),
      makeLocation('fx-settlement', 'settlement', 'fx-municipality', 'Fixture settlement'),
      makeLocation('fx-neighborhood', 'neighborhood', 'fx-settlement', 'Fixture neighborhood', {
        sceneId: 'fx-scene',
      }),
      makeLocation('fx-house', 'building', 'fx-neighborhood', 'Fixture house', {
        sceneId: 'fx-scene',
        position: { x: 20, y: 160 },
        bounds: { x: 20, y: 160, width: 10, height: 10 },
      }),
      makeLocation('fx-shop', 'business', 'fx-neighborhood', 'Fixture shop', {
        sceneId: 'fx-scene',
        position: { x: 60, y: 160 },
        bounds: { x: 60, y: 160, width: 10, height: 10 },
      }),
      makeLocation('fx-house-2', 'building', 'fx-neighborhood', 'Fixture second house', {
        sceneId: 'fx-scene',
        position: { x: 100, y: 160 },
        bounds: { x: 100, y: 160, width: 10, height: 10 },
      }),
    ],
    scenes: [makeScene('fx-scene', 'Fixture scene', { x: 0, y: 0, width: 200, height: 200 })],
    assets: [],
    connections: [
      makeConnection('fx-route-house-shop', 'fx-house', 'fx-shop', { distance: 10 }),
      makeConnection('fx-route-shop-house2', 'fx-shop', 'fx-house-2', { distance: 10 }),
      makeConnection('fx-route-house-hood', 'fx-house', 'fx-neighborhood', { distance: 5 }),
      makeConnection('fx-route-hood-scene', 'fx-neighborhood', 'fx-scene', { distance: 5 }),
    ],
    sources: [
      {
        id: 'fx-source-dpa',
        title: 'Cuba. División Político-Administrativa (DPA)',
        publisher: 'Oficina Nacional de Estadística e Información (ONEI)',
        url: 'https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF',
        accessDate: '2026-12-08',
        claim:
          'Reference for the numbering used by the administrative reference pack; no geometry is taken from it.',
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Helpers used by the cases
// ---------------------------------------------------------------------------

export function makeLocation(id, type, parentId, name, extra = {}) {
  return {
    id,
    type,
    worldId: 'fx-world',
    parentId,
    relationToParent: parentId ? 'contains' : null,
    sceneId: extra.sceneId ?? null,
    name,
    description: `Synthetic ${type} used by validation fixtures.`,
    position: extra.position ?? null,
    bounds: extra.bounds ?? null,
    tags: ['fixture'],
    status: extra.status ?? 'draft',
    contentVersion: '1.0.0',
    dataProvenance: extra.dataProvenance ?? 'synthetic',
    localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
    assets: extra.assets ?? [],
    metadata: { synthetic: true, ...(extra.metadata ?? {}) },
  };
}

export function makeScene(id, name, bounds) {
  return {
    id,
    worldId: 'fx-world',
    name,
    description: 'Synthetic scene with one walkable street and one gateway.',
    bounds,
    background: 'flat',
    cells: { origin: { x: bounds.x, y: bounds.y }, size: { width: 4, height: 4 } },
    tags: ['fixture'],
    contentVersion: '1.0.0',
    status: 'draft',
    dataProvenance: 'synthetic',
    localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
    assets: [],
    layers: [
      {
        id: `${id}-street`,
        kind: 'walkable',
        z: 0,
        features: [
          {
            id: `${id}-street-area`,
            kind: 'area',
            shape: { x: bounds.x, y: bounds.y + 150, width: bounds.width, height: 30 },
            linkedLocationId: null,
          },
        ],
      },
      {
        id: `${id}-gates`,
        kind: 'gateway',
        z: 1,
        features: [
          {
            id: `${id}-gate`,
            kind: 'gateway',
            shape: { x: bounds.x + bounds.width - 10, y: bounds.y + 150, width: 10, height: 30 },
            gatewayRole: 'both',
            direction: 'east',
            linkedLocationId: null,
          },
        ],
      },
    ],
  };
}

export function makeConnection(id, fromId, toId, extra = {}) {
  return {
    id,
    type: extra.type ?? 'pedestrian',
    from: { nodeType: extra.fromNodeType ?? 'location', id: fromId },
    to: { nodeType: extra.toNodeType ?? 'location', id: toId },
    bidirectional: extra.bidirectional ?? true,
    distance: extra.distance ?? 10,
    status: extra.status ?? 'open',
    ...(extra.allowCycles === true ? { allowCycles: true } : {}),
    ...(extra.metadata ? { metadata: extra.metadata } : {}),
  };
}

function findLocation(bundle, id) {
  const location = bundle.locations.find((candidate) => candidate.id === id);
  if (!location) throw new Error(`fixture helper: no location ${id}`);
  return location;
}

function findConnection(bundle, id) {
  const connection = bundle.connections.find((candidate) => candidate.id === id);
  if (!connection) throw new Error(`fixture helper: no connection ${id}`);
  return connection;
}

/**
 * Adds a second scene, one gateway per scene and a valid portal between them.
 * Cases then break exactly one aspect of that valid portal.
 */
function withPortal(bundle) {
  const scene = makeScene('fx-scene-2', 'Fixture interior', {
    x: 220,
    y: 0,
    width: 160,
    height: 200,
  });
  bundle.scenes.push(scene);
  bundle.connections.push(
    makeConnection('fx-route-portal', 'fx-scene', 'fx-scene-2', {
      type: 'portal',
      fromNodeType: 'scene',
      toNodeType: 'scene',
      distance: 1,
      metadata: {
        portalId: 'fx-portal-1',
        fromGatewayId: 'fx-scene-gate',
        toGatewayId: 'fx-scene-2-gate',
      },
    }),
  );
  const first = bundle.scenes.find((candidate) => candidate.id === 'fx-scene');
  first.layers[1].features[0].metadata = { portalId: 'fx-portal-1' };
  scene.layers[1].features[0].metadata = { portalId: 'fx-portal-1' };
  return bundle;
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

/**
 * @type {Array<{name: string, description: string, severity: 'error'|'warning'|'pending', expect: string[], build: (bundle: object) => object}>}
 */
export const CASES = [
  {
    name: 'valid-minimal',
    description:
      'The baseline itself: a complete territorial chain, one scene and a connected route graph.',
    severity: 'error',
    expect: [],
    build: (bundle) => bundle,
  },
  {
    name: 'valid-portal',
    description: 'A portal correctly paired with one gateway on each scene.',
    severity: 'error',
    expect: [],
    build: (bundle) => withPortal(bundle),
  },
  {
    name: 'valid-parcel-interior',
    description:
      'Municipality > parcel > building > interior chain, with the new territorial levels connected.',
    severity: 'error',
    expect: [],
    build: (bundle) => {
      bundle.locations.push(
        makeLocation('fx-parcel', 'parcel', 'fx-municipality', 'Fixture parcel', {
          metadata: { synthetic: true },
        }),
        makeLocation('fx-building', 'building', 'fx-parcel', 'Fixture building', {
          sceneId: 'fx-scene',
          position: { x: 140, y: 160 },
          bounds: { x: 140, y: 160, width: 12, height: 12 },
        }),
        makeLocation('fx-interior', 'interior', 'fx-building', 'Fixture interior'),
      );
      bundle.connections.push(
        makeConnection('fx-route-building-hood', 'fx-building', 'fx-neighborhood', { distance: 4 }),
        makeConnection('fx-route-interior-building', 'fx-interior', 'fx-building', { distance: 1 }),
      );
      return bundle;
    },
  },
  {
    name: 'duplicate-location-id',
    description: 'Two locations share an id.',
    severity: 'error',
    expect: ['DUPLICATE_LOCATION_ID'],
    build: (bundle) => {
      bundle.locations.push(
        makeLocation('fx-shop', 'business', 'fx-neighborhood', 'Duplicate shop'),
      );
      return bundle;
    },
  },
  {
    name: 'missing-parent',
    description: 'A location references a parent that does not exist.',
    severity: 'error',
    expect: ['MISSING_PARENT'],
    build: (bundle) => {
      findLocation(bundle, 'fx-house').parentId = 'fx-does-not-exist';
      return bundle;
    },
  },
  {
    name: 'circular-hierarchy',
    description: 'Two territorial nodes become each other’s parent.',
    severity: 'error',
    expect: ['HIERARCHY_CYCLE'],
    build: (bundle) => {
      findLocation(bundle, 'fx-province').parentId = 'fx-municipality';
      return bundle;
    },
  },
  {
    name: 'invalid-parent-type',
    description: 'A municipality hangs directly from the country, skipping the province level.',
    severity: 'error',
    expect: ['INVALID_PARENT_TYPE'],
    build: (bundle) => {
      findLocation(bundle, 'fx-municipality').parentId = 'fx-country';
      return bundle;
    },
  },
  {
    name: 'special-municipality-as-province',
    description:
      'Isla de la Juventud modelled as a province child instead of a first-level special municipality.',
    severity: 'error',
    expect: ['SPECIAL_MUNICIPALITY_AS_PROVINCE'],
    build: (bundle) => {
      bundle.locations.push(
        makeLocation(
          'fx-special',
          'special-municipality',
          'fx-province',
          'Fixture special municipality',
        ),
      );
      return bundle;
    },
  },
  {
    name: 'special-municipality-contains-municipality',
    description:
      'A special municipality contains a municipality, which would double-count the 168.',
    severity: 'error',
    expect: ['SPECIAL_MUNICIPALITY_CONTAINS_MUNICIPALITY'],
    build: (bundle) => {
      bundle.locations.push(
        makeLocation(
          'fx-special',
          'special-municipality',
          'fx-country',
          'Fixture special municipality',
        ),
      );
      bundle.locations.push(
        makeLocation(
          'fx-inner-municipality',
          'municipality',
          'fx-special',
          'Fixture inner municipality',
        ),
      );
      return bundle;
    },
  },
  {
    name: 'duplicate-administrative-code',
    description: 'Two territorial units claim the same official code.',
    severity: 'error',
    expect: ['DUPLICATE_ADMINISTRATIVE_CODE'],
    build: (bundle) => {
      findLocation(bundle, 'fx-province').administrativeCode = '30';
      findLocation(bundle, 'fx-municipality').administrativeCode = '30';
      return bundle;
    },
  },
  {
    name: 'out-of-bounds-coordinates',
    description: 'A location sits outside the scene that contains it.',
    severity: 'error',
    expect: ['COORDINATES_OUTSIDE_SCENE'],
    build: (bundle) => {
      findLocation(bundle, 'fx-house').position = { x: 500, y: 500 };
      return bundle;
    },
  },
  {
    name: 'bounds-outside-scene',
    description: 'A location footprint exceeds the scene bounds.',
    severity: 'error',
    expect: ['BOUNDS_OUTSIDE_SCENE'],
    build: (bundle) => {
      findLocation(bundle, 'fx-house').bounds.width = 400;
      return bundle;
    },
  },
  {
    name: 'negative-dimensions',
    description: 'A scene declares a non-positive width.',
    severity: 'error',
    expect: ['NON_POSITIVE_DIMENSION'],
    build: (bundle) => {
      bundle.scenes[0].bounds.width = -10;
      return bundle;
    },
  },
  {
    name: 'route-missing-target',
    description: 'A connection points at a location that does not exist.',
    severity: 'error',
    expect: ['ROUTE_MISSING_ENDPOINT'],
    build: (bundle) => {
      bundle.connections.push(makeConnection('fx-route-broken', 'fx-house', 'fx-ghost'));
      return bundle;
    },
  },
  {
    name: 'disconnected-graph',
    description: 'A playable location with no passable connection.',
    severity: 'error',
    expect: ['ISOLATED_LOCATION', 'DISCONNECTED_GRAPH'],
    build: (bundle) => {
      bundle.locations.push(
        makeLocation('fx-island-house', 'building', 'fx-neighborhood', 'Isolated house', {
          sceneId: 'fx-scene',
          position: { x: 160, y: 160 },
          bounds: { x: 160, y: 160, width: 8, height: 8 },
        }),
      );
      return bundle;
    },
  },
  {
    name: 'unpaired-portal',
    description: 'A gateway declares a portal id that no portal connection uses.',
    severity: 'error',
    expect: ['UNPAIRED_PORTAL'],
    build: (bundle) => {
      bundle.scenes[0].layers[1].features[0].metadata = { portalId: 'fx-portal-orphan' };
      return bundle;
    },
  },
  {
    name: 'portal-missing-pair',
    description: 'A portal connection carries no portal id, so its two sides cannot be paired.',
    severity: 'error',
    expect: ['PORTAL_MISSING_PAIR'],
    build: (bundle) => {
      withPortal(bundle);
      findConnection(bundle, 'fx-route-portal').metadata = {
        fromGatewayId: 'fx-scene-gate',
        toGatewayId: 'fx-scene-2-gate',
      };
      return bundle;
    },
  },
  {
    name: 'cycle-not-allowed',
    description: 'A three-connection loop where one connection does not allow cycles.',
    severity: 'error',
    expect: ['CYCLE_NOT_ALLOWED'],
    build: (bundle) => {
      bundle.connections.push(
        makeConnection('fx-route-house-house2', 'fx-house', 'fx-house-2', { distance: 60 }),
      );
      return bundle;
    },
  },
  {
    name: 'two-way-street-is-not-a-cycle',
    description: 'One-way A->B plus one-way B->A is a two-way street, not a forbidden loop.',
    severity: 'error',
    expect: [],
    build: (bundle) => {
      bundle.connections = bundle.connections.filter(
        (connection) => connection.id !== 'fx-route-house-shop',
      );
      bundle.connections.push(
        makeConnection('fx-route-house-to-shop', 'fx-house', 'fx-shop', {
          bidirectional: false,
          distance: 10,
        }),
        makeConnection('fx-route-shop-to-house', 'fx-shop', 'fx-house', {
          bidirectional: false,
          distance: 10,
        }),
      );
      return bundle;
    },
  },
  {
    name: 'missing-asset',
    description: 'A location references an asset that is not in the registry.',
    severity: 'error',
    expect: ['MISSING_ASSET'],
    build: (bundle) => {
      findLocation(bundle, 'fx-shop').assets = [{ assetId: 'fx-asset-ghost', role: 'icon' }];
      return bundle;
    },
  },
  {
    name: 'rejected-asset',
    description: 'A location references an asset the owner rejected.',
    severity: 'error',
    expect: ['ASSET_REJECTED'],
    build: (bundle) => {
      bundle.assets.push({
        id: 'fx-asset-rejected',
        kind: 'icon',
        status: 'rejected',
        description: 'Rejected placeholder used by the fixtures.',
        contentVersion: '0.1.0',
        dataProvenance: 'synthetic',
      });
      findLocation(bundle, 'fx-shop').assets = [{ assetId: 'fx-asset-rejected', role: 'icon' }];
      return bundle;
    },
  },
  {
    name: 'malformed-content',
    description: 'A location misses a required property, so the schema rejects the file.',
    severity: 'error',
    expect: ['SCHEMA'],
    build: (bundle) => {
      delete findLocation(bundle, 'fx-shop').name;
      return bundle;
    },
  },
  {
    name: 'duplicate-connection-id',
    description: 'Two connections share an id.',
    severity: 'error',
    expect: ['DUPLICATE_CONNECTION_ID'],
    build: (bundle) => {
      bundle.connections.push(
        makeConnection('fx-route-house-shop', 'fx-shop', 'fx-house-2', { distance: 7 }),
      );
      return bundle;
    },
  },
  {
    name: 'route-to-retired',
    description: 'A connection ends at a retired location.',
    severity: 'error',
    expect: ['ROUTE_TO_RETIRED'],
    build: (bundle) => {
      findLocation(bundle, 'fx-house-2').status = 'retired';
      return bundle;
    },
  },
  {
    name: 'closed-route-disconnects',
    description: 'A closed connection is not traversable and splits the network.',
    severity: 'error',
    expect: ['DISCONNECTED_GRAPH', 'ISOLATED_LOCATION'],
    build: (bundle) => {
      findConnection(bundle, 'fx-route-shop-house2').status = 'closed';
      return bundle;
    },
  },
  {
    name: 'closed-route-warning',
    description:
      'A closed redundant connection is reported as a warning without breaking connectivity.',
    severity: 'warning',
    expect: ['ROUTE_CLOSED'],
    build: (bundle) => {
      bundle.connections.push(
        makeConnection('fx-route-house-shop-closed', 'fx-house', 'fx-shop', {
          distance: 12,
          status: 'closed',
        }),
      );
      return bundle;
    },
  },
  {
    name: 'planned-route-is-pending',
    description:
      'A planned connection is not traversable and is reported as pending, not as an error on its own.',
    severity: 'pending',
    expect: ['ROUTE_PLANNED'],
    build: (bundle) => {
      bundle.connections.push(
        makeConnection('fx-route-neighborhood-shop', 'fx-neighborhood', 'fx-shop', {
          distance: 20,
          status: 'planned',
          allowCycles: true,
        }),
      );
      return bundle;
    },
  },
  {
    name: 'official-reference-in-playable-catalog',
    description: 'A playable catalog claims official-reference provenance for one node.',
    severity: 'warning',
    expect: ['OFFICIAL_CLAIM_IN_PLAYABLE_CATALOG'],
    build: (bundle) => {
      findLocation(bundle, 'fx-province').dataProvenance = 'official-reference';
      return bundle;
    },
  },
  {
    name: 'legacy-schema-version',
    description: 'A schemaVersion 1 file is still readable but reported as legacy.',
    severity: 'pending',
    expect: ['SCHEMA_VERSION_LEGACY'],
    build: (bundle) => {
      bundle.schemaVersion = 1;
      return bundle;
    },
  },
  {
    name: 'reference-catalog-role',
    description: 'The same official-reference node is legitimate inside a reference catalog.',
    severity: 'error',
    expect: [],
    build: (bundle) => {
      bundle.catalogRole = 'reference';
      findLocation(bundle, 'fx-province').dataProvenance = 'official-reference';
      return bundle;
    },
  },
];

export const CASE_NAMES = CASES.map((entry) => entry.name);

/** Build one case from a fresh baseline. Deterministic: same input, same bytes. */
export function buildCase(name) {
  const entry = CASES.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`unknown fixture case "${name}"`);
  return entry.build(baseCatalog());
}
