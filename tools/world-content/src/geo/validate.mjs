// Validación de paquetes geográficos.
//
// Comprueba forma, procedencia, licencias, topología, extensión, coherencia de
// versiones y preparación para navegación. Devuelve hallazgos; no repara nada.
// Un paquete con hallazgos bloqueantes no puede publicarse ni generar escenas.

import {
  bboxContains,
  bboxIntersects,
  bboxOverlap,
  geometryOverlaps,
  validateGeometry,
  GEOMETRY_FINDING,
} from './geometry.mjs';
import { createLocalFrame, quantizeMeters } from './crs.mjs';
import { buildRoadGraph } from './road-graph.mjs';
import { FEATURE_KINDS, FEATURE_STATUSES, GEO_BUNDLE_FORMAT, computeGeoHash } from './bundle.mjs';
import { validateFeatureProvenance, validateSources } from './provenance.mjs';

export const SEVERITY = Object.freeze({ error: 'error', warning: 'warning', pending: 'pending' });

export const GEO_CODES = Object.freeze({
  FORMAT: 'GEO_FORMAT_UNSUPPORTED',
  HEADER: 'GEO_HEADER_INVALID',
  CRS: 'GEO_CRS_INVALID',
  EXTENT: 'GEO_EXTENT_INVALID',
  DUPLICATE_FEATURE: 'GEO_DUPLICATE_FEATURE_ID',
  FEATURE_SHAPE: 'GEO_FEATURE_MALFORMED',
  FEATURE_KIND: 'GEO_FEATURE_KIND_UNKNOWN',
  FEATURE_STATUS: 'GEO_FEATURE_STATUS_UNKNOWN',
  FEATURE_VERSION: 'GEO_FEATURE_VERSION_MISMATCH',
  GEOMETRY: 'GEO_GEOMETRY_INVALID',
  BBOX: 'GEO_BBOX_MISMATCH',
  OUTSIDE_EXTENT: 'GEO_GEOMETRY_OUTSIDE_EXTENT',
  BUILDING_OVERLAP: 'GEO_BUILDING_OVERLAP',
  HASH: 'GEO_CONTENT_HASH_MISMATCH',
  QUARANTINED: 'GEO_FEATURE_QUARANTINED',
  SOURCE_GEOMETRY_DEFECT: 'GEO_SOURCE_GEOMETRY_DEFECT',
  NAVIGATION: 'GEO_NAVIGATION_NOT_READY',
  SOURCE: 'GEO_SOURCE_INVALID',
  PROVENANCE: 'GEO_PROVENANCE_INVALID',
  TRANSFORMATION: 'GEO_TRANSFORMATION_UNDECLARED',
});

function finding(severity, code, path, message) {
  return { severity, code, path, message };
}

/**
 * @param {object} bundle
 * @param {{ productionMode?: boolean, checkHash?: boolean, checkGraph?: boolean }} [options]
 */
