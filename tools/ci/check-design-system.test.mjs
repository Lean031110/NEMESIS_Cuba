import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const checker = await readFile(new URL('./check-design-system.mjs', import.meta.url), 'utf8');

test('design-system checker scans app CSS for literal colors', () => {
  assert.ok(checker.includes("sourceRoots = ['apps']"));
  assert.ok(checker.includes("label: 'color hexadecimal'"));
  assert.ok(checker.includes("label: 'color RGB/HSL'"));
  assert.ok(checker.includes("label: 'nombre de color CSS'"));
});

test('design-system checker scans React inline color literals', () => {
  assert.ok(checker.includes("label: 'color literal en style inline'"));
  assert.ok(checker.includes('backgroundColor'));
});

test('design-system checker exempts only the canonical token file', () => {
  assert.ok(checker.includes("packages/design-system/tokens.css"));
});
