/**
 * Registro de la biblioteca de arte y biblioteca derivada para el motor.
 *
 * Fuente única de licencias: `tools/world-content/content/assets/registry.json`
 * se valida con `tools/world-content/src/assets.mjs` (mismas reglas que usa la
 * publicación de escenas). Este módulo NO duplica esa validación: la importa y
 * añade lo que es específico del arte (categoría, ancla, huella, variantes,
 * animaciones, dependencias y cola de revisión).
 *
 * El manifiesto `assets/catalog/art-library.json` extiende cada `assetId` del
 * registro canónico. Si un id no existe allí, el manifiesto es inválido: no hay
 * dos listas de licencias.
 *
 * La biblioteca derivada `apps/web/src/game/assets/data/asset-library.json`
 * solo contiene recursos `approved` o `integrated`; el cliente la valida al
 * importar y `--check` detecta cualquier deriva.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { canonicalJson, contentHash } from './canonical.mjs';
import { sha256 } from './png.mjs';
import { APPROVED_PROJECTION, REVIEW_STATUSES } from './contract.mjs';
import { IMAGE_CATEGORIES } from './analyze.mjs';

export const ART_LIBRARY_FORMAT = 'nemesis.art-library/1';
export const RUNTIME_LIBRARY_FORMAT = 'nemesis.asset-library/1';

export const ART_SOURCES = Object.freeze(['code-drawn', 'krea', 'external']);

/** Reglas de ancla admitidas cuando no hay coordenada por recurso. */
export const ANCHOR_RULES = Object.freeze([
  'none',
  'bottom-center',
  'top-left',
  'center',
  'pending',
]);

export const ENTRY_FIELDS = Object.freeze([
  'assetId',
  'name',
  'category',
  'source',
  'review',
  'render',
  'variants',
  'animations',
  'dependencies',
  'files',
  'notes',
]);

const RENDER_FIELDS = Object.freeze([
  'projection',
  'anchor',
  'anchorRule',
  'footprint',
  'footprintSource',
]);