export function validateGeoBundle(bundle, options = {}) {
  const { productionMode = false, checkHash = true, checkGraph = true } = options;
  const findings = [];

  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    return [finding('error', GEO_CODES.HEADER, '$', 'el paquete debe ser un objeto')];
  }
  if (bundle.format !== GEO_BUNDLE_FORMAT) {
    findings.push(
      finding(
        'error',
        GEO_CODES.FORMAT,
        '$.format',
        `formato no admitido: ${String(bundle.format)} (se espera ${GEO_BUNDLE_FORMAT})`,
      ),
    );
    return findings;
  }
  for (const field of ['bundleId', 'name', 'contentVersion', 'status']) {
    if (typeof bundle[field] !== 'string' || bundle[field].length === 0) {
      findings.push(finding('error', GEO_CODES.HEADER, `$.${field}`, `falta ${field}`));
    }
  }
  if (bundle.schemaVersion !== 1) {
    findings.push(
      finding('error', GEO_CODES.HEADER, '$.schemaVersion', 'schemaVersion debe ser 1'),
    );
  }

  // CRS
  const crs = bundle.crs ?? {};
  if (crs.source !== 'EPSG:4326') {
    findings.push(
      finding('error', GEO_CODES.CRS, '$.crs.source', 'la geometría de fuente debe ser EPSG:4326'),
    );
  }
  if (!/^EPSG:326(1[6-8])$/.test(String(crs.processing))) {
    findings.push(
      finding(
        'error',
        GEO_CODES.CRS,
        '$.crs.processing',
        'Cuba se procesa en UTM 16N, 17N o 18N (EPSG:32616–32618)',
      ),
    );
  }
  if (crs.world !== 'local-enu-meters') {
    findings.push(
      finding('error', GEO_CODES.CRS, '$.crs.world', 'el mundo debe ser local-enu-meters'),
    );
  }
  if (
    !crs.origin ||
    !Number.isFinite(crs.origin.longitude) ||
    !Number.isFinite(crs.origin.latitude)
  ) {
    findings.push(
      finding('error', GEO_CODES.CRS, '$.crs.origin', 'falta el origen del marco local'),
    );
  } else if (crs.processing !== `EPSG:326${String(crs.zone).padStart(2, '0')}`) {
    findings.push(
      finding(
        'error',
        GEO_CODES.CRS,
        '$.crs.processing',
        'la zona UTM declarada no coincide con el EPSG de procesamiento',
      ),
    );
  }

  // Fuentes y procedencia
  findings.push(...validateSources(bundle.sources, { productionMode }));
  if (!Array.isArray(bundle.transformations) || bundle.transformations.length === 0) {
    findings.push(
      finding(
        'warning',
        GEO_CODES.TRANSFORMATION,
        '$.transformations',
        'declara al menos la transformación CRS aplicada',
      ),
    );
  }
  const features = Array.isArray(bundle.features) ? bundle.features : [];
  if (features.length === 0) {
    findings.push(
      finding('error', GEO_CODES.HEADER, '$.features', 'el paquete no tiene elementos'),
    );
    return findings;
  }
  findings.push(...validateFeatureProvenance(features, bundle.sources));

  let frame;
  try {
    frame = createLocalFrame({ ...crs.origin, zone: crs.zone });
  } catch {
    findings.push(finding('error', GEO_CODES.CRS, '$.crs', 'marco inválido'));
  }
  const ids = new Set();
  for (const [index, feature] of features.entries()) {
    const at = `$.features[${index}]`;
    if (!feature || typeof feature !== 'object') {
      findings.push(
        finding('error', GEO_CODES.FEATURE_SHAPE, at, 'el elemento debe ser un objeto'),
      );
      continue;
    }
    if (typeof feature.id !== 'string' || feature.id.length === 0) {
      findings.push(finding('error', GEO_CODES.FEATURE_SHAPE, `${at}.id`, 'falta el id'));
    } else {
      if (ids.has(feature.id)) {
        findings.push(
          finding('error', GEO_CODES.DUPLICATE_FEATURE, `${at}.id`, `id duplicado ${feature.id}`),
        );
      }
      ids.add(feature.id);
    }
    if (!FEATURE_KINDS.includes(feature.kind)) {
      findings.push(
        finding(
          'error',
          GEO_CODES.FEATURE_KIND,
          `${at}.kind`,
          `kind desconocido: ${String(feature.kind)}`,
        ),
      );
    }
    if (!FEATURE_STATUSES.includes(feature.status)) {
      findings.push(
        finding(
          'error',
          GEO_CODES.FEATURE_STATUS,
          `${at}.status`,
          `status desconocido: ${String(feature.status)}`,
        ),
      );
    }
    if (feature.contentVersion !== bundle.contentVersion) {
      findings.push(
        finding(
          'error',
          GEO_CODES.FEATURE_VERSION,
          `${at}.contentVersion`,
          'la versión del elemento no coincide con la del paquete',
        ),
      );
    }

    const sourceFindings = validateGeometry(feature.geometry, {
      path: `${at}.geometry`,
      min: -180,
      minY: -90,
      maxY: 90,
      max: 180,
    });
    const outOfRange = sourceFindings.filter(
      (entry) => entry.code === GEOMETRY_FINDING.OUT_OF_RANGE,
    );
    for (const entry of outOfRange) {
      findings.push(
        finding('error', GEO_CODES.GEOMETRY, entry.path, 'la longitud/latitud está fuera de rango'),
      );
    }
    const normalizedFindings = validateGeometry(feature.normalized, {
      path: `${at}.normalized`,
      max: 10_000_000,
      min: -10_000_000,
    });
    if (
      frame &&
      !sourceFindings.length &&
      !normalizedFindings.length &&
      feature.renderable !== false
    ) {
      try {
        const projected = quantizeMeters(frame.toLocalGeometry(feature.geometry));
        if (
          projected.type !== feature.normalized.type ||
          JSON.stringify(projected.coordinates) !== JSON.stringify(feature.normalized.coordinates)
        )
          findings.push(
            finding(
              'error',
              GEO_CODES.GEOMETRY,
              `${at}.normalized`,
              'la geometría no coincide con la proyección de origen',
            ),
          );
      } catch {
        findings.push(finding('error', GEO_CODES.GEOMETRY, at, 'proyección inválida'));
      }
    }
    const sourceStructural = sourceFindings.filter((entry) => !outOfRange.includes(entry));
    if (sourceStructural.length > 0) {
      // La geometría de fuente se conserva tal cual. Un defecto del origen se
      // registra como aviso, no se repara ni se oculta.
      findings.push(
        finding(
          'warning',
          GEO_CODES.SOURCE_GEOMETRY_DEFECT,
          at,
          `defecto en la geometría de fuente: ${[
            ...new Set(sourceStructural.map((entry) => entry.code)),
          ].join(', ')}`,
        ),
      );
    }
    if (normalizedFindings.length > 0) {
      // Si la geometría normalizada tampoco es válida, el elemento queda
      // cuarentenado: no se dibuja ni entra en navegación, pero no se borra.
      if (feature.renderable === false) {
        findings.push(
          finding(
            'warning',
            GEO_CODES.QUARANTINED,
            at,
            `elemento en cuarentena por geometría normalizada: ${[
              ...new Set(normalizedFindings.map((entry) => entry.code)),
            ].join(', ')}`,
          ),
        );
      } else {
        for (const entry of normalizedFindings) {
          findings.push({ ...entry, code: GEO_CODES.GEOMETRY });
        }
      }
    }

    if (feature.renderable !== false && !validBox(feature.bbox))
      findings.push(
        finding('error', GEO_CODES.BBOX, `${at}.bbox`, 'bbox ausente, invertida o fuera de rango'),
      );
    if (validBox(feature.bbox)) {
      const computed = geometryBox(feature.normalized);
      if (computed && !boxEqual(computed, feature.bbox, 0.01)) {
        findings.push(
          finding(
            'error',
            GEO_CODES.BBOX,
            `${at}.bbox`,
            'el bbox no coincide con la geometría normalizada',
          ),
        );
      }
      if (bundle.extent?.local && !bboxContains(extentBox(bundle.extent.local), feature.bbox)) {
        const outside = !bboxIntersects(extentBox(bundle.extent.local), feature.bbox);
        findings.push(
          finding(
            outside ? 'error' : 'warning',
            GEO_CODES.OUTSIDE_EXTENT,
            `${at}.bbox`,
            outside
              ? 'la geometría cae completamente fuera de la extensión declarada'
              : 'la geometría se extiende más allá del área declarada (vía completa del extracto)',
          ),
        );
      }
    }
  }

  if (bundle.extent?.local) {
    const expected = expectedExtent(features);
    if (bundle.extent.featureBounds) {
      if (!boxEqual(extentBox(bundle.extent.featureBounds), expected, 0.01)) {
        findings.push(
          finding(
            'error',
            GEO_CODES.EXTENT,
            '$.extent.featureBounds',
            'la extensión de los datos no coincide con la geometría de los elementos',
          ),
        );
      }
    } else if (!boxEqual(extentBox(bundle.extent.local), expected, 0.01)) {
      findings.push(
        finding(
          'error',
          GEO_CODES.EXTENT,
          '$.extent.local',
          'la extensión declarada no coincide con la geometría de los elementos',
        ),
      );
    }
    if (!bboxIntersects(expected, extentBox(bundle.extent.local))) {
      findings.push(
        finding(
          'error',
          GEO_CODES.EXTENT,
          '$.extent.local',
          'el área declarada no se solapa con la extensión de los datos',
        ),
      );
    }
  } else {
    findings.push(finding('error', GEO_CODES.EXTENT, '$.extent', 'falta la extensión del paquete'));
  }

  findings.push(...buildingOverlapFindings(features));

  if (checkHash) {
    const expected = computeGeoHash(bundle);
    if (bundle.contentHash !== expected) {
      findings.push(
        finding(
          'error',
          GEO_CODES.HASH,
          '$.contentHash',
          'el hash de contenido no coincide; regenera el paquete',
        ),
      );
    }
  }

  if (checkGraph) {
    const roads = features.filter((feature) => feature.kind === 'road');
    if (roads.length === 0) {
      findings.push(
        finding('error', GEO_CODES.NAVIGATION, '$.features', 'el paquete no tiene vías'),
      );
    } else {
      const graph = buildRoadGraph(bundle);
      const graphFindings = graph.findings();
      for (const entry of graphFindings) {
        if (entry.code === 'GRAPH_DISCONNECTED') {
          const stats = graph.stats();
          const coverage = stats.nodes > 0 ? stats.largestComponent / stats.nodes : 0;
          const severity =
            coverage >= 0.9 ? 'pending' : productionMode && coverage < 0.5 ? 'error' : 'warning';
          findings.push(finding(severity, GEO_CODES.NAVIGATION, '$.features', entry.message));
        } else if (entry.severity === 'error') {
          findings.push({ ...entry, code: GEO_CODES.NAVIGATION });
        }
      }
      if (graph.stats().pedestrianEdges === 0) {
        findings.push(
          finding(
            'error',
            GEO_CODES.NAVIGATION,
            '$.features',
            'no hay ninguna arista peatonal transitable',
          ),
        );
      }
    }
  }

  return findings;
}

