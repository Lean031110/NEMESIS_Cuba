// Matriz de cobertura geográfica nacional.
//
// Responde, para los 168 municipios y los 16 territorios de primer nivel, qué
// parte de Cuba está realmente representada. Los estados se derivan de los
// artefactos que existen (paquetes geográficos, validación, grafo, escenas) y
// de la evidencia declarada en el registro. No se activan a mano.
//
// Regla: «registrado» no significa «con datos». Un municipio sin paquete queda
// en `reference-only` y su descubrimiento de fuentes es `not-investigated`, no
// «sin datos»: no se ha buscado, y eso es distinto.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const GEO_REGISTRY_FORMAT = 'nemesis.geo-registry/1';

export const COVERAGE_STATES = Object.freeze([
  'reference-only',
  'source-discovered',
  'geometry-imported',
  'geometry-validated',
  'navigation-ready',
  'scene-generated',
  'playable',
  'verified',
]);

const STATE_RANK = new Map(COVERAGE_STATES.map((state, index) => [state, index]));

export const AVAILABILITY_KEYS = Object.freeze([
  'administrativeBoundary',
  'mainSettlement',
  'otherSettlements',
  'neighborhoods',
  'popularCouncils',
  'streets',
  'roads',
  'paths',
  'buildings',
  'pointsOfInterest',
  'hydrography',
  'relief',
  'transport',
  'scenesPrepared',
  'scenesVerified',
]);

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '..', '..', '..', '..');
export const DEFAULT_TERRITORY_PATH = path.join(
  REPO_ROOT,
  'apps/web/src/territory/data/cuba-territories.json',
);
export const DEFAULT_REGISTRY_PATH = path.join(
  REPO_ROOT,
  'tools/world-content/data/geo-registry.json',
);

/** Estado más alto alcanzado por un paquete. */
export function highestState(states) {
  let best = 'reference-only';
  for (const state of states) {
    if (!STATE_RANK.has(state)) continue;
    if (STATE_RANK.get(state) > STATE_RANK.get(best)) best = state;
  }
  return best;
}

function emptyAvailability() {
  return Object.fromEntries(AVAILABILITY_KEYS.map((key) => [key, false]));
}

/**
 * @param {object} catalog catálogo cliente `nemesis.territory-client/1`
 * @param {object} registry registro de paquetes `nemesis.geo-registry/1`
 */
export function buildCoverageMatrix(catalog, registry) {
  if (!catalog || !Array.isArray(catalog.territories)) {
    throw new Error('el catálogo territorial no tiene territorios');
  }
  if (!registry || registry.format !== GEO_REGISTRY_FORMAT) {
    throw new Error(`el registro geográfico debe ser ${GEO_REGISTRY_FORMAT}`);
  }
  const byId = new Map(catalog.territories.map((territory) => [territory.id, territory]));
  const packagesByMunicipality = new Map();
  for (const entry of registry.packages) {
    if (!entry.municipalityId) continue;
    const list = packagesByMunicipality.get(entry.municipalityId) ?? [];
    list.push(entry);
    packagesByMunicipality.set(entry.municipalityId, list);
  }

  const municipalities = catalog.territories.filter(
    (territory) => territory.type === 'municipality' || territory.type === 'special-municipality',
  );
  const rows = municipalities.map((municipality) => {
    const packages = packagesByMunicipality.get(municipality.id) ?? [];
    const states = new Set(['reference-only']);
    const availability = emptyAvailability();
    const evidence = [];
    for (const entry of packages) {
      for (const state of entry.states ?? []) {
        if (STATE_RANK.has(state)) states.add(state);
      }
      for (const key of AVAILABILITY_KEYS) {
        if (entry.availability?.[key] === true) availability[key] = true;
      }
      if (entry.evidence) evidence.push({ bundleId: entry.bundleId, ...entry.evidence });
    }
    const achieved = highestState([...states]);
    const parent = byId.get(municipality.parentId);
    return {
      id: municipality.id,
      name: municipality.name,
      type: municipality.type,
      administrativeCode: municipality.administrativeCode,
      parentId: municipality.parentId,
      provinceName: parent?.name ?? null,
      achieved,
      states: [...states].sort((a, b) => STATE_RANK.get(a) - STATE_RANK.get(b)),
      availability,
      packages: packages.map((entry) => entry.bundleId),
      sourceDiscovery: packages.length > 0 ? 'investigated' : 'not-investigated',
      evidence,
    };
  });

  const firstLevel = catalog.territories.filter(
    (territory) => territory.type === 'province' || territory.type === 'special-municipality',
  );
  const provinces = firstLevel.map((province) => {
    const children =
      province.type === 'special-municipality'
        ? rows.filter((row) => row.id === province.id)
        : rows.filter((row) => row.parentId === province.id);
    const states = new Set(['reference-only']);
    for (const child of children) for (const state of child.states) states.add(state);
    return {
      id: province.id,
      name: province.name,
      type: province.type,
      administrativeCode: province.administrativeCode,
      municipalityCount: children.length,
      municipalitiesWithGeometry: children.filter((row) => row.states.includes('geometry-imported'))
        .length,
      municipalitiesWithScenes: children.filter((row) => row.states.includes('scene-generated'))
        .length,
      achieved: highestState([...states]),
      states: [...states].sort((a, b) => STATE_RANK.get(a) - STATE_RANK.get(b)),
    };
  });

  const summary = Object.fromEntries(
    COVERAGE_STATES.map((state) => [
      state,
      rows.filter((row) => row.states.includes(state)).length,
    ]),
  );
  return {
    catalogId: catalog.catalogId,
    catalogContentHash: catalog.contentHash,
    registryVersion: registry.contentVersion ?? null,
    generatedFrom: { territoryCount: catalog.territories.length },
    counts: {
      firstLevel: firstLevel.length,
      provinces: catalog.territories.filter((territory) => territory.type === 'province').length,
      municipalities: rows.length,
      withGeometry: rows.filter((row) => row.states.includes('geometry-imported')).length,
      withNavigation: rows.filter((row) => row.states.includes('navigation-ready')).length,
      withScenes: rows.filter((row) => row.states.includes('scene-generated')).length,
      playable: rows.filter((row) => row.states.includes('playable')).length,
      verified: rows.filter((row) => row.states.includes('verified')).length,
    },
    summary,
    provinces,
    municipalities: rows,
  };
}

