#!/usr/bin/env node
// Generates the fixture bundles in this directory.
//
// Run from tools/world-content:
//   node fixtures/generate-fixtures.mjs
//
// Every fixture is a single-file bundle with one deliberate defect, used to prove
// that the validator catches it. `valid-minimal.json` is the healthy baseline.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function baseBundle() {
  return {
    bundleFormat: 'nemesis.world-bundle/1',
    schemaVersion: 1,
    id: 'fixture-valid',
    name: 'Fixture mínimo válido',
    description: 'Catálogo mínimo sintético usado como línea base de las pruebas.',
    contentVersion: '1.0.0',
    status: 'draft',
    dataProvenance: 'synthetic',
    provenanceNotes: 'Contenido de prueba, sin relación con lugares reales.',
    worlds: [
      {
        id: 'fx-world',
        name: 'Mundo de prueba',
        contentVersion: '1.0.0',
        status: 'draft',
        dataProvenance: 'synthetic',
        coordinateSystem: {
          units: 'world-unit',
          pixelsPerUnit: 8,
          origin: 'top-left',
          bounds: { width: 400, height: 300 },
        },
      },
    ],
    locations: [
      {
        id: 'fx-country',
        type: 'country',
        worldId: 'fx-world',
        parentId: null,
        sceneId: null,
        name: 'País de prueba',
        description: 'Raíz de la jerarquía de prueba.',
        position: null,
        bounds: null,
        tags: ['fixture'],
        status: 'draft',
        contentVersion: '1.0.0',
        dataProvenance: 'synthetic',
        localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
        assets: [],
        metadata: {},
      },
      {
        id: 'fx-province',
        type: 'province',
        worldId: 'fx-world',
        parentId: 'fx-country',
        relationToParent: 'contains',
        sceneId: null,
        name: 'Provincia de prueba',
        description: 'Nivel provincial de la jerarquía de prueba.',
        position: null,
        bounds: null,
        tags: ['fixture'],
        status: 'draft',
        contentVersion: '1.0.0',
        dataProvenance: 'synthetic',
        localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
        assets: [],
        metadata: {},
      },
      {
        id: 'fx-municipio',
        type: 'municipality',
        worldId: 'fx-world',
        parentId: 'fx-province',
        relationToParent: 'contains',
        sceneId: null,
        name: 'Municipio de prueba',
        description: 'Nivel municipal de la jerarquía de prueba.',
        position: null,
        bounds: null,
        tags: ['fixture'],
        status: 'draft',
        contentVersion: '1.0.0',
        dataProvenance: 'synthetic',
        localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
        assets: [],
        metadata: {},
      },
      {
        id: 'fx-barrio',
        type: 'neighborhood',
        worldId: 'fx-world',
        parentId: 'fx-municipio',
        relationToParent: 'contains',
        sceneId: 'fx-scene',
        name: 'Barrio de prueba',
        description: 'Barrio sintético que ocupa la escena de prueba.',
        position: null,
        bounds: { x: 0, y: 0, width: 200, height: 200 },
        tags: ['fixture'],
        status: 'draft',
        contentVersion: '1.0.0',
        dataProvenance: 'synthetic',
        localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
        assets: [],
        metadata: {},
      },
      {
        id: 'fx-casa',
        type: 'building',
        worldId: 'fx-world',
        parentId: 'fx-barrio',
        relationToParent: 'contains',
        sceneId: 'fx-scene',
        name: 'Casa de prueba',
        description: 'Edificio sintético dentro del barrio.',
        position: null,
        bounds: { x: 20, y: 20, width: 40, height: 40 },
        tags: ['fixture'],
        status: 'draft',
        contentVersion: '1.0.0',
        dataProvenance: 'synthetic',
        localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
        assets: [],
        metadata: { floors: 1 },
      },
      {
        id: 'fx-puerta',
        type: 'interaction-point',
        worldId: 'fx-world',
        parentId: 'fx-casa',
        relationToParent: 'entrance-of',
        sceneId: 'fx-scene',
        name: 'Puerta de prueba',
        description: 'Punto de interacción en la puerta de la casa.',
        position: { x: 30, y: 60 },
        bounds: null,
        tags: ['fixture'],
        status: 'draft',
        contentVersion: '1.0.0',
        dataProvenance: 'synthetic',
        localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
        assets: [],
        metadata: {},
      },
    ],
    scenes: [
      {
        id: 'fx-scene',
        worldId: 'fx-world',
        name: 'Escena de prueba',
        description: 'Escena mínima con suelo transitable, un portal y un punto de interacción.',
        bounds: { x: 0, y: 0, width: 200, height: 200 },
        background: 'flat',
        cells: { origin: { x: 0, y: 0 }, size: { width: 10, height: 10 } },
        tags: ['fixture'],
        contentVersion: '1.0.0',
        status: 'draft',
        dataProvenance: 'synthetic',
        localization: { contentLang: 'es-CU', displayLang: 'es-CU' },
        assets: [],
        layers: [
          {
            id: 'fx-suelo',
            kind: 'walkable',
            z: 0,
            features: [
              { id: 'fx-calle', kind: 'area', shape: { x: 0, y: 60, width: 200, height: 40 }, linkedLocationId: null },
            ],
          },
          {
            id: 'fx-edificios',
            kind: 'building',
            z: 1,
            features: [
              { id: 'fx-edif-casa', kind: 'rect', shape: { x: 20, y: 20, width: 40, height: 40 }, linkedLocationId: 'fx-casa' },
            ],
          },
          {
            id: 'fx-puertas',
            kind: 'gateway',
            z: 2,
            features: [
              { id: 'fx-gw-salida', kind: 'gateway', shape: { x: 180, y: 60, width: 10, height: 40 }, gatewayRole: 'both', direction: 'east', linkedLocationId: null },
            ],
          },
          {
            id: 'fx-interaccion',
            kind: 'interaction-point',
            z: 3,
            features: [
              { id: 'fx-ip-puerta', kind: 'interaction-point', shape: { x: 25, y: 65, width: 10, height: 10 }, linkedLocationId: 'fx-puerta' },
            ],
          },
        ],
      },
    ],
    assets: [],
    connections: [
      {
        id: 'fx-ruta-barrio-casa',
        type: 'pedestrian',
        from: { nodeType: 'location', id: 'fx-barrio' },
        to: { nodeType: 'location', id: 'fx-casa' },
        bidirectional: true,
        distance: 10,
        status: 'open',
      },
      {
        id: 'fx-ruta-casa-puerta',
        type: 'pedestrian',
        from: { nodeType: 'location', id: 'fx-casa' },
        to: { nodeType: 'location', id: 'fx-puerta' },
        bidirectional: true,
        distance: 2,
        status: 'open',
      },
    ],
  };
}

