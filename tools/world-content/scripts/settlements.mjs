// GeoNames CU.txt, CC BY 4.0. See docs/geography/SETTLEMENTS.md.
import { readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('../data/settlements/', import.meta.url));
const catalog = JSON.parse(
  readFileSync(
    new URL('../../../apps/web/src/territory/data/cuba-territories.json', import.meta.url),
  ),
);
const byCode = new Map(catalog.territories.map((t) => [t.administrativeCode, t]));
const provinces = {
  '01': '21',
  AR: '22',
  '02': '23',
  MA: '24',
  '03': '25',
  16: '26',
  '08': '27',
  14: '28',
  '07': '29',
  '05': '30',
  13: '31',
  12: '32',
  '09': '33',
  15: '34',
  10: '35',
  '04': '4001',
};
const digest = (data) => createHash('sha256').update(data).digest('hex');
const seats = new Set(['PPLA', 'PPLC']);
const kinds = new Set([...seats, 'PPLA2', 'PPLA3', 'PPL', 'PPLL', 'PPLX', 'PPLF']);
const files = [...Object.values(provinces), 'capitals'];
const manifestPath = join(root, 'manifest.json');
const report = process.argv[2] === '--coverage';
const input = report ? undefined : process.argv[2];
const groups = Object.fromEntries(files.map((f) => [f, []]));
const manifest = {
  source: 'https://download.geonames.org/export/dump/CU.zip',
  license: 'https://creativecommons.org/licenses/by/4.0/',
  author: 'GeoNames',
  date: '2026-12-23',
  sha256: 'a76a1240ba6259f54e0fd2e2e52119a40da4a3c8104d6e466726f7d569d00bfc',
  parts: {},
};
if (input) {
  const raw = readFileSync(input);
  assert.equal(digest(raw), manifest.sha256, 'Revisar versión de CU.txt antes de actualizar');
  for (const line of raw.toString().split('\n')) {
    const [id, name, , , lat, lon, category, kind, country, , admin, municipality] =
      line.split('\t');
    if (category !== 'P' || !kinds.has(kind) || admin === '00') continue;
    assert.equal(country, 'CU', id);
    const province = provinces[admin];
    assert.ok(province, id);
    const code = province === '4001' ? province : municipality || null;
    if (code && province !== '4001' && byCode.get(code)?.parentId !== byCode.get(province).id) {
      console.warn('Conflicto', id, province, code);
      continue;
    }
    groups[province].push({ id, name, kind, lat: Number(lat), lon: Number(lon), province, code });
  }
  for (const code of Object.values(provinces)) {
    groups[code].sort((a, b) => Number(a.id) - Number(b.id));
    groups.capitals.push(...groups[code].filter((p) => seats.has(p.kind)));
  }
} else {
  for (const file of files) groups[file] = JSON.parse(readFileSync(join(root, file + '.json')));
}
const ids = new Set();
for (const file of files) {
  const rows = groups[file];
  assert.ok(rows.length, file);
  if (file !== 'capitals') {
    assert.equal(rows.filter((p) => seats.has(p.kind)).length, 1, file);
    for (const p of rows) {
      assert.ok(/^\d+$/.test(p.id) && !ids.has(p.id), p.id);
      ids.add(p.id);
      assert.ok(p.name.trim() && kinds.has(p.kind) && p.province === file, p.id);
      assert.ok(
        Number.isFinite(p.lat) &&
          Number.isFinite(p.lon) &&
          p.lat >= 19 &&
          p.lat <= 24 &&
          p.lon >= -85 &&
          p.lon <= -74,
        p.id,
      );
      if (p.code !== null) {
        const parent = byCode.get(p.code);
        assert.ok(
          parent &&
            (file === '4001'
              ? p.code === file
              : parent.type === 'municipality' && parent.parentId === byCode.get(file).id),
          p.id + ' ' + p.code,
        );
      }
    }
  }
  const data = JSON.stringify(rows) + '\n';
  manifest.parts[file] = {
    count: rows.length,
    bytes: Buffer.byteLength(data),
    sha256: digest(data),
  };
}
assert.deepEqual(
  groups.capitals,
  Object.values(provinces).flatMap((f) => groups[f].filter((p) => seats.has(p.kind))),
);
assert.equal(byCode.size, catalog.territories.length, 'DPA duplicada');
const municipalities = catalog.territories.filter((t) =>
  ['municipality', 'special-municipality'].includes(t.type),
);
assert.equal(municipalities.length, 168);
const rows = municipalities.map(({ administrativeCode: code, name, parentId }) => {
  assert.match(code, /^\d{4}$/);
  const province = code === '4001' ? code : code.slice(0, 2);
  assert.equal(parentId, code === '4001' ? 'cu' : byCode.get(province)?.id, code);
  const assigned = groups[province].filter((p) => p.code === code);
  const evidence = assigned.filter((p) => p.kind === 'PPLA2').map((p) => p.id);
  const provincialOnly = groups[province].filter((p) => p.code === null).length;
  return {
    code,
    name,
    province,
    assigned: assigned.length,
    provincialOnly,
    ppla2: evidence,
    absence: evidence.length
      ? null
      : assigned.length
        ? 'Sin PPLA2 en la partición municipal'
        : 'Sin asignación municipal',
    status: assigned.length ? 'REFERENCE' : provincialOnly ? 'PROVINCE_ONLY' : 'MISSING',
  };
});
if (report) console.log(JSON.stringify({ manifest, rows }, null, 2));
const missing = rows.filter((r) => !r.assigned);
assert.equal(
  missing.length,
  0,
  'Sin evidencia municipal: ' + missing.map((r) => r.code).join(', '),
);
if (input) {
  mkdirSync(root, { recursive: true });
  for (const file of files)
    writeFileSync(join(root, file + '.json'), JSON.stringify(groups[file]) + '\n');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
} else {
  assert.deepEqual(JSON.parse(readFileSync(manifestPath)), manifest);
  assert.deepEqual(readdirSync(root).sort(), [...files, 'manifest'].map((f) => f + '.json').sort());
}
console.error(ids.size, 'referencias,', groups.capitals.length, 'capitales y cabecera especial');
