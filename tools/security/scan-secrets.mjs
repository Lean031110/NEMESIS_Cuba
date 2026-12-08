#!/usr/bin/env node
/**
 * Escaneo de secretos sin dependencias.
 *
 * Busca credenciales reales en el árbol de trabajo: contraseñas embebidas en
 * URIs de PostgreSQL, claves privadas, tokens de proveedores y claves de API.
 *
 * Qué comprueba:
 *   - URIs `postgres://usuario:<contraseña>@host` con contraseña no trivial.
 *   - Bloques `-----BEGIN … PRIVATE KEY-----`.
 *   - Claves de AWS (`AKIA…`), tokens de GitHub (`ghp_`, `github_pat_`),
 *     claves estilo OpenAI (`sk-…`) y tokens de Slack (`xox…`).
 *   - URIs de Neon con contraseña embebida.
 *
 * Qué NO comprueba (limitaciones declaradas):
 *   - El historial de Git. Un secreto borrado del árbol sigue en los commits.
 *     La auditoría del historial se hace aparte (ver docs/status/66_*).
 *   - Secretos de formato libre (contraseñas sueltas en YAML, notas, etc.).
 *   - Entropía genérica: no es un escáner heurístico tipo gitleaks.
 *   - Valores reales de variables de entorno: solo el texto versionado.
 *
 * Falsos positivos controlados: se ignoran marcadores evidentes (`postgres`,
 * `password`, `CHANGE_ME`, `example`, `xxxx`, `<…>`, `${…}`, `process.env`).
 * La comparación se hace sobre **la contraseña extraída**, no sobre la línea
 * completa; si se comparara la línea, el literal `postgres` haría que ninguna
 * URI de PostgreSQL se analizara.
 *
 * Nunca imprime el valor detectado: solo archivo, línea, tipo y una descripción
 * redactada (usuario/host o longitud).
 *
 * Uso: node tools/security/scan-secrets.mjs [--root .]
 * Sale con código 1 si encuentra algo y 2 si la ruta no existe.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const rootFlag = args.indexOf('--root');
const root = path.resolve(rootFlag === -1 ? '.' : (args[rootFlag + 1] ?? '.'));

if (!existsSync(root)) {
  console.error(`La ruta indicada no existe: ${root}`);
  process.exit(2);
}

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'coverage', '.vite', '.work']);
const SKIP_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.zip',
  '.gz',
  '.jar',
  '.txz',
]);

/** Contraseñas de ejemplo documentadas: no son credenciales reales. */
const PLACEHOLDER_PASSWORDS = new Set([
  'postgres',
  'password',
  'passwd',
  'pass',
  'secret',
  'changeme',
  'change_me',
  'cambiar',
  'placeholder',
  'example',
  'ejemplo',
  'local',
  'nemesis_local',
  'ci_local_only',
  'test',
  'user',
  'admin',
  'root',
]);

function isPlaceholderSecret(value) {
  const normalized = value.toLowerCase();
  if (normalized.length === 0) {
    return true;
  }
  if (PLACEHOLDER_PASSWORDS.has(normalized)) {
    return true;
  }
  // Interpolación, marcadores de plantilla o relleno repetido.
  if (/[<$]/.test(normalized) || normalized.includes('xxxx')) {
    return true;
  }
  return /^(.)\1+$/.test(normalized);
}

/**
 * Archivos de prueba: las credenciales que contienen son valores de fixture
 * para ejercitar validación y redacción, no credenciales reales. La exención es
 * estrecha (solo `*.test.ts(x)` bajo `src/` y `*.test.mjs` bajo `tools/`); un
 * secreto real fuera de esas rutas se sigue marcando, y hay prueba para ambos
 * lados en `scan-secrets.test.mjs`.
 */
const FIXTURE_FILE = /(?:^|\/)(?:src|tools)\/(?:.*\/)*[^/]+\.test\.(?:ts|tsx|mjs)$/;

const PATTERNS = [
  {
    name: 'URI de PostgreSQL con contraseña embebida',
    regex: /postgres(?:ql)?:\/\/([^\s:'"<>/]+):([^\s@'"<>/]+)@([^\s/'"<>]+)/gi,
    secretGroups: [2],
    describe: (match) => `usuario ${match[1]} hacia ${match[3]}`,
  },
  {
    name: 'URI de Neon con contraseña embebida',
    regex: /(ep-[a-z0-9-]+\.neon\.tech)[^\s]*:([^\s@'"]+)@/gi,
    secretGroups: [2],
    describe: (match) => `host ${match[1]}`,
  },
  {
    name: 'Clave privada',
    regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
    secretGroups: [],
    describe: () => 'bloque PEM de clave privada',
  },
  {
    name: 'Clave de AWS',
    regex: /\b(AKIA[0-9A-Z]{16})\b/g,
    secretGroups: [0],
    describe: (match) => `prefijo ${match[0].slice(0, 4)}`,
  },
  {
    name: 'Token de GitHub',
    regex: /\b((?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,})\b/g,
    secretGroups: [0],
    describe: (match) => `longitud ${match[0].length}`,
  },
  {
    name: 'Clave de API estilo OpenAI',
    regex: /\b(sk-[A-Za-z0-9]{32,})\b/g,
    secretGroups: [0],
    describe: (match) => `longitud ${match[0].length}`,
  },
  {
    name: 'Token de Slack',
    regex: /\b(xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
    secretGroups: [0],
    describe: (match) => `longitud ${match[0].length}`,
  },
];

function* walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      continue;
    }
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        yield* walk(full);
      }
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    if (SKIP_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      continue;
    }
    if (statSync(full).size > 2_000_000) {
      continue;
    }
    yield full;
  }
}

const findings = [];
let scanned = 0;

for (const file of walk(root)) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  if (text.includes('\u0000')) {
    continue;
  }
  scanned += 1;
  const lines = text.split('\n');
  for (const [index, line] of lines.entries()) {
    for (const pattern of PATTERNS) {
      pattern.regex.lastIndex = 0;
      let match;
      while ((match = pattern.regex.exec(line)) !== null) {
        const secrets = pattern.secretGroups.map((group) => match[group]);
        // Un URI con contraseña de ejemplo no es un hallazgo; una clave privada
        // PEM no tiene "contraseña" que comparar y siempre se marca.
        const looksFake =
          secrets.length > 0 && secrets.every((value) => isPlaceholderSecret(String(value ?? '')));
        const isFixture = FIXTURE_FILE.test(path.relative(root, file).split(path.sep).join('/'));
        if (looksFake || isFixture) {
          continue;
        }
        findings.push({
          file: path.relative(root, file),
          line: index + 1,
          name: pattern.name,
          // Nunca se imprime el valor completo.
          excerpt: pattern.describe(match),
        });
        break;
      }
    }
  }
}

if (findings.length === 0) {
  console.log(`Sin secretos detectados en ${scanned} archivos bajo ${root}`);
  process.exit(0);
}

console.error(`Se detectaron ${findings.length} posibles secretos:`);
for (const finding of findings) {
  console.error(`- ${finding.file}:${finding.line} — ${finding.name} (${finding.excerpt})`);
}
process.exit(1);
