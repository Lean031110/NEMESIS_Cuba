import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compileSchema } from '../../world-content/src/json-schema.mjs';
import { buildCityPlanFixture, deliveryFixture, animationFixture } from './fixtures.mjs';

const rootDir = new URL('../../..', import.meta.url).pathname;

function schema(name) {
  return JSON.parse(readFileSync(`${rootDir}tools/assets/schemas/${name}.schema.json`, 'utf8'));
}

function validate(name, value) {
  const result = compileSchema(schema(name))(value);
  return { ok: result.valid, errors: result.errors };
}

test('las entregas válidas pasan el esquema y las incompletas no', () => {
  const valid = validate('krea-delivery', deliveryFixture());
  assert.equal(valid.ok, true, JSON.stringify(valid.errors));
  const withoutProvenance = deliveryFixture();
  delete withoutProvenance.provenance;
  assert.equal(validate('krea-delivery', withoutProvenance).ok, false);
  const futureStatus = deliveryFixture({ status: 'aprobado' });
  assert.equal(validate('krea-delivery', futureStatus).ok, false);
});

test('la biblioteca de arte real cumple su esquema', () => {
  const library = JSON.parse(readFileSync(`${rootDir}assets/catalog/art-library.json`, 'utf8'));
  const result = validate('art-library', library);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
});

test('el esquema rechaza campos fuera del contrato', () => {
  const library = JSON.parse(readFileSync(`${rootDir}assets/catalog/art-library.json`, 'utf8'));
  const broken = structuredClone(library);
  broken.entries[0].render.pivot = [8, 16];
  assert.equal(validate('art-library', broken).ok, false);
});

test('los conjuntos de animación cumplen el esquema', () => {
  const valid = validate('animation-set', animationFixture());
  assert.equal(valid.ok, true, JSON.stringify(valid.errors));
  const broken = animationFixture();
  broken.animations[0].fps = 400;
  assert.equal(validate('animation-set', broken).ok, false);
  const noSource = animationFixture();
  noSource.animations[0].frames = [{}];
  assert.equal(validate('animation-set', noSource).ok, false);
});

test('los planes de ciudad cumplen el esquema', () => {
  const plan = buildCityPlanFixture();
  const result = validate('city-plan', plan);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  const broken = structuredClone(plan);
  broken.nodes[0].mask = 22;
  assert.equal(validate('city-plan', broken).ok, false);
});
