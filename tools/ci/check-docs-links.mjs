#!/usr/bin/env node
/**
 * Verificador de enlaces relativos de la documentación.
 *
 * Comprueba que cada enlace o imagen relativa de un Markdown activo apunte a un
 * archivo o directorio existente. No valida URLs externas, anclas ni rutas de
 * aplicación (`/juego`, `/admin`, ...), que no son archivos del repositorio.
 *
 * Uso: node tools/ci/check-docs-links.mjs [--root <ruta>]
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', 'artifacts']);
const LINK = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

export function collectMarkdownFiles(root) {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') && entry.name !== '.github') continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        const rel = relative(root, full).split('\\').join('/');
        if (rel === 'docs/archive' || rel.startsWith('docs/archive/')) continue;
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        files.push(full);
      }
    }
  };
  walk(root);
  return files;
}

export function relativeTargets(source, text) {
  const targets = [];
  for (const match of text.matchAll(LINK)) {
    let target = match[1].trim();
    if (target === '' || target.startsWith('#')) continue;
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) continue;
    if (target.startsWith('/')) continue;
    if (target.includes('<') || target.includes('{{')) continue;
    target = target.split('#')[0].split('?')[0];
    if (target === '') continue;
    try {
      target = decodeURIComponent(target);
    } catch {
      // Conserva el texto original si no es una URI válida.
    }
    targets.push({ raw: match[1], resolved: resolve(dirname(source), target) });
  }
  return targets;
}

export function checkFile(source) {
  const text = readFileSync(source, 'utf8');
  return relativeTargets(source, text)
    .filter(({ resolved }) => !existsSync(resolved))
    .map(({ raw, resolved }) => ({ source, raw, resolved }));
}

export function checkTree(root) {
  const failures = [];
  let checked = 0;
  for (const file of collectMarkdownFiles(root)) {
    const targets = relativeTargets(file, readFileSync(file, 'utf8'));
    checked += targets.length;
    failures.push(...checkFile(file));
  }
  return { files: collectMarkdownFiles(root).length, links: checked, failures };
}

function parseRoot(argv) {
  const index = argv.indexOf('--root');
  if (index !== -1 && argv[index + 1] !== undefined) return resolve(argv[index + 1]);
  return resolve(dirname(fileURLToPath(import.meta.url)), '../..');
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = parseRoot(process.argv);
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    console.error(`Raíz no válida: ${root}`);
    process.exit(2);
  }
  const { files, links, failures } = checkTree(root);
  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(
        `${relative(root, failure.source)}: enlace roto '${failure.raw}' -> ${relative(root, failure.resolved)}`,
      );
    }
    console.error(
      `Enlaces: ${failures.length} roto(s) de ${links} comprobados en ${files} archivos.`,
    );
    process.exit(1);
  }
  console.log(`Enlaces: ${links} relativos correctos en ${files} archivos Markdown.`);
}
