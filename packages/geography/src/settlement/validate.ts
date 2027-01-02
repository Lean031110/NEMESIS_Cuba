/**
 * Validación geográfica de un paquete de asentamiento.
 *
 * Un paquete solo se publica si pasa todas las comprobaciones: geometría finita
 * y dentro de límites, edificios sin solaparse, accesos válidos, grafo
 * conectado, servicios esenciales, interiores coherentes y portales utilizables.
 */
import { boundsOverlap, pointInBounds } from '../geometry.js';
import { settlementGraph } from '../navigation/nationalNetwork.js';
import { templateFor } from './templates.js';
import { settlementContentHash } from './generator.js';
import { ESSENTIAL_SERVICES } from './buildings.js';
import type {
  BuildingRecord,
  InteriorPlan,
  SettlementPackage,
  SettlementValidationFinding,
  SettlementValidationReport,
} from '../types.js';

function finding(
  code: string,
  severity: SettlementValidationFinding['severity'],
  message: string,
  entityId: string | null = null,
): SettlementValidationFinding {
  return { code, severity, message, entityId };
}

function finitePoint(x: number, y: number): boolean {
  return Number.isFinite(x) && Number.isFinite(y);
}

function insideInterior(interior: InteriorPlan, x: number, y: number): boolean {
  return (
    x >= interior.bounds.x &&
    y >= interior.bounds.y &&
    x <= interior.bounds.x + interior.bounds.width &&
    y <= interior.bounds.y + interior.bounds.height
  );
}

function validateInterior(
  interior: InteriorPlan,
  building: BuildingRecord,
  findings: SettlementValidationFinding[],
): void {
  if (
    interior.bounds.x !== building.x ||
    interior.bounds.y !== building.y ||
    interior.bounds.width !== building.width ||
    interior.bounds.height !== building.height
  ) {
    findings.push(
      finding(
        'INTERIOR_BOUNDS_MISMATCH',
        'error',
        `el interior ${interior.id} no coincide con la huella de ${building.id}`,
        interior.id,
      ),
    );
  }
  const roomIds = new Set<string>();
  for (const room of interior.rooms) {
    if (roomIds.has(room.id)) {
      findings.push(finding('DUPLICATE_ROOM', 'error', `habitación duplicada ${room.id}`, room.id));
    }
    roomIds.add(room.id);
    if (room.width <= 0 || room.height <= 0) {
      findings.push(
        finding('NON_POSITIVE_ROOM', 'error', `habitación sin área ${room.id}`, room.id),
      );
    }
    if (
      room.x < interior.bounds.x ||
      room.y < interior.bounds.y ||
      room.x + room.width > interior.bounds.x + interior.bounds.width ||
      room.y + room.height > interior.bounds.y + interior.bounds.height
    ) {
      findings.push(
        finding('ROOM_OUTSIDE_INTERIOR', 'error', `habitación fuera ${room.id}`, room.id),
      );
    }
  }
  for (let index = 0; index < interior.rooms.length; index += 1) {
    for (const other of interior.rooms.slice(index + 1)) {
      const a = interior.rooms[index]!;
      if (
        boundsOverlap(
          { x: a.x, y: a.y, width: a.width, height: a.height },
          { x: other.x, y: other.y, width: other.width, height: other.height },
        )
      ) {
        findings.push(finding('ROOMS_OVERLAP', 'error', `${a.id} y ${other.id} se solapan`, a.id));
      }
    }
  }
  const hall = interior.rooms.find((room) => room.kind === 'hall');
  if (hall === undefined) {
    findings.push(
      finding('INTERIOR_WITHOUT_HALL', 'error', `${interior.id} sin pasillo`, interior.id),
    );
  }
  let exteriorDoors = 0;
  for (const door of interior.doors) {
    if (!insideInterior(interior, door.x, door.y)) {
      findings.push(finding('DOOR_OUTSIDE_INTERIOR', 'error', `puerta fuera ${door.id}`, door.id));
    }
    if (door.roomId !== null && !roomIds.has(door.roomId)) {
      findings.push(
        finding('DOOR_UNKNOWN_ROOM', 'error', `puerta con sala desconocida ${door.id}`, door.id),
      );
    }
    if (door.connectsTo === 'exterior') {
      exteriorDoors += 1;
    } else if (!roomIds.has(door.connectsTo)) {
      findings.push(
        finding('DOOR_UNKNOWN_TARGET', 'error', `puerta a destino desconocido ${door.id}`, door.id),
      );
    }
    if (!door.bidirectional) {
      findings.push(
        finding('DOOR_NOT_BIDIRECTIONAL', 'error', `puerta no bidireccional ${door.id}`, door.id),
      );
    }
  }
  if (exteriorDoors !== 1) {
    findings.push(
      finding(
        'INTERIOR_EXTERIOR_DOORS',
        'error',
        `${interior.id} debe tener una puerta exterior`,
        interior.id,
      ),
    );
  }
  // Todas las habitaciones alcanzables desde el pasillo.
  if (hall !== undefined) {
    const visited = new Set<string>([hall.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const door of interior.doors) {
        if (door.roomId === null) continue;
        const target = door.connectsTo;
        if (target === 'exterior') continue;
        if (visited.has(door.roomId) && !visited.has(target)) {
          visited.add(target);
          changed = true;
        }
        if (visited.has(target) && !visited.has(door.roomId)) {
          visited.add(door.roomId);
          changed = true;
        }
      }
    }
    for (const room of interior.rooms) {
      if (!visited.has(room.id)) {
        findings.push(
          finding('UNREACHABLE_ROOM', 'error', `habitación inaccesible ${room.id}`, room.id),
        );
      }
    }
  }
  if (!insideInterior(interior, interior.spawn.x, interior.spawn.y)) {
    findings.push(
      finding('SPAWN_OUTSIDE_INTERIOR', 'error', `aparición fuera ${interior.id}`, interior.id),
    );
  }
  if (!insideInterior(interior, interior.exit.x, interior.exit.y)) {
    findings.push(
      finding('EXIT_OUTSIDE_INTERIOR', 'error', `salida fuera ${interior.id}`, interior.id),
    );
  }
}

