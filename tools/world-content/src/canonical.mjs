// Deterministic serialization and hashing for the World Content Registry.
//
// Contract: the same logical data always produces the same canonical bytes and
// the same SHA-256 digest, regardless of object key insertion order, file load
// order, platform or locale.

import { createHash } from 'node:crypto';

import { canonicalize, CanonicalError, compareCodeUnits } from './canonical-json.mjs';
export { canonicalize, CanonicalError } from './canonical-json.mjs';
export function sha256Hex(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Hash a set of catalog files. Each entry is { path, data } where `path` is a
 * POSIX-style path relative to the catalog root.
 *
 * The digest covers the relative path of every file, so renaming a file or
 * moving a record between files changes the digest even when the records are
 * identical. That is deliberate: the digest identifies a bundle layout, not
 * just a bag of records.
 */
export function hashCatalogFiles(files) {
  const entries = [...files].sort((a, b) => compareCodeUnits(a.path, b.path));
  const seen = new Set();
  const chunks = [];
  for (const entry of entries) {
    if (seen.has(entry.path)) {
      throw new CanonicalError(`duplicate catalog file path: ${entry.path}`);
    }
    seen.add(entry.path);
    chunks.push(`${entry.path}\n${canonicalize(entry.data)}\n`);
  }
  return sha256Hex(chunks.join(''));
}

/** Byte length of the canonical representation of a value (UTF-8). */
export function canonicalByteLength(value) {
  return Buffer.byteLength(canonicalize(value), 'utf8');
}
