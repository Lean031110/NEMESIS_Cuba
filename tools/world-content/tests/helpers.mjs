import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadValidatedCatalog, validateBundleObject } from '../src/pipeline.mjs';
import { buildCase, CASES } from '../fixtures/cases.mjs';

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CATALOG_DIR = path.join(PACKAGE_ROOT, 'data', 'camaguey-demo');
export const REFERENCE_DIR = path.join(PACKAGE_ROOT, 'reference', 'cuba-administrative');
export const REFERENCE_CATALOG = path.join(REFERENCE_DIR, 'cuba-administrative.json');
export const FIXTURES_DIR = path.join(PACKAGE_ROOT, 'fixtures');
export const CLI = path.join(PACKAGE_ROOT, 'src', 'cli.mjs');

/** Load and validate a catalog from disk. Throws when it has blocking errors. */
export async function loadValidated(catalogPath = CATALOG_DIR) {
  return loadValidatedCatalog(catalogPath);
}

/**
 * Build a fixture case in memory and validate it, keeping the result even when
 * it is invalid (that is the point of most cases).
 */
export async function validateCase(name) {
  const bundle = buildCase(name);
  try {
    const validated = await validateBundleObject(bundle, {
      id: bundle.id,
      name: bundle.name,
      allowInvalid: true,
    });
    return { ...validated, bundle };
  } catch (error) {
    throw new Error(`case ${name} could not be validated at all: ${error.message}`);
  }
}

export function caseExpectation(name) {
  const entry = CASES.find((candidate) => candidate.name === name);
  if (!entry) throw new Error(`unknown case ${name}`);
  return entry;
}

/** Validate an in-memory bundle for a test, keeping invalid results. */
export async function validateBundle(bundle) {
  return validateBundleObject(bundle, {
    id: bundle?.id ?? 'inline',
    name: bundle?.name ?? 'inline',
    allowInvalid: true,
  });
}

export function findCodes(findings, severity) {
  return findingCodes(findings, severity);
}

export function findingCodes(findings, severity) {
  return [
    ...new Set(findings.filter((f) => !severity || f.severity === severity).map((f) => f.code)),
  ].sort();
}

export function runCli(args, { cwd = PACKAGE_ROOT, env = {} } = {}) {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}
