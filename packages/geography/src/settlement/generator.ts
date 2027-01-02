/**
 * Generador procedural de asentamientos.
 *
 * Entrada: un municipio del catálogo administrativo. Salida: un paquete
 * determinista con barrios, manzanas, calzadas, grafo de calles, edificios,
 * interiores, servicios y portales. La misma semilla produce el mismo hash.
 */
import { contentHash, type CanonicalValue } from '../canonical.js';
import { pointInBounds } from '../geometry.js';
import { municipalityPlacement, localityIdFor, sceneIdFor } from '../national/catalog.js';
import { createRng, type DeterministicRng } from '../rng.js';
import {
  GEOGRAPHY_CONTENT_VERSION,
  GENERATOR_VERSION,
  SETTLEMENT_FORMAT,
  type AccessMode,
  type BlockRecord,
  type BlockUse,
  type BuildingArchetype,
  type BuildingRecord,
  type BuildingSide,
  type DistrictRecord,
  type InteriorPlan,
  type ParkRecord,
  type Point,
  type PortalRecord,
  type Provenance,
  type RoadNode,
  type RoadStrip,
  type ServiceRecord,
  type SettlementPackage,
  type StreetSegment,
} from '../types.js';
import { archetypeSpec, generateInterior } from './buildings.js';
import { buildingName, districtName, streetNames } from './naming.js';
import { templateFor, type SettlementTemplate } from './templates.js';

export interface GenerateSettlementOptions {
  readonly contentVersion?: string;
  readonly portalTargets?: Partial<Record<PortalRecord['direction'], string>>;
  /** Sustituye la semilla del municipio; sirve para variantes reproducibles. */
  readonly seed?: number;
}

interface RoadLine {
  readonly index: number;
  readonly center: number;
  readonly width: number;
  readonly sidewalk: number;
  readonly name: string;
  readonly roadClass: RoadStrip['roadClass'];
  readonly id: string;
}

interface WorkingBlock {
  readonly id: string;
  readonly districtId: string;
  readonly bounds: { x: number; y: number; width: number; height: number };
  use: BlockUse;
  parkId: string | null;
  readonly center: Point;
}

function roadModes(roadClass: RoadStrip['roadClass']): readonly AccessMode[] {
  switch (roadClass) {
    case 'avenue':
      return ['walk', 'bike', 'motorcycle', 'car', 'bus'];
    case 'street':
      return ['walk', 'bike', 'motorcycle', 'car', 'bus'];
    case 'residential':
      return ['walk', 'bike', 'motorcycle', 'car'];
    case 'rural-road':
      return ['walk', 'bike', 'motorcycle', 'car'];
    default:
      return ['walk', 'bike'];
  }
}

function speedFor(roadClass: RoadStrip['roadClass']): number {
  switch (roadClass) {
    case 'avenue':
      return 900;
    case 'street':
      return 700;
    case 'residential':
      return 480;
    case 'rural-road':
      return 300;
    default:
      return 80;
  }
}

const MANDATORY_CAP: Readonly<Partial<Record<BuildingArchetype, number>>> = Object.freeze({
  bodega: 3,
  mercado: 1,
  escuela: 2,
  consultorio: 3,
  hospital: 1,
  farmacia: 2,
  banco: 2,
  cadeca: 1,
  postal: 1,
  delegacion: 1,
  restaurante: 3,
  cafeteria: 3,
  transporte: 1,
  taller: 2,
  gasolinera: 1,
  industria: 4,
});

const USE_PALETTE: Readonly<Record<BlockUse, readonly BuildingArchetype[]>> = Object.freeze({
  residential: ['casa', 'casa', 'casa', 'bodega', 'consultorio', 'cafeteria'],
  commercial: [
    'bodega',
    'mercado',
    'restaurante',
    'cafeteria',
    'banco',
    'cadeca',
    'farmacia',
    'taller',
  ],
  institutional: ['escuela', 'consultorio', 'hospital', 'delegacion', 'postal', 'banco'],
  industrial: ['industria', 'taller', 'gasolinera', 'bodega'],
  'open-space': [],
  mixed: ['casa', 'bodega', 'restaurante', 'taller', 'consultorio', 'farmacia'],
});

