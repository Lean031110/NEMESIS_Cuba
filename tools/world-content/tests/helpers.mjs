import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CATALOG_DIR = path.join(PACKAGE_ROOT, 'data', 'camaguey-demo');
export const FIXTURES_DIR = path.join(PACKAGE_ROOT, 'fixtures');
export const CLI = path.join(PACKAGE_ROOT, 'src', 'cli.mjs');

export async function loadValidated(catalogPath = CATALOG_DIR) {
  const { loadForCli, buildValidation } = await import('../src/pipeline.mjs');
  const loaded = await loadForCli(catalogPath);
  const result = await buildValidation(loaded);
  return { loaded, ...result };
}

export function findingCodes(findings, severity) {
  return [...new Set(findings.filter((f) => !severity || f.severity === severity).map((f) => f.code))].sort();
}

export function runCli(args, { cwd = PACKAGE_ROOT, env = {} } = {}) {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

export function fixturePath(name) {
  return path.join(FIXTURES_DIR, `${name}.json`);
}
