// Geometría geoespacial sin dependencias.
//
// Este módulo implementa el subconjunto de GeoJSON (RFC 7946) que el registro
// geográfico necesita: Point, MultiPoint, LineString, MultiLineString, Polygon
// y MultiPolygon. No valida semántica territorial ni licencias: solo forma,
// topología local y operaciones geométricas deterministas.
//
// Decisiones:
// - Las coordenadas de entrada son `[x, y]` (longitud/latitud o metros). La
//   tercera coordenada se rechaza: la altitud no participa en navegación 2D.
// - Un anillo debe estar cerrado y tener al menos 4 posiciones. Se informa, no
//   se corrige en silencio: la geometría de fuente nunca se reescribe.
// - La detección de autointersección usa una rejilla uniforme para no ser
//   cuadrática en polígonos grandes.
// - `area` y `length` solo tienen sentido en coordenadas métricas. El llamador
//   decide la unidad; este módulo no la adivina.

export const GEOMETRY_TYPES = Object.freeze([
  'Point',
  'MultiPoint',
  'LineString',
  'MultiLineString',
  'Polygon',
  'MultiPolygon',
]);

const AREAL_TYPES = new Set(['Polygon', 'MultiPolygon']);
const LINEAR_TYPES = new Set(['LineString', 'MultiLineString']);

export const GEOMETRY_FINDING = Object.freeze({
  INVALID_TYPE: 'INVALID_GEOMETRY_TYPE',
  INVALID_COORDINATES: 'INVALID_GEOMETRY_COORDINATES',
  TOO_FEW_POSITIONS: 'GEOMETRY_TOO_FEW_POSITIONS',
  UNCLOSED_RING: 'GEOMETRY_UNCLOSED_RING',
  DUPLICATE_POSITION: 'GEOMETRY_DUPLICATE_POSITION',
  ZERO_LENGTH: 'GEOMETRY_ZERO_LENGTH_SEGMENT',
  SELF_INTERSECTION: 'GEOMETRY_SELF_INTERSECTION',
  HOLE_OUTSIDE_SHELL: 'GEOMETRY_HOLE_OUTSIDE_SHELL',
  HOLE_OVERLAP: 'GEOMETRY_HOLE_OVERLAP',
  COMPONENT_OVERLAP: 'GEOMETRY_COMPONENT_OVERLAP',
  EMPTY: 'GEOMETRY_EMPTY',
  OUT_OF_RANGE: 'GEOMETRY_OUT_OF_RANGE',
});

function finding(code, path, message, severity = 'error') {
  return { severity, code, path, message };
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPosition(value) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    isFiniteNumber(value[0]) &&
    isFiniteNumber(value[1])
  );
}

