import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkFile, checkTree, relativeTargets } from './check-docs-links.mjs';

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), 'docs-links-'));
  for (const [path, content] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

test('acepta enlaces relativos existentes y directorios', () => {
  const root = fixture({
    'docs/a.md': '[b](b.md) [dir](sub/) ![img](img.png)',
    'docs/b.md': '# b',
    'docs/img.png': 'png',
    'docs/sub/c.md': '# c',
  });
  assert.deepEqual(checkFile(join(root, 'docs/a.md')), []);
});

test('ignora URLs externas, anclas y rutas de aplicación', () => {
  const source = join(tmpdir(), 'x.md');
  const targets = relativeTargets(
    source,
    '[web](https://example.com) [mail](mailto:a@b.c) [anchor](#x) [app](/juego)',
  );
  assert.deepEqual(targets, []);
});

test('detecta un enlace roto', () => {
  const root = fixture({ 'docs/a.md': '[missing](missing.md)' });
  const failures = checkFile(join(root, 'docs/a.md'));
  assert.equal(failures.length, 1);
  assert.equal(failures[0].raw, 'missing.md');
});

test('recorre el árbol sin entrar en docs/archive', () => {
  const root = fixture({
    'docs/a.md': '[b](b.md)',
    'docs/b.md': '# b',
    'docs/archive/old.md': '[roto](no-existe.md)',
  });
  const result = checkTree(root);
  assert.equal(result.failures.length, 0);
  assert.equal(result.files, 2);
});
