import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const CONFIG = readFileSync(path.join(ROOT, 'wrangler.toml'), 'utf8');

/** Agrupa las líneas de cada tabla TOML; basta para un archivo de una capa. */
function tables(text) {
  const result = new Map();
  let current = null;
  for (const raw of text.split('\n')) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(raw);
    if (header !== null) {
      current = header[1];
      result.set(current, []);
      continue;
    }
    if (current !== null) result.get(current).push(raw);
  }
  return result;
}

const declares = (lines, entry) => (lines ?? []).some((line) => line.trim() === entry);

describe('configuración de wrangler.toml', () => {
  it('habilita logs y trazas persistidos, no solo la observabilidad', () => {
    const config = tables(CONFIG);
    assert.ok(declares(config.get('observability'), 'enabled = true'));
    assert.ok(declares(config.get('observability.logs'), 'enabled = true'));
    assert.ok(declares(config.get('observability.logs'), 'persist = true'));
    assert.ok(declares(config.get('observability.traces'), 'enabled = true'));
    assert.ok(declares(config.get('observability.traces'), 'persist = true'));
  });

  it('mantiene el Worker por delante de los assets en API, salud y websockets', () => {
    for (const route of ['"/auth/*"', '"/public/*"', '"/ws/*"', '"/health"', '"/ready"']) {
      assert.ok(CONFIG.includes(route), `run_worker_first debe incluir ${route}`);
    }
  });

  it('no versiona el secreto del borde y lo declara como requerido', () => {
    assert.equal(/NEMESIS_EDGE_SECRET\s*=\s*"/.test(CONFIG), false);
    assert.match(CONFIG, /required\s*=\s*\["NEMESIS_EDGE_SECRET"\]/);
  });
});
