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

    entries.push({
      line: index + 1,
      name: trimmed.slice(0, separator).trim(),
      value: trimmed.slice(separator + 1).trim(),
    });
  });

  return entries;
}

// Misma semántica que un archivo .env: la última asignación de una clave gana.
function effectiveValues(entries) {
  const values = new Map();
  for (const entry of entries) values.set(entry.name, entry.value);
  return values;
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

test('el parser ignora comentarios y líneas vacías, conserva valores vacíos y la última asignación', () => {
  const source = [
    '# comentario completo',
    '',
    '   # comentario con sangría',
    'PRIMERA=1',
    'VACIA=',
    'PRIMERA=2',
    'CON_ESPACIOS= valor ',
  ].join('\n');

  const entries = parseExample(source);
  assert.deepEqual(
    entries.map(({ line, name, value }) => ({ line, name, value })),
    [
      { line: 4, name: 'PRIMERA', value: '1' },
      { line: 5, name: 'VACIA', value: '' },
      { line: 6, name: 'PRIMERA', value: '2' },
      { line: 7, name: 'CON_ESPACIOS', value: 'valor' },
    ],
  );

  assert.deepEqual(
    [...effectiveValues(entries)],
    [
      ['PRIMERA', '2'],
      ['VACIA', ''],
      ['CON_ESPACIOS', 'valor'],
    ],
  );
});
