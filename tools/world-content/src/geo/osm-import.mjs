// Importador OpenStreetMap sin dependencias.
//
// Lee un extracto `.osm` (XML) y lo convierte en elementos geográficos
// normalizados. Conserva la geometría de fuente en EPSG:4326, el identificador
// original (`way/123`), la versión del elemento y los identificadores de nodo
// de las vías lineales. Esos identificadores son la base de la topología real
// del grafo: dos vías que comparten un nodo están conectadas; dos que se cruzan
// sin compartirlo no lo están (puentes, túneles, pasos a distinto nivel).
//
// El importador no decide licencias ni pertenencia territorial: el paquete
// declara ambas. No inventa nombres, direcciones ni coordenadas.

import { open } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import {
  bboxContains,
  boundariesCross,
  pointInRing,
  ringBBox,
  ringSignedArea,
} from './geometry.mjs';

// Límites por defecto del importador. Se comprueban antes de leer, al leer y
// durante el parseo: un extracto hostil o corrupto no puede agotar memoria.
export const DEFAULT_OSM_LIMITS = Object.freeze({
  maxCompressedBytes: 64 * 1024 * 1024,
  maxUncompressedBytes: 256 * 1024 * 1024,
  maxXmlChars: 256 * 1024 * 1024,
  maxNodes: 1_000_000,
  maxWays: 500_000,
  maxRelations: 100_000,
  maxTagsPerElement: 1_000,
  maxWayNodes: 100_000,
  maxRelationMembers: 10_000,
});

function resolveLimits(options = {}) {
  const limits = { ...DEFAULT_OSM_LIMITS, ...options };
  for (const [key, value] of Object.entries(limits)) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new RangeError(`OSM: límite inválido ${key}=${String(value)}`);
    }
  }
  return limits;
}

const ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
});

function decodeEntities(value) {
  return value.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (match, entity) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith('#')) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    return ENTITIES[entity] ?? match;
  });
}

// Subconjunto OSM: cada nombre se lee solo desde el cursor actual. Los valores
// entre comillas pueden incluir «>»; nunca reinterpretar su contenido como XML.
function* readTags(xml) {
  const identifier = /[A-Za-z0-9_:.-]+/y;
  let cursor = 0;
  function readName() {
    identifier.lastIndex = cursor;
    const match = identifier.exec(xml);
    if (!match) throw new SyntaxError('OSM: nombre ausente');
    cursor = identifier.lastIndex;
    return match[0];
  }
  function space() {
    while (cursor < xml.length && /\s/.test(xml[cursor])) cursor++;
  }
  while (cursor < xml.length) {
    const start = xml.indexOf('<', cursor);
    if (start === -1) {
      if (xml.slice(cursor).trim() !== '') throw new SyntaxError('OSM: texto fuera de etiquetas');
      return;
    }
    if (xml.slice(cursor, start).trim() !== '') {
      throw new SyntaxError('OSM: texto inesperado entre etiquetas');
    }
    cursor = start + 1;
    const terminator = xml.startsWith('!--', cursor) ? '-->' : xml[cursor] === '?' ? '?>' : null;
    if (terminator) {
      const end = xml.indexOf(terminator, cursor + (terminator === '-->' ? 3 : 1));
      if (end === -1) throw new SyntaxError('OSM: comentario o instrucción incompletos');
      cursor = end + terminator.length;
      continue;
    }
    const closing = xml[cursor] === '/';
    if (closing) cursor++;
    const name = readName();
    const attributes = Object.create(null);
    space();
    while (!closing && xml[cursor] !== '>' && xml[cursor] !== '/') {
      const key = readName();
      space();
      if (xml[cursor++] !== '=') throw new SyntaxError('OSM: atributo incompleto');
      space();
      const quote = xml[cursor++];
      if (quote !== '"' && quote !== "'") throw new SyntaxError('OSM: atributo sin comillas');
      const end = xml.indexOf(quote, cursor);
      if (end === -1) throw new SyntaxError('OSM: atributo sin cierre');
      const value = xml.slice(cursor, end);
      if (value.includes('<') || Object.hasOwn(attributes, key))
        throw new SyntaxError('OSM: atributo inválido');
      attributes[key] = decodeEntities(value);
      cursor = end + 1;
      space();
    }
    const selfClosing = !closing && xml[cursor] === '/';
    if (selfClosing) cursor++;
    if (xml[cursor++] !== '>') throw new SyntaxError('OSM: etiqueta incompleta');
    yield { closing, name, attributes, selfClosing };
  }
}

