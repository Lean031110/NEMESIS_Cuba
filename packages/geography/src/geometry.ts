/**
 * Geometría plana en unidades de mundo.
 *
 * Las coordenadas nacionales son metros de juego estilizados; las locales de un
 * asentamiento empiezan en (0,0). No hay proyección geodésica: el mapa no
 * reproduce distancias reales.
 */
import type { Bounds, Point, PolygonGeometry } from './types.js';

export function point(x: number, y: number): Point {
  return Object.freeze({ x, y });
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function lerp(a: Point, b: Point, t: number): Point {
  return point(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
}

export function boundsOf(points: readonly Point[]): Bounds {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const item of points) {
    minX = Math.min(minX, item.x);
    minY = Math.min(minY, item.y);
    maxX = Math.max(maxX, item.x);
    maxY = Math.max(maxY, item.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function boundsContain(bounds: Bounds, target: Bounds): boolean {
  return (
    target.x >= bounds.x &&
    target.y >= bounds.y &&
    target.x + target.width <= bounds.x + bounds.width &&
    target.y + target.height <= bounds.y + bounds.height
  );
}

export function boundsOverlap(a: Bounds, b: Bounds): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function boundsCenter(bounds: Bounds): Point {
  return point(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
}

export function boundsIntersection(a: Bounds, b: Bounds): Bounds | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= x || bottom <= y) return null;
  return { x, y, width: right - x, height: bottom - y };
}

export function pointInBounds(target: Point, bounds: Bounds): boolean {
  return (
    target.x >= bounds.x &&
    target.y >= bounds.y &&
    target.x <= bounds.x + bounds.width &&
    target.y <= bounds.y + bounds.height
  );
}

/** Distancia de un punto al borde de un rectángulo (negativa dentro). */
export function distanceToBoundsEdge(target: Point, bounds: Bounds): number {
  return Math.min(
    target.x - bounds.x,
    bounds.x + bounds.width - target.x,
    target.y - bounds.y,
    bounds.y + bounds.height - target.y,
  );
}

/** Algoritmo de rayos; el borde pertenece al polígono. */
export function pointInPolygon(target: Point, polygon: PolygonGeometry): boolean {
  const points = polygon.points;
  if (points.length < 3) return false;
  let inside = false;
  for (
    let index = 0, previous = points.length - 1;
    index < points.length;
    previous = index, index += 1
  ) {
    const a = points[index]!;
    const b = points[previous]!;
    const onEdge = distanceToSegment(target, a, b) < 1e-9;
    if (onEdge) return true;
    const intersects =
      a.y > target.y !== b.y > target.y &&
      target.x < ((b.x - a.x) * (target.y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function distanceToSegment(target: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distance(target, a);
  let t = ((target.x - a.x) * dx + (target.y - a.y) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(target.x - (a.x + t * dx), target.y - (a.y + t * dy));
}

export function distanceToPolygonEdge(target: Point, polygon: PolygonGeometry): number {
  const points = polygon.points;
  let best = Infinity;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index]!;
    const b = points[(index + 1) % points.length]!;
    best = Math.min(best, distanceToSegment(target, a, b));
  }
  return best;
}

/** Área con signo por la fórmula del cordón. */
export function signedArea(polygon: PolygonGeometry): number {
  const points = polygon.points;
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index]!;
    const b = points[(index + 1) % points.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function area(polygon: PolygonGeometry): number {
  return Math.abs(signedArea(polygon));
}

export function centroid(polygon: PolygonGeometry): Point {
  const points = polygon.points;
  let sumX = 0;
  let sumY = 0;
  let factor = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index]!;
    const b = points[(index + 1) % points.length]!;
    const cross = a.x * b.y - b.x * a.y;
    factor += cross;
    sumX += (a.x + b.x) * cross;
    sumY += (a.y + b.y) * cross;
  }
  if (factor === 0) {
    const box = boundsOf(points);
    return boundsCenter(box);
  }
  return point(sumX / (3 * factor), sumY / (3 * factor));
}

export function segmentsIntersect(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  const orientation = (p: Point, q: Point, r: Point): number =>
    Math.sign((q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y));
  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);
  return o1 !== o2 && o3 !== o4;
}

/** Autointersección de un polígono (sin contar vértices adyacentes). */
export function polygonSelfIntersects(polygon: PolygonGeometry): boolean {
  const points = polygon.points;
  if (points.length < 4) return false;
  for (let index = 0; index < points.length; index += 1) {
    const a1 = points[index]!;
    const a2 = points[(index + 1) % points.length]!;
    for (let other = index + 2; other < points.length; other += 1) {
      if ((other + 1) % points.length === index) continue;
      if (other === index) continue;
      const b1 = points[other]!;
      const b2 = points[(other + 1) % points.length]!;
      if (segmentsIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

/** Desplaza una polilínea por la normal izquierda. */
export function offsetPolyline(points: readonly Point[], offset: number): Point[] {
  const result: Point[] = [];
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index]!;
    const previous = points[Math.max(0, index - 1)]!;
    const next = points[Math.min(points.length - 1, index + 1)]!;
    const dx = next.x - previous.x;
    const dy = next.y - previous.y;
    const length = Math.hypot(dx, dy) || 1;
    result.push(point(current.x - (dy / length) * offset, current.y + (dx / length) * offset));
  }
  return result;
}

/** Longitud total de una polilínea. */
export function polylineLength(points: readonly Point[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += distance(points[index - 1]!, points[index]!);
  }
  return total;
}

/** Punto a una distancia dada sobre una polilínea. */
export function pointAlongPolyline(points: readonly Point[], target: number): Point {
  if (points.length === 0) return point(0, 0);
  let remaining = Math.max(0, target);
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!;
    const b = points[index]!;
    const segment = distance(a, b);
    if (remaining <= segment || index === points.length - 1) {
      return lerp(a, b, segment === 0 ? 0 : Math.min(1, remaining / segment));
    }
    remaining -= segment;
  }
  return points[points.length - 1]!;
}

/** Rectángulo como polígono, en orden horario. */
export function rectanglePolygon(bounds: Bounds): PolygonGeometry {
  return {
    points: [
      point(bounds.x, bounds.y),
      point(bounds.x + bounds.width, bounds.y),
      point(bounds.x + bounds.width, bounds.y + bounds.height),
      point(bounds.x, bounds.y + bounds.height),
    ],
  };
}

/** Convex hull (monotone chain) para envolver grupos de puntos. */
export function convexHull(points: readonly Point[]): PolygonGeometry {
  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  if (sorted.length < 3) return { points: sorted };
  const cross = (o: Point, a: Point, b: Point): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Point[] = [];
  for (const item of sorted) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2]!, lower[lower.length - 1]!, item) <= 0
    ) {
      lower.pop();
    }
    lower.push(item);
  }
  const upper: Point[] = [];
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const item = sorted[index]!;
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2]!, upper[upper.length - 1]!, item) <= 0
    ) {
      upper.pop();
    }
    upper.push(item);
  }
  return { points: [...lower.slice(0, -1), ...upper.slice(0, -1)] };
}