const DISTRICTS_BY_SIZE: Readonly<Record<string, number>> = Object.freeze({
  metropolis: 6,
  'provincial-capital': 5,
  'medium-city': 4,
  'municipal-seat': 4,
  town: 3,
  'rural-community': 2,
  'coastal-resort': 3,
  'industrial-zone': 4,
});

function landArea(
  height: number,
  coastal: boolean,
  rng: DeterministicRng,
): {
  readonly y: number;
  readonly height: number;
  readonly coast: 'north' | 'south' | null;
  readonly seaHeight: number;
  readonly beachHeight: number;
} {
  if (!coastal) return { y: 0, height, coast: null, seaHeight: 0, beachHeight: 0 };
  const sea = Math.round(height * 0.12);
  const beach = Math.round(height * 0.05);
  if (rng.chance(0.55)) {
    return {
      y: 0,
      height: height - sea - beach,
      coast: 'south',
      seaHeight: sea,
      beachHeight: beach,
    };
  }
  return {
    y: sea + beach,
    height: height - sea - beach,
    coast: 'north',
    seaHeight: sea,
    beachHeight: beach,
  };
}

function buildRoadLines(
  rng: DeterministicRng,
  template: SettlementTemplate,
  count: number,
  from: number,
  to: number,
  names: readonly string[],
  axis: 'vertical' | 'horizontal',
): RoadLine[] {
  const span = to - from;
  const spacing = span / Math.max(1, count - 1);
  const positions: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const base = from + spacing * index;
    const jitter = index === 0 || index === count - 1 ? 0 : (rng.next() - 0.5) * spacing * 0.24;
    positions.push(Math.round(base + jitter));
  }
  for (let index = 1; index < positions.length; index += 1) {
    const minimum = positions[index - 1]! + Math.round(spacing * 0.55);
    if (positions[index]! < minimum) positions[index] = minimum;
  }
  const last = positions[positions.length - 1]!;
  if (last > to) positions[positions.length - 1] = to;
  return positions.map((center, index) => {
    const avenue = index % template.avenueEvery === 0 || index === positions.length - 1;
    const roadClass: RoadStrip['roadClass'] = avenue ? 'avenue' : 'street';
    return {
      index,
      center,
      width: avenue ? template.avenueWidth : template.streetWidth,
      sidewalk: template.sidewalk,
      name: names[index] ?? `${axis === 'vertical' ? 'Avenida' : 'Calle'} ${index + 1}`,
      roadClass,
      id: `road-${axis === 'vertical' ? 'v' : 'h'}-${index}`,
    };
  });
}

function streetSegment(
  from: RoadNode,
  to: RoadNode,
  name: string,
  roadClass: RoadStrip['roadClass'],
  id: string,
): StreetSegment {
  return {
    id,
    from: from.id,
    to: to.id,
    name,
    roadClass,
    polyline: [from.point, to.point],
    lengthUnits: Math.round(Math.hypot(to.point.x - from.point.x, to.point.y - from.point.y)),
    allowedModes: roadModes(roadClass),
    speedUnitsPerMinute: speedFor(roadClass),
    restrictions: [],
    status: 'open',
  };
}

function overlaps(
  candidate: { x: number; y: number; width: number; height: number },
  others: readonly BuildingRecord[],
  gap = 3,
): boolean {
  return others.some(
    (building) =>
      candidate.x < building.x + building.width + gap &&
      building.x < candidate.x + candidate.width + gap &&
      candidate.y < building.y + building.height + gap &&
      building.y < candidate.y + candidate.height + gap,
  );
}