function parseVersion(attributes, label) {
  if (attributes.version === undefined || attributes.version === '') return null;
  const version = Number(attributes.version);
  if (!Number.isFinite(version) || version < 0) {
    throw new SyntaxError(`OSM: versión inválida en ${label}`);
  }
  return version;
}

function requireId(attributes, label, seen) {
  const raw = attributes.id;
  if (raw === undefined || !/^-?\d+$/.test(String(raw))) {
    throw new SyntaxError(`OSM: ${label} sin id válido`);
  }
  const id = String(raw);
  if (seen.has(id)) throw new SyntaxError(`OSM: ${label} duplicado ${id}`);
  return id;
}

/**
 * Parser de un subconjunto de OSM XML: nodos, vías, relaciones y sus etiquetas.
 *
 * Rechaza XML incompleto, coordenadas no finitas o fuera de rango, ids
 * duplicados, referencias inexistentes y cualquier exceso de los límites.
 *
 * @param {string} xml
 * @param {Partial<typeof DEFAULT_OSM_LIMITS>} [options]
 * @returns {{nodes: Map<string, object>, ways: Array<object>, relations: Array<object>, bounds: object|null}}
 */
export function parseOsmXml(xml, options = {}) {
  const limits = resolveLimits(options);
  if (typeof xml !== 'string') throw new TypeError('OSM: el contenido debe ser texto');
  if (xml.length > limits.maxXmlChars) {
    throw new RangeError(`OSM: el XML supera el máximo de ${limits.maxXmlChars} caracteres`);
  }
  const nodes = new Map();
  const ways = [];
  const relations = [];
  const wayIds = new Set();
  const relationIds = new Set();
  const tagCounts = new WeakMap();
  let bounds = null;
  let current = null;
  let rootSeen = false;
  let rootClosed = false;
  let elementCount = 0;

  const checkCount = (limit, label) => {
    if (elementCount === undefined) return;
    if (label === 'node' && nodes.size >= limit) {
      throw new RangeError(`OSM: se supera el máximo de ${limit} nodos`);
    }
    if (label === 'way' && ways.length >= limit) {
      throw new RangeError(`OSM: se supera el máximo de ${limit} vías`);
    }
    if (label === 'relation' && relations.length >= limit) {
      throw new RangeError(`OSM: se supera el máximo de ${limit} relaciones`);
    }
  };

  for (const { closing, name, attributes, selfClosing } of readTags(xml)) {
    if (!rootSeen) {
      if (closing || name !== 'osm') {
        throw new SyntaxError('OSM: se esperaba el elemento raíz <osm>');
      }
      rootSeen = true;
      if (selfClosing) rootClosed = true;
      continue;
    }
    if (rootClosed) throw new SyntaxError('OSM: contenido después del elemento raíz');
    if (closing) {
      if (current) {
        if (name !== current.type) {
          throw new SyntaxError(
            `OSM: cierre inesperado </${name}>; se esperaba </${current.type}>`,
          );
        }
        current = null;
        continue;
      }
      if (name === 'osm') {
        rootClosed = true;
        continue;
      }
      throw new SyntaxError(`OSM: cierre inesperado </${name}>`);
    }
    if (name === 'osm') throw new SyntaxError('OSM: elemento raíz duplicado');
    if (name === 'bounds') {
      if (current) throw new SyntaxError('OSM: <bounds> dentro de un elemento');
      const values = ['minlat', 'minlon', 'maxlat', 'maxlon'].map((key) => {
        const value = attributes[key];
        const numeric = value === undefined || value === '' ? NaN : Number(value);
        if (!Number.isFinite(numeric)) throw new SyntaxError(`OSM: bounds inválido (${key})`);
        return numeric;
      });
      const [minLat, minLon, maxLat, maxLon] = values;
      if (
        minLat < -90 ||
        maxLat > 90 ||
        minLon < -180 ||
        maxLon > 180 ||
        minLat > maxLat ||
        minLon > maxLon
      ) {
        throw new SyntaxError('OSM: bounds fuera de rango o invertido');
      }
      bounds = { minLat, minLon, maxLat, maxLon };
      continue;
    }
    if (name === 'node' || name === 'way' || name === 'relation') {
      if (current) throw new SyntaxError(`OSM: <${name}> anidado dentro de <${current.type}>`);
      elementCount += 1;
      if (name === 'node') {
        checkCount(limits.maxNodes, 'node');
        const id = requireId(attributes, 'nodo', nodes);
        const lat =
          attributes.lat === undefined || attributes.lat === '' ? NaN : Number(attributes.lat);
        const lon =
          attributes.lon === undefined || attributes.lon === '' ? NaN : Number(attributes.lon);
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          lat < -90 ||
          lat > 90 ||
          lon < -180 ||
          lon > 180
        ) {
          throw new SyntaxError(`OSM: coordenadas no finitas o fuera de rango en nodo ${id}`);
        }
        const node = {
          id,
          lat,
          lon,
          version: parseVersion(attributes, `nodo ${id}`),
          tags: {},
          nds: [],
          members: [],
        };
        nodes.set(id, node);
        current = selfClosing ? null : { type: 'node', value: node };
        continue;
      }
      if (name === 'way') {
        checkCount(limits.maxWays, 'way');
        const id = requireId(attributes, 'vía', wayIds);
        const way = {
          id,
          version: parseVersion(attributes, `vía ${id}`),
          tags: {},
          nds: [],
        };
        wayIds.add(id);
        ways.push(way);
        current = selfClosing ? null : { type: 'way', value: way };
        continue;
      }
      checkCount(limits.maxRelations, 'relation');
      const id = requireId(attributes, 'relación', relationIds);
      const relation = {
        id,
        version: parseVersion(attributes, `relación ${id}`),
        tags: {},
        members: [],
      };
      relationIds.add(id);
      relations.push(relation);
      current = selfClosing ? null : { type: 'relation', value: relation };
      continue;
    }
    if (name === 'tag') {
      if (!current) throw new SyntaxError('OSM: <tag> fuera de un elemento');
      if (attributes.k === undefined || attributes.k === '' || attributes.v === undefined) {
        throw new SyntaxError('OSM: etiqueta incompleta');
      }
      const count = (tagCounts.get(current.value) ?? 0) + 1;
      if (count > limits.maxTagsPerElement) {
        throw new RangeError(
          `OSM: un elemento supera el máximo de ${limits.maxTagsPerElement} etiquetas`,
        );
      }
      tagCounts.set(current.value, count);
      current.value.tags[attributes.k] = attributes.v;
      continue;
    }
    if (name === 'nd') {
      if (current?.type !== 'way') throw new SyntaxError('OSM: <nd> fuera de una vía');
      if (attributes.ref === undefined || attributes.ref === '') {
        throw new SyntaxError('OSM: referencia de nodo ausente');
      }
      if (current.value.nds.length >= limits.maxWayNodes) {
        throw new RangeError(`OSM: una vía supera el máximo de ${limits.maxWayNodes} nodos`);
      }
      current.value.nds.push(String(attributes.ref));
      continue;
    }
    if (name === 'member') {
      if (current?.type !== 'relation')
        throw new SyntaxError('OSM: <member> fuera de una relación');
      if (
        !['node', 'way', 'relation'].includes(attributes.type) ||
        attributes.ref === undefined ||
        attributes.ref === ''
      ) {
        throw new SyntaxError('OSM: miembro de relación incompleto');
      }
      if (current.value.members.length >= limits.maxRelationMembers) {
        throw new RangeError(
          `OSM: una relación supera el máximo de ${limits.maxRelationMembers} miembros`,
        );
      }
      current.value.members.push({
        type: attributes.type,
        ref: String(attributes.ref),
        role: attributes.role ?? '',
      });
      continue;
    }
    throw new SyntaxError(`OSM: elemento desconocido <${name}>`);
  }
  if (!rootSeen) throw new SyntaxError('OSM: falta el elemento raíz <osm>');
  if (!rootClosed || current) throw new SyntaxError('OSM: estructura XML incompleta');

  for (const way of ways) {
    for (const ref of way.nds) {
      if (!nodes.has(ref)) {
        throw new SyntaxError(`OSM: referencia a nodo inexistente ${ref} en vía ${way.id}`);
      }
    }
  }
  for (const relation of relations) {
    for (const member of relation.members) {
      const exists =
        (member.type === 'node' && nodes.has(member.ref)) ||
        (member.type === 'way' && wayIds.has(member.ref)) ||
        (member.type === 'relation' && relationIds.has(member.ref));
      if (!exists) {
        throw new SyntaxError(
          `OSM: referencia a ${member.type} inexistente ${member.ref} en relación ${relation.id}`,
        );
      }
    }
  }
  return { nodes, ways, relations, bounds };
}

