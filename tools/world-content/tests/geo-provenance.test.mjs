import assert from 'node:assert/strict';
import test from 'node:test';

import { readFile } from 'node:fs/promises';
import {
  SOURCE_VALIDATION_STATES,
  attributionText,
  summarizeLicenses,
  validateFeatureProvenance,
  validateSources,
} from '../src/geo/index.mjs';
import { source } from './geo-helpers.mjs';

test('una fuente comunitaria completa es aceptable en revisión', () => {
  const findings = validateSources([source()]);
  assert.deepEqual(findings, []);
});

test('una fuente sin procedencia no pasa', () => {
  const findings = validateSources([{ id: 'x' }]);
  const missing = findings.filter((entry) => entry.code === 'SOURCE_FIELD_MISSING');
  assert.ok(missing.length >= 5);
  assert.ok(missing.every((entry) => entry.severity === 'error'));
});

test('una licencia desconocida bloquea el paquete', () => {
  const findings = validateSources([source({ license: 'NO-SE-SABE' })]);
  assert.ok(
    findings.some((entry) => entry.code === 'SOURCE_LICENSE_UNKNOWN' && entry.severity === 'error'),
  );
});

test('ODbL exige atribución y share-alike', () => {
  const findings = validateSources([
    source({ license: 'ODbL-1.0', attribution: '', redistribution: 'share-alike' }),
  ]);
  assert.ok(findings.some((entry) => entry.code === 'SOURCE_ATTRIBUTION_MISSING'));
  assert.ok(findings.some((entry) => entry.code === 'SOURCE_SHARE_ALIKE'));
});

test('el modo producción exige revisión humana de la fuente', () => {
  const findings = validateSources(
    [source({ kind: 'community', checkedAgainstOfficialSource: false })],
    {
      productionMode: true,
    },
  );
  assert.ok(findings.some((entry) => entry.code === 'SOURCE_NOT_CHECKED'));
});

test('la procedencia de cada elemento apunta a una fuente declarada', () => {
  const sources = [source()];
  const ok = validateFeatureProvenance(
    [{ id: 'a', sourceId: 'src-test-synthetic', dataProvenance: 'synthetic' }],
    sources,
  );
  assert.deepEqual(ok, []);
  const bad = validateFeatureProvenance(
    [{ id: 'a', sourceId: 'src-inexistente', dataProvenance: 'synthetic' }],
    sources,
  );
  assert.ok(bad.some((entry) => entry.code === 'FEATURE_SOURCE_UNKNOWN'));
});

test('la atribución se compone sin duplicados', () => {
  const text = attributionText([
    source({ id: 'a', license: 'ODbL-1.0', attribution: '© OpenStreetMap contributors' }),
    source({ id: 'b', license: 'ODbL-1.0', attribution: '© OpenStreetMap contributors' }),
  ]);
  assert.equal(text, '© OpenStreetMap contributors');
});

test('los datos sintéticos son TEST_ONLY y se rechazan en producción', () => {
  assert.equal(SOURCE_VALIDATION_STATES.TEST_ONLY, 'TEST_ONLY');
  assert.equal(SOURCE_VALIDATION_STATES.PENDING_SOURCE_VALIDATION, 'PENDING_SOURCE_VALIDATION');
  const review = validateSources([source()]);
  assert.deepEqual(review, []);
  const production = validateSources([source()], { productionMode: true });
  assert.ok(
    production.some(
      (entry) => entry.code === 'SOURCE_SYNTHETIC_IN_PRODUCTION' && entry.severity === 'error',
    ),
  );
});

test('una fuente comunitaria sin contraste queda PENDING_SOURCE_VALIDATION', () => {
  const findings = validateSources([
    source({ kind: 'community', checkedAgainstOfficialSource: false }),
  ]);
  const notChecked = findings.find((entry) => entry.code === 'SOURCE_NOT_CHECKED');
  assert.ok(notChecked);
  assert.match(notChecked.message, /PENDING_SOURCE_VALIDATION/);
});

test('el registro geográfico se entrega vacío y sin geometrías reales', async () => {
  const registry = JSON.parse(
    await readFile(new URL('../data/geo-registry.json', import.meta.url), 'utf8'),
  );
  assert.equal(registry.format, 'nemesis.geo-registry/1');
  assert.deepEqual(registry.packages, []);
});

test('el resumen de licencias cuenta por licencia', () => {
  const summary = summarizeLicenses([
    source({ id: 'a', license: 'ODbL-1.0', kind: 'community' }),
    source({ id: 'b', license: 'CC0-1.0', kind: 'synthetic' }),
  ]);
  assert.deepEqual(summary, [
    { license: 'CC0-1.0', count: 1 },
    { license: 'ODbL-1.0', count: 1 },
  ]);
});
