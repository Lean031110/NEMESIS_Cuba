/**
 * Aceptación visual del titular, separada del estado legal y técnico.
 *
 * `owner-approvals.json` registra la aceptación visual provisional del titular
 * para la primera versión jugable. No cambia `status`, `licenseStatus`,
 * `integrationStatus` ni `distributionReady`: solo alimenta el metadato
 * `ownerVisualReview` del manifiesto y del registro canónico.
 *
 * La aceptación se conserva si el identificador, el archivo, el SHA-256, el
 * proveedor y la procedencia coinciden. Si cambia el hash, desaparece el
 * archivo o cambia la procedencia, la aceptación se invalida.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const OWNER_APPROVALS_FILE = 'tools/assets-gallery/owner-approvals.json';
export const OWNER_APPROVALS_SCHEMA = 'nemesis.owner-visual-approvals/1';
export const OWNER_VISUAL_STATUS = 'accepted-for-mvp';
const SHA256 = /^[a-f0-9]{64}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const COMMENT_URL = /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+#issuecomment-\d+$/;

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

/** Lee el registro canónico de aceptación visual; `null` si no existe. */
export function readOwnerApprovals(root) {
  const file = resolve(root, OWNER_APPROVALS_FILE);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8'));
}

/**
 * Comprueba la forma del registro y devuelve una lista de errores. No mira
 * archivos: eso lo hace la resolución por recurso.
 */
export function validateOwnerApprovalsShape(record) {
  const errors = [];
  if (record === null || typeof record !== 'object' || Array.isArray(record)) {
    return ['owner-approvals: el registro debe ser un objeto'];
  }
  if (record.schema !== OWNER_APPROVALS_SCHEMA) {
    errors.push(`owner-approvals: schema debe ser ${OWNER_APPROVALS_SCHEMA}`);
  }
  if (!nonEmptyString(record.holder)) errors.push('owner-approvals: falta holder');
  if (!ISO_DATE.test(String(record.reviewedAt))) {
    errors.push('owner-approvals: reviewedAt debe ser YYYY-MM-DD');
  }
  if (record.status !== OWNER_VISUAL_STATUS) {
    errors.push(`owner-approvals: status debe ser ${OWNER_VISUAL_STATUS}`);
  }
  if (record.licenseId !== 'LicenseRef-Nemesis-Cuba-Assets-1.0') {
    errors.push('owner-approvals: licenseId debe ser LicenseRef-Nemesis-Cuba-Assets-1.0');
  }
  if (!nonEmptyString(record.scope)) errors.push('owner-approvals: falta scope');
  const source = record.source;
  if (
    source === null ||
    typeof source !== 'object' ||
    source.kind !== 'github-pull-request-comment' ||
    !COMMENT_URL.test(String(source.url ?? '')) ||
    !Number.isInteger(source.commentId) ||
    Number(source.url?.split('#issuecomment-')[1]) !== source.commentId
  ) {
    errors.push('owner-approvals: source debe referenciar un comentario de PR de GitHub válido');
  }
  if (!Array.isArray(record.approvals)) {
    errors.push('owner-approvals: approvals debe ser una lista');
    return errors;
  }
  const seen = new Set();
  for (const approval of record.approvals) {
    const id = approval?.assetId ?? '(sin id)';
    if (!nonEmptyString(approval?.assetId)) errors.push('owner-approvals: aprobación sin assetId');
    if (seen.has(approval?.assetId)) errors.push(`owner-approvals: assetId duplicado: ${id}`);
    seen.add(approval?.assetId);
    if (!nonEmptyString(approval?.file) || !approval.file.endsWith('.png')) {
      errors.push(`owner-approvals: ${id} debe apuntar a un atlas PNG`);
    }
    if (!SHA256.test(String(approval?.sha256))) {
      errors.push(`owner-approvals: ${id} tiene SHA-256 inválido`);
    }
    if (!nonEmptyString(approval?.provider)) {
      errors.push(`owner-approvals: ${id} sin proveedor`);
    }
    if (!nonEmptyString(approval?.provenance)) {
      errors.push(`owner-approvals: ${id} sin procedencia`);
    }
    if (!nonEmptyString(approval?.reviewedBy)) {
      errors.push(`owner-approvals: ${id} sin revisor`);
    }
    if (!ISO_DATE.test(String(approval?.reviewedAt))) {
      errors.push(`owner-approvals: ${id} con fecha de revisión inválida`);
    }
    if (approval?.status !== OWNER_VISUAL_STATUS) {
      errors.push(`owner-approvals: ${id} con estado visual inválido`);
    }
    if (!nonEmptyString(approval?.scope)) errors.push(`owner-approvals: ${id} sin alcance`);
    const entrySource = approval?.source;
    if (
      entrySource === null ||
      typeof entrySource !== 'object' ||
      entrySource.kind !== 'github-pull-request-comment' ||
      !COMMENT_URL.test(String(entrySource.url ?? '')) ||
      !Number.isInteger(entrySource.commentId)
    ) {
      errors.push(`owner-approvals: ${id} sin referencia al comentario de GitHub`);
    }
  }
  return errors;
}