/** Lee un archivo `.osm` o `.osm.gz` con límites antes y durante la lectura. */
export async function readOsmFile(filePath, options = {}) {
  const limits = resolveLimits(options);
  const compressed = filePath.endsWith('.gz');
  const byteLimit = compressed ? limits.maxCompressedBytes : limits.maxUncompressedBytes;
  const handle = await open(filePath, 'r');
  let buffer;
  try {
    const stats = await handle.stat();
    if (!stats.isFile()) throw new Error(`OSM: ${filePath} no es un archivo regular`);
    if (stats.size > byteLimit) {
      throw new RangeError(
        `OSM: el archivo ${compressed ? 'comprimido' : 'sin comprimir'} supera ${byteLimit} bytes`,
      );
    }
    // Leer como máximo un byte por encima del límite: si el archivo crece entre
    // stat y read, se detecta sin reservar memoria ilimitada.
    const capacity = Math.min(stats.size + 1, byteLimit + 1);
    const raw = Buffer.alloc(capacity);
    const { bytesRead } = await handle.read(raw, 0, capacity, 0);
    if (bytesRead > byteLimit) {
      throw new RangeError(`OSM: el archivo supera ${byteLimit} bytes`);
    }
    buffer = raw.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
  let xml;
  if (compressed) {
    let decompressed;
    try {
      decompressed = gunzipSync(buffer, { maxOutputLength: limits.maxUncompressedBytes });
    } catch (error) {
      if (error instanceof RangeError || error?.code === 'ERR_BUFFER_TOO_LARGE') {
        throw new RangeError(
          `OSM: el archivo descomprimido supera el máximo de ${limits.maxUncompressedBytes} bytes`,
        );
      }
      throw error;
    }
    xml = decompressed.toString('utf8');
  } else {
    xml = buffer.toString('utf8');
  }
  if (xml.length > limits.maxXmlChars) {
    throw new RangeError(`OSM: el XML supera el máximo de ${limits.maxXmlChars} caracteres`);
  }
  return parseOsmXml(xml, limits);
}

export const ROAD_CLASSES = Object.freeze([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'pedestrian',
  'service',
  'track',
  'footway',
  'path',
  'steps',
  'cycleway',
  'bridleway',
  'corridor',
  'alley',
]);

const PEDESTRIAN_CLASSES = new Set([
  'pedestrian',
  'footway',
  'path',
  'steps',
  'living_street',
  'residential',
  'service',
  'track',
  'cycleway',
  'bridleway',
  'corridor',
  'alley',
  'unclassified',
  'tertiary',
  'secondary',
  'primary',
]);

const VEHICLE_CLASSES = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
  'track',
]);