const clone = (value) => structuredClone(value);
const loc = (bundle, id) => bundle.locations.find((l) => l.id === id);
const scene = (bundle, id) => bundle.scenes.find((s) => s.id === id);

const cases = {
  'valid-minimal': {
    expect: [],
    build: (b) => b,
  },
  'duplicate-location-id': {
    expect: ['DUPLICATE_LOCATION_ID'],
    build: (b) => {
      b.locations.push({ ...clone(loc(b, 'fx-casa')), name: 'Casa duplicada' });
      return b;
    },
  },
  'missing-parent': {
    expect: ['MISSING_PARENT'],
    build: (b) => {
      loc(b, 'fx-casa').parentId = 'fx-no-existe';
      return b;
    },
  },
  'circular-hierarchy': {
    expect: ['HIERARCHY_CYCLE'],
    build: (b) => {
      loc(b, 'fx-municipio').parentId = 'fx-barrio';
      return b;
    },
  },
  'invalid-parent-type': {
    expect: ['INVALID_PARENT_TYPE'],
    build: (b) => {
      loc(b, 'fx-province').parentId = 'fx-casa';
      return b;
    },
  },
  'out-of-bounds-coordinates': {
    expect: ['COORDINATES_OUTSIDE_SCENE'],
    build: (b) => {
      loc(b, 'fx-puerta').position = { x: 900, y: 60 };
      return b;
    },
  },
  'bounds-outside-scene': {
    expect: ['BOUNDS_OUTSIDE_SCENE'],
    build: (b) => {
      loc(b, 'fx-casa').bounds = { x: 150, y: 20, width: 90, height: 40 };
      return b;
    },
  },
  'negative-dimensions': {
    expect: ['NON_POSITIVE_DIMENSION'],
    build: (b) => {
      loc(b, 'fx-casa').bounds = { x: 20, y: 20, width: -10, height: 40 };
      return b;
    },
  },
  'route-missing-target': {
    expect: ['ROUTE_MISSING_ENDPOINT'],
    build: (b) => {
      b.connections.push({
        id: 'fx-ruta-fantasma',
        type: 'pedestrian',
        from: { nodeType: 'location', id: 'fx-casa' },
        to: { nodeType: 'location', id: 'fx-fantasma' },
        bidirectional: true,
        distance: 5,
        status: 'open',
      });
      return b;
    },
  },
  'disconnected-graph': {
    expect: ['ISOLATED_LOCATION', 'DISCONNECTED_GRAPH'],
    build: (b) => {
      b.locations.push({
        ...clone(loc(b, 'fx-casa')),
        id: 'fx-casa-lejana',
        name: 'Casa aislada',
        bounds: { x: 100, y: 100, width: 20, height: 20 },
      });
      return b;
    },
  },
  'unpaired-portal': {
    expect: ['UNPAIRED_PORTAL'],
    build: (b) => {
      const gateway = scene(b, 'fx-scene').layers.find((l) => l.kind === 'gateway').features[0];
      gateway.metadata = { portalId: 'fx-portal-huerfano' };
      return b;
    },
  },
  'portal-missing-pair': {
    expect: ['PORTAL_MISSING_PAIR'],
    build: (b) => {
      b.scenes.push({
        ...clone(scene(b, 'fx-scene')),
        id: 'fx-scene-b',
        name: 'Escena B',
        bounds: { x: 0, y: 0, width: 200, height: 200 },
        cells: { origin: { x: 0, y: 0 }, size: { width: 10, height: 10 } },
        layers: scene(b, 'fx-scene').layers.map((layer, index) => ({
          ...clone(layer),
          id: `${layer.id}-b`,
          features: layer.features.map((feature) => ({
            ...clone(feature),
            id: `${feature.id}-b`,
            linkedLocationId: null,
          })),
        })),
      });
      b.connections.push({
        id: 'fx-portal-sin-id',
        type: 'portal',
        from: { nodeType: 'scene', id: 'fx-scene' },
        to: { nodeType: 'scene', id: 'fx-scene-b' },
        bidirectional: true,
        distance: 1,
        status: 'open',
      });
      return b;
    },
  },
  'cycle-not-allowed': {
    expect: ['CYCLE_NOT_ALLOWED'],
    build: (b) => {
      b.connections.push({
        id: 'fx-ruta-puerta-barrio',
        type: 'pedestrian',
        from: { nodeType: 'location', id: 'fx-puerta' },
        to: { nodeType: 'location', id: 'fx-barrio' },
        bidirectional: true,
        distance: 12,
        status: 'open',
      });
      return b;
    },
  },
  'missing-asset': {
    expect: ['MISSING_ASSET'],
    build: (b) => {
      loc(b, 'fx-casa').assets = [{ assetId: 'asset-no-registrado', role: 'icon' }];
      return b;
    },
  },
  'rejected-asset': {
    expect: ['ASSET_REJECTED'],
    build: (b) => {
      b.assets = [
        { id: 'asset-rechazado', kind: 'icon', status: 'rejected', contentVersion: '0.1.0', dataProvenance: 'synthetic' },
      ];
      loc(b, 'fx-casa').assets = [{ assetId: 'asset-rechazado', role: 'icon' }];
      return b;
    },
  },
  'malformed-content': {
    expect: ['SCHEMA'],
    build: (b) => {
      delete loc(b, 'fx-casa').name;
      return b;
    },
  },
  'duplicate-connection-id': {
    expect: ['DUPLICATE_CONNECTION_ID'],
    build: (b) => {
      b.connections.push({ ...clone(b.connections[0]), id: 'fx-ruta-barrio-casa' });
      return b;
    },
  },
  'route-to-retired': {
    expect: ['ROUTE_TO_RETIRED'],
    build: (b) => {
      loc(b, 'fx-puerta').status = 'retired';
      return b;
    },
  },
  'official-reference-in-playable-catalog': {
    expect: ['OFFICIAL_CLAIM_IN_PLAYABLE_CATALOG'],
    severity: 'warning',
    build: (b) => {
      loc(b, 'fx-barrio').dataProvenance = 'official-reference';
      return b;
    },
  },
};

const written = [];
for (const [name, spec] of Object.entries(cases)) {
  const bundle = spec.build(clone(baseBundle()));
  bundle.id = `fixture-${name}`;
  bundle.name = `Fixture: ${name}`;
  const file = path.join(HERE, `${name}.json`);
  await writeFile(file, `${JSON.stringify(bundle, null, 2)}\n`, 'utf8');
  written.push({ name, expect: spec.expect, severity: spec.severity ?? 'error', file: path.relative(process.cwd(), file) });
}

const index = {
  generatedBy: 'fixtures/generate-fixtures.mjs',
  note: 'Cada fixture contiene un defecto deliberado. Los códigos esperados los comprueba tests/fixtures.test.mjs.',
  fixtures: written,
};
await mkdir(HERE, { recursive: true });
await writeFile(path.join(HERE, 'index.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8');
process.stdout.write(`Wrote ${written.length} fixtures to ${path.relative(process.cwd(), HERE)}\n`);
for (const entry of written) process.stdout.write(`  ${entry.name}: ${entry.expect.join(', ') || '(valid)'}\n`);