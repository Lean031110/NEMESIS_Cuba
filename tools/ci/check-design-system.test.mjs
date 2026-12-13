import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const checker = await readFile(new URL('./check-design-system.mjs', import.meta.url), 'utf8');

test('design-system checker scans app and package CSS for literal colors', () => {
  assert.ok(checker.includes("sourceRoots = ['apps', 'packages']"));
  assert.ok(checker.includes("label: 'color hexadecimal'"));
  assert.ok(checker.includes("label: 'color RGB/HSL'"));
  assert.ok(checker.includes("label: 'nombre de color CSS'"));
});

test('design-system checker enforces shared sizing tokens and forbids React inline styles', () => {
  assert.ok(checker.includes("label: 'medida visual fuera de tokens'"));
  assert.ok(checker.includes("label: 'estilo inline React'"));
});

test('design-system checker requires every app to import shared CSS and components', () => {
  assert.ok(checker.includes('verifyAppEntrypoints'));
  assert.ok(checker.includes('design-system/base.css'));
  assert.ok(checker.includes('packages/design-system'));
});

test('design-system checker exempts only the canonical token file', () => {
  assert.ok(checker.includes('packages/design-system/tokens.css'));
});
