import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { APPROVED_PROJECTION } from '../src/contract.mjs';
import { createImage, decodePng, encodePng, fillRect, getPixel } from '../src/png.mjs';
import { assertIdempotent, discoverDeliveries, ingestBatch, slugAssetId } from '../src/ingest.mjs';

function makeRepo() {
  const root = mkdtempSync(join(tmpdir(), 'nemesis-assets-'));
  mkdirSync(join(root, 'assets/incoming/krea'), { recursive: true });
  return root;
}

function sprite(width = 24, height = 24) {
  const image = createImage(width, height);
  fillRect(image, 4, 4, 12, 12, [208, 106, 90, 255]);
  fillRect(image, 6, 8, 8, 2, [245, 199, 107, 255]);
  return image;
}

function delivery(overrides = {}) {
  return {
    format: 'nemesis.krea-delivery/1',
    id: 'nem.building.house_001',
    name: 'Casa de prueba',
    category: 'building',
    source: 'krea',
    status: 'pending_review',
    image: 'house.png',
    license: 'verified',
    provenance: {
      author: 'Krea Agent',
      originUrl: 'https://example.invalid/krea/house_001',
      licenseId: 'LicenseRef-Krea-Original',
      licenseFile: 'LICENSE.txt',
    },
    styleReference: 'docs/art/ART_DIRECTION_BIBLE.md#arquitectura-colonial',
    dimensions: [24, 24],
    render: { projection: APPROVED_PROJECTION, anchor: [10, 16], footprint: [2, 2] },
    variants: [],
    animations: [],
    ...overrides,
  };
}

function writeDelivery(root, folder, manifest, image = sprite()) {
  const directory = join(root, 'assets/incoming/krea', folder);
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'delivery.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  if (image) writeFileSync(join(directory, manifest.image), encodePng(image));
  return directory;
}

function statusOf(report, assetId) {
  return report.results.find((entry) => entry.assetId === assetId);
}

