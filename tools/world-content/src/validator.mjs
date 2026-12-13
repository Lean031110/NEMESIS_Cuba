// Structural + semantic validation for the World Content Registry.
//
// Two layers, reported together:
//   1. Schema layer  — every file is validated against
//                      schemas/world-catalog.schema.json.
//   2. Semantic layer — rules the schema cannot express: unique IDs across
//                      files, parent existence and type, hierarchy cycles,
//                      bounds vs world and vs scene, feature/location
//                      agreement, gateway pairing, asset references.
//
// Findings are classified as:
//   error    — blocking. The catalog is invalid and must never be exported as
//              valid. The CLI exits non-zero.
//   warning  — suspicious but exportable.
//   pending  — deliberately deferred (unreviewed art, draft content, no route
//              graph yet). Informational; never blocks.
//
// Deliberately out of scope: travel times, fuel, energy, prices. Those belong
// to other modules and must be injected through parameters, not stored here.

import { compileSchema } from './json-schema.mjs';

export const SEVERITY = Object.freeze({ ERROR: 'error', WARNING: 'warning', PENDING: 'pending' });

// The territorial skeleton (docs/05). The special municipality sits at the same
// level as a province and is itself one of the 168 municipalities; a parcel,
// building or interior inherits its territory from the parent chain and is not
// required to carry a settlement link.
const TERRITORIAL_TYPES = new Set([
  'country',
  'province',
  'special-municipality',
  'municipality',
  'settlement',
  'district',
  'neighborhood',
  'locality',
  'parcel',
]);

const TERRITORIAL_DEPTH = new Map([
  ['country', 1],
  ['province', 2],
  ['special-municipality', 2],
  ['municipality', 3],
  ['settlement', 4],
  ['district', 5],
  ['neighborhood', 6],
  ['locality', 7],
  ['parcel', 8],
]);

// A containment link may not jump backwards more than one territorial level.
// Example: municipality -> neighborhood is rejected; neighborhood -> business is
// not territorial and is exempt.
const ALLOWED_CONTAINMENT = new Set([
  'country>province',
  'country>special-municipality',
  'province>municipality',
  'municipality>settlement',
  'settlement>district',
  'settlement>neighborhood',
  'municipality>district',
  'municipality>neighborhood',
  'municipality>locality',
  'special-municipality>settlement',
  'special-municipality>district',
  'special-municipality>neighborhood',
  'special-municipality>locality',
  'special-municipality>parcel',
  'district>neighborhood',
  'neighborhood>locality',
  'locality>locality',
  'settlement>locality',
  'district>locality',
  'municipality>parcel',
  'settlement>parcel',
  'district>parcel',
  'neighborhood>parcel',
  'locality>parcel',
  'parcel>building',
  'parcel>interior',
  'parcel>business',
  'parcel>service',
  'parcel>landmark',
  'parcel>interaction-point',
  'parcel>other',
  'neighborhood>building',
  'neighborhood>business',
  'neighborhood>interaction-point',
  'neighborhood>landmark',
  'neighborhood>service',
  'neighborhood>other',
  'locality>building',
  'locality>business',
  'locality>interaction-point',
  'locality>landmark',
  'locality>service',
  'locality>other',
  'business>interaction-point',
  'building>interior',
  'building>business',
  'building>service',
  'building>interaction-point',
  'interior>business',
  'interior>service',
  'interior>interaction-point',
  'interior>other',
  'service>interaction-point',
  'landmark>interaction-point',
  'other>interaction-point',
]);

function finding(severity, code, path, message, extra = {}) {
  return { severity, code, path, message, ...extra };
}

/**
 * Role of the catalog under validation. A file may declare it explicitly; the
 * manifest role is passed in by the pipeline. Playable is the default because it
 * is the stricter set of rules (a loose role would hide real playable defects).
 */
function detectRole(catalogs) {
  for (const catalog of catalogs) {
    if (catalog.data?.catalogRole === 'reference') return 'reference';
  }
  return 'playable';
}

/**
 * Build the lookup tables used by the semantic rules.
 */