const PARK_LEISURE = new Set(['park', 'garden', 'playground', 'pitch', 'stadium', 'common']);
const PARK_LANDUSE = new Set(['recreation_ground', 'grass', 'village_green', 'forest', 'meadow']);
const PARK_NATURAL = new Set(['wood', 'scrub', 'grassland']);
const URBAN_LANDUSE = new Set([
  'residential',
  'commercial',
  'industrial',
  'institutional',
  'retail',
]);
const POI_AMENITY = new Set([
  'bank',
  'bar',
  'cafe',
  'clinic',
  'dentist',
  'doctors',
  'fast_food',
  'hospital',
  'library',
  'marketplace',
  'pharmacy',
  'place_of_worship',
  'police',
  'post_office',
  'restaurant',
  'school',
  'townhall',
  'university',
  'bus_station',
  'fuel',
  'theatre',
  'cinema',
  'museum',
]);
const POI_SHOP = new Set([
  'convenience',
  'supermarket',
  'bakery',
  'butcher',
  'clothes',
  'hardware',
]);

const KEPT_TAGS = new Set([
  'name',
  'name:es',
  'highway',
  'building',
  'building:levels',
  'building:use',
  'addr:housenumber',
  'addr:street',
  'addr:city',
  'addr:postcode',
  'amenity',
  'shop',
  'tourism',
  'office',
  'healthcare',
  'leisure',
  'historic',
  'religion',
  'denomination',
  'public_transport',
  'railway',
  'waterway',
  'natural',
  'landuse',
  'place',
  'barrier',
  'surface',
  'smoothness',
  'width',
  'lanes',
  'oneway',
  'junction',
  'access',
  'foot',
  'bicycle',
  'motor_vehicle',
  'wheelchair',
  'incline',
  'layer',
  'bridge',
  'tunnel',
  'covered',
  'kerb',
  'sidewalk',
  'crossing',
  'opening_hours',
  'ref',
  'height',
  'min_height',
  'roof:shape',
  'wall',
  'colour',
  'shelter',
  'bench',
  'capacity',
  'brand',
  'cuisine',
  'rooms',
  'beds',
]);

