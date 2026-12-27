import { describe, expect, it } from 'vitest';
import {
  CAMAGUEY_NEIGHBORHOOD,
  INTERIOR_BODEGA_CAMAGUEY,
  INTERIOR_CONSULTORIO_CAMAGUEY,
  NUEVITAS_NEIGHBORHOOD,
  CESPEDES_NEIGHBORHOOD,
  AUTHORITATIVE_NEIGHBORHOODS,
  isAuthoritativeSceneId,
  authoritativeNeighborhoodById,
} from './camaguey-neighborhood.js';
import { FIRST_NEIGHBORHOOD } from './neighborhood.js';
import { findPath, moveWithinZone, pathIsClear } from './movement.js';

describe('barrio Camagüey (geometría autoritativa sintética)', () => {
  it('mantiene el punto de aparición libre y dentro de la zona', () => {
    const zone = CAMAGUEY_NEIGHBORHOOD;
    expect(zone.id).toBe('barrio-camaguey-sintetico');
    expect(zone.testOnly).toBe(true);
    const spawn = zone.spawn;
    expect(spawn.x).toBeGreaterThanOrEqual(0);
    expect(spawn.y).toBeGreaterThanOrEqual(0);
    expect(spawn.x).toBeLessThan(zone.width);
    expect(spawn.y).toBeLessThan(zone.height);
    for (const obstacle of zone.obstacles) {
      const inside =
        spawn.x >= obstacle.x &&
        spawn.x < obstacle.x + obstacle.width &&
        spawn.y >= obstacle.y &&
        spawn.y < obstacle.y + obstacle.height;
      expect(inside).toBe(false);
      expect(obstacle.visualId).toBeTruthy();
    }
  });

  it('coloca cada lugar dentro de la zona y fuera de los edificios', () => {
    const zone = CAMAGUEY_NEIGHBORHOOD;
    expect(zone.obstacles).toHaveLength(6);
    expect(zone.places).toHaveLength(7);
    for (const place of zone.places) {
      expect(place.x).toBeGreaterThanOrEqual(0);
      expect(place.y).toBeGreaterThanOrEqual(0);
      expect(place.x).toBeLessThan(zone.width);
      expect(place.y).toBeLessThan(zone.height);
      expect(place.radius).toBeGreaterThan(0);
      for (const obstacle of zone.obstacles) {
        const inside =
          place.x >= obstacle.x &&
          place.x < obstacle.x + obstacle.width &&
          place.y >= obstacle.y &&
          place.y < obstacle.y + obstacle.height;
        expect(inside).toBe(false);
      }
    }
  });

  it('registra el piloto, Camagüey, B3, Nuevitas y Céspedes como zonas autoritativas', () => {
    expect(AUTHORITATIVE_NEIGHBORHOODS.map((zone) => zone.id).sort()).toEqual(
      [
        FIRST_NEIGHBORHOOD.id,
        CAMAGUEY_NEIGHBORHOOD.id,
        INTERIOR_BODEGA_CAMAGUEY.id,
        INTERIOR_CONSULTORIO_CAMAGUEY.id,
        NUEVITAS_NEIGHBORHOOD.id,
        CESPEDES_NEIGHBORHOOD.id,
      ].sort(),
    );
    expect(isAuthoritativeSceneId('barrio-camaguey-sintetico')).toBe(true);
    expect(isAuthoritativeSceneId('barrio-primer-encuentro')).toBe(true);
    expect(isAuthoritativeSceneId('interior-bodega-camaguey')).toBe(true);
    expect(isAuthoritativeSceneId('interior-consultorio-camaguey')).toBe(true);
    expect(isAuthoritativeSceneId('barrio-nuevitas-sintetico')).toBe(true);
    expect(isAuthoritativeSceneId(CESPEDES_NEIGHBORHOOD.id)).toBe(true);
    expect(isAuthoritativeSceneId('zona-comercial-sintetica')).toBe(false);
    expect(authoritativeNeighborhoodById('barrio-camaguey-sintetico')).toBe(CAMAGUEY_NEIGHBORHOOD);
    expect(authoritativeNeighborhoodById('barrio-nuevitas-sintetico')).toBe(NUEVITAS_NEIGHBORHOOD);
    expect(authoritativeNeighborhoodById(CESPEDES_NEIGHBORHOOD.id)).toBe(CESPEDES_NEIGHBORHOOD);
    expect(authoritativeNeighborhoodById('interior-bodega-camaguey')).toBe(
      INTERIOR_BODEGA_CAMAGUEY,
    );
    expect(authoritativeNeighborhoodById('no-existe')).toBeUndefined();
  });

  it('los interiores B3 son transitables desde su spawn hasta cada lugar', () => {
    for (const zone of [INTERIOR_BODEGA_CAMAGUEY, INTERIOR_CONSULTORIO_CAMAGUEY]) {
      expect(zone.testOnly).toBe(true);
      expect(zone.obstacles).toHaveLength(0);
      expect(zone.places).toHaveLength(2);
      for (const place of zone.places) {
        const path = findPath(zone, zone.spawn, { x: place.x, y: place.y });
        expect(path, `ruta interior a ${place.id}`).not.toBeNull();
      }
    }
  });

  it('permite caminar desde el spawn hasta cada lugar por ruta del dominio', () => {
    const zone = CAMAGUEY_NEIGHBORHOOD;
    for (const place of zone.places) {
      const path = findPath(zone, zone.spawn, { x: place.x, y: place.y });
      expect(path, `ruta a ${place.id}`).not.toBeNull();
      expect(path![0]).toEqual({ x: zone.spawn.x, y: zone.spawn.y });
      expect(path![path!.length - 1]).toEqual({ x: place.x, y: place.y });
    }
    // x=170 corre entre la bodega (x 60–150) y el consultorio (x 180–260);
    // x=105 cruza la bodega y debe rechazarse.
    expect(pathIsClear(zone, { x: 170, y: 24 }, { x: 170, y: 130 })).toBe(true);
    expect(pathIsClear(zone, { x: 105, y: 24 }, { x: 105, y: 130 })).toBe(false);
    expect(moveWithinZone(zone, zone.spawn, 'south', 10).ok).toBe(true);
    expect(moveWithinZone(zone, zone.spawn, 'south', 1_000)).toMatchObject({
      ok: false,
      reason: 'out_of_bounds',
    });
  });

  it('rechaza destinos dentro de un edificio', () => {
    const zone = CAMAGUEY_NEIGHBORHOOD;
    expect(findPath(zone, zone.spawn, { x: 100, y: 80 })).toBeNull();
  });

  it('Céspedes tiene spawn libre y es transitable hasta cada lugar', () => {
    const zone = CESPEDES_NEIGHBORHOOD;
    expect(zone.id).toBe('barrio-cespedes-sintetico');
    expect(zone.municipality).toBe('Carlos Manuel de Céspedes');
    expect(zone.testOnly).toBe(true);
    expect(zone.obstacles).toHaveLength(6);
    expect(zone.places).toHaveLength(7);
    for (const obstacle of zone.obstacles) {
      const inside =
        zone.spawn.x >= obstacle.x &&
        zone.spawn.x < obstacle.x + obstacle.width &&
        zone.spawn.y >= obstacle.y &&
        zone.spawn.y < obstacle.y + obstacle.height;
      expect(inside).toBe(false);
    }
    for (const place of zone.places) {
      const path = findPath(zone, zone.spawn, { x: place.x, y: place.y });
      expect(path, `ruta a ${place.id}`).not.toBeNull();
      expect(path![0]).toEqual({ x: zone.spawn.x, y: zone.spawn.y });
      expect(path![path!.length - 1]).toEqual({ x: place.x, y: place.y });
    }
  });

  it('Nuevitas es transitable desde su spawn hasta cada lugar', () => {
    const zone = NUEVITAS_NEIGHBORHOOD;
    expect(zone.id).toBe('barrio-nuevitas-sintetico');
    expect(zone.testOnly).toBe(true);
    expect(zone.obstacles).toHaveLength(6);
    expect(zone.places).toHaveLength(7);
    for (const obstacle of zone.obstacles) {
      expect(obstacle.visualId).toBeTruthy();
    }
    for (const place of zone.places) {
      const path = findPath(zone, zone.spawn, { x: place.x, y: place.y });
      expect(path, `ruta a ${place.id}`).not.toBeNull();
      expect(path![0]).toEqual({ x: zone.spawn.x, y: zone.spawn.y });
      expect(path![path!.length - 1]).toEqual({ x: place.x, y: place.y });
    }
  });
});