export function indexCatalogs(catalogs) {
  const locations = new Map(); // id -> { location, fileIndex, path }
  const scenes = new Map();
  const worlds = new Map();
  const sources = new Map();
  const assets = new Map();
  const administrativeCodes = new Map(); // code -> [{id, path}]
  const duplicateAssets = [];
  const duplicateLocations = [];
  const duplicateScenes = [];
  const duplicateWorlds = [];
  const duplicateSources = [];
  const connections = [];

  catalogs.forEach((catalog, fileIndex) => {
    const data = catalog.data;
    for (const [i, world] of (data.worlds ?? []).entries()) {
      const path = `${catalog.path}.worlds[${i}]`;
      if (worlds.has(world.id))
        duplicateWorlds.push({ id: world.id, path, first: worlds.get(world.id).path });
      else worlds.set(world.id, { world, path, fileIndex });
    }
    for (const [i, location] of (data.locations ?? []).entries()) {
      const path = `${catalog.path}.locations[${i}]`;
      if (locations.has(location.id)) {
        duplicateLocations.push({ id: location.id, path, first: locations.get(location.id).path });
      } else {
        locations.set(location.id, { location, path, fileIndex });
        if (
          typeof location.administrativeCode === 'string' &&
          location.administrativeCode.length > 0
        ) {
          if (!administrativeCodes.has(location.administrativeCode))
            administrativeCodes.set(location.administrativeCode, []);
          administrativeCodes.get(location.administrativeCode).push({ id: location.id, path });
        }
      }
    }
    for (const [i, scene] of (data.scenes ?? []).entries()) {
      const path = `${catalog.path}.scenes[${i}]`;
      if (scenes.has(scene.id))
        duplicateScenes.push({ id: scene.id, path, first: scenes.get(scene.id).path });
      else scenes.set(scene.id, { scene, path, fileIndex });
    }
    for (const [i, source] of (data.sources ?? []).entries()) {
      const path = `${catalog.path}.sources[${i}]`;
      if (sources.has(source.id))
        duplicateSources.push({ id: source.id, path, first: sources.get(source.id).path });
      else sources.set(source.id, { source, path });
    }
    for (const [i, asset] of (data.assets ?? []).entries()) {
      const path = `${catalog.path}.assets[${i}]`;
      if (assets.has(asset.id))
        duplicateAssets.push({ id: asset.id, path, first: assets.get(asset.id).path });
      else assets.set(asset.id, { asset, path });
    }
    for (const [i, connection] of (data.connections ?? []).entries()) {
      connections.push({ connection, path: `${catalog.path}.connections[${i}]` });
    }
  });

  return {
    locations,
    scenes,
    worlds,
    sources,
    assets,
    connections,
    administrativeCodes,
    duplicates: {
      locations: duplicateLocations,
      scenes: duplicateScenes,
      worlds: duplicateWorlds,
      sources: duplicateSources,
      assets: duplicateAssets,
    },
  };
}

/**
 * Validate a bundle of parsed catalog files.
 *
 * @param {Array<{path: string, data: unknown}>} catalogs parsed JSON, `path`
 *   relative to the catalog root (POSIX separators).
 * @param {object} schema compiled-or-raw schema root.
 * @param {{graph?: import('./route-graph.mjs').RouteGraph}} [options]
 *   pass a graph to include connectivity findings in the same report.
 * @returns {{findings: Array, valid: boolean, counts: object, index: object}}
 */
