/**
 * Autorización de derechos del titular, separada de la aceptación visual y de
 * la elegibilidad de distribución.
 *
 * El registro conserva dos fuentes independientes: el grant de permisos del
 * titular y la declaración de procedencia con los SHA-256 originales. Un
 * recurso solo recibe rights-cleared si su identidad coincide con la
 * declaración (ruta, formato, SHA-256 real, proveedor y procedencia), si su
 * fuente parent es uno de los ocho originales autorizados y si la
 * transformación declarada coincide con los metadatos del atlas y con el
 * productor. La autorización no abre por sí sola el gate de distribución.
 */
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

export const OWNER_RIGHTS_FILE = 'tools/assets-gallery/owner-rights-authorizations.json';
const OWNER_RIGHTS_PATH = fileURLToPath(
  new URL('./owner-rights-authorizations.json', import.meta.url),
);
export const OWNER_RIGHTS_SCHEMA = 'nemesis.owner-rights-authorizations/2';
export const OWNER_RIGHTS_EVIDENCE_SCHEMA = 'nemesis.asset-rights-evidence/1';
export const OWNER_RIGHTS_STATUS = 'rights-cleared';
export const OWNER_RIGHTS_REPOSITORY = 'Lean031110/NEMESIS_Cuba';
export const OWNER_RIGHTS_PULL_REQUEST = 122;

/** Las dos capas de evidencia no son intercambiables ni sustituibles. */
export const OWNER_RIGHTS_SOURCES = Object.freeze({
  rightsGrant: Object.freeze({
    role: 'authoritative-permissions',
    commentId: 8236350541,
    url: `https://github.com/${OWNER_RIGHTS_REPOSITORY}/pull/${OWNER_RIGHTS_PULL_REQUEST}#issuecomment-8236350541`,
    label: 'fuente de derechos',
  }),
  provenanceDeclaration: Object.freeze({
    role: 'procedural-provenance-and-source-hashes',
    commentId: 8236571736,
    url: `https://github.com/${OWNER_RIGHTS_REPOSITORY}/pull/${OWNER_RIGHTS_PULL_REQUEST}#issuecomment-8236571736`,
    label: 'declaración de procedencia',
  }),
});

const REQUIRED_GRANTS = [
  'reproduce',
  'modify',
  'adapt',
  'optimize',
  'combine',
  'distribute-embedded',
];
const FORBIDDEN_GRANTS = ['standalone-redistribution', 'ai-training'];

/**
 * Inventario canónico del comentario 8236571736. Se replica aquí para que una
 * edición del JSON no pueda redefinir en silencio la fuente autorizada.
 */
export const OWNER_RIGHTS_ORIGINAL_SOURCES = Object.freeze({
  'buildings-community-v002': Object.freeze({
    file: 'assets/generated/buildings/community-prefabs-v002.png',
    sha256: 'a48418379519526cbaad6faf5e608708092745607482ea698236c136d380efc6',
  }),
  'characters-citizens-v002': Object.freeze({
    file: 'assets/generated/characters/citizens-atlas-v002.png',
    sha256: 'd50a5fb13c1512f3404c0a688665ddcbe74622f4712dbcd6fcab5c38fe62aa39',
  }),
  'effects-ambient-v001': Object.freeze({
    file: 'assets/generated/effects/ambient-fx-v001.png',
    sha256: '63d2fb1c33e30466bf9fd0583826b183b1379ad64605021303111e2ffd707945',
  }),
  'interiors-furniture-v001': Object.freeze({
    file: 'assets/generated/interiors/furniture-atlas-v001.png',
    sha256: '8c876a669051b1f4d4c8449e65c038078393fa473e2f9357e528738e15196008',
  }),
  'props-urban-v002': Object.freeze({
    file: 'assets/generated/props/urban-props-v002.png',
    sha256: '1e210921d39dcbc2697c7bdf919ccb1bf63f52edf2c3d7497e0c22f7df7f7b03',
  }),
  'terrain-caribbean-v002': Object.freeze({
    file: 'assets/generated/tilesets/caribbean-terrain-v002.png',
    sha256: 'd09002ecfd976c9d31a02a9c11bb918a807c413ddecf9888e74157bb4e17fab1',
  }),
  'ui-icons-v001': Object.freeze({
    file: 'assets/generated/ui/icons-v001.png',
    sha256: 'a587b217aca0178cd93fc301c2d5c547028512a571e35cb9b0632f71c6f47476',
  }),
  'vehicles-cuban-v001': Object.freeze({
    file: 'assets/generated/vehicles/vehicles-v001.png',
    sha256: 'aa756a09d2dc17c05458b9e405c1f80b3b9f4a3092abb111640d1b5658423d95',
  }),
});

