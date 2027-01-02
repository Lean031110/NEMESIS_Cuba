/**
 * Contenido de un sector listo para servir o dibujar.
 *
 * Solo viaja la geometría del sector pedido: ni la escena completa ni el resto
 * de municipios. El hash del sector deriva del hash de la escena, de modo que un
 * cambio en la ciudad invalida todos sus sectores.
 */
import { sha256Hex } from '../canonical.js';
import type { SettlementPackage } from '../types.js';
import { partitionSettlement, type Sector, type SectorPartition } from './partition.js';
import type { SectorPayload } from './stream.js';

export interface SettlementSectorData {
  readonly sector: Sector;
  readonly buildings: SettlementPackage['buildings'];
  readonly roads: SettlementPackage['roads'];
  readonly parks: SettlementPackage['parks'];
  readonly portals: SettlementPackage['portals'];
  readonly nodes: SettlementPackage['nodes'];
  readonly streets: SettlementPackage['streets'];
}

export interface SettlementSectorPayload extends SectorPayload {
  readonly data: SettlementSectorData;
}

export function sectorHashFor(sceneHash: string, sectorId: string): string {
  return sha256Hex(`${sceneHash}|${sectorId}`);
}

export function sectorPayload(
  pkg: SettlementPackage,
  column: number,
  row: number,
  partition: SectorPartition = partitionSettlement(pkg),
): SettlementSectorPayload | null {
  const sector = partition.sectors.find(
    (candidate) => candidate.column === column && candidate.row === row,
  );
  if (sector === undefined) return null;
  const buildings = pkg.buildings.filter((building) => sector.buildingIds.includes(building.id));
  const roads = pkg.roads.filter((road) => sector.roadIds.includes(road.id));
  const parks = pkg.parks.filter((park) => sector.parkIds.includes(park.id));
  const portals = pkg.portals.filter((portal) => sector.portalIds.includes(portal.id));
  const nodes = pkg.nodes.filter((node) => sector.nodeIds.includes(node.id));
  const streets = pkg.streets.filter((street) => sector.streetIds.includes(street.id));
  return {
    sectorId: sector.id,
    sceneId: pkg.manifest.sceneId,
    contentVersion: pkg.manifest.contentVersion,
    contentHash: sectorHashFor(pkg.hash, sector.id),
    data: { sector, buildings, roads, parks, portals, nodes, streets },
  };
}

export function verifySectorPayload(
  payload: unknown,
  options: { readonly sceneHash?: string } = {},
): payload is SettlementSectorPayload {
  if (typeof payload !== 'object' || payload === null) return false;
  const candidate = payload as Partial<SettlementSectorPayload>;
  if (typeof candidate.sectorId !== 'string' || typeof candidate.sceneId !== 'string') return false;
  if (typeof candidate.contentHash !== 'string' || candidate.contentHash.length !== 64)
    return false;
  if (typeof candidate.contentVersion !== 'string' || candidate.data === undefined) return false;
  if (options.sceneHash !== undefined) {
    return candidate.contentHash === sectorHashFor(options.sceneHash, candidate.sectorId);
  }
  return true;
}
