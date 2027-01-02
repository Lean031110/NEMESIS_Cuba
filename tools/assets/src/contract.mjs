/**
 * Contrato de entrega con el agente artístico externo (Krea).
 *
 * El contrato es la frontera entre producción artística y biblioteca técnica:
 * nada entra al juego sin pasar por este validador y por `analyzePng`.
 *
 * Reglas de honestidad técnica (docs/art/ASSET_PIPELINE.md):
 * - Un dato que Krea no entregue se registra como `null` y como pendiente.
 *   El pipeline puede *sugerir* un ancla, pero nunca la declara aprobada.
 * - La proyección aprobada es la de doc 24 §2 (2D cenital oblicua 3/4). Una
 *   entrega isométrica o en otra perspectiva se rechaza.
 * - Las rutas de imagen son relativas a la carpeta de la entrega. Se prohíben
 *   rutas absolutas y `..` para que un lote no pueda leer fuera de su carpeta.
 */
import { IMAGE_CATEGORIES } from './analyze.mjs';

export const DELIVERY_FORMAT = 'nemesis.krea-delivery/1';

/** Cola de revisión de arte (docs/art/VISUAL_QA.md). */
export const REVIEW_STATUSES = Object.freeze([
  'pending_review',
  'waiting_for_krea_art',
  'approved',
  'needs_revision',
  'rejected',
  'integrated',
]);

export const LICENSE_STATUSES = Object.freeze(['pending_verification', 'verified', 'rejected']);

/** Proyección única aprobada: 2D top-down oblicua 3/4, no isométrica. */
export const APPROVED_PROJECTION = 'top_down_oblique_3_4';

export const DELIVERY_FIELDS = Object.freeze([
  'format',
  'id',
  'name',
  'category',
  'source',
  'status',
  'image',
  'license',
  'provenance',
  'styleReference',
  'dimensions',
  'render',
  'variants',
  'animations',
  'notes',
]);

const RENDER_FIELDS = Object.freeze(['projection', 'anchor', 'footprint']);
const PROVENANCE_FIELDS = Object.freeze(['author', 'originUrl', 'licenseId', 'licenseFile']);
const VARIANT_FIELDS = Object.freeze(['id', 'image', 'description']);
const ID_PATTERN = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;

