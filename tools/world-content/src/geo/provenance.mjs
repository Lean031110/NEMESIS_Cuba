// Procedencia y licencias de los datos geográficos.
//
// Regla del proyecto: ningún conjunto de datos entra sin identificar organismo,
// URL, fecha de consulta, licencia, atribución, CRS original y limitaciones.
// Los datos oficiales, los comunitarios y los sintéticos se registran por
// separado y nunca se presentan como equivalentes.
//
// Este módulo no decide por el propietario: clasifica y avisa. Una licencia con
// obligación de compartir igual (share-alike) no es compatible con redistribuir
// una base derivada bajo los términos reservados del juego sin publicar esa
// base bajo la misma licencia. El registro lo marca como bloqueante para
// producción y deja la decisión documentada.

export const SOURCE_KINDS = Object.freeze(['official', 'community', 'synthetic']);

// Estados explícitos de evidencia. Los datos sintéticos son TEST_ONLY y no
// pueden entrar en producción. Una fuente comunitaria sin contraste oficial
// queda PENDING_SOURCE_VALIDATION hasta que el propietario acepte la evidencia.
export const SOURCE_VALIDATION_STATES = Object.freeze({
  TEST_ONLY: 'TEST_ONLY',
  PENDING_SOURCE_VALIDATION: 'PENDING_SOURCE_VALIDATION',
  VALIDATED: 'VALIDATED',
});

export const LICENSE_REGISTRY = Object.freeze({
  'ODbL-1.0': Object.freeze({
    id: 'ODbL-1.0',
    name: 'Open Database License 1.0',
    url: 'https://opendatacommons.org/licenses/odbl/1-0/',
    attributionRequired: true,
    shareAlike: true,
    allowsRedistribution: true,
    allowsProprietaryDerivative: false,
    note: 'La base derivada debe ofrecerse bajo ODbL; los mapas producidos pueden licenciarse aparte.',
  }),
  'CC-BY-4.0': Object.freeze({
    id: 'CC-BY-4.0',
    name: 'Creative Commons Attribution 4.0',
    url: 'https://creativecommons.org/licenses/by/4.0/',
    attributionRequired: true,
    shareAlike: false,
    allowsRedistribution: true,
    allowsProprietaryDerivative: true,
    note: 'Requiere atribución visible y enlace a la licencia.',
  }),
  'CC-BY-SA-4.0': Object.freeze({
    id: 'CC-BY-SA-4.0',
    name: 'Creative Commons Attribution-ShareAlike 4.0',
    url: 'https://creativecommons.org/licenses/by-sa/4.0/',
    attributionRequired: true,
    shareAlike: true,
    allowsRedistribution: true,
    allowsProprietaryDerivative: false,
    note: 'La obra derivada debe compartirse bajo la misma licencia.',
  }),
  'CC0-1.0': Object.freeze({
    id: 'CC0-1.0',
    name: 'Creative Commons Zero 1.0',
    url: 'https://creativecommons.org/publicdomain/zero/1.0/',
    attributionRequired: false,
    shareAlike: false,
    allowsRedistribution: true,
    allowsProprietaryDerivative: true,
    note: 'Dedicación al dominio público; la atribución es cortesía, no obligación.',
  }),
  'public-domain': Object.freeze({
    id: 'public-domain',
    name: 'Dominio público',
    url: null,
    attributionRequired: false,
    shareAlike: false,
    allowsRedistribution: true,
    allowsProprietaryDerivative: true,
    note: 'Verificar caso por caso: «dominio público» no es una licencia única.',
  }),
  'official-permission-required': Object.freeze({
    id: 'official-permission-required',
    name: 'Cartografía oficial con permiso por obtener',
    url: null,
    attributionRequired: true,
    shareAlike: false,
    allowsRedistribution: false,
    allowsProprietaryDerivative: false,
    note: 'No se redistribuye ni se usa en producción hasta autorización escrita del organismo.',
  }),
  proprietary: Object.freeze({
    id: 'proprietary',
    name: 'Licencia privada del titular',
    url: null,
    attributionRequired: false,
    shareAlike: false,
    allowsRedistribution: false,
    allowsProprietaryDerivative: true,
    note: 'Contenido propio; no se mezcla con datos de terceros sin registrar procedencia.',
  }),
});

const REQUIRED_FIELDS = [
  'id',
  'name',
  'publisher',
  'url',
  'accessedAt',
  'license',
  'originalCrs',
  'coverage',
  'limitations',
];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function finding(severity, code, path, message) {
  return { severity, code, path, message };
}

/**
 * Valida el inventario de fuentes de un paquete.
 *
 * @param {Array<object>} sources
 * @param {{ path?: string, productionMode?: boolean }} [options]
 *   `productionMode` convierte los avisos de licencia en errores.
 */