function selectTags(tags) {
  const selected = {};
  for (const key of Object.keys(tags).sort()) {
    if (KEPT_TAGS.has(key)) selected[key] = tags[key];
  }
  return selected;
}

function isArea(tags) {
  if (tags.area === 'yes') return true;
  if (tags.area === 'no') return false;
  if (tags.building || tags['building:part']) return true;
  if (tags.landuse || tags.natural === 'water' || tags.natural === 'wood') return true;
  if (tags.leisure && tags.leisure !== 'track') return true;
  if (tags.amenity && tags.amenity !== 'parking' && tags.amenity !== 'fuel') return true;
  if (tags.waterway === 'riverbank' || tags.waterway === 'dock') return true;
  if (tags.place && ['island', 'islet', 'square'].includes(tags.place)) return true;
  if (tags.highway === 'pedestrian' && tags.area === 'yes') return true;
  return false;
}

function closed(nds) {
  return nds.length >= 4 && nds[0] === nds[nds.length - 1];
}

/** Ensambla anillos a partir de vías que comparten extremos (relaciones multipolígono). */
export function assembleRings(wayGeometries) {
  const pending = wayGeometries.map((line) => line.map((position) => [...position]));
  const rings = [];
  const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  while (pending.length > 0) {
    let ring = pending.shift();
    for (;;) {
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (same(first, last) && ring.length >= 4) break;
      let joined = false;
      for (let i = 0; i < pending.length; i += 1) {
        const candidate = pending[i];
        const head = candidate[0];
        const tail = candidate[candidate.length - 1];
        if (same(candidate[0], candidate[candidate.length - 1]) && candidate.length >= 4) {
          continue;
        }
        if (same(tail, first)) {
          ring = [...candidate.slice(0, -1), ...ring];
          pending.splice(i, 1);
          joined = true;
          break;
        }
        if (same(head, first)) {
          ring = [...candidate.slice().reverse().slice(0, -1), ...ring];
          pending.splice(i, 1);
          joined = true;
          break;
        }
        if (same(head, last)) {
          ring = [...ring, ...candidate.slice(1)];
          pending.splice(i, 1);
          joined = true;
          break;
        }
        if (same(tail, last)) {
          ring = [...ring, ...candidate.slice().reverse().slice(1)];
          pending.splice(i, 1);
          joined = true;
          break;
        }
      }
      if (!joined) break;
    }
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (same(first, last) && ring.length >= 4) rings.push(ring);
  }
  return rings;
}

