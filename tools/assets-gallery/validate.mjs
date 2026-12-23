import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  validateAssetRegistry,
  blockingAssetFindings,
} from '../../tools/world-content/src/assets.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const manifest = JSON.parse(
  readFileSync(resolve(root, 'tools/assets-gallery/manifest.json'), 'utf8'),
);
const registry = JSON.parse(
  readFileSync(
    resolve(root, 'tools/world-content/content/assets/registry.json'),
    'utf8',
  ),
);
const errors = [];
const ids = new Set();

for (const asset of manifest.assets) {
  if (ids.has(asset.id)) {
    errors.push('Duplicate gallery ID: ' + asset.id);
  }
  ids.add(asset.id);

  const file = resolve(root, asset.path);
  if (!existsSync(file)) {
    errors.push('Missing file: ' + asset.path);
    continue;
  }

  const bytes = readFileSync(file);
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== asset.sha256) {
    errors.push('SHA-256 mismatch: ' + asset.path);
  }

  const svg = bytes.toString('utf8');
  if (!svg.includes('<svg') || !svg.includes('viewBox=')) {
    errors.push('Invalid SVG: ' + asset.path);
  }

  const registered = registry.assets.find((item) => item.assetId === asset.id);
  if (!registered) {
    errors.push('Missing canonical registry record: ' + asset.id);
  } else {
    if (registered.file !== asset.path) {
      errors.push('Registry path mismatch: ' + asset.id);
    }
    if (registered.sha256 !== hash) {
      errors.push('Registry hash mismatch: ' + asset.id);
    }
    if (registered.status !== asset.status) {
      errors.push('Registry status mismatch: ' + asset.id);
    }
  }

  if (
    asset.status === 'approved' &&
    (asset.licenseStatus !== 'redistribution-cleared' ||
      asset.integrationStatus !== 'integrated')
  ) {
    errors.push('Premature approval: ' + asset.id);
  }
}

for (const finding of blockingAssetFindings(validateAssetRegistry(registry))) {
  errors.push('Canonical registry: ' + finding.code + ' — ' + finding.message);
}

if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(
    'ASSET GALLERY VALIDATION PASS — ' +
      manifest.assets.length +
      ' files, SHA-256 and canonical registry valid.',
  );
}