/** Transformaciones estables implementadas en tools/asset-production/produce.mjs. */
export const OWNER_RIGHTS_TRANSFORMS = Object.freeze({
  subsetCitizens: 'rows',
  subsetFlatAtlas: 'frames',
});

const SHA256 = /^[a-f0-9]{64}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function originalsList(originals) {
  return Object.entries(originals).map(([assetId, source]) => ({
    assetId,
    file: source.file,
    sha256: source.sha256,
  }));
}

/** Lee el registro canónico junto a este módulo; devuelve null si no existe. */
export function readOwnerRightsAuthorizations() {
  if (!existsSync(OWNER_RIGHTS_PATH)) return null;
  return JSON.parse(readFileSync(OWNER_RIGHTS_PATH, 'utf8'));
}

function isCanonicalSource(source, spec) {
  return (
    source !== null &&
    typeof source === 'object' &&
    !Array.isArray(source) &&
    source.role === spec.role &&
    source.kind === 'github-pull-request-comment' &&
    source.repository === OWNER_RIGHTS_REPOSITORY &&
    source.pullRequest === OWNER_RIGHTS_PULL_REQUEST &&
    source.commentId === spec.commentId &&
    source.url === spec.url
  );
}

function validateTransformationShape(transformation, id, errors) {
  if (
    transformation === null ||
    typeof transformation !== 'object' ||
    Array.isArray(transformation)
  ) {
    errors.push(`owner-rights: ${id} con transformación inválida`);
    return;
  }
  const kind = OWNER_RIGHTS_TRANSFORMS[transformation.name];
  if (kind === undefined) {
    errors.push(`owner-rights: ${id} transformación desconocida: ${String(transformation.name)}`);
    return;
  }
  const selection = transformation.selection;
  if (selection === null || typeof selection !== 'object' || Array.isArray(selection)) {
    errors.push(`owner-rights: ${id} con selección de transformación inválida`);
    return;
  }
  if (kind === 'rows') {
    if (
      !Number.isInteger(selection.startRow) ||
      selection.startRow < 0 ||
      !Number.isInteger(selection.rowCount) ||
      selection.rowCount < 1
    ) {
      errors.push(`owner-rights: ${id} con selección de filas inválida`);
    }
    return;
  }
  if (
    !Array.isArray(selection.frames) ||
    selection.frames.length === 0 ||
    selection.frames.some((frame) => !nonEmptyString(frame)) ||
    new Set(selection.frames).size !== selection.frames.length
  ) {
    errors.push(`owner-rights: ${id} con selección de frames inválida`);
  }
}