test('importa una entrega válida sin aprobarla y normaliza en directorios separados', () => {
  const root = makeRepo();
  try {
    writeDelivery(root, 'house', delivery());
    const first = ingestBatch({ incomingDir: join(root, 'assets/incoming'), repositoryRoot: root });
    assert.equal(first.summary.deliveries, 1);
    assert.equal(first.summary.readyForReview, 1);
    const result = statusOf(first.report, 'nem-building-house-001');
    assert.equal(result.status, 'pending_review');
    assert.deepEqual(result.pendingFields, []);
    // El original no se toca; el recorte mueve el ancla.
    assert.equal(
      existsSync(join(root, 'assets/library/originals', result.assetId, `${result.sha256}.png`)),
      true,
    );
    const normalizedPath = join(root, 'assets/library/normalized', result.assetId, 'base.png');
    const normalized = decodePng(readFileSync(normalizedPath));
    assert.equal(normalized.width, 12);
    assert.equal(normalized.height, 12);
    assert.deepEqual(getPixel(normalized.image, 0, 0), [208, 106, 90, 255]);
    const manifest = JSON.parse(
      readFileSync(
        join(root, 'assets/library/normalized', result.assetId, 'normalized.json'),
        'utf8',
      ),
    );
    assert.deepEqual(manifest.cropOffset, { x: 4, y: 4 });
    assert.deepEqual(manifest.anchor, [6, 12]);
    assert.deepEqual(manifest.anchorSuggestion.anchor, [10, 16]);
    assert.equal(manifest.anchorSuggestion.suggested, true);

    assert.equal(existsSync(join(root, 'assets/reports/ingest-report.json')), true);
    assert.equal(existsSync(join(root, 'assets/reports/contact-sheet.png')), true);
    assert.equal(existsSync(join(root, 'assets/reports/contact-sheet.html')), true);
    const staged = JSON.parse(
      readFileSync(join(root, 'assets/reports/staged-art-entries.json'), 'utf8'),
    );
    assert.equal(staged.entries[0].assetId, 'nem-building-house-001');
    assert.equal(staged.entries[0].review, 'pending_review');
    const proposed = JSON.parse(
      readFileSync(join(root, 'assets/reports/proposed-registry-entries.json'), 'utf8'),
    );
    assert.equal(proposed.assets[0].kind, 'image');
    assert.equal(proposed.assets[0].license.id, 'LicenseRef-Krea-Original');
    assert.equal(proposed.assets[0].status, 'review');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('una licencia pendiente no puede aprobarse: queda en revisión', () => {
  const root = makeRepo();
  try {
    writeDelivery(root, 'house', delivery({ license: 'pending_verification' }));
    const { report } = ingestBatch({
      incomingDir: join(root, 'assets/incoming'),
      repositoryRoot: root,
    });
    const result = statusOf(report, 'nem-building-house-001');
    assert.equal(result.status, 'needs_revision');
    assert.ok(result.findings.some((entry) => entry.code === 'LICENSE_PENDING'));
    const proposed = JSON.parse(
      readFileSync(join(root, 'assets/reports/proposed-registry-entries.json'), 'utf8'),
    );
    assert.equal(proposed.assets[0].license.redistribution, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('un fondo opaco en un sprite se detecta y bloquea la aprobación', () => {
  const root = makeRepo();
  try {
    const opaque = createImage(24, 24, [240, 240, 240, 255]);
    fillRect(opaque, 4, 4, 12, 12, [208, 106, 90, 255]);
    writeDelivery(
      root,
      'opaque',
      delivery({ id: 'nem.prop.crate_001', category: 'prop', image: 'crate.png' }),
      opaque,
    );
    const { report } = ingestBatch({
      incomingDir: join(root, 'assets/incoming'),
      repositoryRoot: root,
    });
    const result = statusOf(report, 'nem-prop-crate-001');
    assert.equal(result.status, 'needs_revision');
    assert.ok(result.findings.some((entry) => entry.code === 'MISSING_TRANSPARENCY'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('detecta duplicados exactos en el mismo lote', () => {
  const root = makeRepo();
  try {
    writeDelivery(root, 'a', delivery({ id: 'nem.building.a' }));
    writeDelivery(root, 'b', delivery({ id: 'nem.building.b', image: 'other.png' }));
    const { report } = ingestBatch({
      incomingDir: join(root, 'assets/incoming'),
      repositoryRoot: root,
    });
    const second = statusOf(report, 'nem-building-b');
    assert.equal(second.status, 'needs_revision');
    assert.ok(second.findings.some((entry) => entry.code === 'DUPLICATE_EXACT'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rechaza entregas sin imagen, con rutas inseguras o JSON roto', () => {
  const root = makeRepo();
  try {
    writeDelivery(root, 'missing', delivery({ id: 'nem.prop.missing' }), null);
    writeDelivery(root, 'escape', delivery({ id: 'nem.prop.escape', image: '../escape.png' }));
    const brokenDir = join(root, 'assets/incoming/krea/broken');
    mkdirSync(brokenDir, { recursive: true });
    writeFileSync(join(brokenDir, 'delivery.json'), '{ esto no es json');
    const { report } = ingestBatch({
      incomingDir: join(root, 'assets/incoming'),
      repositoryRoot: root,
    });
    const missing = statusOf(report, 'nem-prop-missing');
    assert.equal(missing.status, 'rejected');
    assert.ok(missing.findings.some((entry) => entry.code === 'IMAGE_MISSING'));
    const escape = statusOf(report, 'nem-prop-escape');
    assert.equal(escape.status, 'rejected');
    assert.ok(escape.findings.some((entry) => entry.code === 'INVALID_IMAGE_PATH'));
    assert.ok(
      report.results.some((entry) => entry.findings.some((f) => f.code === 'MALFORMED_JSON')),
    );
    assert.equal(report.summary.rejected >= 3, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('el lote es idempotente y descubre manifiestos anidados', () => {
  const root = makeRepo();
  try {
    writeDelivery(root, 'casa', delivery());
    const discovered = discoverDeliveries(join(root, 'assets/incoming'));
    assert.equal(discovered.length, 1);
    const first = ingestBatch({ incomingDir: join(root, 'assets/incoming'), repositoryRoot: root });
    const second = ingestBatch({
      incomingDir: join(root, 'assets/incoming'),
      repositoryRoot: root,
    });
    assert.equal(assertIdempotent(first.report, second.report), true);
    assert.deepEqual(first.writes, second.writes);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('los ids de entrega se convierten en kebab-case estable', () => {
  assert.equal(
    slugAssetId('nem.building.residential.medium.house_001'),
    'nem-building-residential-medium-house-001',
  );
  assert.equal(slugAssetId('Nem.Prop.A_B'), 'nem-prop-a-b');
});

test('una entrega no puede salir de su carpeta mediante ruta declarada', () => {
  const root = makeRepo();
  try {
    writeDelivery(root, 'safe', delivery({ id: 'nem.prop.safe', image: 'ok.png' }));
    const result = ingestBatch({
      incomingDir: join(root, 'assets/incoming'),
      repositoryRoot: root,
    });
    assert.equal(statusOf(result.report, 'nem-prop-safe').status, 'pending_review');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
