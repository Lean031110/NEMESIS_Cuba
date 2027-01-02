import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const EXAMPLE_PATH = fileURLToPath(new URL('../../.env.example', import.meta.url));

function parseExample(source) {
  const entries = [];
  const lines = source.split('\n');

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) return;

    const separator = trimmed.indexOf('=');
    assert.notEqual(separator, -1, `línea ${index + 1} de .env.example sin '=': ${trimmed}`);

    entries.push({ line: index + 1, name: trimmed.slice(0, separator).trim() });
  });

  return entries;
}

test('.env.example no repite ninguna clave', () => {
  const entries = parseExample(readFileSync(EXAMPLE_PATH, 'utf8'));
  const occurrences = new Map();

  for (const entry of entries) {
    const previous = occurrences.get(entry.name) ?? [];
    occurrences.set(entry.name, [...previous, entry.line]);
  }

  const duplicated = [...occurrences]
    .filter(([, lines]) => lines.length > 1)
    .map(([name, lines]) => `${name} (líneas ${lines.join(', ')})`);

  assert.deepEqual(duplicated, [], 'claves duplicadas en .env.example');
});

test('.env.example usa nombres de variable en mayúsculas con guion bajo', () => {
  for (const entry of parseExample(readFileSync(EXAMPLE_PATH, 'utf8'))) {
    assert.match(
      entry.name,
      /^[A-Z][A-Z0-9_]*$/,
      `nombre inválido en la línea ${entry.line}: ${entry.name}`,
    );
  }
});
