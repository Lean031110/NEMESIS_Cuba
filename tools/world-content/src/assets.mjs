// Asset registry validation (tercera pasada, D3).
//
// El registro cataloga activos visuales y su licencia. No contiene binarios.
// Un activo `approved` debe tener archivo, licencia y SHA-256; un placeholder
// dibujado por código puede estar `draft` sin archivo, y nunca se presenta como
// arte final aprobado.

export const ASSET_STATUSES = Object.freeze(['draft', 'review', 'approved', 'rejected']);
export const ASSET_KINDS = Object.freeze(['code-drawn-placeholder', 'sprite-sheet', 'image']);

const PROJECT_ASSET_LICENSE_ID = 'LicenseRef-Nemesis-Cuba-Assets-1.0';
const PROJECT_ASSET_LICENSE_FILE = 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md';

const LICENSE_KEYS = [
  'id',
  'version',
  'commercialUse',
  'modification',
  'redistribution',
  'attribution',
  'file',
];

/**
 * Devuelve hallazgos de validación. `error` bloquea; `warning` exige revisión.
 * @param {{assets?: unknown[]}} registry
 */
export function validateAssetRegistry(registry) {
  const findings = [];
  if (!registry || typeof registry !== 'object' || !Array.isArray(registry.assets)) {
    return [{ code: 'INVALID_REGISTRY', severity: 'error', message: 'assets debe ser una lista' }];
  }
  const ids = new Set();
  for (const [index, asset] of registry.assets.entries()) {
    const at = `assets[${index}]`;
    if (!asset || typeof asset !== 'object' || Array.isArray(asset)) {
      findings.push({ code: 'INVALID_ASSET', severity: 'error', message: `${at} no es un objeto` });
      continue;
    }
    if (typeof asset.assetId !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(asset.assetId)) {
      findings.push({
        code: 'INVALID_ASSET_ID',
        severity: 'error',
        message: `${at}.assetId debe ser kebab-case`,
      });
    } else if (ids.has(asset.assetId)) {
      findings.push({
        code: 'DUPLICATE_ASSET_ID',
        severity: 'error',
        message: `assetId duplicado: ${asset.assetId}`,
      });
    } else {
      ids.add(asset.assetId);
    }
    if (!ASSET_STATUSES.includes(asset.status)) {
      findings.push({
        code: 'INVALID_ASSET_STATUS',
        severity: 'error',
        message: `${at}.status desconocido: ${String(asset.status)}`,
      });
    }
    if (!ASSET_KINDS.includes(asset.kind)) {
      findings.push({
        code: 'INVALID_ASSET_KIND',
        severity: 'error',
        message: `${at}.kind desconocido: ${String(asset.kind)}`,
      });
    }
    if (typeof asset.author !== 'string' || asset.author.trim() === '') {
      findings.push({
        code: 'MISSING_AUTHOR',
        severity: 'error',
        message: `${at}.author es obligatorio`,
      });
    }
    if (typeof asset.originUrl !== 'string' || !/^https:\/\//.test(asset.originUrl)) {
      findings.push({
        code: 'MISSING_ORIGIN_URL',
        severity: 'error',
        message: `${at}.originUrl debe ser una URL https`,
      });
    }
    const license = asset.license;
    if (!license || typeof license !== 'object' || Array.isArray(license)) {
      findings.push({
        code: 'MISSING_LICENSE',
        severity: 'error',
        message: `${at}.license es obligatorio`,
      });
    } else {
      for (const key of LICENSE_KEYS) {
        if (!(key in license)) {
          findings.push({
            code: 'INCOMPLETE_LICENSE',
            severity: 'error',
            message: `${at}.license.${key} falta`,
          });
        }
      }
      if (license.id === PROJECT_ASSET_LICENSE_ID) {
        const expected = {
          version: '1.0',
          file: PROJECT_ASSET_LICENSE_FILE,
          scope: 'nemesis-cuba-game-only',
          commercialUse: true,
          modification: true,
          redistribution: false,
          embeddedDistribution: true,
          standaloneRedistribution: false,
          thirdPartyReuse: false,
          aiTraining: false,
        };
        for (const [key, value] of Object.entries(expected)) {
          if (license[key] !== value) {
            findings.push({
              code: 'PROJECT_ASSET_LICENSE_MISMATCH',
              severity: 'error',
              message: `${at}.license.${key} debe ser ${String(value)}`,
            });
          }
        }
      }
    }
    if (asset.status === 'approved') {
      if (typeof asset.file !== 'string' || asset.file.trim() === '') {
        findings.push({
          code: 'APPROVED_WITHOUT_FILE',
          severity: 'error',
          message: `${at} está aprobado pero no tiene archivo`,
        });
      }
      if (typeof asset.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(asset.sha256)) {
        findings.push({
          code: 'APPROVED_WITHOUT_HASH',
          severity: 'error',
          message: `${at} está aprobado pero no tiene SHA-256`,
        });
      }
      if (license?.redistribution !== true) {
        findings.push({
          code: 'APPROVED_WITHOUT_REDISTRIBUTION',
          severity: 'error',
          message: `${at} está aprobado pero su licencia no permite redistribución`,
        });
      }
    }
    if (asset.kind === 'code-drawn-placeholder' && asset.status === 'approved') {
      findings.push({
        code: 'PLACEHOLDER_APPROVED',
        severity: 'error',
        message: `${at} es un placeholder y no puede aprobarse como arte final`,
      });
    }
    if (asset.kind === 'code-drawn-placeholder' && asset.file !== null) {
      findings.push({
        code: 'PLACEHOLDER_WITH_FILE',
        severity: 'warning',
        message: `${at} es un dibujo de código pero declara archivo`,
      });
    }
  }
  return findings;
}

export function blockingAssetFindings(findings) {
  return findings.filter((finding) => finding.severity === 'error');
}