function extentBox(local) {
  return [local.minX, local.minY, local.maxX, local.maxY];
}

function expectedExtent(features) {
  let box = null;
  for (const feature of features) {
    if (!Array.isArray(feature.bbox)) continue;
    box =
      box === null
        ? [...feature.bbox]
        : [
            Math.min(box[0], feature.bbox[0]),
            Math.min(box[1], feature.bbox[1]),
            Math.max(box[2], feature.bbox[2]),
            Math.max(box[3], feature.bbox[3]),
          ];
  }
  return box;
}

function geometryBox(geometry) {
  let box = null;
  const walk = (value) => {
    if (Array.isArray(value) && value.length === 2 && typeof value[0] === 'number') {
      box =
        box === null
          ? [value[0], value[1], value[0], value[1]]
          : [
              Math.min(box[0], value[0]),
              Math.min(box[1], value[1]),
              Math.max(box[2], value[0]),
              Math.max(box[3], value[1]),
            ];
      return;
    }
    if (Array.isArray(value)) value.forEach(walk);
  };
  walk(geometry?.coordinates);
  return box;
}

function boxEqual(a, b, tolerance) {
  return (
    a !== null &&
    b !== null &&
    Math.abs(a[0] - b[0]) <= tolerance &&
    Math.abs(a[1] - b[1]) <= tolerance &&
    Math.abs(a[2] - b[2]) <= tolerance &&
    Math.abs(a[3] - b[3]) <= tolerance
  );
}