export function renderCoverageMarkdown(matrix) {
  const yes = (value) => (value ? 'sí' : '—');
  const lines = [
    '# Cobertura geográfica nacional de Cuba',
    '',
    'Generado por `tools/world-content/src/geo/coverage.mjs` a partir del catálogo',
    'administrativo validado y del registro de paquetes geográficos. No se edita a mano.',
    '',
    '> Un municipio **registrado** no es un municipio **cartografiado**. La columna',
    '> «Estado» indica el nivel más alto alcanzado por evidencia real, no por intención.',
    '',
    '## Resumen',
    '',
    `- Territorios de primer nivel: **${matrix.counts.firstLevel}** (15 provincias + municipio especial).`,
    `- Municipios: **${matrix.counts.municipalities}** (167 provinciales + el especial).`,
    `- Con geometría importada: **${matrix.counts.withGeometry}**.`,
    `- Con red de navegación: **${matrix.counts.withNavigation}**.`,
    `- Con escenas generadas: **${matrix.counts.withScenes}**.`,
    `- Jugables: **${matrix.counts.playable}**.`,
    `- Verificados: **${matrix.counts.verified}**.`,
    '',
    '| Estado | Municipios |',
    '|---|---:|',
    ...COVERAGE_STATES.map((state) => `| \`${state}\` | ${matrix.summary[state]} |`),
    '',
    '## Provincias y municipio especial',
    '',
    '| Territorio | Código | Municipios | Con geometría | Con escenas | Estado |',
    '|---|---:|---:|---:|---:|---|',
    ...matrix.provinces.map(
      (province) =>
        `| ${province.name} | ${province.administrativeCode ?? '—'} | ${province.municipalityCount} | ` +
        `${province.municipalitiesWithGeometry} | ${province.municipalitiesWithScenes} | \`${province.achieved}\` |`,
    ),
    '',
    '## Matriz municipal',
    '',
    '| Municipio | Provincia | Código | Estado | Límite | Asent. | Barrios | Consejos | Calles | Carret. | Caminos | Edificios | POI | Hidro | Relieve | Transporte | Escenas |',
    '|---|---|---:|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...matrix.municipalities.map((row) => {
      const a = row.availability;
      const cells = [
        a.administrativeBoundary,
        a.mainSettlement,
        a.neighborhoods,
        a.popularCouncils,
        a.streets,
        a.roads,
        a.paths,
        a.buildings,
        a.pointsOfInterest,
        a.hydrography,
        a.relief,
        a.transport,
        a.scenesPrepared,
      ].map(yes);
      return (
        `| ${row.name} | ${row.provinceName ?? '—'} | ${row.administrativeCode ?? '—'} | ` +
        `\`${row.achieved}\` | ${cells.join(' | ')} |`
      );
    }),
    '',
    '## Cómo leer esta matriz',
    '',
    '- `reference-only`: solo nombre, código y jerarquía administrativa.',
    '- `source-discovered`: se localizó una fuente con cobertura, pero no se importó.',
    '- `geometry-imported`: existe un paquete con geometría de fuente y normalizada.',
    '- `geometry-validated`: el paquete pasó las validaciones topológicas y de procedencia.',
    '- `navigation-ready`: el grafo peatonal derivado tiene aristas y conectividad verificada.',
    '- `scene-generated`: se generaron teselas con LOD y portales.',
    '- `playable`: el servidor y el cliente cargan la escena en el juego.',
    '- `verified`: existe una prueba reproducible de recorrido completo en producción.',
    '',
    '`not-investigated` significa que no se ha buscado fuente para ese municipio.',
    'No significa que no exista.',
    '',
  ];
  return lines.join('\n');
}

export async function loadCoverageInputs({
  territoryPath = DEFAULT_TERRITORY_PATH,
  registryPath = DEFAULT_REGISTRY_PATH,
  registry: providedRegistry,
} = {}) {
  const [catalog, registry] = await Promise.all([
    readFile(territoryPath, 'utf8').then((text) => JSON.parse(text)),
    providedRegistry ?? readFile(registryPath, 'utf8').then((text) => JSON.parse(text)),
  ]);
  return { catalog, registry };
}

/** Estados de un paquete a partir de sus artefactos reales. */
export function derivePackageStates({ validation, graph, sceneSet }) {
  const states = ['reference-only', 'source-discovered', 'geometry-imported'];
  const errors = (validation ?? []).filter((entry) => entry.severity === 'error');
  if (validation && errors.length === 0) states.push('geometry-validated');
  const stats = graph?.stats?.();
  if (stats && stats.pedestrianEdges > 0 && stats.components >= 1) states.push('navigation-ready');
  if (sceneSet && sceneSet.scenes?.length > 0) states.push('scene-generated');
  return states;
}