/** Comprueba la estructura formal del registro de autorizaciones. */
export function validateOwnerRightsAuthorizationsShape(
  record,
  { originals = OWNER_RIGHTS_ORIGINAL_SOURCES } = {},
) {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) {
    return ['owner-rights: el registro debe ser un objeto'];
  }
  const errors = [];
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
    errors.push('owner-rights: falta titular');
  }
  if (record.holder?.repositoryOwner !== true) {
    errors.push('owner-rights: el titular no está identificado como propietario');
  }

  const grantSpec = OWNER_RIGHTS_SOURCES.rightsGrant;
  const provenanceSpec = OWNER_RIGHTS_SOURCES.provenanceDeclaration;
  const grant = record.sources?.rightsGrant;
  const provenance = record.sources?.provenanceDeclaration;
  if (!isCanonicalSource(grant, grantSpec)) {
    errors.push(`owner-rights: ${grantSpec.label} (comentario ${grantSpec.commentId}) inválida`);
  } else {
    if (!Array.isArray(grant.grants)) {
      errors.push('owner-rights: el grant no enumera permisos');
    } else {
      for (const permission of REQUIRED_GRANTS) {
        if (!grant.grants.includes(permission)) {
          errors.push(`owner-rights: el grant no incluye ${permission}`);
        }
      }
      for (const permission of FORBIDDEN_GRANTS) {
        if (grant.grants.includes(permission)) {
          errors.push(`owner-rights: el grant no puede incluir ${permission}`);
        }
      }
    }
    const expectedIds = Object.keys(originals);
    if (JSON.stringify(grant.coveredAssetIds) !== JSON.stringify(expectedIds)) {
      errors.push('owner-rights: coveredAssetIds debe coincidir con los originales declarados');
    }
    if (
      !Array.isArray(grant.coveredButNotClearedHere) ||
      grant.coveredButNotClearedHere.some((id) => !nonEmptyString(id))
    ) {
      errors.push('owner-rights: coveredButNotClearedHere debe enumerar los SVG no aclarados');
    }
  }
  if (!isCanonicalSource(provenance, provenanceSpec)) {
    errors.push(
      `owner-rights: ${provenanceSpec.label} (comentario ${provenanceSpec.commentId}) inválida`,
    );
  } else if (JSON.stringify(provenance.originals) !== JSON.stringify(originalsList(originals))) {
    errors.push(
      `owner-rights: inventario de originales no coincide con el comentario ${provenanceSpec.commentId}`,
    );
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
    if (item?.format !== 'PNG') errors.push(`owner-rights: ${id} debe ser PNG`);
    if (!SHA256.test(String(item?.sha256))) {
      errors.push(`owner-rights: ${id} con SHA-256 inválido`);
    }
    if (!nonEmptyString(item?.provider)) errors.push(`owner-rights: ${id} sin proveedor`);
    if (!nonEmptyString(item?.provenance)) errors.push(`owner-rights: ${id} sin procedencia`);
    if (item?.integrationStatus !== 'integrated') {
      errors.push(`owner-rights: ${id} no está integrado`);
    }
    if (item?.rightsStatus !== OWNER_RIGHTS_STATUS) {
      errors.push(`owner-rights: ${id} sin rights-cleared`);
    }
    if (item?.validationStatus !== 'validated') {
      errors.push(`owner-rights: ${id} sin validación técnica`);
    }
    if (item?.distributionReady !== true) {
      errors.push(`owner-rights: ${id} no declara distributionReady=true`);
    }

    const derivedFields = ['sourceAssetId', 'sourceFile', 'sourceSha256', 'transformation'];
    const derived = derivedFields.some((field) => item?.[field] !== undefined);
    if (!derived) {
      const canonical = originals[item?.assetId];
      if (canonical === undefined) {
        errors.push(`owner-rights: ${id} original no declarado en el inventario autorizado`);
      } else {
        if (item.file !== canonical.file) {
          errors.push(`owner-rights: ${id} archivo no coincide con el original autorizado`);
        }
        if (item.sha256 !== canonical.sha256) {
          errors.push(`owner-rights: ${id} SHA-256 no coincide con el original autorizado`);
        }
      }
      continue;
    }

    if (derivedFields.some((field) => item?.[field] === undefined)) {
      errors.push(`owner-rights: ${id} derivado sin linaje completo`);
      continue;
    }
    if (item.sourceAssetId === item.assetId) {
      errors.push(`owner-rights: ${id} no puede derivarse de sí mismo`);
    }
    const canonical = originals[item.sourceAssetId];
    if (canonical === undefined) {
      errors.push(`owner-rights: ${id} sourceAssetId no autorizado: ${String(item.sourceAssetId)}`);
    } else {
      if (item.sourceFile !== canonical.file) {
        errors.push(
          `owner-rights: ${id} sourceFile no coincide con el comentario ${provenanceSpec.commentId}`,
        );
      }
      if (item.sourceSha256 !== canonical.sha256) {
        errors.push(
          `owner-rights: ${id} sourceSha256 no coincide con el comentario ${provenanceSpec.commentId}`,
        );
      }
    }
    validateTransformationShape(item.transformation, id, errors);
  }
  return errors;
}