function positionsEqual(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

/**
 * Valida la forma de una geometría GeoJSON.
 *
 * @param {unknown} geometry
 * @param {{ path?: string, min?: number, max?: number, maxPositions?: number }} [options]
 *   `min`/`max` acotan cada coordenada (por ejemplo, longitud/latitud).
 * @returns {Array<{severity:string,code:string,path:string,message:string}>}
 */
export function validateGeometry(geometry, options = {}) {
  const { path = '$', min = -Infinity, max = Infinity, maxPositions = 5_000_000 } = options;
  const findings = [];
  if (!geometry || typeof geometry !== 'object' || Array.isArray(geometry)) {
    findings.push(finding(GEOMETRY_FINDING.INVALID_TYPE, path, 'la geometría debe ser un objeto'));
    return findings;
  }
  const type = geometry.type;
  if (!GEOMETRY_TYPES.includes(type)) {
    findings.push(
      finding(
        GEOMETRY_FINDING.INVALID_TYPE,
        `${path}.type`,
        `tipo de geometría no admitido: ${String(type)}`,
      ),
    );
    return findings;
  }
  if (!('coordinates' in geometry)) {
    findings.push(
      finding(GEOMETRY_FINDING.INVALID_COORDINATES, path, 'falta coordinates en la geometría'),
    );
    return findings;
  }
  const coords = geometry.coordinates;
  let count = 0;

  const checkPosition = (position, at) => {
    if (!isPosition(position)) {
      findings.push(
        finding(
          GEOMETRY_FINDING.INVALID_COORDINATES,
          at,
          'una posición debe ser [x, y] con dos números finitos',
        ),
      );
      return false;
    }
    count += 1;
    if (
      position[0] < min ||
      position[0] > max ||
      position[1] < (options.minY ?? min) ||
      position[1] > (options.maxY ?? max)
    ) {
      findings.push(
        finding(
          GEOMETRY_FINDING.OUT_OF_RANGE,
          at,
          `posición fuera de rango: [${position[0]}, ${position[1]}]`,
        ),
      );
      return false;
    }
    return true;
  };

  const checkLine = (line, at, { closed }) => {
    if (!Array.isArray(line)) {
      findings.push(finding(GEOMETRY_FINDING.INVALID_COORDINATES, at, 'se esperaba un arreglo'));
      return;
    }
    if (line.length < 2) {
      findings.push(
        finding(GEOMETRY_FINDING.TOO_FEW_POSITIONS, at, 'una línea necesita al menos 2 posiciones'),
      );
      return;
    }
    let valid = true;
    for (let i = 0; i < line.length; i += 1) valid = checkPosition(line[i], `${at}[${i}]`) && valid;
    if (!valid) return;
    if (closed) {
      if (line.length < 4) {
        findings.push(
          finding(
            GEOMETRY_FINDING.TOO_FEW_POSITIONS,
            at,
            'un anillo necesita al menos 4 posiciones (incluida la de cierre)',
          ),
        );
      }
      if (!positionsEqual(line[0], line[line.length - 1])) {
        findings.push(finding(GEOMETRY_FINDING.UNCLOSED_RING, at, 'el anillo no está cerrado'));
      }
    }
    for (let i = 1; i < line.length; i += 1) {
      if (positionsEqual(line[i - 1], line[i])) {
        findings.push(
          finding(
            GEOMETRY_FINDING.DUPLICATE_POSITION,
            `${at}[${i}]`,
            'posición consecutiva duplicada (segmento de longitud cero)',
          ),
        );
        break;
      }
    }
  };

  if (type === 'Point') {
    checkPosition(coords, `${path}.coordinates`);
  } else if (type === 'MultiPoint') {
    if (!Array.isArray(coords)) {
      findings.push(
        finding(
          GEOMETRY_FINDING.INVALID_COORDINATES,
          `${path}.coordinates`,
          'se esperaba un arreglo',
        ),
      );
    } else {
      if (coords.length === 0) {
        findings.push(finding(GEOMETRY_FINDING.EMPTY, path, 'MultiPoint vacío'));
      }
      coords.forEach((position, index) => checkPosition(position, `${path}.coordinates[${index}]`));
    }
  } else if (type === 'LineString') {
    checkLine(coords, `${path}.coordinates`, { closed: false });
  } else if (type === 'MultiLineString') {
    if (!Array.isArray(coords) || coords.length === 0) {
      findings.push(finding(GEOMETRY_FINDING.EMPTY, path, 'MultiLineString vacío'));
    } else {
      coords.forEach((line, index) =>
        checkLine(line, `${path}.coordinates[${index}]`, { closed: false }),
      );
    }
  } else if (type === 'Polygon') {
    if (!Array.isArray(coords) || coords.length === 0) {
      findings.push(finding(GEOMETRY_FINDING.EMPTY, path, 'Polygon sin anillos'));
    } else {
      coords.forEach((ring, index) =>
        checkLine(ring, `${path}.coordinates[${index}]`, { closed: true }),
      );
    }
  } else if (type === 'MultiPolygon') {
    if (!Array.isArray(coords) || coords.length === 0) {
      findings.push(finding(GEOMETRY_FINDING.EMPTY, path, 'MultiPolygon vacío'));
    } else {
      coords.forEach((polygon, pIndex) => {
        if (!Array.isArray(polygon) || polygon.length === 0) {
          findings.push(
            finding(
              GEOMETRY_FINDING.EMPTY,
              `${path}.coordinates[${pIndex}]`,
              'polígono sin anillos',
            ),
          );
          return;
        }
        polygon.forEach((ring, rIndex) =>
          checkLine(ring, `${path}.coordinates[${pIndex}][${rIndex}]`, { closed: true }),
        );
      });
    }
  }

  if (count > maxPositions) {
    findings.push(
      finding(
        GEOMETRY_FINDING.OUT_OF_RANGE,
        path,
        `la geometría supera el máximo de ${maxPositions} posiciones`,
      ),
    );
  }

  if (findings.length === 0 && AREAL_TYPES.has(type)) {
    try {
      findings.push(...validateArealTopology(geometry, path));
    } catch (error) {
      if (!(error instanceof TopologyBudgetError)) throw error;
      findings.push(finding(GEOMETRY_FINDING.OUT_OF_RANGE, path, error.message));
    }
  }
  return findings;
}

/** Topología de polígonos: autointersección, huecos fuera de la concha y huecos solapados. */
export function validateArealTopology(geometry, path = '$') {
  const findings = [];
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  polygons.forEach((rings, pIndex) => {
    const base = geometry.type === 'Polygon' ? path : `${path}.coordinates[${pIndex}]`;
    const shell = rings[0];
    if (!shell) return;
    const shellBox = ringBBox(shell);
    const intersections = ringSelfIntersections(shell);
    for (const at of intersections) {
      findings.push(
        finding(
          GEOMETRY_FINDING.SELF_INTERSECTION,
          `${base}[0]`,
          `el anillo exterior se autointersecta cerca de [${at[0]}, ${at[1]}]`,
        ),
      );
    }
    for (let r = 1; r < rings.length; r += 1) {
      const hole = rings[r];
      const holeBox = ringBBox(hole);
      if (
        !bboxContains(shellBox, holeBox) ||
        !pointInRing(hole[0], shell) ||
        boundariesCross(shell, hole)
      ) {
        findings.push(
          finding(
            GEOMETRY_FINDING.HOLE_OUTSIDE_SHELL,
            `${base}[${r}]`,
            'el hueco no está contenido en el anillo exterior',
          ),
        );
      }
      const holeIntersections = ringSelfIntersections(hole);
      if (holeIntersections.length > 0) {
        findings.push(
          finding(
            GEOMETRY_FINDING.SELF_INTERSECTION,
            `${base}[${r}]`,
            'el anillo interior se autointersecta',
          ),
        );
      }
      for (let other = r + 1; other < rings.length; other += 1) {
        if (bboxOverlap(holeBox, ringBBox(rings[other])) <= 0) continue;
        if (ringsOverlap(hole, rings[other])) {
          findings.push(
            finding(
              GEOMETRY_FINDING.HOLE_OVERLAP,
              `${base}[${r}]`,
              `el hueco se solapa con el hueco ${other}`,
            ),
          );
        }
      }
    }
  });
  if (polygons.length > 1 && !findings.length) {
    let budget = 10000000;
    const sizes = polygons.map((rings) => rings.reduce((n, r) => n + r.length, 0));
    const boxes = polygons.map((rings) => ringBBox(rings[0]));
    for (let i = 0; i < polygons.length; i++)
      for (let j = i + 1; j < polygons.length; j++) {
        if (--budget < 0) throw new TopologyBudgetError('límite de pares de componentes excedido');
        if (!bboxIntersects(boxes[i], boxes[j])) continue;
        budget -= sizes[i] * sizes[j];
        if (budget < 0) throw new TopologyBudgetError('límite de aristas de componentes excedido');
        if (componentConflict(polygons[i], polygons[j]))
          return [
            finding(
              GEOMETRY_FINDING.COMPONENT_OVERLAP,
              `${path}.coordinates[${j}]`,
              `interior o arista compartida con el componente ${i}`,
            ),
          ];
      }
  }
  return findings;
}

// Components may meet at isolated points but cannot share a segment or interior.
function componentConflict(a, b) {
  for (const left of a)
    for (const right of b) {
      for (let i = 1; i < left.length; i++)
        for (let j = 1; j < right.length; j++) {
          const p = left[i - 1],
            q = left[i],
            r = right[j - 1],
            s = right[j];
          const first = orientation(p, q, r),
            second = orientation(p, q, s);
          if (first * second < 0 && orientation(r, s, p) * orientation(r, s, q) < 0) return true;
          if (first === 0 && second === 0) {
            const k = Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]) ? 0 : 1;
            if (
              Math.max(Math.min(p[k], q[k]), Math.min(r[k], s[k])) <
              Math.min(Math.max(p[k], q[k]), Math.max(r[k], s[k]))
            )
              return true;
          }
        }
    }
  const inside = (shell, rings) =>
    shell.some((p, i) => {
      if (!i) return false;
      const prev = shell[i - 1];
      return [p, [(p[0] + prev[0]) / 2, (p[1] + prev[1]) / 2]].some(
        (point) =>
          pointInPolygon(point, rings) &&
          !rings.some((ring) =>
            ring.some((v, j) => j > 0 && pointOnSegment(point, ring[j - 1], v)),
          ),
      );
    });
  return inside(a[0], b) || inside(b[0], a);
}

