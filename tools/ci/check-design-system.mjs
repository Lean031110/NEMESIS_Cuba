import { readdir, readFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const sourceRoots = ['apps', 'packages'];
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
    const path = relative(root, fullPath).split(String.fromCharCode(92)).join('/');
    if (path === allowedTokenFile) continue;

    const source = await readFile(fullPath, 'utf8');
    const patterns = path.endsWith('.css')
      ? [
          { label: 'color hexadecimal', regex: /#[\da-fA-F]{3,8}\b/g },
          { label: 'color RGB/HSL', regex: /\b(?:rgba?|hsla?)\(\s*[^)]*\)/gi },
          {
            label: 'nombre de color CSS',
            regex:
              /\b(?:color|background-color|border-color|outline-color)\s*:\s*(?!\s*(?:var\(|inherit\b|initial\b|unset\b|currentColor\b|transparent\b))[a-zA-Z]+(?=\s*[;}])/g,
          },
          {
            label: 'medida visual fuera de tokens',
            regex:
              /(?:^|[;{]\s*)(?:padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|gap|row-gap|column-gap|font-size|border-radius|border-width|letter-spacing|min-height|max-height|min-width|max-width)\s*:\s*(?!\s*(?:0(?:\s|;)|var\())[^;]+/g,
          },
        ]
      : [
          {
            label: 'estilo inline React',
            regex: /\bstyle\s*=\s*\{\{/g,
          },
        ];

    for (const { label, regex } of patterns) {
      for (const match of source.matchAll(regex)) {
        const line = source.slice(0, match.index).split('\n').length;
        findings.push(`${path}:${line}: ${label} fuera del sistema compartido (${match[0]})`);
      }
    }
  }
}

async function verifyAppEntrypoints() {
  const appsRoot = resolve(root, 'apps');
  const apps = await readdir(appsRoot, { withFileTypes: true });

  for (const app of apps.filter((entry) => entry.isDirectory())) {
    const appName = app.name;
    const mainPath = resolve(appsRoot, appName, 'src/main.tsx');
    const appPath = resolve(appsRoot, appName, 'src/App.tsx');

    for (const [filePath, requiredText, label] of [
      [mainPath, 'design-system/base.css', 'importar base.css compartido'],
      [appPath, 'packages/design-system', 'usar el paquete de componentes compartidos'],
    ]) {
      try {
        const source = await readFile(filePath, 'utf8');
        if (!source.includes(requiredText)) {
          findings.push(
            `apps/${appName}/src/${filePath === mainPath ? 'main.tsx' : 'App.tsx'}: falta ${label}`,
          );
        }
      } catch {
        findings.push(
          `apps/${appName}/src/: falta ${filePath === mainPath ? 'main.tsx' : 'App.tsx'}`,
        );
      }
    }
  }
}

for (const sourceRoot of sourceRoots) await walk(resolve(root, sourceRoot));
await verifyAppEntrypoints();

if (findings.length > 0) {
  console.error('❌ Se detectaron estilos o aplicaciones fuera del sistema de diseño:');
  for (const finding of findings) console.error(`  - ${finding}`);
  console.error(`\nCorrige usando variables --nc-* y componentes de ${allowedTokenFile}.`);
  process.exitCode = 1;
} else {
  console.log('✅ Sistema de diseño: tokens, medidas y entrypoints compartidos verificados.');
}
