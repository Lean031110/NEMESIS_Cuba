import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  APPROVED_PROJECTION,
  DELIVERY_FORMAT,
  compareDeclaredToActual,
  parseDelivery,
  suggestAnchor,
  suggestFootprint,
} from '../src/contract.mjs';

function validDelivery(overrides = {}) {
  return {
    format: DELIVERY_FORMAT,
    id: 'nem.building.residential.medium.house_001',
    name: 'Casa cubana de clase media',
    category: 'building',
    source: 'krea',
    status: 'pending_review',
    image: 'house_001.png',
    license: 'pending_verification',
    provenance: {
      author: 'Krea Agent',
      originUrl: 'https://example.invalid/krea/house_001',
      licenseId: 'LicenseRef-Pending',
      licenseFile: 'LICENSE.txt',
    },
    styleReference: 'docs/art/ART_DIRECTION_BIBLE.md#arquitectura-colonial',
    dimensions: [128, 96],
    render: {
      projection: APPROVED_PROJECTION,
      anchor: [64, 92],
      footprint: [2, 2],
    },
    variants: [],
    animations: [],
    ...overrides,
  };
}

function codes(result) {
  return result.findings.map((entry) => entry.code);
}

test('acepta una entrega completa y la normaliza', () => {
  const result = parseDelivery(validDelivery());
  assert.equal(result.ok, true);
  assert.deepEqual(result.findings, []);
  assert.equal(result.delivery.id, 'nem.building.residential.medium.house_001');
  assert.deepEqual(result.delivery.render.anchor, [64, 92]);
  assert.deepEqual(result.pendingFields, []);
});

test('registra como pendientes los datos técnicos ausentes sin inventarlos', () => {
  const result = parseDelivery(
    validDelivery({
      dimensions: null,
      render: { projection: APPROVED_PROJECTION, anchor: null, footprint: null },
    }),
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.pendingFields.sort(), [
    'dimensions',
    'render.anchor',
    'render.footprint',
  ]);
  assert.equal(result.delivery.render.anchor, null);
  assert.equal(result.delivery.render.footprint, null);
});

test('rechaza isométrico y otras proyecciones', () => {
  const result = parseDelivery(
    validDelivery({ render: { projection: 'isometric_diamond', anchor: null, footprint: null } }),
  );
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('UNAPPROVED_PROJECTION'));
});

test('rechaza rutas que escapan de la carpeta de entrega', () => {
  for (const image of ['../secret.png', '/etc/passwd', 'C:\\windows\\a.png', '']) {
    const result = parseDelivery(validDelivery({ image }));
    assert.equal(result.ok, false, `debería rechazar ${image}`);
    assert.ok(codes(result).includes('INVALID_IMAGE_PATH'));
  }
});

test('rechaza campos desconocidos y estados inválidos', () => {
  const result = parseDelivery(
    validDelivery({ extra: true, status: 'aprobado', license: 'libre', category: 'edificio' }),
  );
  assert.equal(result.ok, false);
  for (const code of [
    'UNKNOWN_DELIVERY_FIELD',
    'INVALID_REVIEW_STATUS',
    'INVALID_LICENSE_STATUS',
    'INVALID_DELIVERY_CATEGORY',
  ]) {
    assert.ok(codes(result).includes(code), `falta ${code}`);
  }
});

test('el ancla declarada debe caer dentro de la imagen', () => {
  const result = parseDelivery(
    validDelivery({
      render: { projection: APPROVED_PROJECTION, anchor: [999, 3], footprint: null },
    }),
  );
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('ANCHOR_OUT_OF_BOUNDS'));
});

test('la huella debe ser positiva y entera', () => {
  const result = parseDelivery(
    validDelivery({
      render: { projection: APPROVED_PROJECTION, anchor: [64, 92], footprint: [0, 2] },
    }),
  );
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('INVALID_FOOTPRINT'));
});

test('variantes duplicadas y animaciones mal tipadas se rechazan', () => {
  const result = parseDelivery(
    validDelivery({
      variants: [
        { id: 'warm', image: 'house_001_warm.png' },
        { id: 'warm', image: 'house_001_warm2.png' },
      ],
      animations: 'idle',
    }),
  );
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('DUPLICATE_VARIANT_ID'));
  assert.ok(codes(result).includes('INVALID_ANIMATION_REF'));
});

test('compara dimensiones declaradas con la imagen real', () => {
  const delivery = parseDelivery(validDelivery()).delivery;
  const findings = compareDeclaredToActual(delivery, {
    width: 64,
    height: 64,
    alphaBounds: { x: 4, y: 4, width: 56, height: 56 },
  });
  assert.equal(findings[0].code, 'DECLARED_DIMENSIONS_MISMATCH');
  assert.equal(findings[0].severity, 'error');
});

test('un ancla lejos del contenido se avisa como sospechosa', () => {
  const delivery = parseDelivery(validDelivery()).delivery;
  const findings = compareDeclaredToActual(delivery, {
    width: 128,
    height: 96,
    alphaBounds: { x: 100, y: 80, width: 20, height: 10 },
  });
  assert.ok(findings.some((entry) => entry.code === 'ANCHOR_SUSPICIOUS'));
});

test('las sugerencias se marcan como sugerencias, no como datos aprobados', () => {
  const anchor = suggestAnchor({ x: 4, y: 4, width: 8, height: 16 });
  assert.deepEqual(anchor, {
    anchor: [8, 20],
    suggested: true,
    basis: 'centro inferior de la caja de contenido visible',
  });
  const footprint = suggestFootprint({ x: 0, y: 0, width: 20, height: 36 }, 'prop', 16);
  assert.deepEqual(footprint.footprint, [2, 3]);
  assert.equal(footprint.suggested, true);
  assert.equal(suggestFootprint({ x: 0, y: 0, width: 20, height: 36 }, 'building', 16), null);
});