/** BBox `[minX, minY, maxX, maxY]` de una geometría completa. */
export function geometryBBox(geometry) {
  if (!geometry || typeof geometry !== 'object') return null;
  let box = null;
  forEachPosition(geometry, (position) => {
    if (box === null) box = [position[0], position[1], position[0], position[1]];
    else {
      if (position[0] < box[0]) box[0] = position[0];
      if (position[1] < box[1]) box[1] = position[1];
      if (position[0] > box[2]) box[2] = position[0];
      if (position[1] > box[3]) box[3] = position[1];
    }
  });
  return box;
}

/** BBox de un anillo (cerrado o no). */
export function ringBBox(ring) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const position of ring) {
    if (position[0] < box[0]) box[0] = position[0];
    if (position[1] < box[1]) box[1] = position[1];
    if (position[0] > box[2]) box[2] = position[0];
    if (position[1] > box[3]) box[3] = position[1];
  }
  return box;
}

/** Itera todas las posiciones de una geometría. */
export function forEachPosition(geometry, callback) {
  const walk = (value) => {
    if (Array.isArray(value) && value.length === 2 && isFiniteNumber(value[0])) {
      callback(value);
      return;
    }
    if (Array.isArray(value)) for (const item of value) walk(item);
  };
  walk(geometry?.coordinates);
}

