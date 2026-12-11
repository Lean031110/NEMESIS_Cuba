/**
 * Importador reproducible del lote visual aprobado.
 *
 * El lock es la única fuente de selección. Este script no descubre archivos por
 * glob: copia exactamente las 313 entradas visuales y los 8 sidecars, verifica
 * SHA-256 antes y después de copiar y falla si aparece un ID excluido.
 *
 *   node tools/asset-integration/import-pack.mjs --source /ruta/al/worktree/pr2 --write
 *   node tools/asset-integration/import-pack.mjs --check
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LOCK_PATH = join(ROOT, 'tools/asset-integration/asset-pack.lock.json');
const RUNTIME_PACK_PATH = join(ROOT, 'apps/web/src/game/assets/pack.generated.json');
const NINE_SLICE_CSS_PATH = join(ROOT, 'apps/web/src/game/assets/nine-slice.css');
const EXCLUDED = new Set(['UI-MISC-025', 'UI-MISC-026', 'UI-MISC-027', 'UI-MISC-028']);

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function readLock() {
  return JSON.parse(readFileSync(LOCK_PATH, 'utf8'));
}

function allRecords(lock) {
  return [...lock.assets, ...lock.metadata];
}

function validateLock(lock) {
  const errors = [];
  if (lock.format !== 'nemesis.asset-pack-lock/1') errors.push('formato de lock inesperado');
  if (!Array.isArray(lock.assets) || !Array.isArray(lock.metadata)) {
    return [...errors, 'el lock debe separar assets[] y metadata[]'];
  }
  if (lock.totals?.visual !== lock.assets.length) errors.push('totals.visual no coincide');
  if (lock.totals?.metadata !== lock.metadata.length) errors.push('totals.metadata no coincide');
  if (lock.totals?.files !== lock.assets.length + lock.metadata.length) {
    errors.push('totals.files no coincide');
  }

  const ids = new Set();
  const paths = new Set();
  for (const record of allRecords(lock)) {
    if (ids.has(record.id)) errors.push(`ID duplicado: ${record.id}`);
    ids.add(record.id);
    if (paths.has(record.destPath)) errors.push(`ruta duplicada: ${record.destPath}`);
    paths.add(record.destPath);
    if (record.auditState !== 'APPROVED') {
      errors.push(`${record.id} no está APPROVED (${record.auditState})`);
    }
    if (record.recordType !== (lock.assets.includes(record) ? 'visual' : 'metadata')) {
      errors.push(`${record.id} tiene recordType incoherente`);
    }
    if (EXCLUDED.has(record.id)) errors.push(`ID excluido presente: ${record.id}`);
    if (lock.assets.includes(record) && !['image', 'sprite-sheet'].includes(record.kind)) {
      errors.push(`${record.id} tiene kind no visual: ${record.kind}`);
    }
    if (lock.metadata.includes(record) && record.kind === 'image') {
      errors.push(`${record.id} es metadata con kind image`);
    }
  }

  const visualIds = new Set(lock.assets.map((asset) => asset.assetId));
  for (const metadata of lock.metadata) {
    if (!visualIds.has(metadata.relatedAssetId)) {
      errors.push(`${metadata.id} apunta a un asset inexistente: ${metadata.relatedAssetId}`);
    }
  }
  return errors;
}

function expectedRuntimePack(lock) {
  return {
    format: 'nemesis.asset-pack/1',
    totals: lock.totals,
    policy: lock.policy,
    assets: lock.assets.map((asset) => ({
      id: asset.id,
      assetId: asset.assetId,
      path: asset.publicPath,
      sha256: asset.sha256,
      bytes: asset.bytes,
      width: asset.width,
      height: asset.height,
      category: asset.category,
      kind: asset.kind,
      metadataIds: asset.relatedMetadataIds,
    })),
    metadata: lock.metadata.map((metadata) => ({
      id: metadata.id,
      metadataId: metadata.metadataId,
      path: metadata.publicPath,
      sha256: metadata.sha256,
      bytes: metadata.bytes,
      kind: metadata.kind,
      category: metadata.category,
      relatedAssetId: metadata.relatedAssetId,
    })),
  };
}

function expectedNineSliceCss(lock) {
  const header = [
    '/* Generado desde tools/asset-integration/asset-pack.lock.json. No editar a mano. */',
    '.ns-frame {',
    '  position: relative;',
    '  box-sizing: border-box;',
    '}',
    '',
    '.ns-frame--loaded {',
    '  border-style: solid;',
    '  border-width: var(--nc-space-2);',
    '  border-color: transparent;',
    '  border-image-slice: 16 fill;',
    '  border-image-width: var(--nc-space-2);',
    '  border-image-repeat: stretch;',
    '}',
    '',
    '.pack-icon-fallback {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  width: 1em;',
    '  height: 1em;',
    '  line-height: 1;',
    '}',
    '',
    '.auth-brand {',
    '  display: block;',
    '  width: var(--nc-space-12);',
    '  height: var(--nc-space-12);',
    '  margin: 0 auto var(--nc-space-4);',
    '  image-rendering: pixelated;',
    '}',
    '',
    '.auth-brand--fallback {',
    '  text-align: center;',
    '  font-size: var(--nc-font-size-xs);',
    '  letter-spacing: var(--nc-letter-spacing-badge);',
    '}',
    '',
  ];
  const rules = lock.assets
    .filter((asset) => asset.assetId.startsWith('ui-kit-'))
    .map((asset) => [
      `.ns-${asset.assetId} {`,
      `  border-image-source: url('${asset.publicPath}');`,
      '}',
    ])
    .flat();
  return `${[...header, ...rules].join('\n')}\n`;
}

