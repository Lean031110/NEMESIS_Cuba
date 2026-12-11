/**
 * Sobre del paquete de escenas jugables: formato, versión y verificación de
 * integridad.
 *
 * Hay dos comprobaciones distintas y ambas son obligatorias:
 * 1. Validación semántica: `parseSceneConfig` + `validateSceneConfig` revisan la
 *    forma y las reglas geométricas de cada escena.
 * 2. Verificación de integridad: este módulo comprueba que el formato y la
 *    versión son compatibles, que los ids no se repiten y que el SHA-256
 *    declarado corresponde exactamente al contenido recibido.
 *
 * El hash se calcula sobre `{ contentVersion, scenes }` en JSON canónico
 * (claves ordenadas, sin espacios) y con las escenas ordenadas por `sceneId`.
 * Es el mismo algoritmo que usa `tools/world-content/src/scene-export.mjs`, de
 * modo que un archivo manipulado se rechaza aunque conserve un hash antiguo.
 */
import { parseSceneConfig, validateSceneConfig, type SceneFinding } from './scene.js';
import type { TerritorySceneConfig } from './scene.js';

export const PLAYABLE_SCENE_FORMAT = 'nemesis.playable-scenes/1';
export const SUPPORTED_CONTENT_MAJOR = 1;

export interface PlayableSceneBundle {
  readonly format: typeof PLAYABLE_SCENE_FORMAT;
  readonly contentVersion: string;
  readonly contentHash: string;
  readonly scenes: readonly TerritorySceneConfig[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** JSON canónico: claves ordenadas por unidad de código UTF-16, sin espacios. */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('número no finito en JSON canónico');
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (isRecord(value)) {
    const keys = Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  throw new Error(`valor no serializable en JSON canónico: ${typeof value}`);
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotateRight(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

/** SHA-256 puro en TypeScript: el navegador no tiene criptografía síncrona. */
export function sha256Hex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const bitLength = bytes.length * 8;
  const paddedLength = (((bytes.length + 8) >> 6) + 1) << 6;
  const buffer = new Uint8Array(paddedLength);
  buffer.set(bytes);
  buffer[bytes.length] = 0x80;
  const view = new DataView(buffer.buffer);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x1_0000_0000), false);

  const hash = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const words = new Uint32Array(64);

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      words[index] = view.getUint32(offset + index * 4, false);
    }
    for (let index = 16; index < 64; index += 1) {
      const s0 =
        rotateRight(words[index - 15]!, 7) ^
        rotateRight(words[index - 15]!, 18) ^
        (words[index - 15]! >>> 3);
      const s1 =
        rotateRight(words[index - 2]!, 17) ^
        rotateRight(words[index - 2]!, 19) ^
        (words[index - 2]! >>> 10);
      words[index] = (words[index - 16]! + s0 + words[index - 7]! + s1) >>> 0;
    }

    let a = hash[0]!;
    let b = hash[1]!;
    let c = hash[2]!;
    let d = hash[3]!;
    let e = hash[4]!;
    let f = hash[5]!;
    let g = hash[6]!;
    let h = hash[7]!;