export function bboxContains(outer, inner) {
  return (
    outer !== null &&
    inner !== null &&
    inner[0] >= outer[0] &&
    inner[1] >= outer[1] &&
    inner[2] <= outer[2] &&
    inner[3] <= outer[3]
  );
}

export function bboxOverlap(a, b) {
  if (!a || !b) return 0;
  const width = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const height = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return width <= 0 || height <= 0 ? 0 : width * height;
}

export function bboxIntersects(a, b) {
  return a !== null && b !== null && a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

export function bboxUnion(a, b) {
  if (!a) return b ? [...b] : null;
  if (!b) return [...a];
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

/** Área con signo (shoelace). Positiva = sentido antihorario. */
export function ringSignedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return sum / 2;
}

/** Área absoluta de un polígono con huecos, en unidades² de las coordenadas. */
export function polygonArea(rings) {
  if (!rings || rings.length === 0) return 0;
  let area = Math.abs(ringSignedArea(rings[0]));
  for (let i = 1; i < rings.length; i += 1) area -= Math.abs(ringSignedArea(rings[i]));
  return Math.max(0, area);
}

/** Área de una geometría areal. Devuelve 0 para puntos y líneas. */
export function geometryArea(geometry) {
  if (geometry?.type === 'Polygon') return polygonArea(geometry.coordinates);
  if (geometry?.type === 'MultiPolygon') {
    return geometry.coordinates.reduce((sum, rings) => sum + polygonArea(rings), 0);
  }
  return 0;
}

/** Longitud planar de una línea. */
export function lineLength(line) {
  let total = 0;
  for (let i = 1; i < line.length; i += 1) {
    total += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  }
  return total;
}

/** Longitud de una geometría lineal. Devuelve 0 para puntos y polígonos. */
export function geometryLength(geometry) {
  if (geometry?.type === 'LineString') return lineLength(geometry.coordinates);
  if (geometry?.type === 'MultiLineString') {
    return geometry.coordinates.reduce((sum, line) => sum + lineLength(line), 0);
  }
  return 0;
}

/** Punto en anillo por lanzamiento de rayo (incluye borde como dentro). */
export function pointInRing(point, ring) {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (pointOnSegment(point, ring[j], ring[i])) return true;
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Punto en polígono con huecos. */
export function pointInPolygon(point, rings) {
  if (!rings || rings.length === 0) return false;
  if (!pointInRing(point, rings[0])) return false;
  for (let i = 1; i < rings.length; i += 1) if (pointInRing(point, rings[i])) return false;
  return true;
}

/** Punto en cualquier polígono de una geometría. */
export function pointInGeometry(point, geometry) {
  if (geometry?.type === 'Polygon') return pointInPolygon(point, geometry.coordinates);
  if (geometry?.type === 'MultiPolygon') {
    return geometry.coordinates.some((rings) => pointInPolygon(point, rings));
  }
  return false;
}

export function pointOnSegment(point, a, b) {
  const squared = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  if (squared === 0) return point[0] === a[0] && point[1] === a[1];
  const cross = (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]);
  if (Math.abs(cross) > 1e-9) return false;
  const dot = (point[0] - a[0]) * (b[0] - a[0]) + (point[1] - a[1]) * (b[1] - a[1]);
  if (dot < 0) return false;
  return dot <= squared;
}

/** Distancia de un punto a un segmento. */
export function distancePointToSegment(point, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(point[0] - a[0], point[1] - a[1]);
  let t = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(point[0] - (a[0] + t * dx), point[1] - (a[1] + t * dy));
}

/** Proyección de un punto sobre un segmento, con el parámetro `t` en [0, 1]. */
export function projectPointOnSegment(point, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) {
    return { point: [a[0], a[1]], t: 0, distance: Math.hypot(point[0] - a[0], point[1] - a[1]) };
  }
  let t = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  const projected = [a[0] + t * dx, a[1] + t * dy];
  return {
    point: projected,
    t,
    distance: Math.hypot(point[0] - projected[0], point[1] - projected[1]),
  };
}

