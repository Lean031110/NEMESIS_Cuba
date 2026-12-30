#!/usr/bin/env node
/**
 * Gate de derechos para distribución oficial.
 *
 * Bloquea cualquier build que incluya assets de ejecución (los referenciados
 * por `apps/web/src/game/assets.ts`) si alguno no tiene aprobación expresa del
 * titular, derechos aclarados, evidencia registrada y `distributionReady=true`
 * en el manifiesto y en el registro canónico.
 *
 * El gate verifica de forma independiente:
 * - identidad y hash real del archivo (recomputa SHA-256 del PNG);
 * - existencia del PNG y de su JSON de metadatos;
 * - coincidencia entre manifiesto, registro y metadatos del atlas;
 * - licencia canónica con distribución integrada autorizada y redistribución
 *   independiente prohibida;
 * - estado de aprobación, revisor identificado, fecha y evidencia de derechos;
 * - dimensiones reales del PNG coherentes con la cuadrícula declarada.
 *
 * Los builds de CI y las previews de QA no pasan por este gate: solo la
 * distribución (deploy) lo ejecuta. La validación técnica del validador no
 * sustituye esta aprobación.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { validateAtlasMetadata } from './validate.mjs';

const scriptDir = dirname(fileURLToPath(import.meta.url));
export const defaultRoot = resolve(scriptDir, '../..');
export const ASSET_LICENSE_ID = 'LicenseRef-Nemesis-Cuba-Assets-1.0';
export const ASSET_LICENSE_FILE = 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function hasEvidence(value) {
  if (nonEmptyString(value)) return true;
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0
  );
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** Rutas de asset que el juego pide para el build (PNG y JSON literales). */
export function runtimeAssetPaths(root = defaultRoot) {
  const sourcePath = resolve(root, 'apps/web/src/game/assets.ts');
  if (!existsSync(sourcePath)) return [];
  const source = readFileSync(sourcePath, 'utf8');
  const matches = source.matchAll(/assets\/generated\/[A-Za-z0-9_./-]+\.(?:png|json)/g);
  return [...new Set([...matches].map((match) => match[0]))].sort();
}

function checkLicenseObject(license, label, errors) {
  if (!license || typeof license !== 'object' || Array.isArray(license)) {
    errors.push(`BLOQUEADO: ${label} sin licencia`);
    return;
  }
  if (Object.hasOwn(license, 'redistribution')) {
    errors.push(
      `BLOQUEADO: ${label} usa el campo obsoleto redistribution; debe usar embeddedDistribution y standaloneRedistribution`,
    );
  }
  if (license.id !== ASSET_LICENSE_ID || license.file !== ASSET_LICENSE_FILE) {
    errors.push(`BLOQUEADO: ${label} no tiene la licencia de assets canónica`);
  }
  if (license.scope !== 'nemesis-cuba-game-only') {
    errors.push(`BLOQUEADO: ${label} con alcance de licencia distinto de nemesis-cuba-game-only`);
  }
  if (license.embeddedDistribution !== true) {
    errors.push(`BLOQUEADO: ${label} sin distribución integrada autorizada`);
  }
  if (license.standaloneRedistribution !== false) {
    errors.push(`BLOQUEADO: ${label} permite redistribución independiente`);
  }
  if (license.commercialUse !== true) {
    errors.push(`BLOQUEADO: ${label} sin uso comercial autorizado dentro del producto`);
  }
  if (license.modification !== true) {
    errors.push(`BLOQUEADO: ${label} sin permiso de modificación para colaboradores`);
  }
  if (license.thirdPartyReuse !== false) {
    errors.push(`BLOQUEADO: ${label} permite reutilización de terceros`);
  }
  if (license.aiTraining !== false) {
    errors.push(`BLOQUEADO: ${label} permite entrenamiento de IA`);
  }
}

/**
 * Valida un recurso de ejecución contra archivo, metadatos, manifiesto y
 * registro canónico. Devuelve la lista de errores.
 */
