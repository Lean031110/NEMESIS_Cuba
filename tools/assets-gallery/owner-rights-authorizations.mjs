/**
 * Autorización de derechos del titular, separada de aceptación visual y
 * elegibilidad de distribución.
 *
 * Un grant solo sobrevive si assetId, ruta, formato, SHA-256 real, proveedor y
 * procedencia siguen coincidiendo. La integración y la distribución nunca se
 * infieren de esta autorización.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';

export const OWNER_RIGHTS_FILE = 'tools/assets-gallery/owner-rights-authorizations.json';
export const OWNER_RIGHTS_SCHEMA = 'nemesis.owner-rights-authorizations/1';
export const OWNER_RIGHTS_STATUS = 'rights-cleared';

const SHA256 = /^[a-f0-9]{64}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function safePath(root, file) {
  if (!nonEmptyString(file) || isAbsolute(file)) return null;

  const fullPath = resolve(root, file);
  const relativePath = relative(resolve(root), fullPath);
  if (relativePath === '' || relativePath.startsWith('..')) return null;

  return fullPath;
}

/** Lee el registro canónico de autorizaciones; devuelve null si no existe. */
export function readOwnerRightsAuthorizations(root) {
  const file = resolve(root, OWNER_RIGHTS_FILE);
  if (!existsSync(file)) return null;

  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Comprueba la estructura formal del registro de autorizaciones. */
export function validateOwnerRightsAuthorizationsShape(record) {
  const errors = [];

  if (record === null || typeof record !== 'object' || Array.isArray(record)) {
    return ['owner-rights: el registro debe ser un objeto'];
  }

  if (record.schema !== OWNER_RIGHTS_SCHEMA) {
    errors.push(`owner-rights: schema debe ser ${OWNER_RIGHTS_SCHEMA}`);
  }
  if (!nonEmptyString(record.authorizationId)) {
    errors.push('owner-rights: falta authorizationId');
  }
  if (!ISO_DATE.test(String(record.authorizedAt))) {
    errors.push('owner-rights: authorizedAt debe ser YYYY-MM-DD');
  }
  if (record.authorizationType !== 'express-owner-rights-grant') {
    errors.push('owner-rights: authorizationType debe ser express-owner-rights-grant');
  }
  if (record.licenseId !== 'LicenseRef-Nemesis-Cuba-Assets-1.0') {
    errors.push('owner-rights: licencia distinta de LicenseRef-Nemesis-Cuba-Assets-1.0');
  }
  if (!nonEmptyString(record.holder?.githubLogin)) {
    errors.push('owner-rights: falta titular autenticado');
  }
  if (record.holder?.repositoryOwner !== true) {
    errors.push('owner-rights: el titular no está identificado como propietario del repositorio');
  }

  const source = record.authorizationSource;
  const expectedUrl =
    source && typeof source === 'object'
      ? `https://github.com/${source.repository}/pull/${source.pullRequest}` +
        `#issuecomment-${source.commentId}`
      : '';
  if (
    source === null ||
    typeof source !== 'object' ||
    source.kind !== 'github-pull-request-comment' ||
    source.repository !== 'Lean031110/NEMESIS_Cuba' ||
    !Number.isInteger(source.pullRequest) ||
    !Number.isInteger(source.commentId) ||
    source.url !== expectedUrl
  ) {
    errors.push('owner-rights: fuente de autorización GitHub inválida');
  }

  if (!nonEmptyString(record.scope)) errors.push('owner-rights: falta scope');
  if (!Array.isArray(record.permissions) || record.permissions.length === 0) {
    errors.push('owner-rights: faltan permisos concedidos');
  }
  if (!Array.isArray(record.restrictions) || record.restrictions.length === 0) {
    errors.push('owner-rights: faltan restricciones');
  }
  if (!Array.isArray(record.assets)) {
    errors.push('owner-rights: assets debe ser una lista');
    return errors;
  }

  const seen = new Set();
  for (const item of record.assets) {
    const id = item?.assetId ?? '(sin id)';

    if (!nonEmptyString(item?.assetId)) errors.push('owner-rights: asset sin assetId');
    if (seen.has(item?.assetId)) errors.push(`owner-rights: assetId duplicado: ${id}`);
    seen.add(item?.assetId);

    if (!nonEmptyString(item?.file)) errors.push(`owner-rights: ${id} sin ruta`);
    if (!['PNG', 'SVG'].includes(item?.format)) {
      errors.push(`owner-rights: ${id} con formato no autorizado`);
    }
    if (!SHA256.test(String(item?.sha256))) {
      errors.push(`owner-rights: ${id} con SHA-256 inválido`);
    }
    if (!nonEmptyString(item?.provider)) errors.push(`owner-rights: ${id} sin proveedor`);
    if (item?.provenance !== null && !nonEmptyString(item?.provenance)) {
      errors.push(`owner-rights: ${id} con procedencia inválida`);
    }
    if (item?.rightsStatus !== OWNER_RIGHTS_STATUS) {
      errors.push(`owner-rights: ${id} sin rights-cleared`);
    }
    if (item?.distributionReady !== false) {
      errors.push(`owner-rights: ${id} no debe habilitar distribución`);
    }
  }

  return errors;
}

export function findOwnerRightsAuthorization(record, assetId) {
  return record?.assets?.find((item) => item.assetId === assetId) ?? null;
}

function evidenceFor(record, authorization) {
  return {
    schema: 'nemesis.asset-rights-evidence/1',
    authorizationId: record.authorizationId,
    source: {
      kind: record.authorizationSource.kind,
      repository: record.authorizationSource.repository,
      pullRequest: record.authorizationSource.pullRequest,
      commentId: record.authorizationSource.commentId,
      url: record.authorizationSource.url,
    },
    grantor: record.holder.githubLogin,
    grantDate: record.authorizedAt,
    licenseId: record.licenseId,
    scope: 'nemesis-cuba-game-only',
    allowedUse: record.scope,
    permissions: record.permissions,
    restrictions: record.restrictions,
    assetId: authorization.assetId,
    file: authorization.file,
    sha256: authorization.sha256,
    provider: authorization.provider,
    provenance: authorization.provenance,
  };
}

export function resolveOwnerRightsAuthorization(record, asset, registryEntry, root) {
  const authorization = findOwnerRightsAuthorization(record, asset?.id ?? asset?.assetId);
  if (authorization === null) {
    return { authorization: null, evidence: null, reason: null };
  }

  const fullPath = safePath(root, authorization.file);
  if (fullPath === null) {
    return {
      authorization,
      evidence: null,
      reason: `${authorization.assetId}: ruta de autorización inválida`,
    };
  }

  const identityMatches =
    asset?.path === authorization.file &&
    asset?.format === authorization.format &&
    asset?.sha256 === authorization.sha256 &&
    asset?.provider === authorization.provider &&
    (asset?.provenance ?? null) === authorization.provenance;
  if (!identityMatches) {
    return {
      authorization,
      evidence: null,
      reason:
        `${authorization.assetId}: ruta, formato, hash, proveedor o procedencia cambiaron; ` +
        'requiere nueva autorización',
    };
  }

  if (!existsSync(fullPath)) {
    return {
      authorization,
      evidence: null,
      reason: `${authorization.assetId}: archivo autorizado ausente`,
    };
  }

  const currentHash = sha256File(fullPath);
  if (currentHash !== authorization.sha256) {
    return {
      authorization,
      evidence: null,
      reason: `${authorization.assetId}: SHA-256 real cambió; requiere nueva autorización`,
    };
  }

  if (
    registryEntry !== undefined &&
    (registryEntry.file !== authorization.file || registryEntry.sha256 !== currentHash)
  ) {
    return {
      authorization,
      evidence: null,
      reason:
        `${authorization.assetId}: registro canónico no coincide con el archivo autorizado`,
    };
  }

  return { authorization, evidence: evidenceFor(record, authorization), reason: null };
}

/**
 * Sincroniza el grant en manifiesto y registro. Si un asset autorizado deja
 * de coincidir, revoca su marca local y lo devuelve a owner-review-required.
 */
export function syncOwnerRightsAuthorization({
  manifest,
  registry,
  root,
  record = readOwnerRightsAuthorizations(root),
}) {
  const warnings = [];
  if (record === null) return ['owner-rights: registro de autorización ausente'];

  const registryAssets = registry.assets ?? [];
  const manifestAssets = manifest.assets ?? [];
  for (const authorization of record.assets ?? []) {
    const asset = manifestAssets.find((item) => item.id === authorization.assetId);
    const entry = registryAssets.find((item) => item.assetId === authorization.assetId);

    if (asset === undefined) {
      warnings.push(`${authorization.assetId}: no aparece en manifiesto`);
      continue;
    }

    const resolved = resolveOwnerRightsAuthorization(record, asset, entry, root);
    if (resolved.reason !== null) warnings.push(resolved.reason);
    const granted = resolved.reason === null && entry !== undefined;
    const values = granted
      ? {
          status: 'draft',
          licenseStatus: OWNER_RIGHTS_STATUS,
          reviewedBy: record.holder.githubLogin,
          reviewedAt: record.authorizedAt,
          licenseEvidence: resolved.evidence,
          distributionReady: false,
        }
      : {
          status: 'draft',
          licenseStatus: 'owner-review-required',
          reviewedBy: null,
          reviewedAt: null,
          licenseEvidence: null,
          distributionReady: false,
        };

    Object.assign(asset, values);
    if (entry !== undefined) Object.assign(entry, values);
  }

  return warnings;
}
