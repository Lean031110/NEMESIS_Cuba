/**
 * Partición de una escena en sectores.
 *
 * Los sectores son una rejilla estable derivada del tamaño de la escena, no de
 * la cámara. Cada edificio, calle, parque y portal pertenece a un sector
 * calculado por su geometría, de modo que la misma escena produce siempre los
 * mismos sectores.
 */
import { boundsIntersection, boundsOverlap, pointInBounds } from '../geometry.js';
import type { Bounds, Point, SettlementPackage } from '../types.js';

export interface Sector {
  readonly id: string;
  readonly sceneId: string;
  readonly column: number;
  readonly row: number;
  readonly bounds: Bounds;
  readonly buildingIds: readonly string[];
  readonly roadIds: readonly string[];
  readonly streetIds: readonly string[];
  readonly parkIds: readonly string[];
  readonly portalIds: readonly string[];
  readonly nodeIds: readonly string[];
}

export interface SectorPartition {
  readonly sceneId: string;
  readonly sectorSize: number;
  readonly columns: number;
  readonly rows: number;
  readonly sectors: readonly Sector[];
  readonly byId: ReadonlyMap<string, Sector>;
}

export const DEFAULT_SECTOR_SIZE = 420;

export function sectorIdFor(sceneId: string, column: number, row: number): string {
  return `${sceneId}#${column}-${row}`;
}

export function partitionSettlement(
  pkg: SettlementPackage,
  sectorSize = DEFAULT_SECTOR_SIZE,
): SectorPartition {
  if (!Number.isFinite(sectorSize) || sectorSize <= 0) {
    throw new RangeError('sectorSize debe ser positivo');
  }
  const columns = Math.max(1, Math.ceil(pkg.bounds.width / sectorSize));
  const rows = Math.max(1, Math.ceil(pkg.bounds.height / sectorSize));
  const buckets = new Map<
    string,
    {
      buildingIds: string[];
      roadIds: string[];
      streetIds: string[];
      parkIds: string[];
      portalIds: string[];
      nodeIds: string[];
    }
  >();
  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < rows; row += 1) {
      buckets.set(`${column}-${row}`, {
        buildingIds: [],
        roadIds: [],
        streetIds: [],
        parkIds: [],
        portalIds: [],
        nodeIds: [],
      });
    }
  }
  const columnOf = (x: number): number =>
    Math.min(columns - 1, Math.max(0, Math.floor(x / sectorSize)));
  const rowOf = (y: number): number => Math.min(rows - 1, Math.max(0, Math.floor(y / sectorSize)));
  const bucketAt = (point: Point) => buckets.get(`${columnOf(point.x)}-${rowOf(point.y)}`)!;

  for (const building of pkg.buildings) {
    bucketAt({
      x: building.x + building.width / 2,
      y: building.y + building.height / 2,
    }).buildingIds.push(building.id);
  }
  for (const road of pkg.roads) {
    if (road.orientation === 'horizontal') {
      const row = rowOf(road.at + road.width / 2);
      for (let column = 0; column < columns; column += 1) {
        buckets.get(`${column}-${row}`)?.roadIds.push(road.id);
      }
    } else {
      const column = columnOf(road.at + road.width / 2);
      for (let row = 0; row < rows; row += 1) {
        buckets.get(`${column}-${row}`)?.roadIds.push(road.id);
      }
    }
  }
  for (const street of pkg.streets) {
    const seen = new Set<string>();
    for (const point of street.polyline) {
      const column = columnOf(point.x);
      const row = rowOf(point.y);
      const key = `${column}-${row}`;
      if (seen.has(key)) continue;
      seen.add(key);
      buckets.get(key)?.streetIds.push(street.id);
    }
  }
  for (const park of pkg.parks) {
    bucketAt(park.center).parkIds.push(park.id);
  }
  for (const portal of pkg.portals) {
    bucketAt(portal.point).portalIds.push(portal.id);
  }
  for (const node of pkg.nodes) {
    bucketAt(node.point).nodeIds.push(node.id);
  }

  const sectors: Sector[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const bucket = buckets.get(`${column}-${row}`)!;
      sectors.push({
        id: sectorIdFor(pkg.manifest.sceneId, column, row),
        sceneId: pkg.manifest.sceneId,
        column,
        row,
        bounds: {
          x: column * sectorSize,
          y: row * sectorSize,
          width: Math.min(sectorSize, pkg.bounds.width - column * sectorSize),
          height: Math.min(sectorSize, pkg.bounds.height - row * sectorSize),
        },
        buildingIds: bucket.buildingIds,
        roadIds: bucket.roadIds,
        streetIds: bucket.streetIds,
        parkIds: bucket.parkIds,
        portalIds: bucket.portalIds,
        nodeIds: bucket.nodeIds,
      });
    }
  }
  return {
    sceneId: pkg.manifest.sceneId,
    sectorSize,
    columns,
    rows,
    sectors,
    byId: new Map(sectors.map((sector) => [sector.id, sector])),
  };
}

export function sectorAt(partition: SectorPartition, target: Point): Sector | null {
  if (
    target.x < 0 ||
    target.y < 0 ||
    target.x > partition.columns * partition.sectorSize ||
    target.y > partition.rows * partition.sectorSize
  ) {
    return null;
  }
  const column = Math.min(partition.columns - 1, Math.floor(target.x / partition.sectorSize));
  const row = Math.min(partition.rows - 1, Math.floor(target.y / partition.sectorSize));
  return partition.byId.get(sectorIdFor(partition.sceneId, column, row)) ?? null;
}

export function sectorsInBounds(partition: SectorPartition, viewport: Bounds): Sector[] {
  return partition.sectors.filter((sector) => boundsOverlap(sector.bounds, viewport));
}

/** Sector actual y sus vecinos en el radio indicado. */
export function sectorRing(
  partition: SectorPartition,
  center: Sector,
  radius = 1,
): readonly Sector[] {
  const result: Sector[] = [];
  for (let row = center.row - radius; row <= center.row + radius; row += 1) {
    for (let column = center.column - radius; column <= center.column + radius; column += 1) {
      if (column < 0 || row < 0 || column >= partition.columns || row >= partition.rows) continue;
      const sector = partition.byId.get(sectorIdFor(partition.sceneId, column, row));
      if (sector !== undefined) result.push(sector);
    }
  }
  return result;
}

/** Sectores que cubren un rectángulo de cámara, ampliado por un margen. */
export function sectorsForViewport(
  partition: SectorPartition,
  viewport: Bounds,
  marginSectors = 1,
): readonly Sector[] {
  const expanded: Bounds = {
    x: viewport.x - marginSectors * partition.sectorSize,
    y: viewport.y - marginSectors * partition.sectorSize,
    width: viewport.width + marginSectors * partition.sectorSize * 2,
    height: viewport.height + marginSectors * partition.sectorSize * 2,
  };
  const clamped: Bounds = {
    x: Math.max(0, expanded.x),
    y: Math.max(0, expanded.y),
    width: expanded.width,
    height: expanded.height,
  };
  return partition.sectors.filter((sector) => boundsIntersection(sector.bounds, clamped) !== null);
}

export function sectorContainsPoint(sector: Sector, target: Point): boolean {
  return pointInBounds(target, sector.bounds);
}