/** Distancia de un punto a una polilínea. */
export function distancePointToLine(point, line) {
  let best = Infinity;
  for (let i = 1; i < line.length; i += 1) {
    best = Math.min(best, distancePointToSegment(point, line[i - 1], line[i]));
  }
  return best;
}

function orientation(a, b, c) {
  const value = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(value) < 1e-12) return 0;
  return value > 0 ? 1 : -1;
}

function segmentsIntersect(a, b, c, d) {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && pointOnSegment(c, a, b)) return true;
  if (o2 === 0 && pointOnSegment(d, a, b)) return true;
  if (o3 === 0 && pointOnSegment(a, c, d)) return true;
  if (o4 === 0 && pointOnSegment(b, c, d)) return true;
  return false;
}

/**
 * Autointersecciones de un anillo cerrado.
 *
 * Se excluyen segmentos adyacentes (comparten un extremo) y el primer/último
 * segmento, que también comparten la posición de cierre. Una rejilla uniforme
 * evita comparar todos los pares.
 */
class TopologyBudgetError extends RangeError {}
export function ringSelfIntersections(ring) {
  let remaining = 500000;
  const segments = [];
  for (let i = 0; i < ring.length - 1; i += 1) {
    segments.push([ring[i], ring[i + 1], i]);
  }
  const count = segments.length;
  if (count < 4) return [];
  const boxes = segments.map(([a, b]) => [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.max(a[0], b[0]),
    Math.max(a[1], b[1]),
  ]);
  const extent = boxes.reduce(
    (acc, box) => bboxUnion(acc, box),
    [Infinity, Infinity, -Infinity, -Infinity],
  );
  const width = extent[2] - extent[0] || 1;
  const height = extent[3] - extent[1] || 1;
  const cells = Math.max(1, Math.min(64, Math.ceil(Math.sqrt(count))));
  const buckets = new Map();
  const cellOf = (value, min, size) =>
    Math.max(0, Math.min(cells - 1, Math.floor(((value - min) / size) * cells)));
  segments.forEach(([, , index]) => {
    const box = boxes[index];
    const x0 = cellOf(box[0], extent[0], width);
    const x1 = cellOf(box[2], extent[0], width);
    const y0 = cellOf(box[1], extent[1], height);
    const y1 = cellOf(box[3], extent[1], height);
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        if (--remaining < 0) throw new TopologyBudgetError('límite de celdas del anillo excedido');
        const key = `${x}:${y}`;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(index);
      }
    }
  });
  const seen = new Set();
  const found = [];
  for (const bucket of buckets.values()) {
    for (let i = 0; i < bucket.length; i += 1) {
      for (let j = i + 1; j < bucket.length; j += 1) {
        if (--remaining < 0)
          throw new TopologyBudgetError('límite de comparaciones del anillo excedido');
        const first = bucket[i];
        const second = bucket[j];
        if (first === second) continue;
        const pair = first < second ? `${first}|${second}` : `${second}|${first}`;
        if (seen.has(pair)) continue;
        seen.add(pair);
        if (Math.abs(first - second) <= 1) continue;
        if ((first === 0 && second === count - 1) || (second === 0 && first === count - 1))
          continue;
        const [a, b] = segments[first];
        const [c, d] = segments[second];
        if (!bboxIntersects(boxes[first], boxes[second])) continue;
        if (segmentsIntersect(a, b, c, d)) found.push(a);
      }
    }
  }
  return found;
}

