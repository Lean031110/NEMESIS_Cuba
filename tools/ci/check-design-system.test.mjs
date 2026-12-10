import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const checker = await readFile(new URL('./check-design-system.mjs', import.meta.url), 'utf8');

test('design-system checker scans application CSS and React inline styles', () => {
  assert.match(checker, /sourceRoots = \['apps'\]/);
  assert.match(checker, /\#\\\[\\da-fA-F\]\{3,8\}/);
  assert.match(checker, /rgba\?/);
  assert.match(checker, /style inline/);
});

test('design-system checker allows only the canonical token file', () => {
  assert.match(checker, /packages\/design-system\/tokens\.css/);
});