function finding(code, severity, message) {
  return { code, severity, message };
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseArtLibrary(value) {
  if (!isPlainObject(value) || value.format !== ART_LIBRARY_FORMAT) {
    return { ok: false, findings: [finding('INVALID_ART_LIBRARY', 'error', 'formato inválido')] };
  }
  if (!Array.isArray(value.entries)) {
    return {
      ok: false,
      findings: [finding('INVALID_ART_LIBRARY', 'error', 'entries debe ser lista')],
    };
  }
  return { ok: true, findings: [], library: value };
}

/**
 * Valida el manifiesto de arte contra el registro canónico de licencias.
 *
 * @param {object} library manifiesto `nemesis.art-library/1`
 * @param {{
 *   licenseRegistry: {assets: Array<object>},
 *   rootDir: string,
 *   animationIds?: Set<string>,
 *   requireFiles?: boolean
 * }} options
 */
export function validateArtLibrary(library, options) {
  const findings = [];
  const parsed = parseArtLibrary(library);
  if (!parsed.ok) return parsed.findings;
  const { licenseRegistry, rootDir } = options;
  const licenseById = new Map(
    (licenseRegistry?.assets ?? []).map((asset) => [asset.assetId, asset]),
  );
  const animationIds =
    options.animationIds ??
    collectAnimationIds(rootDir ? join(rootDir, 'assets/animations') : null);
  const seen = new Set();

  for (const [index, entry] of library.entries.entries()) {
    const at = `entries[${index}]`;
    if (!isPlainObject(entry)) {
      findings.push(finding('INVALID_ART_ENTRY', 'error', `${at} no es un objeto`));
      continue;
    }
    for (const key of Object.keys(entry)) {
      if (!ENTRY_FIELDS.includes(key)) {
        findings.push(finding('UNKNOWN_ART_FIELD', 'error', `${at}.${key} no está en el contrato`));
      }
    }
    if (typeof entry.assetId !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(entry.assetId)) {
      findings.push(finding('INVALID_ASSET_ID', 'error', `${at}.assetId debe ser kebab-case`));
      continue;
    }
    if (seen.has(entry.assetId)) {
      findings.push(finding('DUPLICATE_ASSET_ID', 'error', `assetId duplicado: ${entry.assetId}`));
    }
    seen.add(entry.assetId);
    if (!licenseById.has(entry.assetId)) {
      findings.push(
        finding(
          'UNREGISTERED_ASSET',
          'error',
          `${entry.assetId} no existe en ${'tools/world-content/content/assets/registry.json'}`,
        ),
      );
    }
    if (!IMAGE_CATEGORIES.includes(entry.category)) {
      findings.push(finding('INVALID_ART_CATEGORY', 'error', `${at}.category inválida`));
    }
    if (!ART_SOURCES.includes(entry.source)) {
      findings.push(finding('INVALID_ART_SOURCE', 'error', `${at}.source inválida`));
    }
    if (!REVIEW_STATUSES.includes(entry.review)) {
      findings.push(finding('INVALID_REVIEW_STATUS', 'error', `${at}.review inválida`));
    }
    if (typeof entry.name !== 'string' || entry.name.trim() === '') {
      findings.push(finding('MISSING_ART_NAME', 'error', `${at}.name es obligatorio`));
    }

    const render = entry.render;
    if (!isPlainObject(render)) {
      findings.push(finding('MISSING_RENDER', 'error', `${at}.render es obligatorio`));
    } else {
      for (const key of Object.keys(render)) {
        if (!RENDER_FIELDS.includes(key)) {
          findings.push(
            finding('UNKNOWN_RENDER_FIELD', 'error', `${at}.render.${key} no está en el contrato`),
          );
        }
      }
      if (render.projection !== APPROVED_PROJECTION) {
        findings.push(
          finding(
            'UNAPPROVED_PROJECTION',
            'error',
            `${at}.render.projection debe ser ${APPROVED_PROJECTION}`,
          ),
        );
      }
      const hasAnchor = Array.isArray(render.anchor);
      const hasRule = ANCHOR_RULES.includes(render.anchorRule);
      if (hasAnchor && hasRule) {
        findings.push(finding('ANCHOR_AMBIGUOUS', 'error', `${at} declara anchor y anchorRule`));
      }
      if (!hasAnchor && !hasRule) {
        findings.push(finding('ANCHOR_MISSING', 'error', `${at} necesita anchor o anchorRule`));
      }
      if (hasAnchor) {
        if (render.anchor.length !== 2 || !render.anchor.every(Number.isInteger)) {
          findings.push(finding('INVALID_ANCHOR', 'error', `${at}.render.anchor debe ser [x, y]`));
        }
      }
      if (hasRule && render.anchorRule === 'pending') {
        findings.push(finding('ANCHOR_PENDING', 'warning', `${at} no tiene ancla definida`));
      }
      if (render.footprint !== null && render.footprint !== undefined) {
        if (
          !Array.isArray(render.footprint) ||
          render.footprint.length !== 2 ||
          !render.footprint.every((value) => Number.isInteger(value) && value > 0)
        ) {
          findings.push(finding('INVALID_FOOTPRINT', 'error', `${at}.render.footprint inválida`));
        }
      }
    }

    if (!Array.isArray(entry.variants)) {
      findings.push(finding('INVALID_VARIANTS', 'error', `${at}.variants debe ser lista`));
    } else {
      const variantIds = new Set();
      for (const variant of entry.variants) {
        if (!isPlainObject(variant) || typeof variant.id !== 'string') {
          findings.push(finding('INVALID_VARIANT', 'error', `${at} variante malformada`));
          continue;
        }
        if (variantIds.has(variant.id)) {
          findings.push(
            finding('DUPLICATE_VARIANT_ID', 'error', `${at} variante duplicada ${variant.id}`),
          );
        }
        variantIds.add(variant.id);
        if (variant.file !== undefined) {
          const resolved = join(rootDir, variant.file);
          if (!existsSync(resolved)) {
            findings.push(
              finding(
                'VARIANT_FILE_MISSING',
                'error',
                `${at} variante sin archivo: ${variant.file}`,
              ),
            );
          }
        }
      }
    }

    if (!Array.isArray(entry.animations)) {
      findings.push(finding('INVALID_ANIMATIONS', 'error', `${at}.animations debe ser lista`));
    } else {
      for (const id of entry.animations) {
        if (!animationIds.has(id)) {
          findings.push(
            finding(
              'UNKNOWN_ANIMATION_REF',
              'error',
              `${at} referencia animación inexistente: ${id}`,
            ),
          );
        }
      }
    }

    if (!Array.isArray(entry.dependencies)) {
      findings.push(finding('INVALID_DEPENDENCIES', 'error', `${at}.dependencies debe ser lista`));
    } else {
      for (const dependency of entry.dependencies) {
        if (
          !seen.has(dependency) &&
          !library.entries.some((other) => other.assetId === dependency)
        ) {
          findings.push(
            finding('UNKNOWN_DEPENDENCY', 'error', `${at} depende de ${dependency}, que no existe`),
          );
        }
      }
    }

    if (!Array.isArray(entry.files)) {
      findings.push(finding('INVALID_FILES', 'error', `${at}.files debe ser lista`));
    } else {
      for (const file of entry.files) {
        if (!isPlainObject(file) || typeof file.path !== 'string') {
          findings.push(finding('INVALID_FILE_ENTRY', 'error', `${at} archivo malformado`));
          continue;
        }
        const resolved = join(rootDir, file.path);
        if (!existsSync(resolved)) {
          findings.push(finding('FILE_MISSING', 'error', `${at} ruta inexistente: ${file.path}`));
          continue;
        }
        if (file.sha256 !== undefined) {
          const actual = sha256(readFileSync(resolved));
          if (actual !== file.sha256) {
            findings.push(
              finding('FILE_HASH_MISMATCH', 'error', `${at} hash de ${file.path} no coincide`),
            );
          }
        }
        if (options.requireFiles === true && entry.files.length === 0) {
          findings.push(finding('FILES_REQUIRED', 'error', `${at} no declara archivos`));
        }
      }
    }

    // Coherencia entre la cola de arte y el registro de licencias.
    const registered = licenseById.get(entry.assetId);
    if (registered) {
      const license = registered.license ?? {};
      if (
        (registered.status === 'rejected' || license.status === 'rejected') &&
        entry.review === 'integrated'
      ) {
        findings.push(
          finding('REJECTED_BUT_INTEGRATED', 'error', `${entry.assetId} rechazado y en el motor`),
        );
      }
      if (entry.review === 'approved') {
        if (registered.status !== 'approved') {
          findings.push(
            finding(
              'APPROVED_BUT_REGISTRY_DRAFT',
              'error',
              `${entry.assetId} se marca aprobado en la cola pero su registro sigue en ${String(registered.status)}`,
            ),
          );
        }
        if (license.status !== 'verified' && license.status !== 'approved') {
          findings.push(
            finding(
              'APPROVED_WITHOUT_LICENSE',
              'error',
              `${entry.assetId} se marca aprobado pero su licencia no está verificada`,
            ),
          );
        }
        if (license.redistribution !== true) {
          findings.push(
            finding(
              'APPROVED_WITHOUT_REDISTRIBUTION',
              'error',
              `${entry.assetId} se marca aprobado pero la licencia no permite redistribución`,
            ),
          );
        }
        if (typeof license.file !== 'string' || license.file.length === 0) {
          findings.push(
            finding(
              'APPROVED_WITHOUT_LICENSE',
              'error',
              `${entry.assetId} se marca aprobado sin archivo de licencia`,
            ),
          );
        }
        if (!Array.isArray(entry.files) || entry.files.length === 0) {
          findings.push(
            finding(
              'APPROVED_WITHOUT_FILE',
              'error',
              `${entry.assetId} se marca aprobado sin archivo de imagen`,
            ),
          );
        }
      }
      if (entry.review === 'integrated' && entry.source === 'krea' && license.file === null) {
        findings.push(
          finding(
            'INTEGRATED_EXTERNAL_WITHOUT_FILE',
            'error',
            `${entry.assetId} viene de Krea y no tiene archivo registrado`,
          ),
        );
      }
      if (registered.kind === 'code-drawn-placeholder' && entry.review === 'approved') {
        findings.push(
          finding(
            'PLACEHOLDER_APPROVED',
            'error',
            `${entry.assetId} es placeholder y no puede aprobarse`,
          ),
        );
      }
    }
  }

  return findings;
}

function collectAnimationIds(directory) {
  const ids = new Set();
  if (!directory || !existsSync(directory)) return ids;
  for (const file of readdirSync(directory)) {
    if (!file.endsWith('.json')) continue;
    try {
      const manifest = JSON.parse(readFileSync(join(directory, file), 'utf8'));
      for (const animation of manifest.animations ?? []) {
        if (typeof animation.id === 'string') ids.add(animation.id);
      }
    } catch {
      // Un manifiesto ilegible se detecta al validarlo; aquí solo se recogen ids.
    }
  }
  return ids;
}

export function blockingArtFindings(findings) {
  return findings.filter((entry) => entry.severity === 'error');
}

/**
 * Bibliotecas derivadas por estado de revisión. Solo entran recursos que el
 * motor puede dibujar: `approved` (arte final) e `integrated` (placeholder
 * conectado). Un recurso `pending_review` no llega al juego.
 */
export function buildRuntimeLibrary(library, options = {}) {
  const playable = new Set(['approved', 'integrated']);
  const entries = library.entries
    .filter((entry) => playable.has(entry.review))
    .map((entry) => {
      const texture =
        entry.source === 'code-drawn'
          ? { type: 'code-drawn', key: entry.assetId }
          : entry.files.length > 0 && entry.files[0].path.endsWith('.json')
            ? { type: 'atlas', path: entry.files[0].path, frames: entry.animations ?? [] }
            : { type: 'image', path: entry.files[0]?.path ?? null };
      return {
        assetId: entry.assetId,
        name: entry.name,
        category: entry.category,
        review: entry.review,
        texture,
        anchor: entry.render.anchor ?? null,
        anchorRule: entry.render.anchorRule ?? null,
        footprint: entry.render.footprint ?? null,
        variants: entry.variants.map((variant) => variant.id),
        animations: [...entry.animations],
        dependencies: [...entry.dependencies],
      };
    })
    .sort((left, right) => left.assetId.localeCompare(right.assetId));

  const body = {
    format: RUNTIME_LIBRARY_FORMAT,
    contentVersion: options.contentVersion ?? library.version ?? '1.0.0',
    sourceLibraryHash: contentHash(library),
    note: 'Generado por tools/assets/cli.mjs. No editar a mano. Solo recursos approved/integrated.',
    entries,
  };
  return { ...body, contentHash: contentHash(body) };
}

export function serializeRuntimeLibrary(bundle) {
  return `${canonicalJson(bundle)}\n`;
}

/** Texto canónico del manifiesto para comparaciones de deriva. */
export function serializeArtLibrary(library) {
  return `${JSON.stringify(library, null, 2)}\n`;
}