function nodePosition(node) {
  return [node.lon, node.lat];
}

// Contención real de un anillo en otro: caja, ausencia de cruces de borde y
// todos los vértices del hueco dentro de la concha.
function ringContainsRing(shell, hole) {
  if (!bboxContains(ringBBox(shell), ringBBox(hole))) return false;
  if (boundariesCross(shell, hole)) return false;
  for (const position of hole) {
    if (!pointInRing(position, shell)) return false;
  }
  return true;
}

function geometryFromNodes(nodeRefs, nodes, { polygon }) {
  const positions = [];
  for (const ref of nodeRefs) {
    const node = nodes.get(ref);
    if (!node) continue;
    positions.push(nodePosition(node));
  }
  if (polygon) {
    if (positions.length < 3) return null;
    const first = positions[0];
    const last = positions[positions.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) positions.push([...first]);
    return { type: 'Polygon', coordinates: [positions] };
  }
  if (positions.length < 2) return null;
  return { type: 'LineString', coordinates: positions };
}

function classifyWay(tags) {
  if (tags.highway) {
    if (tags.highway === 'proposed' || tags.highway === 'construction') return null;
    return { kind: 'road', class: tags.highway };
  }
  if (tags.railway) return { kind: 'railway', class: tags.railway };
  if (tags.waterway) return { kind: 'waterway', class: tags.waterway };
  if (tags.natural === 'coastline') return { kind: 'coastline', class: 'coastline' };
  if (tags.natural === 'water' || tags.waterway === 'riverbank' || tags.landuse === 'reservoir') {
    return { kind: 'water', class: 'water' };
  }
  if (tags.building)
    return { kind: 'building', class: tags.building === 'yes' ? 'yes' : tags.building };
  if (tags.barrier) return { kind: 'barrier', class: tags.barrier };
  if (tags.leisure && PARK_LEISURE.has(tags.leisure)) return { kind: 'park', class: tags.leisure };
  if (tags.landuse && PARK_LANDUSE.has(tags.landuse)) return { kind: 'park', class: tags.landuse };
  if (tags.natural && PARK_NATURAL.has(tags.natural)) return { kind: 'park', class: tags.natural };
  if (tags.landuse && URBAN_LANDUSE.has(tags.landuse)) {
    return { kind: 'landuse', class: tags.landuse };
  }
  if (tags.place) return { kind: 'place', class: tags.place };
  return null;
}

function classifyNode(tags) {
  if (tags.railway === 'station' || tags.public_transport === 'station') {
    return { kind: 'transport-stop', class: 'station' };
  }
  if (tags.highway === 'bus_stop' || tags.public_transport === 'platform') {
    return { kind: 'transport-stop', class: 'platform' };
  }
  if (tags.amenity && POI_AMENITY.has(tags.amenity)) return { kind: 'poi', class: tags.amenity };
  if (tags.shop && POI_SHOP.has(tags.shop)) return { kind: 'poi', class: `shop-${tags.shop}` };
  if (tags.tourism) return { kind: 'poi', class: `tourism-${tags.tourism}` };
  if (tags.historic) return { kind: 'poi', class: `historic-${tags.historic}` };
  if (tags.office) return { kind: 'poi', class: `office-${tags.office}` };
  if (
    tags.place &&
    ['city', 'town', 'village', 'hamlet', 'neighbourhood', 'suburb', 'quarter'].includes(tags.place)
  ) {
    return { kind: 'settlement', class: tags.place };
  }
  if (tags['addr:housenumber']) return { kind: 'address', class: 'address' };
  return null;
}