/** Busca la aprobación del recurso por identificador. */
export function findOwnerApproval(record, assetId) {
  return record?.approvals?.find((approval) => approval.assetId === assetId) ?? null;
}

/**
 * Resuelve el metadato `ownerVisualReview` de un recurso contra el archivo real.
 *
 * Devuelve `{ review, reason }`: `review` es el objeto sincronizado con el
 * manifiesto y el registro, o `null` si no hay aceptación válida. `reason`
 * explica por qué una aprobación existente quedó invalidada.
 */
export function resolveOwnerVisualReview(record, asset, root) {
  const approval = findOwnerApproval(record, asset?.id ?? asset?.assetId);
  if (approval === null) return { review: null, reason: null };
  const file = approval.file;
  const fullPath = resolve(root, file);
  const currentSha = existsSync(fullPath) ? sha256File(fullPath) : null;
  if (
    asset?.path !== file ||
    asset?.format !== 'PNG' ||
    !String(asset?.path).endsWith('.png') ||
    asset?.kind === 'code-drawn-placeholder'
  ) {
    return {
      review: null,
      reason: `${approval.assetId}: el recurso no es el atlas PNG autorizado`,
    };
  }
  if (currentSha === null) {
    return { review: null, reason: `${approval.assetId}: el archivo autorizado no existe` };
  }
  if (
    currentSha !== approval.sha256 ||
    (asset.sha256 !== undefined && asset.sha256 !== currentSha)
  ) {
    return {
      review: null,
      reason: `${approval.assetId}: el SHA-256 cambió; la aceptación visual queda invalidada`,
    };
  }
  if (asset.provider !== approval.provider || asset.provenance !== approval.provenance) {
    return {
      review: null,
      reason: `${approval.assetId}: la procedencia cambió; la aceptación visual queda invalidada`,
    };
  }
  const review = {
    status: approval.status,
    reviewedBy: approval.reviewedBy,
    reviewedAt: approval.reviewedAt,
    scope: approval.scope,
    commentUrl: approval.source.url,
    commentId: approval.source.commentId,
    assetId: approval.assetId,
    sha256: approval.sha256,
    provider: approval.provider,
    provenance: approval.provenance,
  };
  return { review, reason: null };
}

function sameReview(left, right) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

/**
 * Sincroniza `ownerVisualReview` en el manifiesto y en el registro canónico.
 *
 * La usan el productor (tras recursar los archivos) y las pruebas de
 * regeneración. No toca ningún otro estado de los recursos.
 * Devuelve la lista de avisos de aprobaciones invalidadas.
 */
export function syncOwnerVisualReview({
  manifest,
  registry,
  root,
  record = readOwnerApprovals(root),
}) {
  const warnings = [];
  if (record === null) {
    for (const asset of manifest.assets ?? []) delete asset.ownerVisualReview;
    for (const entry of registry.assets ?? []) delete entry.ownerVisualReview;
    return ['owner-approvals: registro ausente; sin aceptación visual aplicable'];
  }
  for (const asset of manifest.assets ?? []) {
    const { review, reason } = resolveOwnerVisualReview(record, asset, root);
    if (reason !== null) warnings.push(reason);
    if (review === null) delete asset.ownerVisualReview;
    else asset.ownerVisualReview = review;
  }
  for (const entry of registry.assets ?? []) {
    const approved = findOwnerApproval(record, entry.assetId);
    const manifestAsset = (manifest.assets ?? []).find((asset) => asset.id === entry.assetId);
    let review = null;
    if (approved !== null) {
      if (manifestAsset === undefined) {
        warnings.push(`${approved.assetId}: ficha canónica sin recurso en el manifiesto`);
      } else {
        const resolved = resolveOwnerVisualReview(record, manifestAsset, root);
        if (resolved.reason !== null) warnings.push(resolved.reason);
        if (
          entry.file === manifestAsset.path &&
          entry.sha256 === manifestAsset.sha256 &&
          resolved.review !== null
        ) {
          review = resolved.review;
        }
      }
    }
    if (review === null) delete entry.ownerVisualReview;
    else entry.ownerVisualReview = review;
  }
  return warnings;
}

export { sameReview };
