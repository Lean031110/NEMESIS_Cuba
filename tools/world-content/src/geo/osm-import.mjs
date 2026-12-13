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

import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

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
    if (start === -1) return;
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

/**
 * Parser de un subconjunto de OSM XML: nodos, vías, relaciones y sus etiquetas.
 *
 * @param {string} xml
 * @returns {{nodes: Map<string, object>, ways: Array<object>, relations: Array<object>, bounds: object|null}}
 */
export function parseOsmXml(xml) {
  const nodes = new Map();
  const ways = [];
  const relations = [];
  let bounds = null;
  let current = null;
  for (const { closing, name, attributes, selfClosing } of readTags(xml)) {
    if (name === 'bounds' && !closing) {
      bounds = {
        minLat: Number(attributes.minlat),
        minLon: Number(attributes.minlon),
        maxLat: Number(attributes.maxlat),
        maxLon: Number(attributes.maxlon),
      };
      continue;
    }
    if (closing) {
      if (current && name === current.type) current = null;
      continue;
    }
    if (name === 'node') {
      const node = {
        id: String(attributes.id),
        lat: Number(attributes.lat),
        lon: Number(attributes.lon),
        version: attributes.version ? Number(attributes.version) : null,
        tags: {},
        nds: [],
        members: [],
      };
      nodes.set(node.id, node);
      current = selfClosing ? null : { type: 'node', value: node };
      continue;
    }
    if (name === 'way') {
      const way = {
        id: String(attributes.id),
        version: attributes.version ? Number(attributes.version) : null,
        tags: {},
        nds: [],
      };
      ways.push(way);
      current = selfClosing ? null : { type: 'way', value: way };
      continue;
    }
    if (name === 'relation') {
      const relation = {
        id: String(attributes.id),
        version: attributes.version ? Number(attributes.version) : null,
        tags: {},
        members: [],
      };
      relations.push(relation);
      current = selfClosing ? null : { type: 'relation', value: relation };
      continue;
    }
    if (name === 'tag' && current) {
      current.value.tags[attributes.k] = attributes.v;
      continue;
    }
    if (name === 'nd' && current?.type === 'way') {
      current.value.nds.push(String(attributes.ref));
      continue;
    }
    if (name === 'member' && current?.type === 'relation') {
      current.value.members.push({
        type: attributes.type,
        ref: String(attributes.ref),
        role: attributes.role ?? '',
      });
    }
  }
  return { nodes, ways, relations, bounds };
}

/** Lee un archivo `.osm` o `.osm.gz` y devuelve el modelo parseado. */
export async function readOsmFile(filePath) {
  const buffer = await readFile(filePath);
  const xml = filePath.endsWith('.gz')
    ? gunzipSync(buffer).toString('utf8')
    : buffer.toString('utf8');
  return parseOsmXml(xml);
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
  while (pending.length > 0) {
    let ring = pending.shift();
    // Cada unión consume una vía; sin unión salimos del bucle.
    while (pending.length) {
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first[0] === last[0] && first[1] === last[1] && ring.length >= 4) break;
      let joined = false;
      for (let i = 0; i < pending.length; i += 1) {
        const candidate = pending[i];
        let head = candidate[0];
        let tail = candidate[candidate.length - 1];
        if (
          (head[0] === first[0] && head[1] === first[1]) ||
          (tail[0] === last[0] && tail[1] === last[1])
        ) {
          candidate.reverse();
          [head, tail] = [tail, head];
        }
        if (tail[0] === first[0] && tail[1] === first[1]) {
          ring = [...candidate.slice(0, -1), ...ring];
          pending.splice(i, 1);
          joined = true;
          break;
        }
        if (head[0] === last[0] && head[1] === last[1]) {
          ring = [...ring, ...candidate.slice(1)];
          pending.splice(i, 1);
          joined = true;
          break;
        }
      }
      if (!joined) break;
    }
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] === last[0] && first[1] === last[1] && ring.length >= 4) rings.push(ring);
  }
  return rings;
}

function nodePosition(node) {
  return [node.lon, node.lat];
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
    for (const member of relation.members) {
      if (member.type !== 'way') continue;
      const way = wayById.get(member.ref);
      if (!way) continue;
      relationMemberWayIds.add(member.ref);
      const geometry = geometryFromNodes(way.nds, osm.nodes, { polygon: false });
      if (!geometry) continue;
      if (member.role === 'inner') innerLines.push(geometry.coordinates);
      else outerLines.push(geometry.coordinates);
    }
    const outer = assembleRings(outerLines);
    if (outer.length === 0) continue;
    const inner = assembleRings(innerLines);
    const polygons = outer.map((ring) => [ring]);
    for (const hole of inner) {
      let best = -1;
      let bestArea = Infinity;
      polygons.forEach((rings, index) => {
        const ring = rings[0];
        const box = ring.reduce(
          (acc, position) => [
            Math.min(acc[0], position[0]),
            Math.min(acc[1], position[1]),
            Math.max(acc[2], position[0]),
            Math.max(acc[3], position[1]),
          ],
          [Infinity, Infinity, -Infinity, -Infinity],
        );
        const inside = hole.every(
          (position) =>
            position[0] >= box[0] &&
            position[0] <= box[2] &&
            position[1] >= box[1] &&
            position[1] <= box[3],
        );
        if (inside && ring.length < bestArea) {
          bestArea = ring.length;
          best = index;
        }
      });
      if (best >= 0) polygons[best].push(hole);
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