function checkRuntimeAsset({ root, asset, records, errors }) {
  const id = String(asset.id);
  if (!nonEmptyString(asset.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(asset.id)) {
    errors.push(`BLOQUEADO: recurso con id inválido (${id})`);
  }
  if (!nonEmptyString(asset.path) || !asset.path.endsWith('.png')) {
    errors.push(`BLOQUEADO: ${id} no declara PNG de ejecución`);
    return null;
  }
  if (!nonEmptyString(asset.metadataPath) || !asset.metadataPath.endsWith('.json')) {
    errors.push(`BLOQUEADO: ${id} no declara JSON de metadatos`);
  }
  if (!/^[0-9a-f]{64}$/.test(String(asset.sha256 ?? ''))) {
    errors.push(`BLOQUEADO: ${id} sin SHA-256 válido en el manifiesto`);
  }
  const pngPath = resolve(root, asset.path);
  if (!existsSync(pngPath)) {
    errors.push(`BLOQUEADO: ${id} sin PNG en ${asset.path}`);
  }
  const metadataPath = asset.metadataPath ? resolve(root, asset.metadataPath) : null;
  if (metadataPath === null || !existsSync(metadataPath)) {
    errors.push(`BLOQUEADO: ${id} sin JSON de metadatos en ${String(asset.metadataPath)}`);
  }

  let actualHash = null;
  let png = null;
  if (existsSync(pngPath)) {
    const bytes = readFileSync(pngPath);
    actualHash = sha256(bytes);
    if (actualHash !== asset.sha256) {
      errors.push(
        `BLOQUEADO: ${id} con PNG alterado o hash desactualizado (manifiesto ${String(asset.sha256).slice(0, 12)} != archivo ${actualHash.slice(0, 12)})`,
      );
    }
    try {
      png = PNG.sync.read(bytes);
    } catch {
      errors.push(`BLOQUEADO: ${id} con PNG no decodificable`);
    }
  }

  if (asset.status !== 'approved') {
    errors.push(`BLOQUEADO: ${id} sin aprobación del titular (status=${String(asset.status)})`);
  }
  if (asset.licenseStatus !== 'rights-cleared') {
    errors.push(
      `BLOQUEADO: ${id} sin derechos aclarados (licenseStatus=${String(asset.licenseStatus)})`,
    );
  }
  if (asset.distributionReady !== true) {
    errors.push(`BLOQUEADO: ${id} con distributionReady=false`);
  }
  if (!nonEmptyString(asset.reviewedBy)) {
    errors.push(`BLOQUEADO: ${id} sin revisor identificado`);
  }
  if (!nonEmptyString(asset.reviewedAt) || !ISO_DATE.test(asset.reviewedAt)) {
    errors.push(`BLOQUEADO: ${id} sin fecha de revisión válida`);
  }
  if (!hasEvidence(asset.licenseEvidence)) {
    errors.push(`BLOQUEADO: ${id} sin evidencia de derechos registrada`);
  }
  if (asset.embeddedDistribution !== true) {
    errors.push(`BLOQUEADO: ${id} sin embeddedDistribution=true en el manifiesto`);
  }
  if (asset.standaloneRedistribution !== false) {
    errors.push(`BLOQUEADO: ${id} con standaloneRedistribution distinto de false`);
  }
  if (asset.licenseId !== ASSET_LICENSE_ID || asset.licenseFile !== ASSET_LICENSE_FILE) {
    errors.push(`BLOQUEADO: ${id} no tiene la licencia de assets canónica`);
  }

  const record = records.find((entry) => entry.assetId === asset.id);
  if (record === undefined) {
    errors.push(`BLOQUEADO: ${id} no tiene ficha en el registro canónico`);
  } else {
    if (record.file !== asset.path) {
      errors.push(`BLOQUEADO: ${id} tiene ruta distinta entre manifiesto y registro`);
    }
    if (record.status !== 'approved') {
      errors.push(
        `BLOQUEADO: ${id} no está aprobado en el registro canónico (status=${String(record.status)})`,
      );
    }
    if (record.licenseStatus !== 'rights-cleared') {
      errors.push(`BLOQUEADO: ${id} sin licenseStatus rights-cleared en el registro`);
    }
    if (record.distributionReady !== true) {
      errors.push(`BLOQUEADO: ${id} con distributionReady distinto de true en el registro`);
    }
    if (record.sha256 !== asset.sha256) {
      errors.push(`BLOQUEADO: ${id} tiene hash distinto entre manifiesto y registro`);
    }
    if (actualHash !== null && record.sha256 !== actualHash) {
      errors.push(`BLOQUEADO: ${id} tiene hash del registro distinto del PNG real`);
    }
    if (!nonEmptyString(record.reviewedBy) || record.reviewedBy !== asset.reviewedBy) {
      errors.push(`BLOQUEADO: ${id} tiene revisor distinto o ausente en el registro`);
    }
    if (record.reviewedAt !== asset.reviewedAt || !ISO_DATE.test(String(record.reviewedAt))) {
      errors.push(`BLOQUEADO: ${id} tiene fecha de revisión distinta o inválida en el registro`);
    }
    if (
      !hasEvidence(record.licenseEvidence) ||
      !sameJson(record.licenseEvidence, asset.licenseEvidence)
    ) {
      errors.push(`BLOQUEADO: ${id} tiene evidencia de derechos distinta o ausente en el registro`);
    }
    checkLicenseObject(record.license, `registro de ${id}`, errors);
  }

  if (metadataPath !== null && existsSync(metadataPath)) {
    let metadata;
    try {
      metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
    } catch {
      metadata = null;
      errors.push(`BLOQUEADO: ${id} con JSON de metadatos ilegible`);
    }
    if (metadata !== null && typeof metadata === 'object') {
      if (metadata.assetId !== asset.id) {
        errors.push(`BLOQUEADO: ${id} con assetId distinto en sus metadatos`);
      }
      if (metadata.image !== basename(asset.path)) {
        errors.push(`BLOQUEADO: ${id} con image distinto del PNG en sus metadatos`);
      }
      if (
        metadata.license?.id !== ASSET_LICENSE_ID ||
        metadata.license?.file !== ASSET_LICENSE_FILE
      ) {
        errors.push(`BLOQUEADO: ${id} con licencia ausente o distinta en sus metadatos`);
      }
      for (const [key, expected] of [
        ['version', '1.0'],
        ['scope', 'nemesis-cuba-game-only'],
        ['embeddedDistribution', true],
        ['standaloneRedistribution', false],
        ['commercialUse', true],
        ['modification', true],
      ]) {
        if (metadata.license?.[key] !== expected) {
          errors.push(
            `BLOQUEADO: ${id} con license.${key} incorrecto en sus metadatos (${String(metadata.license?.[key])})`,
          );
        }
      }
      if (png !== null) {
        if (
          !metadata.cell ||
          !metadata.grid ||
          metadata.cell.width * metadata.grid.columns !== png.width ||
          metadata.cell.height * metadata.grid.rows !== png.height
        ) {
          errors.push(`BLOQUEADO: ${id} con cuadrícula de metadatos incoherente con el PNG real`);
        }
        for (const message of validateAtlasMetadata(metadata, png)) {
          errors.push(`BLOQUEADO: ${id} con metadatos incoherentes: ${message}`);
        }
      }
    }
  }

  return {
    id: asset.id,
    path: asset.path,
    status: asset.status,
    licenseStatus: asset.licenseStatus,
    distributionReady: asset.distributionReady === true,
  };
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
  if (manifest.policy?.licenseId !== ASSET_LICENSE_ID) {
    errors.push('BLOQUEADO: policy.licenseId no es la licencia de assets canónica');
  }
  if (manifest.policy?.licenseFile !== ASSET_LICENSE_FILE) {
    errors.push('BLOQUEADO: policy.licenseFile no apunta a la licencia canónica');
  }
  if (manifest.policy?.distributionMode !== 'embedded-in-official-game-only') {
    errors.push('BLOQUEADO: policy.distributionMode no limita la distribución al juego oficial');
  }
  if (manifest.policy?.standaloneRedistributionAllowed !== false) {
    errors.push('BLOQUEADO: policy permite redistribución independiente');
  }
  if (manifest.policy?.technicalValidationIsNotLegalApproval !== true) {
    errors.push('BLOQUEADO: policy no declara que la validación técnica no es aprobación legal');
  }
  const assets = Array.isArray(manifest.assets) ? manifest.assets : [];
  const records = Array.isArray(registry.assets) ? registry.assets : [];
  const runtimePaths = runtimeAssetPaths(root);
  if (runtimePaths.length === 0) {
    errors.push('No se encontraron recursos de ejecución en apps/web/src/game/assets.ts');
  }

  // Coherencia global del catálogo: ninguna entrada puede saltarse la licencia.
  for (const asset of assets) {
    const id = String(asset.id);
    if (asset.licenseId !== ASSET_LICENSE_ID || asset.licenseFile !== ASSET_LICENSE_FILE) {
      errors.push(`Licencia de assets incorrecta en el manifiesto: ${id}`);
    }
    if (asset.redistributionAllowed !== undefined && asset.redistributionAllowed !== false) {
      errors.push(`Redistribución independiente permitida: ${id}`);
    }
    if (asset.embeddedDistribution !== true) {
      errors.push(`Distribución integrada no autorizada en el manifiesto: ${id}`);
    }
    if (asset.standaloneRedistribution !== false) {
      errors.push(`Redistribución independiente permitida en el manifiesto: ${id}`);
    }
    if (asset.distributionReady === true && asset.status !== 'approved') {
      errors.push(`Recurso no aprobado marcado distributionReady: ${id}`);
    }
    if (asset.status === 'approved' && asset.licenseStatus !== 'rights-cleared') {
      errors.push(`Recurso aprobado sin derechos aclarados: ${id}`);
    }
    const record = records.find((entry) => entry.assetId === asset.id);
    if (record === undefined) {
      errors.push(`Recurso del manifiesto sin ficha en el registro canónico: ${id}`);
      continue;
    }
    if (record.file !== asset.path) {
      errors.push(`Ruta distinta entre manifiesto y registro para ${id}`);
    }
    if (record.sha256 !== asset.sha256) {
      errors.push(`Hash distinto entre manifiesto y registro para ${id}`);
    }
    if (record.status !== asset.status) {
      errors.push(`Estado distinto entre manifiesto y registro para ${id}`);
    }
    checkLicenseObject(record.license, `registro de ${id}`, errors);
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
    const info = checkRuntimeAsset({ root, asset, records, errors });
    if (info !== null) runtimeAssets.push(info);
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
