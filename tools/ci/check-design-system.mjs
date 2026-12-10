import { readdir, readFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const sourceRoots = ['apps'];
const allowedTokenFile = 'packages/design-system/tokens.css';
const findings = [];

async function walk(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', 'coverage', '.git'].includes(entry.name)) continue;
      await walk(fullPath);
      continue;
    }

    if (!/\.(css|tsx|jsx)$/.test(entry.name)) continue;
    const path = relative(root, fullPath).replaceAll('\\', '/');
    if (path === allowedTokenFile) continue;

    const content = await readFile(fullPath, 'utf8');
    const patterns = [
      { label: 'color hexadecimal', regex: /#[\da-fA-F]{3,8}\b/g },
      { label: 'color RGB/HSL', regex: /\b(?:rgba?|hsla?)\(\s*[^)]*\)/gi },
      { label: 'color literal en style inline', regex: /(?:color|background(?:Color)?|borderColor|outlineColor)\s*:\s*['"`][^'"`]+['"`]/g },
    ];

    for (const { label, regex } of patterns) {
      for (const match of content.matchAll(regex)) {
        const line = content.slice(0, match.index).split('\n').length;
        findings.push(`${path}:${line}: ${label} fuera de tokens.css (${match[0]})`);
      }
    }
  }
}

for (const sourceRoot of sourceRoots) await walk(resolve(root, sourceRoot));

if (findings.length > 0) {
  console.error('❌ Se detectaron estilos de color fuera del sistema de diseño:');
  for (const finding of findings) console.error(`  - ${finding}`);
  console.error(`\nCorrige usando variables --nc-* de ${allowedTokenFile}.`);
  process.exitCode = 1;
} else {
  console.log('✅ Sistema de diseño: no hay colores literales en las aplicaciones.');
}