function sourceEvidence(source) {
  return {
    role: source.role,
    kind: source.kind,
    repository: source.repository,
    pullRequest: source.pullRequest,
    commentId: source.commentId,
    url: source.url,
  };
}

function derivationEvidence(authorization) {
  if (authorization.sourceAssetId === undefined) return null;
  return {
    sourceAssetId: authorization.sourceAssetId,
    sourceFile: authorization.sourceFile,
    sourceSha256: authorization.sourceSha256,
    transformation: {
      name: authorization.transformation.name,
      selection: { ...authorization.transformation.selection },
    },
  };
}

function evidenceFor(record, authorization) {
  const derivation = derivationEvidence(authorization);
  return {
    schema: OWNER_RIGHTS_EVIDENCE_SCHEMA,
    authorizationId: record.authorizationId,
    sources: {
      rightsGrant: sourceEvidence(record.sources.rightsGrant),
      provenanceDeclaration: sourceEvidence(record.sources.provenanceDeclaration),
    },
    grantor: record.holder.githubLogin,
    grantDate: record.authorizedAt,
    licenseId: record.licenseId,
    sourceCommit: record.sourceCommit,
    scope: 'nemesis-cuba-game-only',
    distributionScope: record.distributionScope,
    allowedUse: record.scope,
    restrictions: record.restrictions,
    assetId: authorization.assetId,
    file: authorization.file,
    sha256: authorization.sha256,
    provider: authorization.provider,
    provenance: authorization.provenance,
    ...(derivation !== null ? { derivation } : {}),
  };
}

function verifyTransformation(transformation, derivedMetadata, sourceMetadata, producerSource) {
  const kind = OWNER_RIGHTS_TRANSFORMS[transformation.name];
  if (kind === undefined) {
    return `transformación desconocida: ${String(transformation.name)}`;
  }
  if (
    typeof producerSource !== 'string' ||
    !producerSource.includes(`function ${transformation.name}(`)
  ) {
    return `el productor no implementa la transformación ${transformation.name}`;
  }
  const sourceFrames = sourceMetadata.frames;
  const derivedFrames = derivedMetadata.frames;
  if (!Array.isArray(sourceFrames) || !Array.isArray(derivedFrames)) {
    return 'metadatos de atlas sin frames verificables';
  }
  const selection = transformation.selection;
  if (kind === 'rows') {
    if (derivedMetadata.grid?.columns !== sourceMetadata.grid?.columns) {
      return 'transformación subsetCitizens cambia las columnas del atlas fuente';
    }
    if (selection.startRow + selection.rowCount > sourceFrames.length) {
      return 'transformación subsetCitizens selecciona filas fuera del atlas fuente';
    }
    const expected = sourceFrames
      .slice(selection.startRow, selection.startRow + selection.rowCount)
      .map((frame) => frame.id);
    const actual = derivedFrames.map((frame) => frame.id);
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      return 'transformación subsetCitizens no coincide con las filas del atlas fuente';
    }
    if (derivedMetadata.grid?.rows !== selection.rowCount) {
      return 'transformación subsetCitizens no coincide con las filas del atlas derivado';
    }
    if (
      derivedMetadata.consumedRows !== undefined &&
      derivedMetadata.consumedRows !== selection.rowCount
    ) {
      return 'consumedRows de los metadatos no coincide con la selección declarada';
    }
    return null;
  }

  const sourceIndex = new Map(sourceFrames.map((frame, index) => [frame.id, index]));
  const indices = [];
  for (const id of selection.frames) {
    if (!sourceIndex.has(id)) {
      return `transformación subsetFlatAtlas usa un frame ausente del atlas fuente: ${id}`;
    }
    indices.push(sourceIndex.get(id));
  }
  for (let index = 1; index < indices.length; index += 1) {
    if (indices[index] <= indices[index - 1]) {
      return 'transformación subsetFlatAtlas no respeta el orden del atlas fuente';
    }
  }
  const actual = derivedFrames.map((frame) => frame.id);
  if (JSON.stringify(actual) !== JSON.stringify(selection.frames)) {
    return 'transformación subsetFlatAtlas no coincide con los frames del atlas derivado';
  }
  if (
    derivedMetadata.runtimeFrames !== undefined &&
    JSON.stringify(derivedMetadata.runtimeFrames) !== JSON.stringify(selection.frames)
  ) {
    return 'runtimeFrames de los metadatos no coincide con la selección declarada';
  }
  return null;
}