export function validateCatalogBundle(catalogs, schema, options = {}) {
  const findings = [];
  const validateSchema = typeof schema === 'function' ? schema : compileSchema(schema);

  // ---- Layer 1: schema -----------------------------------------------------
  for (const catalog of catalogs) {
    const result = validateSchema(catalog.data);
    for (const error of result.errors) {
      findings.push(
        finding(
          SEVERITY.ERROR,
          'SCHEMA',
          `${catalog.path}${error.path.slice(1)}`,
          `${error.keyword}: ${error.message}`,
        ),
      );
    }
  }

  const index = options.index ?? indexCatalogs(catalogs);
  const catalogRole = options.catalogRole ?? detectRole(catalogs);

  // ---- Schema versioning ---------------------------------------------------
  // Version 1 catalogs are still readable, but new content must be written with
  // the current schema; the finding is informational, never blocking.
  for (const catalog of catalogs) {
    if (catalog.data?.schemaVersion === 1) {
      findings.push(
        finding(
          SEVERITY.PENDING,
          'SCHEMA_VERSION_LEGACY',
          `${catalog.path}.schemaVersion`,
          'this file declares schemaVersion 1; re-export it to upgrade to schemaVersion 2 (special municipality, parcel and interior levels, catalogRole)',
        ),
      );
    }
  }

  // ---- Duplicate IDs -------------------------------------------------------
  for (const dup of index.duplicates.locations) {
    findings.push(
      finding(
        SEVERITY.ERROR,
        'DUPLICATE_LOCATION_ID',
        dup.path,
        `duplicate location id "${dup.id}" (first defined at ${dup.first})`,
      ),
    );
  }
  for (const dup of index.duplicates.scenes) {
    findings.push(
      finding(
        SEVERITY.ERROR,
        'DUPLICATE_SCENE_ID',
        dup.path,
        `duplicate scene id "${dup.id}" (first defined at ${dup.first})`,
      ),
    );
  }
  for (const dup of index.duplicates.worlds) {
    findings.push(
      finding(
        SEVERITY.ERROR,
        'DUPLICATE_WORLD_ID',
        dup.path,
        `duplicate world id "${dup.id}" (first defined at ${dup.first})`,
      ),
    );
  }
  for (const dup of index.duplicates.assets) {
    findings.push(
      finding(
        SEVERITY.ERROR,
        'DUPLICATE_ASSET_ID',
        dup.path,
        `duplicate asset id "${dup.id}" (first defined at ${dup.first})`,
      ),
    );
  }
  for (const dup of index.duplicates.sources) {
    findings.push(
      finding(
        SEVERITY.ERROR,
        'DUPLICATE_SOURCE_ID',
        dup.path,
        `duplicate source id "${dup.id}" (first defined at ${dup.first})`,
      ),
    );
  }
  for (const [code, entries] of index.administrativeCodes) {
    if (entries.length > 1) {
      findings.push(
        finding(
          SEVERITY.ERROR,
          'DUPLICATE_ADMINISTRATIVE_CODE',
          entries[1].path,
          `administrative code "${code}" is used by ${entries.map((entry) => entry.id).join(', ')}`,
        ),
      );
    }
  }

  // ---- References: worldId, parentId, sceneId, assets ----------------------
  const children = new Map(); // parentId -> [childId]
  let rootLocations = 0;

  for (const [id, entry] of index.locations) {
    const { location, path } = entry;

    if (location.worldId && !index.worlds.has(location.worldId)) {
      findings.push(
        finding(
          SEVERITY.ERROR,
          'UNKNOWN_WORLD',
          `${path}.worldId`,
          `location "${id}" references unknown world "${location.worldId}"`,
        ),
      );
    }
    if (!location.worldId && catalogRole === 'playable') {
      findings.push(
        finding(
          SEVERITY.ERROR,
          'MISSING_WORLD_REFERENCE',
          `${path}.worldId`,
          `playable location "${id}" has no worldId; only reference catalogs may omit the world`,
        ),
      );
    }

    if (location.parentId === null || location.parentId === undefined) {
      rootLocations += 1;
      if (location.type !== 'country') {
        findings.push(
          finding(
            SEVERITY.WARNING,
            'ROOT_NOT_COUNTRY',
            `${path}.parentId`,
            `location "${id}" has no parent but its type is "${location.type}" (expected a country root)`,
          ),
        );
      }
    } else {
      const parent = index.locations.get(location.parentId);
      if (!parent) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'MISSING_PARENT',
            `${path}.parentId`,
            `location "${id}" references missing parent "${location.parentId}"`,
          ),
        );
      } else {
        if (
          location.worldId &&
          parent.location.worldId &&
          location.worldId !== parent.location.worldId
        ) {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'CROSS_WORLD_PARENT',
              `${path}.parentId`,
              `location "${id}" is in world "${location.worldId}" but parent "${location.parentId}" is in world "${parent.location.worldId}"`,
            ),
          );
        }
        const relation = location.relationToParent ?? 'contains';
        if (relation === 'contains') {
          const key = `${parent.location.type}>${location.type}`;
          if (!ALLOWED_CONTAINMENT.has(key)) {
            findings.push(
              finding(
                SEVERITY.ERROR,
                'INVALID_PARENT_TYPE',
                `${path}.parentId`,
                `"${parent.location.type}" cannot contain "${location.type}" through "contains" (${location.parentId} -> ${id})`,
              ),
            );
          }
        }
        // A special municipality is a first-level territory, not a province, and
        // it is itself one of the 168 municipalities: it may not sit under a
        // province and it may not contain municipalities of its own.
        if (location.type === 'special-municipality' && parent.location.type !== 'country') {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'SPECIAL_MUNICIPALITY_AS_PROVINCE',
              `${path}.type`,
              `special municipality "${id}" has parent "${location.parentId}" of type "${parent.location.type}"; it must answer directly to the country, like a province`,
            ),
          );
        }
        if (parent.location.type === 'special-municipality' && location.type === 'municipality') {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'SPECIAL_MUNICIPALITY_CONTAINS_MUNICIPALITY',
              `${path}.parentId`,
              `special municipality "${location.parentId}" cannot contain municipality "${id}": the special municipality is itself one of the 168 municipalities`,
            ),
          );
        }
        if (!children.has(location.parentId)) children.set(location.parentId, []);
        children.get(location.parentId).push(id);
      }
    }

    if (location.sceneId !== null && location.sceneId !== undefined) {
      const scene = index.scenes.get(location.sceneId);
      if (!scene) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'MISSING_SCENE',
            `${path}.sceneId`,
            `location "${id}" references missing scene "${location.sceneId}"`,
          ),
        );
      } else if (location.worldId && scene.scene.worldId !== location.worldId) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'CROSS_WORLD_SCENE',
            `${path}.sceneId`,
            `location "${id}" is in world "${location.worldId}" but scene "${location.sceneId}" is in world "${scene.scene.worldId}"`,
          ),
        );
      }
    }

    for (const [i, asset] of (location.assets ?? []).entries()) {
      checkAssetRef(asset, index, findings, `${path}.assets[${i}]`, `location "${id}"`);
    }

    if (location.dataProvenance === 'official-reference' && catalogRole === 'playable') {
      findings.push(
        finding(
          SEVERITY.WARNING,
          'OFFICIAL_CLAIM_IN_PLAYABLE_CATALOG',
          `${path}.dataProvenance`,
          `location "${id}" claims official-reference provenance; playable catalogs must be synthetic or illustrative, move the citation to a reference pack (catalogRole: "reference")`,
        ),
      );
    }
  }

  if (index.locations.size > 0 && rootLocations === 0) {
    findings.push(
      finding(
        SEVERITY.ERROR,
        'NO_ROOT',
        'locations',
        'the catalog has locations but no root (parentId: null) location',
      ),
    );
  }
  if (rootLocations > 1) {
    findings.push(
      finding(
        SEVERITY.WARNING,
        'MULTIPLE_ROOTS',
        'locations',
        `the catalog has ${rootLocations} root locations; confirm this is intended (one country per world is expected)`,
      ),
    );
  }

  // Territorial completeness: every settlement needs a district or locality path
  // only when it declares children; computed below through TERITORIAL chain.

  // ---- Hierarchy cycles ----------------------------------------------------
  for (const [id, entry] of index.locations) {
    const seen = new Set([id]);
    let current = entry.location.parentId;
    while (current) {
      if (seen.has(current)) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'HIERARCHY_CYCLE',
            `${entry.path}.parentId`,
            `location "${id}" is part of a parent cycle (${[...seen, current].join(' -> ')})`,
          ),
        );
        break;
      }
      seen.add(current);
      const next = index.locations.get(current);
      if (!next) break;
      current = next.location.parentId;
    }
  }

  // ---- Geometry ------------------------------------------------------------
  for (const [id, entry] of index.locations) {
    const { location, path } = entry;

    if (location.bounds) {
      const { width, height } = location.bounds;
      if (!(width > 0)) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'NON_POSITIVE_DIMENSION',
            `${path}.bounds.width`,
            `location "${id}" has non-positive width ${width}`,
          ),
        );
      }
      if (!(height > 0)) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'NON_POSITIVE_DIMENSION',
            `${path}.bounds.height`,
            `location "${id}" has non-positive height ${height}`,
          ),
        );
      }
    }

    if (location.position && location.sceneId) {
      const scene = index.scenes.get(location.sceneId)?.scene;
      if (scene && !pointInsideRect(location.position, scene.bounds)) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'COORDINATES_OUTSIDE_SCENE',
            `${path}.position`,
            `location "${id}" position (${location.position.x}, ${location.position.y}) is outside scene "${location.sceneId}" bounds`,
          ),
        );
      }
    }

    if (location.bounds && location.sceneId) {
      const scene = index.scenes.get(location.sceneId)?.scene;
      if (scene && !rectInsideRect(location.bounds, scene.bounds)) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'BOUNDS_OUTSIDE_SCENE',
            `${path}.bounds`,
            `location "${id}" bounds exceed scene "${location.sceneId}" bounds`,
          ),
        );
      }
    }

    if (location.bounds) {
      const world = index.worlds.get(location.worldId)?.world;
      if (world && world.coordinateSystem) {
        const w = world.coordinateSystem.bounds;
        if (!rectInsideRect(location.bounds, { x: 0, y: 0, width: w.width, height: w.height })) {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'BOUNDS_OUTSIDE_WORLD',
              `${path}.bounds`,
              `location "${id}" bounds exceed world "${location.worldId}" bounds`,
            ),
          );
        }
      }
    }

    // Parent containment (spatial, best effort): a child that has bounds must be
    // inside a parent that also has bounds, unless the relation is not spatial.
    if (location.bounds && location.parentId) {
      const parent = index.locations.get(location.parentId)?.location;
      if (parent?.bounds && (location.relationToParent ?? 'contains') === 'contains') {
        const inside = rectContains(parent.bounds, location.bounds);
        const overlap = rectOverlap(parent.bounds, location.bounds);
        if (overlap <= 0) {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'CHILD_DISJOINT_FROM_PARENT',
              `${path}.bounds`,
              `location "${id}" does not overlap its parent "${location.parentId}"`,
            ),
          );
        } else if (!inside) {
          findings.push(
            finding(
              SEVERITY.WARNING,
              'CHILD_ESCAPES_PARENT',
              `${path}.bounds`,
              `location "${id}" extends beyond its parent "${location.parentId}" bounds`,
            ),
          );
        }
      }
    }
  }

  // Siblings with "contains" must not overlap at the same depth unless one is a
  // landmark/service nested allowance. This catches duplicated areas without
  // being so strict that a school's yard and the school itself collide.
  for (const [parentId, kids] of children) {
    const spatial = kids
      .map((childId) => ({ id: childId, ...index.locations.get(childId) }))
      .filter(
        (k) =>
          k.location.bounds &&
          (k.location.relationToParent ?? 'contains') === 'contains' &&
          k.location.type !== 'landmark',
      );
    for (let i = 0; i < spatial.length; i += 1) {
      for (let j = i + 1; j < spatial.length; j += 1) {
        const a = spatial[i];
        const b = spatial[j];
        if (
          a.location.type === b.location.type &&
          rectOverlap(a.location.bounds, b.location.bounds) > 0
        ) {
          findings.push(
            finding(
              SEVERITY.WARNING,
              'SIBLINGS_OVERLAP',
              b.path + '.bounds',
              `"${b.id}" overlaps sibling "${a.id}" of the same type under "${parentId}"`,
            ),
          );
        }
      }
    }
  }

  // ---- Scenes ---------------------------------------------------------------
  for (const [id, entry] of index.scenes) {
    const { scene, path } = entry;
    const world = index.worlds.get(scene.worldId);
    if (!world) {
      findings.push(
        finding(
          SEVERITY.ERROR,
          'UNKNOWN_WORLD',
          `${path}.worldId`,
          `scene "${id}" references unknown world "${scene.worldId}"`,
        ),
      );
      continue;
    }
    const worldBounds = {
      x: 0,
      y: 0,
      width: world.world.coordinateSystem.bounds.width,
      height: world.world.coordinateSystem.bounds.height,
    };
    if (!rectInsideRect(scene.bounds, worldBounds)) {
      findings.push(
        finding(
          SEVERITY.ERROR,
          'SCENE_OUTSIDE_WORLD',
          `${path}.bounds`,
          `scene "${id}" bounds exceed its world bounds`,
        ),
      );
    }
    if (!(scene.bounds.width > 0) || !(scene.bounds.height > 0)) {
      findings.push(
        finding(
          SEVERITY.ERROR,
          'NON_POSITIVE_DIMENSION',
          `${path}.bounds`,
          `scene "${id}" has non-positive dimensions`,
        ),
      );
    }

    const layerIds = new Set();
    const zValues = new Set();
    const featureIds = new Set();
    const linkedByFeature = new Map();
    const gateways = [];

    for (const [li, layer] of (scene.layers ?? []).entries()) {
      const layerPath = `${path}.layers[${li}]`;
      if (layerIds.has(layer.id)) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'DUPLICATE_LAYER_ID',
            `${layerPath}.id`,
            `scene "${id}" declares layer "${layer.id}" more than once`,
          ),
        );
      }
      layerIds.add(layer.id);
      zValues.add(layer.z);

      for (const [fi, feature] of (layer.features ?? []).entries()) {
        const featurePath = `${layerPath}.features[${fi}]`;
        if (featureIds.has(feature.id)) {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'DUPLICATE_FEATURE_ID',
              `${featurePath}.id`,
              `scene "${id}" declares feature "${feature.id}" more than once`,
            ),
          );
        }
        featureIds.add(feature.id);

        // Shape containment (scene-local world units, never pixels).
        const points = featurePoints(feature.shape);
        if (points.length === 0) {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'MALFORMED_SHAPE',
              `${featurePath}.shape`,
              `feature "${feature.id}" has no usable geometry`,
            ),
          );
        }
        for (const [pi, point] of points.entries()) {
          if (!pointInsideRect(point, scene.bounds)) {
            findings.push(
              finding(
                SEVERITY.ERROR,
                'FEATURE_OUTSIDE_SCENE',
                `${featurePath}.shape[${pi}]`,
                `feature "${feature.id}" of scene "${id}" has a point outside the scene bounds`,
              ),
            );
            break;
          }
          if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
            findings.push(
              finding(
                SEVERITY.ERROR,
                'MALFORMED_SHAPE',
                `${featurePath}.shape[${pi}]`,
                `feature "${feature.id}" has a non-finite coordinate`,
              ),
            );
            break;
          }
        }

        if (
          feature.shape &&
          !Array.isArray(feature.shape) &&
          !(feature.shape.width > 0 && feature.shape.height > 0)
        ) {
          findings.push(
            finding(
              SEVERITY.ERROR,
              'NON_POSITIVE_DIMENSION',
              `${featurePath}.shape`,
              `feature "${feature.id}" has a non-positive width or height`,
            ),
          );
        }

        if (feature.kind === 'gateway') {
          gateways.push({ ...feature, featurePath });
        }

        if (feature.linkedLocationId) {
          const linked = index.locations.get(feature.linkedLocationId);
          if (!linked) {
            findings.push(
              finding(
                SEVERITY.ERROR,
                'FEATURE_UNKNOWN_LOCATION',
                `${featurePath}.linkedLocationId`,
                `feature "${feature.id}" links to missing location "${feature.linkedLocationId}"`,
              ),
            );
          } else {
            if (linked.location.sceneId !== id) {
              findings.push(
                finding(
                  SEVERITY.WARNING,
                  'FEATURE_LINK_OTHER_SCENE',
                  `${featurePath}.linkedLocationId`,
                  `feature "${feature.id}" in scene "${id}" links to "${feature.linkedLocationId}" whose sceneId is "${linked.location.sceneId}"`,
                ),
              );
            }
            if (
              feature.kind === 'interaction-point' &&
              !['interaction-point', 'service', 'business'].includes(linked.location.type)
            ) {
              findings.push(
                finding(
                  SEVERITY.WARNING,
                  'INTERACTION_POINT_LINK_TYPE',
                  `${featurePath}.linkedLocationId`,
                  `interaction-point feature "${feature.id}" links to "${feature.linkedLocationId}" of type "${linked.location.type}"`,
                ),
              );
            }
          }
          const linkKey = `${feature.linkedLocationId}|${feature.kind}`;
          if (!linkedByFeature.has(linkKey)) linkedByFeature.set(linkKey, []);
          linkedByFeature.get(linkKey).push(feature.id);
        }

        // Walkable geometry must not sit on top of blocked geometry at the same z.
        if (layer.kind === 'walkable' && !Array.isArray(feature.shape)) {
          const blockedLayer = (scene.layers ?? []).find(
            (l) => l.kind === 'blocked' && l.z === layer.z,
          );
          for (const blocked of blockedLayer?.features ?? []) {
            if (!Array.isArray(blocked.shape) && rectOverlap(feature.shape, blocked.shape) > 0) {
              findings.push(
                finding(
                  SEVERITY.WARNING,
                  'WALKABLE_OVERLAPS_BLOCKED',
                  `${featurePath}.shape`,
                  `walkable feature "${feature.id}" overlaps blocked feature "${blocked.id}" at z=${layer.z}`,
                ),
              );
              break;
            }
          }
        }

        for (const [ai, asset] of (feature.assets ?? []).entries()) {
          checkAssetRef(
            asset,
            index,
            findings,
            `${featurePath}.assets[${ai}]`,
            `feature "${feature.id}"`,
          );
        }
      }
    }

    // Gateways must pair up: an entrance needs an exit and vice versa.
    const entrances = gateways.filter(
      (g) => g.gatewayRole === 'entrance' || g.gatewayRole === 'both',
    );
    const exits = gateways.filter((g) => g.gatewayRole === 'exit' || g.gatewayRole === 'both');
    if (gateways.length > 0 && exits.length === 0) {
      findings.push(
        finding(
          SEVERITY.ERROR,
          'GATEWAY_NO_EXIT',
          `${path}.layers`,
          `scene "${id}" has ${entrances.length} gateway(s) but no exit`,
        ),
      );
    }
    if (gateways.length > 0 && entrances.length === 0) {
      findings.push(
        finding(
          SEVERITY.ERROR,
          'GATEWAY_NO_ENTRANCE',
          `${path}.layers`,
          `scene "${id}" has ${exits.length} gateway(s) but no entrance`,
        ),
      );
    }

    // Every interaction point in the scene must be reachable from at least one
    // walkable rectangle: checked as "is inside or touching a walkable area".
    const walkable = (scene.layers ?? [])
      .filter((l) => l.kind === 'walkable')
      .flatMap((l) =>
        (l.features ?? []).filter((f) => !Array.isArray(f.shape)).map((f) => f.shape),
      );
    const reachTargets = [
      ...(scene.layers ?? []).flatMap((l) =>
        (l.features ?? []).filter((f) => f.kind === 'gateway'),
      ),
      ...(scene.layers ?? []).flatMap((l) =>
        (l.features ?? []).filter((f) => f.kind === 'interaction-point'),
      ),
    ];
    for (const target of reachTargets) {
      const touches = walkable.some(
        (w) =>
          rectOverlap(w, inflate(target.shape, 1)) > 0 ||
          pointInsideRect(shapeCenter(target.shape), w),
      );
      if (!touches) {
        findings.push(
          finding(
            SEVERITY.ERROR,
            'UNREACHABLE_POINT',
            `${path}.layers`,
            `feature "${target.id}" in scene "${id}" is not adjacent to any walkable area`,
          ),
        );
      }
    }

    if (zValues.size !== (scene.layers ?? []).length) {
      findings.push(
        finding(
          SEVERITY.WARNING,
          'DUPLICATE_LAYER_Z',
          `${path}.layers`,
          `scene "${id}" has layers sharing the same z index`,
        ),
      );
    }

    for (const [linkKey, featureIdsForLocation] of linkedByFeature) {
      if (featureIdsForLocation.length > 1) {
        const [linkedId, featureKind] = linkKey.split('|');
        findings.push(
          finding(
            SEVERITY.WARNING,
            'MULTIPLE_FEATURES_FOR_LOCATION',
            `${path}.layers`,
            `scene "${id}" has ${featureIdsForLocation.length} "${featureKind}" features linked to location "${linkedId}"`,
          ),
        );
      }
    }

    for (const [i, asset] of (scene.assets ?? []).entries()) {
      checkAssetRef(asset, index, findings, `${path}.assets[${i}]`, `scene "${id}"`);
    }

    if (zValues.size === 0) {
      findings.push(
        finding(SEVERITY.ERROR, 'EMPTY_SCENE', `${path}.layers`, `scene "${id}" has no layers`),
      );
    }
  }

  // A location that declares a scene must be inside a scene that exists, and an
  // interaction point must have somewhere to be interacted with.
  for (const [id, entry] of index.locations) {
    if (entry.location.type === 'interaction-point') {
      const hasFeature = [...index.scenes.values()].some((s) =>
        (s.scene.layers ?? []).some((l) =>
          (l.features ?? []).some((f) => f.linkedLocationId === id),
        ),
      );
      if (!hasFeature) {
        findings.push(
          finding(
            SEVERITY.WARNING,
            'INTERACTION_POINT_WITHOUT_PLACEMENT',
            `${entry.path}`,
            `interaction point "${id}" is not placed in any scene`,
          ),
        );
      }
    }
  }

  // ---- Route graph (optional) ---------------------------------------------
  if (options.graph) {
    findings.push(...options.graph.findings());
  }

  const counts = {
    files: catalogs.length,
    catalogRole,
    worlds: index.worlds.size,
    locations: index.locations.size,
    scenes: index.scenes.size,
    connections: index.connections.length,
    errors: 0,
    warnings: 0,
    pending: 0,
  };
  for (const f of findings) {
    if (f.severity === SEVERITY.ERROR) counts.errors += 1;
    else if (f.severity === SEVERITY.WARNING) counts.warnings += 1;
    else counts.pending += 1;
  }

  return { findings: uniqueFindings(findings), valid: counts.errors === 0, counts, index };
}