/** Verdadero si dos anillos (sin contar el cierre) se cruzan o se solapan. */
export function ringsOverlap(a, b) {
  return boundariesCross(a, b) || pointInRing(a[0], b) || pointInRing(b[0], a);
}
export function boundariesCross(a, b) {
  for (let i = 1; i < a.length; i += 1) {
    for (let j = 1; j < b.length; j += 1) {
      if (segmentsIntersect(a[i - 1], a[i], b[j - 1], b[j])) return true;
    }
  }
  return false;
}

/**
 * Verdadero si dos geometrías areales se solapan de verdad (no solo sus bbox).
 * Se comprueba cruce de aristas y contención de algún vértice.
 */
export function geometryOverlaps(a, b) {
  const ringsA = arealRings(a);
  const ringsB = arealRings(b);
  if (ringsA.length === 0 || ringsB.length === 0) return false;
  for (const ringA of ringsA) {
    for (let i = 1; i < ringA.length; i += 1) {
      for (const ringB of ringsB) {
        for (let j = 1; j < ringB.length; j += 1) {
          if (segmentsIntersect(ringA[i - 1], ringA[i], ringB[j - 1], ringB[j])) return true;
        }
      }
    }
  }
  for (const ring of ringsA) {
    for (const position of ring) if (pointInGeometry(position, b)) return true;
  }
  for (const ring of ringsB) {
    for (const position of ring) if (pointInGeometry(position, a)) return true;
  }
  return false;
}

function arealRings(geometry) {
  if (geometry?.type === 'Polygon') return geometry.coordinates;
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates.flat();
  return [];
}

/** Normaliza la orientación: exterior antihorario, huecos horarios. */
export function normalizePolygonOrientation(geometry) {
  const fixPolygon = (rings) =>
    rings.map((ring, index) => {
      const counterClockwise = ringSignedArea(ring) > 0;
      const shouldBeCounterClockwise = index === 0;
      return counterClockwise === shouldBeCounterClockwise ? ring : [...ring].reverse();
    });
  if (geometry.type === 'Polygon') {
    return { type: 'Polygon', coordinates: fixPolygon(geometry.coordinates) };
  }
  if (geometry.type === 'MultiPolygon') {
    return { type: 'MultiPolygon', coordinates: geometry.coordinates.map(fixPolygon) };
  }
  return cloneGeometry(geometry);
}

export function cloneGeometry(geometry) {
  return { type: geometry.type, coordinates: structuredClone(geometry.coordinates) };
}

/** Aplica una función a cada posición y devuelve una geometría nueva. */
export function mapGeometry(geometry, callback) {
  const walk = (value) => {
    if (Array.isArray(value) && value.length === 2 && isFiniteNumber(value[0])) {
      return callback([value[0], value[1]]);
    }
    if (Array.isArray(value)) return value.map(walk);
    return value;
  };
  return { type: geometry.type, coordinates: walk(geometry.coordinates) };
}

/** Redondeo determinista de coordenadas (evita ruido de coma flotante). */
export function quantizeGeometry(geometry, decimals = 3) {
  const factor = 10 ** decimals;
  return mapGeometry(geometry, (position) => [
    Math.round(position[0] * factor) / factor,
    Math.round(position[1] * factor) / factor,
  ]);
}