function finding(code, severity, message, detail = undefined) {
  return detail === undefined ? { code, severity, message } : { code, severity, message, detail };
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeRelativePath(value) {
  if (typeof value !== 'string' || value.trim() === '') return false;
  if (value.startsWith('/') || value.startsWith('\\')) return false;
  if (/^[a-zA-Z]:/.test(value)) return false;
  return !value.split(/[\\/]/).includes('..');
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

/**
 * Valida una entrega y enumera los datos técnicos que faltan.
 *
 * @returns {{ok:boolean, findings:Array, delivery:object|null, pendingFields:string[], suggestions:object}}
 */
export function parseDelivery(value) {
  const findings = [];
  const pendingFields = [];
  const suggestions = {};

  if (!isPlainObject(value)) {
    return {
      ok: false,
      findings: [finding('MALFORMED_DELIVERY', 'error', 'la entrega debe ser un objeto JSON')],
      delivery: null,
      pendingFields,
      suggestions,
    };
  }

  for (const key of Object.keys(value)) {
    if (!DELIVERY_FIELDS.includes(key)) {
      findings.push(
        finding('UNKNOWN_DELIVERY_FIELD', 'error', `campo no previsto en el contrato: ${key}`),
      );
    }
  }

  if (value.format !== DELIVERY_FORMAT) {
    findings.push(
      finding(
        'INVALID_DELIVERY_FORMAT',
        'error',
        `format debe ser ${DELIVERY_FORMAT} (recibido: ${String(value.format)})`,
      ),
    );
  }

  if (typeof value.id !== 'string' || !ID_PATTERN.test(value.id)) {
    findings.push(
      finding(
        'INVALID_DELIVERY_ID',
        'error',
        'id debe ser minúsculas con puntos, guiones o guiones bajos (ej. nem.building.house_001)',
      ),
    );
  } else if (!value.id.startsWith('nem.')) {
    findings.push(
      finding('DELIVERY_ID_NAMESPACE', 'warning', 'los ids del proyecto usan el prefijo nem.'),
    );
  }

  if (typeof value.name !== 'string' || value.name.trim() === '') {
    findings.push(finding('MISSING_DELIVERY_NAME', 'error', 'name es obligatorio'));
  }
  if (!IMAGE_CATEGORIES.includes(value.category)) {
    findings.push(
      finding(
        'INVALID_DELIVERY_CATEGORY',
        'error',
        `category debe ser una de: ${IMAGE_CATEGORIES.join(', ')}`,
      ),
    );
  }
  if (value.source !== 'krea') {
    findings.push(
      finding('INVALID_DELIVERY_SOURCE', 'error', "source debe ser 'krea' para este contrato"),
    );
  }
  if (!REVIEW_STATUSES.includes(value.status)) {
    findings.push(
      finding(
        'INVALID_REVIEW_STATUS',
        'error',
        `status debe ser uno de: ${REVIEW_STATUSES.join(', ')}`,
      ),
    );
  }
  if (!isSafeRelativePath(value.image)) {
    findings.push(
      finding(
        'INVALID_IMAGE_PATH',
        'error',
        'image debe ser un archivo relativo dentro de la entrega',
      ),
    );
  }
  if (!LICENSE_STATUSES.includes(value.license)) {
    findings.push(
      finding(
        'INVALID_LICENSE_STATUS',
        'error',
        `license debe ser uno de: ${LICENSE_STATUSES.join(', ')}`,
      ),
    );
  }
  if (!isPlainObject(value.provenance)) {
    findings.push(
      finding(
        'MISSING_PROVENANCE',
        'error',
        'provenance es obligatorio: autor, URL de origen y licencia exacta (doc 21 §2)',
      ),
    );
  } else {
    for (const key of Object.keys(value.provenance)) {
      if (!PROVENANCE_FIELDS.includes(key)) {
        findings.push(
          finding('UNKNOWN_PROVENANCE_FIELD', 'error', `campo no previsto en provenance: ${key}`),
        );
      }
    }
    if (typeof value.provenance.author !== 'string' || value.provenance.author.trim() === '') {
      findings.push(finding('MISSING_AUTHOR', 'error', 'provenance.author es obligatorio'));
    }
    if (
      typeof value.provenance.originUrl !== 'string' ||
      !/^https:\/\//.test(value.provenance.originUrl)
    ) {
      findings.push(
        finding('MISSING_ORIGIN_URL', 'error', 'provenance.originUrl debe ser una URL https'),
      );
    }
    if (
      typeof value.provenance.licenseId !== 'string' ||
      value.provenance.licenseId.trim() === ''
    ) {
      findings.push(finding('MISSING_LICENSE_ID', 'error', 'provenance.licenseId es obligatorio'));
    }
    if (
      value.provenance.licenseFile !== undefined &&
      !isSafeRelativePath(value.provenance.licenseFile)
    ) {
      findings.push(
        finding('INVALID_LICENSE_FILE', 'error', 'provenance.licenseFile no es una ruta segura'),
      );
    }
  }
  if (typeof value.styleReference !== 'string' || value.styleReference.trim() === '') {
    findings.push(
      finding(
        'MISSING_STYLE_REFERENCE',
        'error',
        'styleReference es obligatorio: enlaza la entrada de la biblia artística que justifica el recurso',
      ),
    );
  }

  if (value.dimensions !== null && value.dimensions !== undefined) {
    if (
      !Array.isArray(value.dimensions) ||
      value.dimensions.length !== 2 ||
      !value.dimensions.every(isPositiveInteger)
    ) {
      findings.push(
        finding(
          'INVALID_DIMENSIONS',
          'error',
          'dimensions debe ser [ancho, alto] en píxeles o null',
        ),
      );
    }
  } else {
    pendingFields.push('dimensions');
  }

  const render = value.render;
  if (!isPlainObject(render)) {
    findings.push(finding('MISSING_RENDER_BLOCK', 'error', 'render es obligatorio'));
  } else {
    for (const key of Object.keys(render)) {
      if (!RENDER_FIELDS.includes(key)) {
        findings.push(
          finding('UNKNOWN_RENDER_FIELD', 'error', `campo no previsto en render: ${key}`),
        );
      }
    }
    if (render.projection !== APPROVED_PROJECTION) {
      findings.push(
        finding(
          'UNAPPROVED_PROJECTION',
          'error',
          `projection debe ser ${APPROVED_PROJECTION}; otra perspectiva rompe VIS-001 y doc 24 §2`,
        ),
      );
    }
    if (render.anchor === null || render.anchor === undefined) {
      pendingFields.push('render.anchor');
    } else if (
      !Array.isArray(render.anchor) ||
      render.anchor.length !== 2 ||
      !render.anchor.every(Number.isInteger)
    ) {
      findings.push(
        finding('INVALID_ANCHOR', 'error', 'render.anchor debe ser [x, y] enteros o null'),
      );
    } else if (
      render.anchor[0] < 0 ||
      render.anchor[1] < 0 ||
      (Array.isArray(value.dimensions) &&
        (render.anchor[0] > value.dimensions[0] || render.anchor[1] > value.dimensions[1]))
    ) {
      findings.push(
        finding('ANCHOR_OUT_OF_BOUNDS', 'error', 'render.anchor cae fuera de la imagen declarada'),
      );
    }
    if (render.footprint === null || render.footprint === undefined) {
      pendingFields.push('render.footprint');
    } else if (
      !Array.isArray(render.footprint) ||
      render.footprint.length !== 2 ||
      !render.footprint.every(isPositiveInteger)
    ) {
      findings.push(
        finding(
          'INVALID_FOOTPRINT',
          'error',
          'render.footprint debe ser [ancho, alto] en celdas o null',
        ),
      );
    }
  }

  const variants = value.variants ?? [];
  if (!Array.isArray(variants)) {
    findings.push(finding('INVALID_VARIANTS', 'error', 'variants debe ser una lista'));
  } else {
    const seen = new Set();
    for (const [index, variant] of variants.entries()) {
      if (!isPlainObject(variant)) {
        findings.push(finding('INVALID_VARIANT', 'error', `variants[${index}] no es un objeto`));
        continue;
      }
      for (const key of Object.keys(variant)) {
        if (!VARIANT_FIELDS.includes(key)) {
          findings.push(
            finding(
              'UNKNOWN_VARIANT_FIELD',
              'error',
              `variants[${index}].${key} no está en el contrato`,
            ),
          );
        }
      }
      if (typeof variant.id !== 'string' || !ID_PATTERN.test(variant.id)) {
        findings.push(
          finding('INVALID_VARIANT_ID', 'error', `variants[${index}].id debe ser un slug estable`),
        );
      } else if (seen.has(variant.id)) {
        findings.push(
          finding('DUPLICATE_VARIANT_ID', 'error', `variante duplicada: ${variant.id}`),
        );
      } else {
        seen.add(variant.id);
      }
      if (!isSafeRelativePath(variant.image)) {
        findings.push(
          finding(
            'INVALID_VARIANT_IMAGE',
            'error',
            `variants[${index}].image no es una ruta segura`,
          ),
        );
      }
    }
  }

  const animations = value.animations ?? [];
  if (
    !Array.isArray(animations) ||
    animations.some((entry) => typeof entry !== 'string' || !ID_PATTERN.test(entry))
  ) {
    findings.push(
      finding(
        'INVALID_ANIMATION_REF',
        'error',
        'animations debe ser una lista de ids de animación',
      ),
    );
  }

  const ok = !findings.some((entry) => entry.severity === 'error');
  return {
    ok,
    findings,
    delivery: ok ? normalizeDelivery(value) : null,
    pendingFields,
    suggestions,
  };
}

function normalizeDelivery(value) {
  return {
    format: value.format,
    id: value.id,
    name: value.name.trim(),
    category: value.category,
    source: value.source,
    status: value.status,
    image: value.image,
    license: value.license,
    provenance: {
      author: value.provenance.author.trim(),
      originUrl: value.provenance.originUrl,
      licenseId: value.provenance.licenseId,
      licenseFile: value.provenance.licenseFile ?? null,
    },
    styleReference: value.styleReference.trim(),
    dimensions: value.dimensions ?? null,
    render: {
      projection: value.render.projection,
      anchor: value.render.anchor ?? null,
      footprint: value.render.footprint ?? null,
    },
    variants: (value.variants ?? []).map((variant) => ({
      id: variant.id,
      image: variant.image,
      description: variant.description ?? null,
    })),
    animations: value.animations ?? [],
    notes: value.notes ?? null,
  };
}

/**
 * Sugerencia técnica de ancla a partir del contenido visible.
 *
 * Se publica como sugerencia (`suggested: true`) y requiere confirmación
 * humana o de Krea: el pipeline no escribe `render.anchor`.
 */
export function suggestAnchor(alphaBounds) {
  if (alphaBounds === null) return null;
  return {
    anchor: [alphaBounds.x + Math.floor(alphaBounds.width / 2), alphaBounds.y + alphaBounds.height],
    suggested: true,
    basis: 'centro inferior de la caja de contenido visible',
  };
}

/** Sugerencia de huella en celdas, solo cuando el recurso ocupa suelo. */
export function suggestFootprint(alphaBounds, category, tilePx = 16) {
  if (alphaBounds === null) return null;
  if (!['prop', 'vegetation', 'vehicle'].includes(category)) return null;
  return {
    footprint: [
      Math.max(1, Math.ceil(alphaBounds.width / tilePx)),
      Math.max(1, Math.ceil(alphaBounds.height / tilePx)),
    ],
    suggested: true,
    basis: `caja de contenido dividida por la rejilla de ${tilePx}px`,
  };
}

/** Comprueba la coherencia entre los datos declarados y la imagen real. */
export function compareDeclaredToActual(delivery, stats) {
  const findings = [];
  if (Array.isArray(delivery.dimensions)) {
    if (delivery.dimensions[0] !== stats.width || delivery.dimensions[1] !== stats.height) {
      findings.push(
        finding(
          'DECLARED_DIMENSIONS_MISMATCH',
          'error',
          `Krea declaró ${delivery.dimensions.join('x')} y la imagen mide ${stats.width}x${stats.height}`,
        ),
      );
    }
  }
  const anchor = delivery.render.anchor;
  if (Array.isArray(anchor)) {
    if (anchor[0] > stats.width || anchor[1] > stats.height || anchor[0] < 0 || anchor[1] < 0) {
      findings.push(
        finding('ANCHOR_OUT_OF_IMAGE', 'error', 'el ancla declarada cae fuera de la imagen real'),
      );
    } else if (stats.alphaBounds) {
      const { x, y, width, height } = stats.alphaBounds;
      const inside =
        anchor[0] >= x - 1 &&
        anchor[0] <= x + width + 1 &&
        anchor[1] >= y - 1 &&
        anchor[1] <= y + height + 8;
      if (!inside) {
        findings.push(
          finding(
            'ANCHOR_SUSPICIOUS',
            'warning',
            'el ancla declarada está lejos del contenido visible; revisar pivote',
          ),
        );
      }
    }
  }
  return findings;
}