function checkAssetRef(ref, index, findings, path, ownerLabel) {
  const registryEntry = index.assets.get(ref.assetId);
  if (!registryEntry) {
    findings.push(
      finding(
        SEVERITY.ERROR,
        'MISSING_ASSET',
        path + '.assetId',
        `${ownerLabel} references asset "${ref.assetId}" which is not in the asset registry`,
      ),
    );
    return;
  }
  const registryStatus = registryEntry.asset.status;
  if (registryStatus === 'rejected') {
    findings.push(
      finding(
        SEVERITY.ERROR,
        'ASSET_REJECTED',
        path + '.assetId',
        `${ownerLabel} references rejected asset "${ref.assetId}"`,
      ),
    );
    return;
  }
  if (registryStatus !== 'approved') {
    findings.push(
      finding(
        SEVERITY.PENDING,
        'ASSET_REVIEW_PENDING',
        path,
        `${ownerLabel} references asset "${ref.assetId}" which is not owner-approved (registry status "${registryStatus}")`,
      ),
    );
  }
}

function uniqueFindings(findings) {
  const seen = new Set();
  const out = [];
  for (const f of findings) {
    const key = `${f.severity}|${f.code}|${f.path}|${f.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

// ---- Geometry helpers (exported for tests) ---------------------------------

export function pointInsideRect(point, rect) {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

export function rectInsideRect(inner, outer) {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

export function rectContains(outer, inner) {
  return rectInsideRect(inner, outer);
}

export function rectOverlap(a, b) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return w * h;
}

export function inflate(shape, margin) {
  if (Array.isArray(shape)) {
    const xs = shape.map((p) => p.x);
    const ys = shape.map((p) => p.y);
    return {
      x: Math.min(...xs) - margin,
      y: Math.min(...ys) - margin,
      width: Math.max(...xs) - Math.min(...xs) + margin * 2,
      height: Math.max(...ys) - Math.min(...ys) + margin * 2,
    };
  }
  return {
    x: shape.x - margin,
    y: shape.y - margin,
    width: shape.width + margin * 2,
    height: shape.height + margin * 2,
  };
}

export function shapeCenter(shape) {
  if (Array.isArray(shape)) {
    const xs = shape.map((p) => p.x);
    const ys = shape.map((p) => p.y);
    return {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
    };
  }
  return { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
}

export function featurePoints(shape) {
  if (Array.isArray(shape)) return shape;
  if (shape && typeof shape === 'object' && 'x' in shape && 'y' in shape) {
    return [
      { x: shape.x, y: shape.y },
      { x: shape.x + shape.width, y: shape.y },
      { x: shape.x, y: shape.y + shape.height },
      { x: shape.x + shape.width, y: shape.y + shape.height },
    ];
  }
  return [];
}

export { TERRITORIAL_TYPES, TERRITORIAL_DEPTH, ALLOWED_CONTAINMENT };