export function generateSettlement(
  municipalityId: string,
  options: GenerateSettlementOptions = {},
): SettlementPackage {
  const placement = municipalityPlacement(municipalityId);
  if (placement === null) throw new Error(`municipio desconocido: ${municipalityId}`);
  const contentVersion = options.contentVersion ?? GEOGRAPHY_CONTENT_VERSION;
  const template = templateFor(placement.type);
  const seed = options.seed ?? placement.seed;
  const rng = createRng(`${seed}|settlement|${contentVersion}`);
  const width = template.width;
  const height = template.height;
  const coastal = placement.environment.includes('COASTAL');
  const land = landArea(height, coastal, rng);
  const municipalityCode = placement.municipality.administrativeCode ?? '';
  const settlementId = `set-${municipalityCode}`;

  const vertical = buildRoadLines(
    rng,
    template,
    template.columns + 1,
    template.margin,
    width - template.margin,
    streetNames(seed, template.columns + 1, template.rows + 1).vertical,
    'vertical',
  );
  const horizontal = buildRoadLines(
    rng,
    template,
    template.rows + 1,
    land.y + template.margin,
    land.y + land.height - template.margin,
    streetNames(seed, template.columns + 1, template.rows + 1).horizontal,
    'horizontal',
  );

  const roads: RoadStrip[] = [
    ...vertical.map((line) => ({
      id: `strip-${line.id}`,
      name: line.name,
      orientation: 'vertical' as const,
      at: line.center - Math.round(line.width / 2),
      width: line.width,
      sidewalk: line.sidewalk,
      roadClass: line.roadClass,
    })),
    ...horizontal.map((line) => ({
      id: `strip-${line.id}`,
      name: line.name,
      orientation: 'horizontal' as const,
      at: line.center - Math.round(line.width / 2),
      width: line.width,
      sidewalk: line.sidewalk,
      roadClass: line.roadClass,
    })),
  ];

  const nodes: RoadNode[] = [];
  const nodeIndex = new Map<string, RoadNode>();
  for (let column = 0; column < vertical.length; column += 1) {
    for (let row = 0; row < horizontal.length; row += 1) {
      const node: RoadNode = {
        id: `node-${municipalityCode}-${column}-${row}`,
        point: { x: vertical[column]!.center, y: horizontal[row]!.center },
        kind: 'intersection',
        parentId: null,
      };
      nodes.push(node);
      nodeIndex.set(`${column}-${row}`, node);
    }
  }

  const streets: StreetSegment[] = [];
  for (let row = 0; row < horizontal.length; row += 1) {
    for (let column = 0; column < vertical.length - 1; column += 1) {
      const from = nodeIndex.get(`${column}-${row}`)!;
      const to = nodeIndex.get(`${column + 1}-${row}`)!;
      streets.push(
        streetSegment(
          from,
          to,
          horizontal[row]!.name,
          horizontal[row]!.roadClass,
          `street-h-${column}-${row}`,
        ),
      );
    }
  }
  for (let column = 0; column < vertical.length; column += 1) {
    for (let row = 0; row < horizontal.length - 1; row += 1) {
      const from = nodeIndex.get(`${column}-${row}`)!;
      const to = nodeIndex.get(`${column}-${row + 1}`)!;
      streets.push(
        streetSegment(
          from,
          to,
          vertical[column]!.name,
          vertical[column]!.roadClass,
          `street-v-${column}-${row}`,
        ),
      );
    }
  }

  // -------------------------------------------------------------------------
  // Barrios y manzanas
  // -------------------------------------------------------------------------
  const districtCount = DISTRICTS_BY_SIZE[placement.type] ?? 3;
  const districtColumns = districtCount >= 6 ? 3 : 2;
  const districtRows = Math.max(1, Math.ceil(districtCount / districtColumns));
  const districts: DistrictRecord[] = [];
  const districtBounds: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[] = [];
  for (let row = 0; row < districtRows; row += 1) {
    for (let column = 0; column < districtColumns; column += 1) {
      const districtIndex = row * districtColumns + column;
      const bounds = {
        x: (width / districtColumns) * column,
        y: land.y + (land.height / districtRows) * row,
        width: width / districtColumns,
        height: land.height / districtRows,
      };
      districtBounds.push(bounds);
      districts.push({
        id: `district-${municipalityCode}-${districtIndex + 1}`,
        settlementId,
        name: districtName(rng.fork(`district-${districtIndex}`), districtIndex),
        use: 'mixed',
        bounds,
        profile: placement.environment,
      });
    }
  }

  const workingBlocks: WorkingBlock[] = [];
  for (let column = 0; column < vertical.length - 1; column += 1) {
    for (let row = 0; row < horizontal.length - 1; row += 1) {
      const left = vertical[column]!;
      const right = vertical[column + 1]!;
      const top = horizontal[row]!;
      const bottom = horizontal[row + 1]!;
      const x = left.center + left.width / 2 + left.sidewalk + template.blockGap;
      const rightEdge = right.center - right.width / 2 - right.sidewalk - template.blockGap;
      const y = top.center + top.width / 2 + top.sidewalk + template.blockGap;
      const bottomEdge = bottom.center - bottom.width / 2 - bottom.sidewalk - template.blockGap;
      const blockWidth = Math.floor(rightEdge - x);
      const blockHeight = Math.floor(bottomEdge - y);
      if (blockWidth < 28 || blockHeight < 28) continue;
      const center = { x: Math.round(x + blockWidth / 2), y: Math.round(y + blockHeight / 2) };
      const districtIndex = districtBounds.findIndex((bounds) => pointInBounds(center, bounds));
      workingBlocks.push({
        id: `block-${municipalityCode}-${column}-${row}`,
        districtId: districts[Math.max(0, districtIndex)]!.id,
        bounds: { x: Math.round(x), y: Math.round(y), width: blockWidth, height: blockHeight },
        use: 'residential',
        parkId: null,
        center,
      });
    }
  }

  const settlementCenter = { x: width / 2, y: land.y + land.height / 2 };
  const orderedBlocks = [...workingBlocks].sort((a, b) => {
    const distanceA = Math.hypot(a.center.x - settlementCenter.x, a.center.y - settlementCenter.y);
    const distanceB = Math.hypot(b.center.x - settlementCenter.x, b.center.y - settlementCenter.y);
    return distanceA - distanceB || a.id.localeCompare(b.id);
  });
  const parkTarget = Math.max(1, Math.round(orderedBlocks.length * template.parkRatio));
  const institutionalTarget = Math.max(1, Math.round(orderedBlocks.length * 0.14));
  const commercialTarget = Math.max(1, Math.round(orderedBlocks.length * 0.2));
  const industrialTarget = template.industrial
    ? Math.max(1, Math.round(orderedBlocks.length * 0.12))
    : 0;
  const assigned = new Set<string>();
  const assign = (blockIds: readonly WorkingBlock[], use: BlockUse): void => {
    for (const block of blockIds) {
      if (assigned.has(block.id)) continue;
      block.use = use;
      assigned.add(block.id);
      return;
    }
  };
  assign(orderedBlocks.slice(0, 1), 'open-space');
  assign(orderedBlocks.slice(1), 'commercial');
  assign(orderedBlocks.slice(1), 'institutional');
  for (let index = 0; index < parkTarget - 1; index += 1)
    assign(orderedBlocks.slice(1), 'open-space');
  for (let index = 0; index < commercialTarget - 1; index += 1)
    assign(orderedBlocks.slice(1), 'commercial');
  for (let index = 0; index < institutionalTarget - 1; index += 1) {
    assign(orderedBlocks.slice(1), 'institutional');
  }
  for (let index = 0; index < industrialTarget; index += 1) {
    assign([...orderedBlocks].reverse(), 'industrial');
  }
  for (const block of workingBlocks) {
    if (assigned.has(block.id)) continue;
    const roll = rng.next();
    block.use = roll < 0.68 ? 'residential' : roll < 0.9 ? 'mixed' : 'commercial';
    assigned.add(block.id);
  }

  const parks: ParkRecord[] = [];
  for (const block of workingBlocks) {
    if (block.use !== 'open-space') continue;
    const parkId = `park-${block.id}`;
    block.parkId = parkId;
    const insetX = Math.round(block.bounds.width * 0.18);
    const insetY = Math.round(block.bounds.height * 0.18);
    parks.push({
      id: parkId,
      blockId: block.id,
      name: buildingName(rng.fork(parkId), 'parque', placement.type),
      center: block.center,
      bounds: {
        x: block.bounds.x + insetX,
        y: block.bounds.y + insetY,
        width: block.bounds.width - insetX * 2,
        height: block.bounds.height - insetY * 2,
      },
    });
  }

  // -------------------------------------------------------------------------
  // Edificios
  // -------------------------------------------------------------------------
  const buildings: BuildingRecord[] = [];
  const interiors: InteriorPlan[] = [];
  const services: ServiceRecord[] = [];
  const placedCounts = new Map<BuildingArchetype, number>();

  const canPlaceArchetype = (block: WorkingBlock, archetype: BuildingArchetype): boolean => {
    const count = placedCounts.get(archetype) ?? 0;
    if ((MANDATORY_CAP[archetype] ?? 4) <= count) return false;
    if (archetype === 'industria' && block.use !== 'industrial') return false;
    if (archetype === 'mercado' && block.use !== 'commercial' && block.use !== 'mixed')
      return false;
    if (
      (archetype === 'hospital' || archetype === 'banco' || archetype === 'postal') &&
      block.use !== 'institutional' &&
      block.use !== 'commercial'
    ) {
      return false;
    }
    return true;
  };

  const tryPlace = (
    block: WorkingBlock,
    archetype: BuildingArchetype,
    side: BuildingSide,
    slot: number,
    slots: number,
  ): BuildingRecord | null => {
    const spec = archetypeSpec(archetype);
    if (spec.width <= 0 || spec.height <= 0) return null;
    const alongSize = side === 'north' || side === 'south' ? spec.width : spec.height;
    const depth = side === 'north' || side === 'south' ? spec.height : spec.width;
    const span = side === 'north' || side === 'south' ? block.bounds.width : block.bounds.height;
    const slotWidth = span / slots;
    if (alongSize > slotWidth - 4) return null;
    if (
      depth >
      (side === 'north' || side === 'south' ? block.bounds.height : block.bounds.width) / 2 - 3
    ) {
      return null;
    }
    const along = Math.round(
      (side === 'north' || side === 'south' ? block.bounds.x : block.bounds.y) +
        slot * slotWidth +
        (slotWidth - alongSize) / 2,
    );
    const rect =
      side === 'north'
        ? { x: along, y: block.bounds.y, width: spec.width, height: spec.height }
        : side === 'south'
          ? {
              x: along,
              y: block.bounds.y + block.bounds.height - spec.height,
              width: spec.width,
              height: spec.height,
            }
          : side === 'west'
            ? { x: block.bounds.x, y: along, width: spec.width, height: spec.height }
            : {
                x: block.bounds.x + block.bounds.width - spec.width,
                y: along,
                width: spec.width,
                height: spec.height,
              };
    if (!pointInBounds({ x: rect.x, y: rect.y }, block.bounds)) return null;
    if (
      rect.x + rect.width > block.bounds.x + block.bounds.width ||
      rect.y + rect.height > block.bounds.y + block.bounds.height
    ) {
      return null;
    }
    if (overlaps(rect, buildings)) return null;
    if (side === 'north' || side === 'south') {
      const existing = buildings.filter(
        (building) =>
          building.blockId === block.id &&
          building.entrance.side !== 'north' &&
          building.entrance.side !== 'south',
      );
      if (overlaps(rect, existing, 2)) return null;
    }
    const buildingId = `bldg-${municipalityCode}-${buildings.length + 1}`;
    const interactive =
      spec.interior !== null &&
      (spec.interactive || (archetype === 'casa' && rng.chance(0.12))) &&
      interiors.length < 22;
    const interiorId = interactive ? `int-${buildingId}` : null;
    const entranceX =
      side === 'north' || side === 'south'
        ? rect.x + rect.width / 2
        : side === 'west'
          ? rect.x
          : rect.x + rect.width;
    const entranceY =
      side === 'north' || side === 'south'
        ? side === 'north'
          ? rect.y
          : rect.y + rect.height
        : rect.y + rect.height / 2;
    const entranceNodeId = `access-${buildingId}`;
    const building: BuildingRecord = {
      id: buildingId,
      blockId: block.id,
      name: buildingName(rng.fork(buildingId), archetype, placement.type),
      archetype,
      category: spec.category,
      x: rect.x,
      y: rect.y,
      width: spec.width,
      height: spec.height,
      entrance: {
        x: Math.round(entranceX),
        y: Math.round(entranceY),
        side,
        nodeId: entranceNodeId,
      },
      interactive,
      decorative: !spec.interactive && archetype !== 'casa',
      interiorId,
      services: spec.services,
      hours: spec.hours,
      status: 'open',
      capacity: spec.capacity,
    };
    buildings.push(building);
    placedCounts.set(archetype, (placedCounts.get(archetype) ?? 0) + 1);
    const accessNode: RoadNode = {
      id: entranceNodeId,
      point: { x: building.entrance.x, y: building.entrance.y },
      kind: 'entrance',
      parentId: buildingId,
    };
    nodes.push(accessNode);
    const target = nearestNode(building.entrance);
    streets.push({
      id: `access-street-${buildingId}`,
      from: accessNode.id,
      to: target.id,
      name: 'Acceso peatonal',
      roadClass: 'pedestrian',
      polyline: [accessNode.point, target.point],
      lengthUnits: Math.round(
        Math.hypot(target.point.x - accessNode.point.x, target.point.y - accessNode.point.y),
      ),
      allowedModes: ['walk', 'bike'],
      speedUnitsPerMinute: 80,
      restrictions: [],
      status: 'open',
    });
    if (building.interactive && spec.interior !== null && interiorId !== null) {
      interiors.push(
        generateInterior(
          buildingId,
          interiorId,
          spec.width,
          spec.height,
          { x: building.entrance.x, y: building.entrance.y, side },
          { x: building.x, y: building.y },
          spec.interior,
        ),
      );
      for (const service of spec.services) {
        services.push({
          id: `svc-${buildingId}-${service}`,
          buildingId,
          service,
          label: building.name,
          app: spec.app ?? 'social',
        });
      }
    }
    return building;
  };

  const nearestNode = (target: Point): RoadNode => {
    let best = nodes[0]!;
    let bestDistance = Infinity;
    for (const node of nodes) {
      if (node.kind !== 'intersection') continue;
      const candidate = Math.hypot(node.point.x - target.x, node.point.y - target.y);
      if (candidate < bestDistance) {
        best = node;
        bestDistance = candidate;
      }
    }
    return best;
  };

  const sides: readonly BuildingSide[] = ['north', 'south', 'west', 'east'];
  const mandatoryQueue = [...template.mandatoryArchetypes];
  const blocksByPriority = [...workingBlocks].sort((a, b) => {
    const priority: Record<BlockUse, number> = {
      institutional: 0,
      commercial: 1,
      mixed: 2,
      residential: 3,
      industrial: 4,
      'open-space': 5,
    };
    return priority[a.use] - priority[b.use] || a.id.localeCompare(b.id);
  });

  for (const archetype of mandatoryQueue) {
    let placed = false;
    for (const block of blocksByPriority) {
      if (block.use === 'open-space' || !canPlaceArchetype(block, archetype)) continue;
      for (const side of sides) {
        for (let slot = 0; slot < template.maxBuildingsPerEdge && !placed; slot += 1) {
          const building = tryPlace(block, archetype, side, slot, template.maxBuildingsPerEdge);
          if (building !== null) placed = true;
        }
        if (placed) break;
      }
      if (placed) break;
    }
  }

  for (const block of workingBlocks) {
    if (block.use === 'open-space') continue;
    const palette = USE_PALETTE[block.use];
    for (const side of rng.shuffle(sides)) {
      for (let slot = 0; slot < template.maxBuildingsPerEdge; slot += 1) {
        if (!rng.chance(template.buildingChance * (block.use === 'residential' ? 0.95 : 0.8))) {
          continue;
        }
        const archetype =
          block.use === 'industrial'
            ? rng.pick<BuildingArchetype>(['industria', 'taller', 'gasolinera', 'bodega'])
            : rng.chance(0.35)
              ? rng.pick(palette)
              : rng.pick(template.optionalArchetypes);
        if (!canPlaceArchetype(block, archetype)) continue;
        tryPlace(block, archetype, side, slot, template.maxBuildingsPerEdge);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Portales
  // -------------------------------------------------------------------------
  const portals: PortalRecord[] = [];
  const midX = vertical[Math.floor(vertical.length / 2)]!.center;
  const midY = horizontal[Math.floor(horizontal.length / 2)]!.center;
  const portalSpecs: readonly {
    direction: PortalRecord['direction'];
    point: Point;
  }[] = [
    { direction: 'north', point: { x: midX, y: Math.max(template.sidewalk + 4, land.y + 6) } },
    {
      direction: 'south',
      point: { x: midX, y: Math.min(height - template.sidewalk - 4, land.y + land.height - 6) },
    },
    { direction: 'east', point: { x: width - 6, y: midY } },
    { direction: 'west', point: { x: 6, y: midY } },
  ];
  for (const spec of portalSpecs) {
    const portalNode: RoadNode = {
      id: `portal-node-${municipalityCode}-${spec.direction}`,
      point: spec.point,
      kind: 'portal',
      parentId: null,
    };
    nodes.push(portalNode);
    const target = nearestNode(spec.point);
    streets.push({
      id: `portal-street-${municipalityCode}-${spec.direction}`,
      from: portalNode.id,
      to: target.id,
      name: `Salida ${spec.direction}`,
      roadClass: 'rural-road',
      polyline: [portalNode.point, target.point],
      lengthUnits: Math.round(
        Math.hypot(target.point.x - portalNode.point.x, target.point.y - portalNode.point.y),
      ),
      allowedModes: ['walk', 'bike', 'motorcycle', 'car', 'bus'],
      speedUnitsPerMinute: 300,
      restrictions: [],
      status: 'open',
    });
    portals.push({
      id: `portal-${municipalityCode}-${spec.direction}`,
      settlementId,
      direction: spec.direction,
      point: spec.point,
      nodeId: portalNode.id,
      targetMunicipalityId: options.portalTargets?.[spec.direction] ?? null,
      kind: 'road',
    });
  }

  const spawn = parks[0]?.center ?? {
    x: Math.round(width / 2),
    y: Math.round(land.y + land.height / 2),
  };

  const provenance: Provenance = Object.freeze({
    class: 'GAME_GENERATED',
    sourceId: null,
    sourceAccessDate: null,
    generator: 'settlement-generator',
    generatorVersion: GENERATOR_VERSION,
    seed,
    contentVersion,
  });

  const locality = {
    id: localityIdFor(municipalityCode),
    municipalityId,
    name: placement.localityName,
    type: placement.type,
    profile: placement.environment,
    provenance,
  } as const;

  const blocks: BlockRecord[] = workingBlocks.map((block) => ({
    id: block.id,
    districtId: block.districtId,
    bounds: block.bounds,
    use: block.use,
    parkId: block.parkId,
  }));

  const projection = {
    format: SETTLEMENT_FORMAT,
    locality,
    bounds: { x: 0, y: 0, width, height },
    coast:
      land.coast === null
        ? null
        : { side: land.coast, seaHeight: land.seaHeight, beachHeight: land.beachHeight },
    districts,
    blocks,
    roads,
    nodes,
    streets,
    buildings,
    parks,
    interiors,
    services,
    portals,
    spawn,
  };
  const hash = contentHash(projection as unknown as CanonicalValue);

  const manifest = {
    format: SETTLEMENT_FORMAT,
    municipalityId,
    municipalityCode,
    provinceId: placement.province?.record.id ?? placement.municipality.parentId ?? '',
    provinceCode: placement.province?.profile.code ?? '4001',
    localityId: locality.id,
    localityName: locality.name,
    settlementType: placement.type,
    environmentTags: placement.environment,
    anchors: { national: placement.anchor, provinceLocal: placement.provinceLocal },
    seed,
    generatorVersion: GENERATOR_VERSION,
    contentVersion,
    sceneId: sceneIdFor(municipalityCode),
    contentHash: hash,
    counts: {
      districts: districts.length,
      blocks: blocks.length,
      roadStrips: roads.length,
      nodes: nodes.length,
      streets: streets.length,
      buildings: buildings.length,
      interiorBuildings: interiors.length,
      services: services.length,
      portals: portals.length,
    },
    status: 'generated' as const,
    provenance,
  } as const;

  return {
    format: SETTLEMENT_FORMAT,
    manifest,
    locality,
    bounds: { x: 0, y: 0, width, height },
    coast:
      land.coast === null
        ? null
        : { side: land.coast, seaHeight: land.seaHeight, beachHeight: land.beachHeight },
    districts,
    blocks,
    roads,
    nodes,
    streets,
    buildings,
    parks,
    interiors,
    services,
    portals,
    spawn,
    hash,
  };
}

/** Hash del contenido, sin el manifiesto. Permite detectar paquetes alterados. */
export function settlementContentHash(pkg: SettlementPackage): string {
  return contentHash({
    format: pkg.format,
    locality: pkg.locality,
    bounds: pkg.bounds,
    coast: pkg.coast,
    districts: pkg.districts,
    blocks: pkg.blocks,
    roads: pkg.roads,
    nodes: pkg.nodes,
    streets: pkg.streets,
    buildings: pkg.buildings,
    parks: pkg.parks,
    interiors: pkg.interiors,
    services: pkg.services,
    portals: pkg.portals,
    spawn: pkg.spawn,
  } as unknown as CanonicalValue);
}