export function validateSettlement(pkg: SettlementPackage): SettlementValidationReport {
  const findings: SettlementValidationFinding[] = [];
  const checks: string[] = [];
  const width = pkg.bounds.width;
  const height = pkg.bounds.height;

  checks.push('finite-coordinates');
  for (const node of pkg.nodes) {
    if (!finitePoint(node.point.x, node.point.y)) {
      findings.push(
        finding('NON_FINITE_COORDINATE', 'error', `nodo no finito ${node.id}`, node.id),
      );
    }
    if (!pointInBounds(node.point, { x: 0, y: 0, width, height })) {
      findings.push(finding('NODE_OUTSIDE_BOUNDS', 'error', `nodo fuera ${node.id}`, node.id));
    }
  }

  checks.push('roads-inside');
  for (const road of pkg.roads) {
    const cross = road.orientation === 'horizontal' ? height : width;
    if (road.at - road.sidewalk < 0 || road.at + road.width + road.sidewalk > cross) {
      findings.push(finding('ROAD_OUTSIDE_BOUNDS', 'error', `calzada fuera ${road.id}`, road.id));
    }
    if (road.width <= 0 || road.sidewalk < 0) {
      findings.push(
        finding('INVALID_ROAD_DIMENSIONS', 'error', `calzada inválida ${road.id}`, road.id),
      );
    }
  }

  checks.push('blocks-inside');
  for (const block of pkg.blocks) {
    if (
      block.bounds.x < 0 ||
      block.bounds.y < 0 ||
      block.bounds.x + block.bounds.width > width ||
      block.bounds.y + block.bounds.height > height
    ) {
      findings.push(
        finding('BLOCK_OUTSIDE_BOUNDS', 'error', `manzana fuera ${block.id}`, block.id),
      );
    }
  }

  checks.push('unique-ids');
  const allIds = new Set<string>();
  const checkId = (id: string, kind: string): void => {
    if (allIds.has(id)) {
      findings.push(finding('DUPLICATE_ID', 'error', `id duplicado ${kind}: ${id}`, id));
    }
    allIds.add(id);
  };
  for (const item of [
    ...pkg.districts,
    ...pkg.blocks,
    ...pkg.roads,
    ...pkg.nodes,
    ...pkg.streets,
    ...pkg.buildings,
    ...pkg.parks,
    ...pkg.interiors,
    ...pkg.services,
    ...pkg.portals,
  ]) {
    checkId(item.id, 'entidad');
  }

  checks.push('buildings-inside');
  for (const building of pkg.buildings) {
    if (
      building.x < 0 ||
      building.y < 0 ||
      building.x + building.width > width ||
      building.y + building.height > height
    ) {
      findings.push(
        finding('BUILDING_OUTSIDE_BOUNDS', 'error', `edificio fuera ${building.id}`, building.id),
      );
    }
    if (building.width <= 0 || building.height <= 0) {
      findings.push(
        finding('NON_POSITIVE_BUILDING', 'error', `edificio sin área ${building.id}`, building.id),
      );
    }
    const block = pkg.blocks.find((item) => item.id === building.blockId);
    if (block === undefined) {
      findings.push(
        finding(
          'BUILDING_UNKNOWN_BLOCK',
          'error',
          `edificio sin manzana ${building.id}`,
          building.id,
        ),
      );
    } else if (
      building.x < block.bounds.x ||
      building.y < block.bounds.y ||
      building.x + building.width > block.bounds.x + block.bounds.width ||
      building.y + building.height > block.bounds.y + block.bounds.height
    ) {
      findings.push(
        finding(
          'BUILDING_OUTSIDE_BLOCK',
          'error',
          `edificio fuera de manzana ${building.id}`,
          building.id,
        ),
      );
    }
  }

  checks.push('no-building-overlap');
  for (let index = 0; index < pkg.buildings.length; index += 1) {
    for (const other of pkg.buildings.slice(index + 1)) {
      const a = pkg.buildings[index]!;
      if (
        boundsOverlap(
          { x: a.x, y: a.y, width: a.width, height: a.height },
          { x: other.x, y: other.y, width: other.width, height: other.height },
        )
      ) {
        findings.push(
          finding('BUILDINGS_OVERLAP', 'error', `${a.id} y ${other.id} se solapan`, a.id),
        );
      }
    }
  }

  checks.push('building-road-clearance');
  for (const building of pkg.buildings) {
    for (const road of pkg.roads) {
      const roadBounds =
        road.orientation === 'horizontal'
          ? { x: 0, y: road.at, width, height: road.width + road.sidewalk * 2 }
          : { x: road.at, y: 0, width: road.width + road.sidewalk * 2, height };
      if (
        boundsOverlap(
          { x: building.x, y: building.y, width: building.width, height: building.height },
          roadBounds,
        )
      ) {
        findings.push(
          finding(
            'BUILDING_ON_ROAD',
            'error',
            `${building.id} ocupa la calzada ${road.id}`,
            building.id,
          ),
        );
      }
    }
  }

  checks.push('entrance-on-perimeter');
  for (const building of pkg.buildings) {
    const { x, y, side } = building.entrance;
    const onEdge =
      (side === 'north' && y === building.y) ||
      (side === 'south' && y === building.y + building.height) ||
      (side === 'west' && x === building.x) ||
      (side === 'east' && x === building.x + building.width);
    const along =
      side === 'north' || side === 'south'
        ? x >= building.x && x <= building.x + building.width
        : y >= building.y && y <= building.y + building.height;
    if (!onEdge || !along) {
      findings.push(
        finding(
          'INVALID_ENTRANCE',
          'error',
          `acceso fuera del perímetro ${building.id}`,
          building.id,
        ),
      );
    }
  }

  checks.push('access-streets');
  for (const building of pkg.buildings) {
    const access = pkg.streets.find((street) => street.from === building.entrance.nodeId);
    if (access === undefined) {
      findings.push(finding('MISSING_ACCESS', 'error', `sin acceso ${building.id}`, building.id));
    } else if (access.allowedModes.length === 0) {
      findings.push(
        finding(
          'ACCESS_NOT_WALKABLE',
          'error',
          `acceso no transitable ${building.id}`,
          building.id,
        ),
      );
    }
  }

  checks.push('graph-connected');
  const graph = settlementGraph(pkg);
  const spawnNode = pkg.nodes
    .filter((node) => node.kind === 'intersection')
    .sort(
      (a, b) =>
        Math.hypot(a.point.x - pkg.spawn.x, a.point.y - pkg.spawn.y) -
        Math.hypot(b.point.x - pkg.spawn.x, b.point.y - pkg.spawn.y),
    )[0];
  if (spawnNode === undefined) {
    findings.push(
      finding('WITHOUT_SPAWN_NODE', 'error', 'el paquete no tiene ninguna intersección'),
    );
  } else {
    const reachable = graph.reachableFrom(spawnNode.id, 'walk');
    for (const node of pkg.nodes) {
      if (!reachable.has(node.id)) {
        findings.push(finding('UNREACHABLE_NODE', 'error', `nodo inaccesible ${node.id}`, node.id));
      }
    }
    for (const portal of pkg.portals) {
      if (!reachable.has(portal.nodeId)) {
        findings.push(
          finding('UNREACHABLE_PORTAL', 'error', `portal inaccesible ${portal.id}`, portal.id),
        );
      }
    }
  }

  checks.push('parks-inside');
  for (const park of pkg.parks) {
    if (
      park.bounds.x < 0 ||
      park.bounds.y < 0 ||
      park.bounds.x + park.bounds.width > width ||
      park.bounds.y + park.bounds.height > height
    ) {
      findings.push(finding('PARK_OUTSIDE_BOUNDS', 'error', `parque fuera ${park.id}`, park.id));
    }
  }

  checks.push('mandatory-services');
  const template = templateFor(pkg.manifest.settlementType);
  for (const archetype of template.mandatoryArchetypes) {
    if (!pkg.buildings.some((building) => building.archetype === archetype)) {
      findings.push(
        finding(
          'MISSING_MANDATORY_BUILDING',
          'error',
          `falta el servicio obligatorio ${archetype}`,
          null,
        ),
      );
    }
  }
  const services = new Set(pkg.services.map((service) => service.service));
  for (const essential of ESSENTIAL_SERVICES) {
    if (!services.has(essential)) {
      findings.push(
        finding(
          'MISSING_ESSENTIAL_SERVICE',
          'error',
          `falta el servicio esencial ${essential}`,
          null,
        ),
      );
    }
  }

  checks.push('services-valid');
  const buildingById = new Map(pkg.buildings.map((building) => [building.id, building]));
  for (const service of pkg.services) {
    const building = buildingById.get(service.buildingId);
    if (building === undefined) {
      findings.push(
        finding(
          'SERVICE_WITHOUT_BUILDING',
          'error',
          `servicio sin edificio ${service.id}`,
          service.id,
        ),
      );
    } else if (!building.interactive) {
      findings.push(
        finding(
          'SERVICE_IN_DECORATIVE_BUILDING',
          'error',
          `servicio en edificio no interactivo ${service.id}`,
          service.id,
        ),
      );
    }
  }

  checks.push('interiors-valid');
  for (const building of pkg.buildings) {
    const interior = pkg.interiors.find((item) => item.buildingId === building.id) ?? null;
    if (building.interactive && building.interiorId !== null && interior === null) {
      findings.push(
        finding('MISSING_INTERIOR', 'error', `falta el interior ${building.id}`, building.id),
      );
    }
    if (!building.interactive && building.interiorId !== null) {
      findings.push(
        finding(
          'INTERIOR_ON_NON_INTERACTIVE',
          'error',
          `interior declarado sin interacción ${building.id}`,
          building.id,
        ),
      );
    }
    if (interior !== null) {
      validateInterior(interior, building, findings);
    }
  }

  checks.push('portals-valid');
  for (const portal of pkg.portals) {
    if (!pointInBounds(portal.point, { x: 0, y: 0, width, height })) {
      findings.push(
        finding('PORTAL_OUTSIDE_BOUNDS', 'error', `portal fuera ${portal.id}`, portal.id),
      );
    }
    if (!pkg.nodes.some((node) => node.id === portal.nodeId)) {
      findings.push(
        finding('PORTAL_WITHOUT_NODE', 'error', `portal sin nodo ${portal.id}`, portal.id),
      );
    }
  }

  checks.push('spawn-valid');
  if (!pointInBounds(pkg.spawn, { x: 0, y: 0, width, height })) {
    findings.push(
      finding('SPAWN_OUTSIDE_BOUNDS', 'error', 'el punto de aparición sale del asentamiento'),
    );
  }
  if (
    pkg.buildings.some((building) =>
      pointInBounds(pkg.spawn, {
        x: building.x,
        y: building.y,
        width: building.width,
        height: building.height,
      }),
    )
  ) {
    findings.push(
      finding('SPAWN_INSIDE_BUILDING', 'error', 'el punto de aparición cae dentro de un edificio'),
    );
  }

  checks.push('manifest-counts');
  const counts = pkg.manifest.counts;
  const expected: typeof counts = {
    districts: pkg.districts.length,
    blocks: pkg.blocks.length,
    roadStrips: pkg.roads.length,
    nodes: pkg.nodes.length,
    streets: pkg.streets.length,
    buildings: pkg.buildings.length,
    interiorBuildings: pkg.interiors.length,
    services: pkg.services.length,
    portals: pkg.portals.length,
  };
  for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
    if (counts[key] !== expected[key]) {
      findings.push(
        finding('MANIFEST_COUNT_MISMATCH', 'error', `contador ${key} no coincide`, null),
      );
    }
  }
  if (pkg.hash !== pkg.manifest.contentHash) {
    findings.push(
      finding('HASH_MISMATCH', 'error', 'el hash del paquete no coincide con el manifiesto'),
    );
  }
  if (settlementContentHash(pkg) !== pkg.hash) {
    findings.push(
      finding('CONTENT_TAMPERED', 'error', 'el contenido no corresponde al hash declarado'),
    );
  }

  return {
    ok: findings.every((item) => item.severity !== 'error'),
    findings,
    checks,
  };
}
