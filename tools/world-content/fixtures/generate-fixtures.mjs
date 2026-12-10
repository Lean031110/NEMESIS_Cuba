#!/usr/bin/env node
// Regenerate every fixture from fixtures/cases.mjs.
//
//   node fixtures/generate-fixtures.mjs           # write fixtures/cases/*.json + index.json
//   node fixtures/generate-fixtures.mjs --check   # write nothing, fail if a file is stale
//
// The output is deterministic: same cases, same bytes, no timestamps.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CASES, buildCase } from './cases.mjs';
import { formatJson } from '../json-format.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CASES_DIR = path.join(HERE, 'cases');
const INDEX_PATH = path.join(HERE, 'index.json');

async function serialize(value) {
  return formatJson(value);
}

export function buildIndex() {
  return {
    generatedBy: 'fixtures/generate-fixtures.mjs',
    source: 'fixtures/cases.mjs',
    note: 'Cada caso parte de fixtures/cases.mjs baseCatalog() y aplica solo la mutación que provoca el defecto. No editar a mano: regenerar con node fixtures/generate-fixtures.mjs.',
    count: CASES.length,
    fixtures: CASES.map((entry) => ({
      name: entry.name,
      description: entry.description,
      expect: entry.expect.slice(),
      severity: entry.severity,
      valid: entry.severity === 'error' ? entry.expect.length === 0 : true,
      file: `fixtures/cases/${entry.name}.json`,
    })),
  };
}

export async function renderCase(name) {
  return serialize(buildCase(name));
}

async function main(argv) {
  const check = argv.includes('--check');
  const expected = new Map();
  for (const entry of CASES)
    expected.set(path.join(CASES_DIR, `${entry.name}.json`), await renderCase(entry.name));
  expected.set(INDEX_PATH, await serialize(buildIndex()));

  const stale = [];
  if (check) {
    for (const [file, content] of expected) {
      let current = null;
      try {
        current = await readFile(file, 'utf8');
      } catch {
        current = null;
      }
      if (current !== content) stale.push(path.relative(HERE, file));
    }
    if (stale.length > 0) {
      process.stderr.write(
        `stale fixtures (run node fixtures/generate-fixtures.mjs):\n${stale.map((file) => `  ${file}`).join('\n')}\n`,
      );
      return 1;
    }
    process.stdout.write(`fixtures up to date (${CASES.length} cases)\n`);
    return 0;
  }

  await mkdir(CASES_DIR, { recursive: true });
  for (const [file, content] of expected) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content, 'utf8');
  }
  process.stdout.write(`wrote ${CASES.length} fixture cases and fixtures/index.json\n`);
  return 0;
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  try {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (isDirectRun) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