    for (let index = 0; index < 64; index += 1) {
      const s1 = rotateRight(e, 6) ^ rotateRight(e, 11) ^ rotateRight(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[index]! + words[index]!) >>> 0;
      const s0 = rotateRight(a, 2) ^ rotateRight(a, 13) ^ rotateRight(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = (hash[0]! + a) >>> 0;
    hash[1] = (hash[1]! + b) >>> 0;
    hash[2] = (hash[2]! + c) >>> 0;
    hash[3] = (hash[3]! + d) >>> 0;
    hash[4] = (hash[4]! + e) >>> 0;
    hash[5] = (hash[5]! + f) >>> 0;
    hash[6] = (hash[6]! + g) >>> 0;
    hash[7] = (hash[7]! + h) >>> 0;
  }

  return [...hash].map((word) => word.toString(16).padStart(8, '0')).join('');
}

export function computeSceneContentHash(
  contentVersion: string,
  scenes: readonly TerritorySceneConfig[],
): string {
  const sorted = [...scenes].sort((a, b) => (a.sceneId < b.sceneId ? -1 : 1));
  return sha256Hex(canonicalJson({ contentVersion, scenes: sorted }));
}

export type SceneBundleVerification =
  | { readonly ok: true; readonly bundle: PlayableSceneBundle }
  | { readonly ok: false; readonly findings: readonly SceneFinding[] };

function bundleError(code: string, message: string): SceneFinding {
  return { code, severity: 'error', message };
}

/**
 * Verifica un sobre `unknown` completo. No dibuja ni acepta escenas inválidas:
 * primero integridad, después parsing y validación semántica de cada escena.
 */
export function verifyPlayableSceneBundle(value: unknown): SceneBundleVerification {
  const findings: SceneFinding[] = [];
  if (!isRecord(value)) {
    return {
      ok: false,
      findings: [bundleError('INVALID_BUNDLE', 'el paquete debe ser un objeto')],
    };
  }
  if (value['format'] !== PLAYABLE_SCENE_FORMAT) {
    findings.push(
      bundleError('UNSUPPORTED_BUNDLE_FORMAT', `el formato debe ser ${PLAYABLE_SCENE_FORMAT}`),
    );
  }
  const contentVersion = value['contentVersion'];
  if (typeof contentVersion !== 'string' || contentVersion.trim() === '') {
    findings.push(bundleError('MISSING_CONTENT_VERSION', 'falta contentVersion'));
  } else {
    const major = Number.parseInt(contentVersion.split('.')[0] ?? '', 10);
    if (!Number.isInteger(major) || major !== SUPPORTED_CONTENT_MAJOR) {
      findings.push(
        bundleError(
          'UNSUPPORTED_CONTENT_VERSION',
          `la versión mayor de contenido ${contentVersion} no es compatible`,
        ),
      );
    }
  }
  const contentHash = value['contentHash'];
  if (typeof contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(contentHash)) {
    findings.push(bundleError('MISSING_CONTENT_HASH', 'falta un SHA-256 válido'));
  }
  if (!Array.isArray(value['scenes'])) {
    findings.push(bundleError('MISSING_SCENES', 'falta la lista scenes'));
    return { ok: false, findings };
  }
  if (typeof contentVersion !== 'string' || typeof contentHash !== 'string') {
    return { ok: false, findings };
  }

  const scenes: TerritorySceneConfig[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of value['scenes'].entries()) {
    const parsed = parseSceneConfig(entry);
    if (!parsed.ok) {
      findings.push(
        ...parsed.findings.map((finding) =>
          bundleError(finding.code, `scenes[${index}]: ${finding.message}`),
        ),
      );
      continue;
    }
    for (const finding of validateSceneConfig(parsed.config)) {
      if (finding.severity === 'error') {
        findings.push(bundleError(finding.code, `${parsed.config.sceneId}: ${finding.message}`));
      }
    }
    if (seen.has(parsed.config.sceneId)) {
      findings.push(
        bundleError('DUPLICATE_SCENE_ID', `sceneId duplicado: ${parsed.config.sceneId}`),
      );
      continue;
    }
    seen.add(parsed.config.sceneId);
    scenes.push(parsed.config);
  }

  const expected = computeSceneContentHash(contentVersion, scenes);
  if (expected !== contentHash) {
    findings.push(
      bundleError(
        'CONTENT_HASH_MISMATCH',
        'el SHA-256 no corresponde al contenido recibido: el paquete fue modificado',
      ),
    );
  }

  if (findings.length > 0) return { ok: false, findings };
  const sorted = [...scenes].sort((a, b) => (a.sceneId < b.sceneId ? -1 : 1));
  return {
    ok: true,
    bundle: {
      format: PLAYABLE_SCENE_FORMAT,
      contentVersion,
      contentHash,
      scenes: sorted,
    },
  };
}