/**
 * Convierte un extracto OSM en elementos normalizados.
 *
 * @param {{nodes: Map<string,object>, ways: Array<object>, relations: Array<object>}} osm
 * @param {{sourceId: string, territoryId?: string|null, areaId?: string|null}} options
 */
export function osmToFeatures(osm, options) {
  const { sourceId, territoryId = null, areaId = null } = options;
  const features = [];
  const wayById = new Map(osm.ways.map((way) => [way.id, way]));
  const relationMemberWayIds = new Set();
  const emittedRelationWayIds = new Set();

  const base = (feature) => ({
    sourceId,
    dataProvenance: 'imported',
    territoryId,
    areaId,
    ...feature,
  });

  for (const way of osm.ways) {
    const classification = classifyWay(way.tags);
    if (!classification) continue;
    const polygon = isArea(way.tags) && closed(way.nds);
    const geometry = geometryFromNodes(way.nds, osm.nodes, { polygon });
    if (!geometry) continue;
    const tags = selectTags(way.tags);
    const address =
      tags['addr:housenumber'] || tags['addr:street']
        ? {
            houseNumber: tags['addr:housenumber'] ?? null,
            street: tags['addr:street'] ?? null,
            city: tags['addr:city'] ?? null,
            postcode: tags['addr:postcode'] ?? null,
          }
        : null;
    features.push(
      base({
        id: `osm-way-${way.id}`,
        kind: classification.kind,
        class: classification.class,
        name: tags.name ?? null,
        geometry,
        sourceFeatureId: `way/${way.id}`,
        sourceVersion: way.version,
        sourceNodeIds: polygon ? null : [...way.nds],
        tags,
        address,
        area: classification.kind === 'building' || classification.kind === 'park',
      }),
    );
  }

  for (const relation of osm.relations) {
    if (relation.tags.type !== 'multipolygon' && relation.tags.type !== 'boundary') continue;
    const classification = classifyWay(relation.tags);
    if (
      !classification ||
      !['building', 'water', 'park', 'landuse'].includes(classification.kind)
    ) {
      continue;
    }
    const outerLines = [];
    const innerLines = [];
    const relationWayRefs = [];
    for (const member of relation.members) {
      if (member.type !== 'way') continue;
      const way = wayById.get(member.ref);
      if (!way) continue;
      relationWayRefs.push(member.ref);
      const geometry = geometryFromNodes(way.nds, osm.nodes, { polygon: false });
      if (!geometry) continue;
      if (member.role === 'inner') innerLines.push(geometry.coordinates);
      else outerLines.push(geometry.coordinates);
    }
    const outer = assembleRings(outerLines);
    if (outer.length === 0) continue;
    const inner = assembleRings(innerLines);
    const polygons = outer.map((ring) => [ring]);
    let valid = true;
    for (const hole of inner) {
      // Un hueco pertenece a la concha que lo contiene de verdad y tiene el
      // área menor. La caja delimitadora o la longitud del anillo no deciden:
      // un polígono cóncavo puede contener la caja de un hueco sin contenerlo.
      let best = -1;
      let bestArea = Infinity;
      polygons.forEach((rings, index) => {
        const shell = rings[0];
        if (!ringContainsRing(shell, hole)) return;
        const area = Math.abs(ringSignedArea(shell));
        if (area < bestArea) {
          bestArea = area;
          best = index;
        }
      });
      if (best < 0) {
        valid = false;
        break;
      }
      polygons[best].push(hole);
    }
    // Un multipolígono con huecos sin concha válida es una geometría inválida:
    // no se emite ni se inventa una concha.
    if (!valid) continue;
    for (const ref of relationWayRefs) {
      relationMemberWayIds.add(ref);
      emittedRelationWayIds.add(ref);
    }
    const geometry =
      polygons.length === 1
        ? { type: 'Polygon', coordinates: polygons[0] }
        : { type: 'MultiPolygon', coordinates: polygons };
    const tags = selectTags(relation.tags);
    features.push(
      base({
        id: `osm-relation-${relation.id}`,
        kind: classification.kind,
        class: classification.class,
        name: tags.name ?? null,
        geometry,
        sourceFeatureId: `relation/${relation.id}`,
        sourceVersion: relation.version,
        sourceNodeIds: null,
        tags,
        address: null,
        area: true,
      }),
    );
  }

  // Una vía que forma parte de un multipolígono no se duplica como elemento
  // independiente: se conserva dentro de la relación.
  const filtered = features.filter(
    (feature) =>
      !(
        feature.sourceFeatureId.startsWith('way/') &&
        relationMemberWayIds.has(feature.sourceFeatureId.slice(4)) &&
        emittedRelationWayIds.has(feature.sourceFeatureId.slice(4)) &&
        feature.kind !== 'road'
      ),
  );

  for (const node of osm.nodes.values()) {
    const tags = selectTags(node.tags);
    const classification = classifyNode(node.tags);
    if (!classification) continue;
    filtered.push(
      base({
        id: `osm-node-${node.id}`,
        kind: classification.kind,
        class: classification.class,
        name: tags.name ?? null,
        geometry: { type: 'Point', coordinates: [node.lon, node.lat] },
        sourceFeatureId: `node/${node.id}`,
        sourceVersion: node.version,
        sourceNodeIds: null,
        tags,
        address:
          tags['addr:housenumber'] || tags['addr:street']
            ? {
                houseNumber: tags['addr:housenumber'] ?? null,
                street: tags['addr:street'] ?? null,
                city: tags['addr:city'] ?? null,
                postcode: tags['addr:postcode'] ?? null,
              }
            : null,
        area: false,
      }),
    );
  }

  filtered.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return filtered;
}

