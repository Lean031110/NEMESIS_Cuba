#!/usr/bin/env node
/**
 * Pruebas del escáner de secretos (node:test, sin dependencias).
 *
 * Se ejecuta el script real como subproceso sobre directorios temporales, de
 * modo que la prueba comprueba el mismo binario que usa la CI: código de
 * salida, hallazgos y que **el valor detectado nunca se imprime**.
 *
 * Los literales sensibles se construyen en tiempo de ejecución (`join`,
 * concatenación) para que este archivo no se marque a sí mismo al escanear
 * el árbol del repositorio.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';

const SCANNER = path.resolve(import.meta.dirname, 'scan-secrets.mjs');

function workspace() {
  return mkdtempSync(path.join(tmpdir(), 'nemesis-secret-scan-'));
}

function write(root, relative, content) {
  const target = path.join(root, relative);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content, 'utf8');
}

/** Ejecuta el escáner y devuelve su código de salida y su salida completa. */
function scan(root) {
  try {
    const stdout = execFileSync(process.execPath, [SCANNER, '--root', root], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, output: stdout };
  } catch (error) {
    return {
      code: typeof error.status === 'number' ? error.status : 1,
      output: `${String(error.stdout ?? '')}${String(error.stderr ?? '')}`,
    };
  }
}

/** URI sintética con contraseña embebida, sin literal completo en el fuente. */
function databaseUri(user, password, host) {
  return ['postgres', '://', `${user}:${password}@${host}`, '/db'].join('');
}

describe('tools/security/scan-secrets', () => {
  it('no marca marcadores, variables de entorno ni documentación de ejemplo', () => {
    const root = workspace();
    write(root, '.env.example', 'DATABASE_URL=postgres://user:password@localhost:5432/db\n');
    write(root, 'docs/guia.md', 'Usa ${DATABASE_URL} o process.env.DATABASE_URL.\n');
    write(root, 'config.ts', 'const url = process.env.DATABASE_URL;\n');

    const result = scan(root);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /Sin secretos detectados/);
  });

  it('acepta credenciales de fixture solo dentro de archivos *.test.* de src/ y tools/', () => {
    const root = workspace();
    const password = 'sup3r-s3cret-value';
    write(
      root,
      'services/api/src/app.test.ts',
      `const url = '${databaseUri('nemesis', password, 'db.local')}';\n`,
    );
    write(
      root,
      'tools/lab/x.test.mjs',
      `const url = '${databaseUri('nemesis', password, 'db.local')}';\n`,
    );

    const result = scan(root);

    assert.equal(result.code, 0, result.output);
    assert.match(result.output, /Sin secretos detectados/);
  });

  it('la exención de fixture no cubre archivos que no son pruebas', () => {
    const root = workspace();
    const password = 'sup3r-s3cret-value';
    // Mismo directorio, mismo sufijo de nombre, sin ser `.test.`: debe marcar.
    write(
      root,
      'services/api/src/app-test.ts',
      `const url = '${databaseUri('nemesis', password, 'db.local')}';\n`,
    );

    const result = scan(root);

    assert.equal(result.code, 1);
    assert.match(result.output, /app-test\.ts:1/);
  });

  it('detecta una URI de PostgreSQL con contraseña y no imprime la contraseña', () => {
    const root = workspace();
    const password = 'sup3r-s3cret-value';
    write(
      root,
      'app/config.ts',
      `export const url = '${databaseUri('nemesis', password, 'db.local')}';\n`,
    );

    const result = scan(root);

    assert.equal(result.code, 1);
    assert.match(result.output, /URI de PostgreSQL/);
    assert.match(result.output, /app\/config\.ts:1/);
    assert.ok(!result.output.includes(password), 'la contraseña no debe aparecer en la salida');
  });

  it('detecta una clave privada PEM', () => {
    const root = workspace();
    const begin = ['-----BEGIN', 'RSA', 'PRIVATE', 'KEY-----'].join(' ');
    write(root, 'keys/id.pem', `${begin}\nMIIEowIBAAKCAQEA\n`);

    const result = scan(root);

    assert.equal(result.code, 1);
    assert.match(result.output, /Clave privada/);
  });

  it('detecta tokens de GitHub y de proveedores', () => {
    const root = workspace();
    const githubToken = `gh${'p'}_${'a1B2c3D4e5F6g7H8i9J0'.repeat(2)}`;
    write(root, 'notes.txt', `token = ${githubToken}\n`);

    const result = scan(root);

    assert.equal(result.code, 1);
    assert.match(result.output, /Token de GitHub/);
    assert.ok(!result.output.includes(githubToken));
  });

  it('ignora dependencias, compilados y directorios internos', () => {
    const root = workspace();
    const uri = databaseUri('nemesis', 'no-debe-verse', 'localhost');
    for (const dir of ['node_modules', 'dist', '.git', 'coverage']) {
      write(root, `${dir}/filtrado.js`, `const url = '${uri}';\n`);
    }

    const result = scan(root);

    assert.equal(result.code, 0, result.output);
  });

  it('recorre subdirectorios anidados', () => {
    const root = workspace();
    const uri = databaseUri('nemesis', 'anidado', 'localhost');
    write(root, 'services/api/src/db/pool.ts', `const url = '${uri}';\n`);

    const result = scan(root);

    assert.equal(result.code, 1);
    assert.match(result.output, /services\/api\/src\/db\/pool\.ts:1/);
  });
});
