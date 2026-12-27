// Única vía soportada para cargar un paquete geográfico.
//
// Cargar -> validar -> marcar. Un consumidor no puede construir un servicio
// geográfico a partir de un JSON crudo: la marca vive en un WeakSet privado del
// módulo, así que no se puede falsificar desde fuera.

import { readFile } from 'node:fs/promises';
import { buildGeoBundle, computeGeoHash, GEO_BUNDLE_FORMAT } from './bundle.mjs';
import { validateGeoBundle, blockingFindings, summarizeFindings } from './validate.mjs';
import { buildRoadGraph } from './road-graph.mjs';
import { buildSceneSet } from './partition.mjs';
import { createSceneStore } from './scene-store.mjs';

export const VALIDATED_GEO = Symbol('nemesis.validated-geo');
export const VALIDATED_GEO_INSTANCES = new WeakSet();
const snapshots = new WeakMap();

export class GeoValidationError extends Error {
  constructor(findings) {
    const blocking = blockingFindings(findings);
    super(
      `el paquete geográfico no es válido (${blocking.length} errores): ` +
        blocking
          .slice(0, 5)
          .map((entry) => `${entry.code} en ${entry.path}: ${entry.message}`)
          .join('; '),
    );
    this.name = 'GeoValidationError';
    this.code = 'GEO_VALIDATION_FAILED';
    this.findings = findings;
  }
}

/**
 * Valida un objeto ya cargado y lo marca.
 *
 * @param {object} bundle
 * @param {{ productionMode?: boolean, checkHash?: boolean, checkGraph?: boolean }} [options]
 */
export function validateGeoBundleObject(bundle, options = {}) {
  if (bundle?.format !== GEO_BUNDLE_FORMAT) {
    throw new GeoValidationError([
      {
        severity: 'error',
        code: 'GEO_FORMAT_UNSUPPORTED',
        path: '$.format',
        message: `formato no admitido: ${String(bundle?.format)}`,
      },
    ]);
  }
  bundle = structuredClone(bundle);
  const findings = validateGeoBundle(bundle, options);
  if (blockingFindings(findings).length > 0) throw new GeoValidationError(findings);
  const graph = buildRoadGraph(bundle);
  const validated = {
    bundle,
    findings,
    summary: summarizeFindings(findings),
    hash: computeGeoHash(bundle),
    graph,
    productionMode: options.productionMode === true,
  };
  Object.defineProperty(validated, VALIDATED_GEO, { value: true, enumerable: false });
  Object.freeze(validated);
  snapshots.set(validated, structuredClone({ bundle, findings }));
  VALIDATED_GEO_INSTANCES.add(validated);
  return validated;
}

/** Carga y valida un archivo `geo.json`. */
export async function loadGeoBundle(filePath, options = {}) {
  const text = await readFile(filePath, 'utf8');
  const bundle = JSON.parse(text);
  return validateGeoBundleObject(bundle, options);
}

export function assertValidatedGeo(value) {
  if (!value || !snapshots.has(value) || value[VALIDATED_GEO] !== true) {
    throw new Error(
      'se requiere el resultado de loadGeoBundle() o validateGeoBundleObject(); ' +
        'un objeto crudo no puede saltarse la validación',
    );
  }
  return value;
}

/**
 * Servicio geográfico de solo lectura. Construye el grafo una vez y expone
 * consultas; no devuelve estructuras mutables.
 */
export function createGeoService(validated, { travelPolicy } = {}) {
  assertValidatedGeo(validated);
  const { bundle, findings } = structuredClone(snapshots.get(validated));
  const graph = buildRoadGraph(bundle);
  const featureById = new Map(bundle.features.map((feature) => [feature.id, feature]));
  const sceneCache = new Map();

  function sceneSet(options = {}) {
    const key = JSON.stringify(options);
    if (!sceneCache.has(key)) sceneCache.set(key, buildSceneSet(bundle, graph, options));
    return sceneCache.get(key);
  }

  const service = {
    bundleId: bundle.bundleId,
    contentVersion: bundle.contentVersion,
    contentHash: bundle.contentHash,
    attribution: bundle.attribution,
    sources: bundle.sources.map((source) => ({ ...source })),
    extent: structuredClone(bundle.extent),
    crs: structuredClone(bundle.crs),
    stats: () => structuredClone(bundle.stats),
    graphStats: () => graph.stats(),
    findings: () => findings.map((entry) => ({ ...entry })),
    feature: (id) => (featureById.has(id) ? structuredClone(featureById.get(id)) : null),
    node: (id) => (graph.nodes.has(id) ? { ...graph.nodes.get(id) } : null),
    features: ({ kind, class: klass, limit = 500 } = {}) =>
      bundle.features
        .filter((feature) => (kind ? feature.kind === kind : true))
        .filter((feature) => (klass ? feature.class === klass : true))
        .slice(0, limit)
        .map((feature) => structuredClone(feature)),
    // No aceptar políticas ni identificadores de aristas aportados por el cliente.
    planTravel(from, to, mode = 'pedestrian') {
      if (
        !validated.productionMode ||
        findings.some((f) => f.severity === 'pending') ||
        bundle.status !== 'published' ||
        validated.hash !== bundle.contentHash ||
        travelPolicy?.contentHash !== validated.hash ||
        typeof travelPolicy.inspectEdge !== 'function'
      ) {
        return { state: 'reference', route: null };
      }
      return graph.planTravel(from, to, {
        mode,
        inspectEdge: (id, m, featureId) =>
          featureById.get(featureId)?.status === 'published'
            ? travelPolicy.inspectEdge(id, m)
            : null,
      });
    },
    route: (from, to, options) => graph.route(from, to, options),
    alternatives: (from, to, options) => graph.alternatives(from, to, options),
    routeBetweenPoints: (from, to, options) => graph.routeBetweenPoints(from, to, options),
    nearestNode: (point, options) => {
      const result = graph.nearestNode(point, options);
      return result ? { nodeId: result.node.id, distance: result.distance } : null;
    },
    snapToEdge: (point, options) => graph.snapToEdge(point, options),
    scenes: (options) => structuredClone(sceneSet(options)),
    scene: (sceneId, options) =>
      structuredClone(sceneSet(options).scenes.find((scene) => scene.sceneId === sceneId) ?? null),
    createSceneStore: (storeOptions = {}) => {
      const set = sceneSet(storeOptions);
      const byId = new Map(set.scenes.map((scene) => [scene.sceneId, scene]));
      return createSceneStore({
        ...storeOptions,
        expectedHash: (sceneId) => byId.get(sceneId)?.contentHash,
        loadScene: async (sceneId) => {
          const scene = byId.get(sceneId);
          if (!scene) throw new Error(`escena desconocida: ${sceneId}`);
          return structuredClone(scene);
        },
        getNeighbors: (sceneId) => byId.get(sceneId)?.neighbors ?? [],
      });
    },
  };
  return Object.freeze(service);
}

/** Reconstruye un bundle desde cero (para scripts de importación). */
export function rebuildGeoBundle(input) {
  return buildGeoBundle(input);
}
