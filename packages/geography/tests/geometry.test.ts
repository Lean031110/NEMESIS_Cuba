import { describe, expect, it } from 'vitest';
import {
  area,
  boundsOf,
  boundsOverlap,
  centroid,
  convexHull,
  distanceToPolygonEdge,
  pointInBounds,
  pointInPolygon,
  polygonSelfIntersects,
  rectanglePolygon,
  signedArea,
} from '../src/index.js';

const square = {
  points: [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ],
};

describe('geometría', () => {
  it('detecta puntos dentro, fuera y en el borde', () => {
    expect(pointInPolygon({ x: 5, y: 5 }, square)).toBe(true);
    expect(pointInPolygon({ x: 11, y: 5 }, square)).toBe(false);
    expect(pointInPolygon({ x: 0, y: 5 }, square)).toBe(true);
  });

  it('calcula área, área con signo y centroide', () => {
    expect(area(square)).toBe(100);
    expect(Math.abs(signedArea(square))).toBe(100);
    expect(centroid(square)).toEqual({ x: 5, y: 5 });
  });

  it('detecta autointersecciones', () => {
    expect(polygonSelfIntersects(square)).toBe(false);
    expect(
      polygonSelfIntersects({
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 10 },
          { x: 10, y: 0 },
          { x: 0, y: 10 },
        ],
      }),
    ).toBe(true);
  });

  it('rechaza polígonos degenerados', () => {
    expect(area({ points: [] })).toBe(0);
    expect(pointInPolygon({ x: 0, y: 0 }, { points: [{ x: 0, y: 0 }] })).toBe(false);
  });

  it('mide cajas y solapamientos', () => {
    const box = boundsOf(square.points);
    expect(box).toEqual({ x: 0, y: 0, width: 10, height: 10 });
    expect(pointInBounds({ x: 10, y: 10 }, box)).toBe(true);
    expect(pointInBounds({ x: 10.5, y: 10 }, box)).toBe(false);
    expect(boundsOverlap(box, { x: 9, y: 9, width: 4, height: 4 })).toBe(true);
    expect(boundsOverlap(box, { x: 20, y: 20, width: 4, height: 4 })).toBe(false);
  });

  it('mide distancia al borde y calcula la envolvente convexa', () => {
    expect(distanceToPolygonEdge({ x: 5, y: 5 }, square)).toBe(5);
    const hull = convexHull([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
      { x: 5, y: 5 },
    ]);
    expect(hull.points).toHaveLength(4);
    expect(area(hull)).toBe(100);
  });

  it('convierte un rectángulo en polígono', () => {
    const polygon = rectanglePolygon({ x: 1, y: 2, width: 3, height: 4 });
    expect(area(polygon)).toBe(12);
    expect(pointInPolygon({ x: 2, y: 3 }, polygon)).toBe(true);
    expect(pointInPolygon({ x: 0, y: 3 }, polygon)).toBe(false);
  });
});