export function validateSources(sources, options = {}) {
  const { path = 'sources', productionMode = false } = options;
  const findings = [];
  if (!Array.isArray(sources) || sources.length === 0) {
    return [finding('error', 'SOURCES_MISSING', path, 'el paquete debe declarar sus fuentes')];
  }
  const seen = new Set();
  sources.forEach((source, index) => {
    const at = `${path}[${index}]`;
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      findings.push(finding('error', 'SOURCE_MALFORMED', at, 'la fuente debe ser un objeto'));
      return;
    }
    for (const field of REQUIRED_FIELDS) {
      const value = source[field];
      if (value === undefined || value === null || value === '') {
        findings.push(
          finding('error', 'SOURCE_FIELD_MISSING', `${at}.${field}`, `falta el campo ${field}`),
        );
      }
    }
    if (typeof source.id === 'string') {
      if (seen.has(source.id)) {
        findings.push(
          finding('error', 'SOURCE_DUPLICATE_ID', `${at}.id`, `id duplicado ${source.id}`),
        );
      }
      seen.add(source.id);
    }
    if (!SOURCE_KINDS.includes(source.kind)) {
      findings.push(
        finding(
          'error',
          'SOURCE_KIND_INVALID',
          `${at}.kind`,
          `kind debe ser uno de ${SOURCE_KINDS.join(', ')}`,
        ),
      );
    }
    if (source.accessedAt && !ISO_DATE.test(String(source.accessedAt))) {
      findings.push(
        finding(
          'error',
          'SOURCE_DATE_INVALID',
          `${at}.accessedAt`,
          'accessedAt debe ser YYYY-MM-DD',
        ),
      );
    }
    if (source.updatedAt && !ISO_DATE.test(String(source.updatedAt))) {
      findings.push(
        finding('error', 'SOURCE_DATE_INVALID', `${at}.updatedAt`, 'updatedAt debe ser YYYY-MM-DD'),
      );
    }
    const license =
      typeof source.license === 'string' && Object.hasOwn(LICENSE_REGISTRY, source.license)
        ? LICENSE_REGISTRY[source.license]
        : undefined;
    if (!license) {
      findings.push(
        finding(
          'error',
          'SOURCE_LICENSE_UNKNOWN',
          `${at}.license`,
          `licencia no registrada: ${String(source.license)}`,
        ),
      );
      return;
    }
    if (license.attributionRequired && !source.attribution) {
      findings.push(
        finding(
          'error',
          'SOURCE_ATTRIBUTION_MISSING',
          `${at}.attribution`,
          `la licencia ${license.id} exige atribución`,
        ),
      );
    }
    if (!license.allowsRedistribution) {
      findings.push(
        finding(
          productionMode ? 'error' : 'warning',
          'SOURCE_REDISTRIBUTION_FORBIDDEN',
          `${at}.license`,
          `la licencia ${license.id} no permite redistribuir el dato`,
        ),
      );
    }
    if (license.shareAlike) {
      findings.push(
        finding(
          productionMode ? 'error' : 'warning',
          'SOURCE_SHARE_ALIKE',
          `${at}.license`,
          `la licencia ${license.id} obliga a compartir igual la base derivada; ` +
            'requiere decisión del propietario antes de producción',
        ),
      );
    }
    if (source.kind === 'synthetic' && productionMode) {
      findings.push(
        finding(
          'error',
          'SOURCE_SYNTHETIC_IN_PRODUCTION',
          `${at}.kind`,
          `dato sintético ${SOURCE_VALIDATION_STATES.TEST_ONLY}: no puede usarse en producción`,
        ),
      );
    }
    if (source.kind === 'community' && source.checkedAgainstOfficialSource !== true) {
      findings.push(
        finding(
          productionMode ? 'error' : 'warning',
          'SOURCE_NOT_CHECKED',
          `${at}.checkedAgainstOfficialSource`,
          `la fuente comunitaria no se ha contrastado con una fuente oficial ` +
            `(${SOURCE_VALIDATION_STATES.PENDING_SOURCE_VALIDATION})`,
        ),
      );
    }
    if (!Array.isArray(source.transformations)) {
      findings.push(
        finding(
          'warning',
          'SOURCE_TRANSFORMATIONS_UNDECLARED',
          `${at}.transformations`,
          'declara las transformaciones aplicadas (aunque sea un arreglo vacío)',
        ),
      );
    }
  });
  return findings;
}

/** Atribución legible para mostrar en el juego y en los informes. */
export function attributionText(sources) {
  const parts = [];
  for (const source of sources ?? []) {
    const license =
      typeof source.license === 'string' && Object.hasOwn(LICENSE_REGISTRY, source.license)
        ? LICENSE_REGISTRY[source.license]
        : undefined;
    if (!license?.attributionRequired) continue;
    const text = source.attribution ?? source.name ?? source.id;
    if (!parts.includes(text)) parts.push(text);
  }
  return parts.join(' · ');
}

/**
 * Comprueba que cada elemento de datos declara una fuente registrada.
 * La procedencia no se hereda por posición: se guarda por registro.
 */
export function validateFeatureProvenance(features, sources, options = {}) {
  const { path = 'features' } = options;
  const ids = new Set((sources ?? []).map((source) => source.id));
  const findings = [];
  features.forEach((feature, index) => {
    const at = `${path}[${index}]`;
    if (!ids.has(feature?.sourceId)) {
      findings.push(
        finding(
          'error',
          'FEATURE_SOURCE_UNKNOWN',
          `${at}.sourceId`,
          `la fuente ${String(feature?.sourceId)} no está registrada`,
        ),
      );
    }
    if (!feature?.dataProvenance) {
      findings.push(
        finding(
          'error',
          'FEATURE_PROVENANCE_MISSING',
          `${at}.dataProvenance`,
          'cada elemento debe declarar dataProvenance',
        ),
      );
    }
  });
  return findings;
}

/** Resumen de licencias para el informe de cobertura. */
export function summarizeLicenses(sources) {
  const counts = new Map();
  for (const source of sources ?? []) {
    counts.set(source.license, (counts.get(source.license) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([license, count]) => ({ license, count }));
}