/** Accesibilidad derivada de etiquetas OSM. Nunca se asume transitable por defecto. */
export function accessibilityOf(feature) {
  const tags = feature.tags ?? {};
  if (feature.kind === 'road') {
    const pedestrian =
      PEDESTRIAN_CLASSES.has(feature.class) &&
      tags.foot !== 'no' &&
      tags.access !== 'private' &&
      tags.access !== 'no';
    const vehicle =
      VEHICLE_CLASSES.has(feature.class) &&
      tags.motor_vehicle !== 'no' &&
      tags.access !== 'private' &&
      tags.access !== 'no';
    const wheelchair =
      feature.class === 'steps'
        ? 'no'
        : tags.wheelchair === 'yes'
          ? 'yes'
          : tags.wheelchair === 'no'
            ? 'no'
            : 'unknown';
    return {
      pedestrian,
      vehicle,
      bicycle: tags.bicycle !== 'no',
      wheelchair,
      oneway:
        tags.oneway === 'yes' || tags.oneway === 'true' || tags.junction === 'roundabout'
          ? 'forward'
          : tags.oneway === '-1'
            ? 'backward'
            : 'no',
      surface: tags.surface ?? null,
      smoothness: tags.smoothness ?? null,
      widthMeters: tags.width ? Number.parseFloat(tags.width) || null : null,
      steps: feature.class === 'steps',
      bridge: tags.bridge === 'yes' || tags.bridge === 'viaduct',
      tunnel: tags.tunnel === 'yes',
      layer: tags.layer ? Number.parseInt(tags.layer, 10) || 0 : 0,
      crossing: tags.crossing ?? null,
      sidewalk: tags.sidewalk ?? null,
      kerb: tags.kerb ?? null,
      indoor: feature.class === 'corridor',
    };
  }
  if (feature.kind === 'building' || feature.kind === 'poi') {
    return {
      pedestrian: false,
      vehicle: false,
      wheelchair: tags.wheelchair === 'yes' ? 'yes' : tags.wheelchair === 'no' ? 'no' : 'unknown',
      entrance: null,
    };
  }
  return { pedestrian: false, vehicle: false, wheelchair: 'unknown' };
}