function validateNineSliceCss(lock) {
  if (!existsSync(NINE_SLICE_CSS_PATH)) return ['falta nine-slice.css'];
  const actual = readFileSync(NINE_SLICE_CSS_PATH, 'utf8');
  return actual === expectedNineSliceCss(lock)
    ? []
    : ['nine-slice.css no está sincronizado con el lock'];
}

function validateRuntimePack(lock) {
  const expected = expectedRuntimePack(lock);
  const actual = JSON.parse(readFileSync(RUNTIME_PACK_PATH, 'utf8'));
  return JSON.stringify(actual) === JSON.stringify(expected)
    ? []
    : ['pack.generated.json no está sincronizado con el lock'];
}

function verifyRecord(record, root, label) {
  const file = join(root, record.destPath);
  if (!existsSync(file)) return [`${label}: falta ${record.destPath}`];
  const bytes = readFileSync(file);
  const errors = [];
  if (bytes.byteLength !== record.bytes) {
    errors.push(`${label}: tamaño ${bytes.byteLength} != ${record.bytes}`);
  }
  const digest = sha256(bytes);
  if (digest !== record.sha256) errors.push(`${label}: hash ${digest} != ${record.sha256}`);
  return errors;
}

function copyRecord(record, sourceRoot) {
  const source = join(sourceRoot, record.sourcePath);
  if (!existsSync(source)) throw new Error(`falta el origen ${record.sourcePath}`);
  const bytes = readFileSync(source);
  if (bytes.byteLength !== record.bytes) {
    throw new Error(`${record.id}: tamaño de origen ${bytes.byteLength} != ${record.bytes}`);
  }
  const digest = sha256(bytes);
  if (digest !== record.sha256) throw new Error(`${record.id}: hash de origen no coincide`);
  const destination = join(ROOT, record.destPath);
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(source, destination);
  const copied = readFileSync(destination);
  if (sha256(copied) !== record.sha256) throw new Error(`${record.id}: hash copiado no coincide`);
  if (statSync(destination).size !== record.bytes) {
    throw new Error(`${record.id}: tamaño copiado no coincide`);
  }
}

function parseArgs(argv) {
  const args = { check: false, write: false, source: process.env.ASSET_PACK_SOURCE };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--check') args.check = true;
    else if (arg === '--write') args.write = true;
    else if (arg === '--source') args.source = argv[++index];
    else throw new Error(`argumento desconocido: ${arg}`);
  }
  if (!args.check && !args.write) args.check = true;
  return args;
}

const args = parseArgs(process.argv.slice(2));
const lock = readLock();
const errors = [...validateLock(lock), ...validateRuntimePack(lock), ...validateNineSliceCss(lock)];

if (args.check) {
  for (const record of allRecords(lock)) {
    errors.push(...verifyRecord(record, ROOT, 'destino'));
  }
}

if (errors.length > 0) {
  console.error(`❌ Asset pack inválido (${errors.length} hallazgos):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exitCode = 1;
} else if (args.write) {
  if (args.source === undefined) throw new Error('--write requiere --source <worktree PR #2>');
  const sourceRoot = resolve(args.source);
  for (const record of allRecords(lock)) copyRecord(record, sourceRoot);
  writeFileSync(NINE_SLICE_CSS_PATH, expectedNineSliceCss(lock));
  console.log(
    `✅ Copiados ${lock.totals.files} archivos (${lock.totals.visual} visuales + ${lock.totals.metadata} metadatos), ${lock.totals.bytes} bytes.`,
  );
} else {
  console.log(
    `✅ Lock y ${lock.totals.files} archivos destino verificados (${lock.totals.visual} visuales + ${lock.totals.metadata} metadatos).`,
  );
}