function verifyDerivation(record, authorization, context) {
  const originals = context.originals ?? OWNER_RIGHTS_ORIGINAL_SOURCES;
  const sourceAssetId = authorization.sourceAssetId;
  const canonical = originals[sourceAssetId];
  if (canonical === undefined) {
    return `fuente parent no autorizada: ${String(sourceAssetId)}`;
  }
  const sourceAuthorization = (record.assets ?? []).find((item) => item.assetId === sourceAssetId);
  if (sourceAuthorization !== undefined) {
    if (sourceAuthorization.sourceAssetId !== undefined) {
      return 'la fuente parent no es un original autorizado del registro';
    }
    if (
      sourceAuthorization.file !== canonical.file ||
      sourceAuthorization.sha256 !== canonical.sha256
    ) {
      return 'la fuente parent no coincide con el inventario autorizado';
    }
  }
  if (authorization.sourceFile !== canonical.file) {
    return 'sourceFile no coincide con el inventario autorizado';
  }
  if (authorization.sourceSha256 !== canonical.sha256) {
    return `sourceSha256 no coincide con el comentario ${OWNER_RIGHTS_SOURCES.provenanceDeclaration.commentId}`;
  }

  const manifestAssets = context.manifestAssets ?? [];
  const registryAssets = context.registryAssets ?? [];
  const sourceAsset = manifestAssets.find((item) => item.id === sourceAssetId);
  if (
    sourceAsset === undefined ||
    sourceAsset.path !== canonical.file ||
    sourceAsset.sha256 !== canonical.sha256
  ) {
    return 'la fuente parent no coincide con el manifiesto';
  }
  const sourceEntry = registryAssets.find((item) => item.assetId === sourceAssetId);
  if (
    sourceEntry === undefined ||
    sourceEntry.file !== canonical.file ||
    sourceEntry.sha256 !== canonical.sha256
  ) {
    return 'la fuente parent no coincide con el registro canónico';
  }
  const sourceActual = context.actualHashes?.get(sourceAssetId);
  if (!SHA256.test(String(sourceActual)) || sourceActual !== canonical.sha256) {
    return 'hash real del PNG fuente no coincide';
  }

  const metadataById = context.metadataById;
  const derivedMetadata = metadataById?.get(authorization.assetId);
  const sourceMetadata = metadataById?.get(sourceAssetId);
  if (
    derivedMetadata === null ||
    derivedMetadata === undefined ||
    sourceMetadata === null ||
    sourceMetadata === undefined
  ) {
    return 'metadatos del atlas fuente o derivado ausentes';
  }
  if (
    derivedMetadata.assetId !== authorization.assetId ||
    derivedMetadata.image !== basename(authorization.file)
  ) {
    return 'los metadatos del derivado no identifican su propio atlas';
  }
  if (sourceMetadata.assetId !== sourceAssetId) {
    return 'los metadatos de la fuente no identifican el atlas parent';
  }
  if (derivedMetadata.sourceAtlas !== sourceAssetId) {
    return 'sourceAtlas de los metadatos no coincide con sourceAssetId';
  }
  return verifyTransformation(
    authorization.transformation,
    derivedMetadata,
    sourceMetadata,
    context.producerSource,
  );
}

/**
 * Resuelve si el grant sigue siendo válido para el recurso y el registro.
 * El hash real lo aporta el llamador, que es quien lee el PNG; así este módulo
 * no abre rutas declaradas por el registro de autorizaciones.
 *
 * `context` aporta la verificación de linaje de los derivados: manifiesto,
 * registro canónico, hashes reales de los PNG fuente, metadatos de atlas y
 * código del productor. Sin esos datos un derivado no recibe rights-cleared.
 */
