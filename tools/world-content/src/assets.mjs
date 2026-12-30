// Asset registry validation (tercera pasada, D3).
//
// El registro cataloga activos visuales y su licencia. No contiene binarios.
// Un activo `approved` debe tener archivo, licencia, SHA-256, distribución
// integrada autorizada, prohibición de redistribución independiente, revisor y
// evidencia de derechos. Un placeholder dibujado por código puede estar `draft`
// sin archivo, y nunca se presenta como arte final aprobado.
//
// Modelo de permisos (sin contradicciones):
// - `embeddedDistribution`: el recurso puede distribuirse dentro del videojuego
//   oficial y sus builds/actualizaciones/materiales oficiales.
// - `standaloneRedistribution`: el recurso puede publicarse o venderse como
//   archivo o pack independiente. La licencia del proyecto lo prohíbe (false).
// - `commercialUse`: uso comercial lícito dentro del producto oficial.
// - `modification`: edición por colaboradores autorizados del proyecto.
// - `thirdPartyReuse` / `aiTraining`: reutilización ajena y entrenamiento de IA,
//   ambos prohibidos para la licencia del proyecto.

export const ASSET_STATUSES = Object.freeze(['draft', 'review', 'approved', 'rejected']);
export const ASSET_KINDS = Object.freeze(['code-drawn-placeholder', 'sprite-sheet', 'image']);
export const LICENSE_STATUSES = Object.freeze(['owner-review-required', 'rights-cleared']);

export const PROJECT_ASSET_LICENSE_ID = 'LicenseRef-Nemesis-Cuba-Assets-1.0';
export const PROJECT_ASSET_LICENSE_FILE = 'LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md';

const LICENSE_KEYS = Object.freeze([
  'id',
  'version',
  'scope',
  'commercialUse',
  'modification',
  'attribution',
  'file',
  'embeddedDistribution',
  'standaloneRedistribution',
  'thirdPartyReuse',
  'aiTraining',
]);

export const PROJECT_ASSET_LICENSE_EXPECTED = Object.freeze({
  version: '1.0',
  file: PROJECT_ASSET_LICENSE_FILE,
  scope: 'nemesis-cuba-game-only',
  commercialUse: true,
  modification: true,
  attribution: false,
  embeddedDistribution: true,
  standaloneRedistribution: false,
  thirdPartyReuse: false,
  aiTraining: false,
});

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
    if (asset.licenseStatus !== undefined && !LICENSE_STATUSES.includes(asset.licenseStatus)) {
      findings.push({
        code: 'INVALID_LICENSE_STATUS',
        severity: 'error',
        message: `${at}.licenseStatus desconocido: ${String(asset.licenseStatus)}`,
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
      if (Object.hasOwn(license, 'redistribution')) {
        findings.push({
          code: 'PROJECT_ASSET_LICENSE_LEGACY_FIELD',
          severity: 'error',
          message: `${at}.license.redistribution está obsoleto; usa embeddedDistribution y standaloneRedistribution`,
        });
      }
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
        for (const [key, value] of Object.entries(PROJECT_ASSET_LICENSE_EXPECTED)) {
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
    if (asset.distributionReady === true && asset.status !== 'approved') {
      findings.push({
        code: 'DISTRIBUTION_READY_WITHOUT_APPROVAL',
        severity: 'error',
        message: `${at} tiene distributionReady=true sin aprobación`,
      });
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
      if (!nonEmptyString(asset.reviewedBy)) {
        findings.push({
          code: 'APPROVED_WITHOUT_REVIEWER',
          severity: 'error',
          message: `${at} está aprobado pero no identifica a quien lo revisó`,
        });
      }
      if (typeof asset.reviewedAt !== 'string' || !ISO_DATE.test(asset.reviewedAt)) {
        findings.push({
          code: 'APPROVED_WITHOUT_REVIEW_DATE',
          severity: 'error',
          message: `${at} está aprobado pero no tiene fecha de revisión válida (AAAA-MM-DD)`,
        });
      }
      if (!hasEvidence(asset.licenseEvidence)) {
        findings.push({
          code: 'APPROVED_WITHOUT_EVIDENCE',
          severity: 'error',
          message: `${at} está aprobado pero no tiene evidencia de derechos`,
        });
      }
      if (asset.licenseStatus !== 'rights-cleared') {
        findings.push({
          code: 'APPROVED_WITHOUT_RIGHTS',
          severity: 'error',
          message: `${at} está aprobado pero licenseStatus no es rights-cleared`,
        });
      }
      if (asset.distributionReady !== true) {
        findings.push({
          code: 'APPROVED_WITHOUT_DISTRIBUTION_READY',
          severity: 'error',
          message: `${at} está aprobado pero distributionReady no es true`,
        });
      }
      if (license?.embeddedDistribution !== true) {
        findings.push({
          code: 'APPROVED_WITHOUT_EMBEDDED_DISTRIBUTION',
          severity: 'error',
          message: `${at} está aprobado pero la licencia no autoriza distribución integrada`,
        });
      }
      if (license?.standaloneRedistribution !== false) {
        findings.push({
          code: 'APPROVED_WITH_STANDALONE_REDISTRIBUTION',
          severity: 'error',
          message: `${at} está aprobado pero permite redistribución independiente`,
        });
      }
      if (license?.commercialUse !== true) {
        findings.push({
          code: 'APPROVED_WITHOUT_COMMERCIAL_USE',
          severity: 'error',
          message: `${at} está aprobado pero la licencia no autoriza uso comercial en el producto`,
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