/**
 * Solapamiento de edificios. No es un error de datos: dos edificios pueden
 * compartir medianera o un anexo puede solaparse con la huella principal. Se
 * informa para que la generación de escenas no dibuje muros imposibles.
 */
function validBox(box) {
  return (
    Array.isArray(box) &&
    box.length === 4 &&
    box.every((v) => Number.isFinite(v) && Math.abs(v) <= 10000000) &&
    box[0] <= box[2] &&
    box[1] <= box[3]
  );
}
export function buildingOverlapFindings(features, onPair) {
  const buildings = features.filter(
    (feature) => feature.kind === 'building' && validBox(feature.bbox),
  );
  const grid = new Map();
  const cell = 50;
  let budget = 500000;
  for (const building of buildings) {
    const [minX, minY, maxX, maxY] = building.bbox;
    budget -=
      (Math.floor(maxX / cell) - Math.floor(minX / cell) + 1) *
      (Math.floor(maxY / cell) - Math.floor(minY / cell) + 1);
    if (budget < 0)
      return [
        finding('error', GEO_CODES.BBOX, '$.features', 'límite espacial de edificios excedido'),
      ];
    for (let x = Math.floor(minX / cell); x <= Math.floor(maxX / cell); x += 1) {
      for (let y = Math.floor(minY / cell); y <= Math.floor(maxY / cell); y += 1) {
        const k = `${x}:${y}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(building);
      }
    }
  }
  const seen = new Set();
  // A dense cell can have few insertions but quadratically many pairs.
  let comparisons = 500000;
  let segmentPairs = 10000000;
  const vertices = new Map();
  function size(feature) {
    if (!vertices.has(feature)) {
      const g = feature.normalized;
      const rings =
        g?.type === 'Polygon'
          ? g.coordinates
          : g?.type === 'MultiPolygon'
            ? g.coordinates.flat()
            : [];
      vertices.set(
        feature,
        rings.reduce((sum, ring) => sum + ring.length, 0),
      );
    }
    return vertices.get(feature);
  }
  const exhausted = () => [
    finding('error', GEO_CODES.BBOX, '$.features', 'límite de comparaciones de edificios excedido'),
  ];
  let count = 0;
  const examples = [];
  for (const list of grid.values()) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        if (--comparisons < 0) return exhausted();
        const pair = JSON.stringify(a.id < b.id ? [a.id, b.id] : [b.id, a.id]);
        if (seen.has(pair)) continue;
        seen.add(pair);
        if (!bboxIntersects(a.bbox, b.bbox)) continue;
        const overlap = bboxOverlap(a.bbox, b.bbox);
        if (overlap <= 0) continue;
        // The overlap of the envelopes is not the intersection area.
        segmentPairs -= size(a) * size(b);
        if (segmentPairs < 0) return exhausted();
        if (!geometryOverlaps(a.normalized, b.normalized)) continue;
        onPair?.(a.id, b.id);
        count += 1;
        if (examples.length < 10) examples.push(`${a.id} / ${b.id}`);
      }
    }
  }
  if (count === 0) return [];
  return [
    {
      ...finding(
        'warning',
        GEO_CODES.BUILDING_OVERLAP,
        '$.features',
        `${count} pares de edificios requieren revisar contacto o solapamiento; ejemplos: ${examples.join(', ')}`,
      ),
      count,
      examples,
    },
  ];
}

export function blockingFindings(findings) {
  return findings.filter((entry) => entry.severity === 'error');
}

export function summarizeFindings(findings) {
  return {
    errors: findings.filter((entry) => entry.severity === 'error').length,
    warnings: findings.filter((entry) => entry.severity === 'warning').length,
    pending: findings.filter((entry) => entry.severity === 'pending').length,
    codes: [...new Set(findings.map((entry) => entry.code))].sort(),
  };
}

export { bboxIntersects };