export function resolveOwnerRightsAuthorization(
  record,
  asset,
  registryEntry,
  actualSha256,
  context = {},
) {
  const authorization = (record.assets ?? []).find((item) => item.assetId === asset?.id) ?? null;
  if (authorization === null) return { authorization: null, evidence: null, reason: null };
  if (asset.integrationStatus !== 'integrated') {
    return {
      authorization,
      evidence: null,
      reason: `${authorization.assetId}: el recurso no está integrado; no se aplica el grant`,
    };
  }
  if (!SHA256.test(String(actualSha256))) {
    return {
      authorization,
      evidence: null,
      reason: `${authorization.assetId}: hash real no disponible o inválido`,
    };
  }
  const identityMatches =
    asset.path === authorization.file &&
    asset.format === authorization.format &&
    asset.sha256 === authorization.sha256 &&
    asset.provider === authorization.provider &&
    (asset.provenance ?? null) === authorization.provenance;
  if (!identityMatches) {
    return {
      authorization,
      evidence: null,
      reason: `${authorization.assetId}: ruta, formato, hash, proveedor o procedencia cambiaron`,
    };
  }
  if (actualSha256 !== authorization.sha256) {
    return {
      authorization,
      evidence: null,
      reason: `${authorization.assetId}: SHA-256 real cambió`,
    };
  }
  if (
    registryEntry !== undefined &&
    (registryEntry.file !== authorization.file || registryEntry.sha256 !== actualSha256)
  ) {
    return {
      authorization,
      evidence: null,
      reason: `${authorization.assetId}: registro canónico no coincide con el archivo`,
    };
  }
  if (authorization.sourceAssetId !== undefined) {
    const reason = verifyDerivation(record, authorization, context);
    if (reason !== null) {
      return { authorization, evidence: null, reason: `${authorization.assetId}: ${reason}` };
    }
  }
  return { authorization, evidence: evidenceFor(record, authorization), reason: null };
}

/**
 * Sincroniza el grant en manifiesto y registro. Si un recurso autorizado deja
 * de estar integrado, cambia de hash o pierde su linaje, se revoca y vuelve a
 * revisión.
 */
export function syncOwnerRightsAuthorization({
  manifest,
  registry,
  actualHashes = new Map(),
  metadataById = new Map(),
  producerSource = null,
  originals = OWNER_RIGHTS_ORIGINAL_SOURCES,
  record = readOwnerRightsAuthorizations(),
}) {
  const warnings = [];
  if (record === null) return ['owner-rights: registro de autorización ausente'];

  const registryAssets = registry.assets ?? [];
  const manifestAssets = manifest.assets ?? [];
  const context = {
    manifestAssets,
    registryAssets,
    actualHashes,
    metadataById,
    producerSource,
    originals,
  };
  for (const authorization of record.assets ?? []) {
    const asset = manifestAssets.find((item) => item.id === authorization.assetId);
    const entry = registryAssets.find((item) => item.assetId === authorization.assetId);
    if (asset === undefined) {
      warnings.push(`${authorization.assetId}: no aparece en manifiesto`);
      continue;
    }
    const resolved = resolveOwnerRightsAuthorization(
      record,
      asset,
      entry,
      actualHashes.get(authorization.assetId),
      context,
    );
    if (resolved.reason !== null) warnings.push(resolved.reason);
    const granted =
      resolved.reason === null &&
      entry !== undefined &&
      asset.integrationStatus === 'integrated' &&
      asset.validationStatus === 'validated';
    if (!granted && resolved.reason === null) {
      warnings.push(`${authorization.assetId}: no está integrado y validado; no se aprueba`);
    }
    const values = granted
      ? {
          status: 'approved',
          licenseStatus: OWNER_RIGHTS_STATUS,
          reviewedBy: record.holder.githubLogin,
          reviewedAt: record.authorizedAt,
          licenseEvidence: resolved.evidence,
          distributionReady: true,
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