/** Douglas-Peucker sobre una polilínea. `tolerance` en las mismas unidades. */
export function simplifyLine(line, tolerance) {
  if (line.length <= 2 || tolerance <= 0) return line.map((position) => [...position]);
  const keep = new Uint8Array(line.length);
  keep[0] = 1;
  keep[line.length - 1] = 1;
  const stack = [[0, line.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop();
    let maxDistance = 0;
    let index = -1;
    for (let i = start + 1; i < end; i += 1) {
      const distance = distancePointToSegment(line[i], line[start], line[end]);
      if (distance > maxDistance) {
        maxDistance = distance;
        index = i;
      }
    }
    if (maxDistance > tolerance && index > 0) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  const result = [];
  for (let i = 0; i < line.length; i += 1) if (keep[i] === 1) result.push([...line[i]]);
  return result;
}

/** Simplifica una geometría lineal o areal (cada anillo por separado). */
export function simplifyGeometry(geometry, tolerance) {
  if (geometry.type === 'LineString') {
    return { type: 'LineString', coordinates: simplifyLine(geometry.coordinates, tolerance) };
  }
  if (geometry.type === 'MultiLineString') {
    return {
      type: 'MultiLineString',
      coordinates: geometry.coordinates.map((line) => simplifyLine(line, tolerance)),
    };
  }
  if (geometry.type === 'Polygon') {
    return {
      type: 'Polygon',
      coordinates: geometry.coordinates.map((ring) => simplifyRing(ring, tolerance)),
    };
  }
  if (geometry.type === 'MultiPolygon') {
    return {
      type: 'MultiPolygon',
      coordinates: geometry.coordinates.map((rings) =>
        rings.map((ring) => simplifyRing(ring, tolerance)),
      ),
    };
  }
  return cloneGeometry(geometry);
}

function simplifyRing(ring, tolerance) {
  const simplified = simplifyLine(ring, tolerance);
  if (simplified.length < 4) return ring.map((position) => [...position]);
  const first = simplified[0];
  const last = simplified[simplified.length - 1];
  if (!positionsEqual(first, last)) simplified.push([...first]);
  return simplified;
}

/** Recorte de un segmento a una caja [minX,minY,maxX,maxY] (Liang-Barsky). */
export function clipSegment(a, b, box) {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const checks = [
    [-dx, a[0] - box[0]],
    [dx, box[2] - a[0]],
    [-dy, a[1] - box[1]],
    [dy, box[3] - a[1]],
  ];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }
  return [
    [a[0] + t0 * dx, a[1] + t0 * dy],
    [a[0] + t1 * dx, a[1] + t1 * dy],
  ];
}

/**
 * Recorta una polilínea a una caja y devuelve los tramos resultantes.
 * Es geometría de render: no se aplica nunca a la geometría de fuente.
 */
export function clipLineToBox(line, box) {
  const parts = [];
  let current = [];
  for (let i = 1; i < line.length; i += 1) {
    const clipped = clipSegment(line[i - 1], line[i], box);
    if (!clipped) {
      if (current.length >= 2) parts.push(current);
      current = [];
      continue;
    }
    const [start, end] = clipped;
    if (current.length === 0) current.push(start);
    else if (
      current[current.length - 1][0] !== start[0] ||
      current[current.length - 1][1] !== start[1]
    ) {
      if (current.length >= 2) parts.push(current);
      current = [start];
    }
    current.push(end);
  }
  if (current.length >= 2) parts.push(current);
  return parts;
}

/** Recorta una geometría lineal; las areales se dejan intactas. */
export function clipGeometryToBox(geometry, box) {
  if (geometry.type === 'LineString') {
    const parts = clipLineToBox(geometry.coordinates, box);
    if (parts.length === 0) return null;
    if (parts.length === 1) return { type: 'LineString', coordinates: parts[0] };
    return { type: 'MultiLineString', coordinates: parts };
  }
  if (geometry.type === 'MultiLineString') {
    const parts = geometry.coordinates.flatMap((line) => clipLineToBox(line, box));
    if (parts.length === 0) return null;
    if (parts.length === 1) return { type: 'LineString', coordinates: parts[0] };
    return { type: 'MultiLineString', coordinates: parts };
  }
  return cloneGeometry(geometry);
}

/** Centroide aproximado (media de posiciones). Suficiente para etiquetas. */
export function geometryCenter(geometry) {
  let x = 0;
  let y = 0;
  let count = 0;
  forEachPosition(geometry, (position) => {
    x += position[0];
    y += position[1];
    count += 1;
  });
  return count === 0 ? null : [x / count, y / count];
}

/** ¿La geometría es areal (polígono)? */
export function isAreal(geometry) {
  return AREAL_TYPES.has(geometry?.type);
}

/** ¿La geometría es lineal? */
export function isLinear(geometry) {
  return LINEAR_TYPES.has(geometry?.type);
}
