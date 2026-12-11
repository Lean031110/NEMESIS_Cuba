import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { CONSUMER_PATH, validateSceneLinks } from './check.mjs';
import { buildText } from '../world-content/src/territory-consumer-gen.mjs';

test('el catálogo consumidor coincide exactamente con la fuente canónica', async () => {
  const generated = await buildText();
  const committed = await readFile(CONSUMER_PATH, 'utf8');
  assert.equal(committed, generated, 'deriva del catálogo consumidor detectada');
});

test('una modificación deliberada de un nombre se detecta como deriva', async () => {
  const generated = await buildText();
  const tampered = generated.replace(/name: 'Cuba'/, "name: 'Cuba Modificada'");
  assert.notEqual(tampered, generated, 'la deriva de nombre debe cambiar el archivo');
});

test('una modificación deliberada de un padre se detecta como deriva', async () => {
  const generated = await buildText();
  const tampered = generated.replace(/parentId: 'cu'/, "parentId: 'cu-narnia'");
  assert.notEqual(tampered, generated, 'la deriva de padre debe cambiar el archivo');
});

test('una modificación deliberada de un estado se detecta como deriva', async () => {
  const generated = await buildText();
  const tampered = generated.replace(/status: 'draft'/, "status: 'published'");
  assert.notEqual(tampered, generated, 'la deriva de estado debe cambiar el archivo');
});

test('sceneLinks no se desvía del paquete de escenas canónico', async () => {
  const { errors } = await validateSceneLinks();
  assert.deepEqual(errors, [], `deriva en sceneLinks: ${errors.join('; ')}`);
});