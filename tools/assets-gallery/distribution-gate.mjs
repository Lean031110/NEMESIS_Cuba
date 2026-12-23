#!/usr/bin/env node
/**
 * Gate de derechos para distribución oficial.
 *
 * Bloquea cualquier build que incluya assets de ejecución (los referenciados
 * por `apps/web/src/game/assets.ts`) si alguno no tiene aprobación expresa del
 * titular, derechos aclarados, evidencia registrada y `distributionReady=true`
 * en el manifiesto y en el registro canónico.
 *
 * Los builds de CI y las previews de QA no pasan por este gate: solo la
 * distribución (deploy) lo ejecuta. La validación técnica del validador no
 * sustituye esta aprobación.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
export const defaultRoot = resolve(scriptDir, '../..');
export const ASSET_LICENSE_ID = 'LicenseRef-Nemesis-Cuba-Assets-1.0';
export const ASSET_LICENSE_FILE = 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md';

/** Rutas de asset que el juego pide para el build (PNG y JSON literales). */
export function runtimeAssetPaths(root = defaultRoot) {
  const sourcePath = resolve(root, 'apps/web/src/game/assets.ts');
  if (!existsSync(sourcePath)) return [];
  const source = readFileSync(sourcePath, 'utf8');
  const matches = source.matchAll(/assets\/generated\/[A-Za-z0-9_./-]+\.(?:png|json)/g);
  return [...new Set([...matches].map((match) => match[0]))].sort();
}

/**
 * Evalúa el gate sin lanzar. Devuelve `{ ok, errors, runtimeAssets }`.
 * @param {string} root
 */
export function evaluateDistributionGate(root = defaultRoot) {
  const errors = [];
  const manifestPath = resolve(root, 'tools/assets-gallery/manifest.json');
  const registryPath = resolve(root, 'tools/world-content/content/assets/registry.json');
  if (!existsSync(manifestPath) || !existsSync(registryPath)) {
    return { ok: false, errors: ['Faltan manifiesto o registro canónico'], runtimeAssets: [] };
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
  const assets = Array.isArray(manifest.assets) ? manifest.assets : [];
  const records = Array.isArray(registry.assets) ? registry.assets : [];
  const runtimePaths = runtimeAssetPaths(root);
  if (runtimePaths.length === 0) {
    errors.push('No se encontraron recursos de ejecución en apps/web/src/game/assets.ts');
  }
  const runtimeAssets = [];
  const guardedIds = new Set();
  for (const runtimePath of runtimePaths) {
    const asset = assets.find(
      (entry) => entry.path === runtimePath || entry.metadataPath === runtimePath,
    );
    if (asset === undefined) {
      errors.push(`Recurso de ejecución ausente del manifiesto: ${runtimePath}`);
      continue;
    }
    if (guardedIds.has(asset.id)) continue;
    guardedIds.add(asset.id);
    runtimeAssets.push({
      id: asset.id,
      path: asset.path,
      status: asset.status,
      licenseStatus: asset.licenseStatus,
      distributionReady: asset.distributionReady === true,
    });
    if (asset.status !== 'approved') {
      errors.push(
        `BLOQUEADO: ${asset.id} sin aprobación del titular (status=${String(asset.status)})`,
      );
    }
    if (asset.licenseStatus !== 'redistribution-cleared') {
      errors.push(
        `BLOQUEADO: ${asset.id} sin derechos aclarados (licenseStatus=${String(asset.licenseStatus)})`,
      );
    }
    if (asset.distributionReady !== true) {
      errors.push(`BLOQUEADO: ${asset.id} con distributionReady=false`);
    }
    if (typeof asset.reviewedBy !== 'string' || asset.reviewedBy.trim() === '') {
      errors.push(`BLOQUEADO: ${asset.id} sin revisión registrada del titular`);
    }
    if (
      asset.licenseEvidence === undefined ||
      asset.licenseEvidence === null ||
      (typeof asset.licenseEvidence === 'string' && asset.licenseEvidence.trim() === '')
    ) {
      errors.push(`BLOQUEADO: ${asset.id} sin evidencia de derechos registrada`);
    }
    if (asset.licenseId !== ASSET_LICENSE_ID || asset.licenseFile !== ASSET_LICENSE_FILE) {
      errors.push(`BLOQUEADO: ${asset.id} no tiene la licencia de assets canónica`);
    }
    const record = records.find((entry) => entry.assetId === asset.id);
    if (record === undefined) {
      errors.push(`BLOQUEADO: ${asset.id} no tiene ficha en el registro canónico`);
    } else {
      if (record.status !== 'approved') {
        errors.push(
          `BLOQUEADO: ${asset.id} no está aprobado en el registro canónico (status=${String(record.status)})`,
        );
      }
      if (record.sha256 !== asset.sha256) {
        errors.push(`BLOQUEADO: ${asset.id} tiene hash distinto entre manifiesto y registro`);
      }
    }
  }

  for (const asset of assets) {
    if (asset.licenseId !== ASSET_LICENSE_ID || asset.licenseFile !== ASSET_LICENSE_FILE) {
      errors.push(`Licencia de assets incorrecta en el manifiesto: ${String(asset.id)}`);
    }
    if (asset.redistributionAllowed !== false) {
      errors.push(`Redistribución independiente permitida: ${String(asset.id)}`);
    }
    if (asset.distributionReady === true && asset.status !== 'approved') {
      errors.push(`Recurso no aprobado marcado distributionReady: ${String(asset.id)}`);
    }
    if (asset.status === 'approved' && asset.licenseStatus !== 'redistribution-cleared') {
      errors.push(`Recurso aprobado sin derechos aclarados: ${String(asset.id)}`);
    }
  }
  if (manifest.policy?.distributionReady === true && errors.length > 0) {
    errors.push('policy.distributionReady no puede ser true mientras existan bloqueos');
  }
  return { ok: errors.length === 0, errors, runtimeAssets };
}

function main() {
  const root = process.argv[2] ? resolve(process.argv[2]) : defaultRoot;
  const result = evaluateDistributionGate(root);
  if (result.ok) {
    console.log(
      `DISTRIBUTION GATE PASS — ${result.runtimeAssets.length} recursos de ejecución aprobados con evidencia de derechos.`,
    );
  } else {
    console.error(
      'DISTRIBUTION GATE BLOCKED — la distribución oficial queda bloqueada hasta la aprobación expresa del titular:',
    );
    for (const error of result.errors) console.error(`- ${error}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main();
}
