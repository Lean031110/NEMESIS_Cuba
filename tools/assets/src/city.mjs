/**
 * Planificador de ciudad y carreteras.
 *
 * La red se construye como un grafo de nodos y tramos. Cada nodo conoce sus
 * conexiones y deriva de ellas la pieza correcta (recta, curva, cruce, rotonda,
 * fondo de saco). No hay tabla de vecinos escrita a mano: la máscara de 4 bits
 * se calcula desde los tramos reales, así que una calle discontinua o una pieza
 * equivocada se detecta por validación.
 *
 * Unidades: celdas del planificador (enteros). El consumidor las convierte a
 * píxeles o unidades de mundo; este módulo no decide la escala final.
 *
 * Ámbito: genera una propuesta de plan y comprueba su coherencia geométrica.
 * No decide qué distrito existe en el mundo real (GEO-001 sigue pendiente) ni
 * sustituye la autoridad del servidor sobre colisiones y movimiento.
 */
import { createImage, fillRect, setPixel } from './png.mjs';
import { createRng, mixSeed } from './rng.mjs';

export const CITY_ZONES = Object.freeze(['residential', 'commercial', 'industrial', 'green']);

export const ROAD_PIECES = Object.freeze([
  'isolated',
  'dead_end',
  'straight',
  'corner',
  't_junction',
  'cross',
  'roundabout',
]);

export const DIRECTION_BITS = Object.freeze({ north: 1, east: 2, south: 4, west: 8 });

/** Máscara de conexiones a partir de una lista de direcciones. */
export function maskForDirections(directions) {
  return directions.reduce((mask, direction) => mask | (DIRECTION_BITS[direction] ?? 0), 0);
}

/** Direcciones presentes en una máscara. */
export function directionsForMask(mask) {
  return Object.entries(DIRECTION_BITS)
    .filter(([, bit]) => (mask & bit) !== 0)
    .map(([direction]) => direction);
}

/**
 * Pieza canónica para una máscara de vecinos.
 *
 * La misma función decide qué autotile dibujar y qué pieza espera el validador.
 */
export function pieceForMask(mask) {
  if (!Number.isInteger(mask) || mask < 0 || mask > 15) {
    throw new Error('mask debe ser un entero entre 0 y 15');
  }
  const count = directionsForMask(mask).length;
  if (count === 0) return { piece: 'isolated', autotile: 0 };
  if (count === 1) return { piece: 'dead_end', autotile: mask };
  if (count === 2) {
    const straight = mask === 1 + 4 || mask === 2 + 8;
    return { piece: straight ? 'straight' : 'corner', autotile: mask };
  }
  if (count === 3) return { piece: 't_junction', autotile: mask };
  return { piece: 'cross', autotile: 15 };
}

export function neighborOffset(direction) {
  switch (direction) {
    case 'north':
      return { x: 0, y: -1 };
    case 'east':
      return { x: 1, y: 0 };
    case 'south':
      return { x: 0, y: 1 };
    case 'west':
      return { x: -1, y: 0 };
    default:
      throw new Error(`dirección desconocida: ${direction}`);
  }
}

function edgeKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * Genera un plan de ciudad determinista.
 *
 * @param {{
 *   seed?:string|number,
 *   columns?:number,
 *   rows?:number,
 *   spacing?:number,
 *   streetWidth?:number,
 *   sidewalkWidth?:number,
 *   blockInset?:number,
 *   roundabouts?:number,
 *   river?:boolean,
 *   prune?:number
 * }} options
 */
export function planCity(options = {}) {
  const seed = options.seed ?? 'nemesis-city';
  const rng = createRng(seed);
  const columns = options.columns ?? 5;
  const rows = options.rows ?? 4;
  const spacing = options.spacing ?? 48;
  const streetWidth = options.streetWidth ?? 12;
  const sidewalkWidth = options.sidewalkWidth ?? 3;
  const blockInset = options.blockInset ?? Math.ceil(streetWidth / 2) + sidewalkWidth;
  const roundaboutCount = options.roundabouts ?? 1;
  const prune = options.prune ?? 3;
  if (columns < 2 || rows < 2) throw new Error('el plan necesita al menos 2x2 nodos');
  if (spacing <= streetWidth + sidewalkWidth * 2 + 4) {
    throw new Error('spacing debe dejar sitio para calzada, aceras y manzana');
  }

  const nodes = [];
  const index = new Map();
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const id = `node-${column}-${row}`;
      nodes.push({ id, column, row, x: column * spacing, y: row * spacing, roundabout: false });
      index.set(id, nodes.at(-1));
    }
  }

  let segments = [];
  const addSegment = (fromId, toId) => {
    const from = index.get(fromId);
    const to = index.get(toId);
    const orientation = from.x === to.x ? 'vertical' : 'horizontal';
    segments.push({
      id: `segment-${fromId}-${toId}`,
      from: fromId,
      to: toId,
      orientation,
      width: streetWidth,
      bridge: false,
    });
  };
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (column + 1 < columns) addSegment(`node-${column}-${row}`, `node-${column + 1}-${row}`);
      if (row + 1 < rows) addSegment(`node-${column}-${row}`, `node-${column}-${row + 1}`);
    }
  }

  // Poda determinista de hojas: produce fondos de saco y curvas sin romper la
  // conectividad. Nunca se elimina un tramo que deje un nodo aislado.
  const adjacency = buildAdjacency(nodes, segments);
  for (let attempt = 0; attempt < prune * 8 && segments.length > 0; attempt += 1) {
    const candidate = segments[rng.int(segments.length)];
    if (!candidate) break;
    const degreeFrom = adjacency.get(candidate.from)?.size ?? 0;
    const degreeTo = adjacency.get(candidate.to)?.size ?? 0;
    if (degreeFrom <= 1 || degreeTo <= 1) continue;
    const without = segments.filter((segment) => segment.id !== candidate.id);
    if (countComponents(nodes, without) !== 1) continue;
    segments = without;
    rebuildAdjacency(adjacency, nodes, segments);
    if (segments.length <= (columns - 1) * rows + (rows - 1) * columns - prune) break;
  }

  // Rotondas en cruces interiores, nunca en esquinas ni en nodos podados.
  rebuildAdjacency(adjacency, nodes, segments);
  const interior = nodes.filter((node) => {
    const degree = adjacency.get(node.id)?.size ?? 0;
    return (
      node.column > 0 &&
      node.row > 0 &&
      node.column < columns - 1 &&
      node.row < rows - 1 &&
      degree === 4
    );
  });
  const shuffled = rng.shuffle(interior);
  for (const node of shuffled.slice(0, roundaboutCount)) node.roundabout = true;

  // Río horizontal entre dos filas: los tramos verticales que lo cruzan son puentes.
  let water = null;
  if (options.river !== false) {
    const riverRow = Math.max(1, Math.floor(rows / 2));
    const riverY = riverRow * spacing - Math.ceil(spacing / 3);
    water = { x: 0, y: riverY, width: (columns - 1) * spacing, height: Math.ceil(spacing / 2) };
    for (const segment of segments) {
      if (segment.orientation !== 'vertical') continue;
      const from = index.get(segment.from);
      const to = index.get(segment.to);
      const minY = Math.min(from.y, to.y);
      const maxY = Math.max(from.y, to.y);
      if (minY < water.y + water.height && maxY > water.y) segment.bridge = true;
    }
  }

  rebuildAdjacency(adjacency, nodes, segments);
  const decoratedNodes = nodes.map((node) => {
    const neighbors = adjacency.get(node.id) ?? new Set();
    const directions = [];
    for (const otherId of neighbors) {
      const other = index.get(otherId);
      if (other.x === node.x && other.y < node.y) directions.push('north');
      else if (other.x === node.x && other.y > node.y) directions.push('south');
      else if (other.y === node.y && other.x > node.x) directions.push('east');
      else directions.push('west');
    }
    const mask = maskForDirections(directions);
    const { piece, autotile } = pieceForMask(mask);
    return {
      ...node,
      mask,
      piece: node.roundabout && mask === 15 ? 'roundabout' : piece,
      autotile,
      degree: neighbors.size,
    };
  });

  const blocks = [];
  const zones = assignZones(columns, rows, rng);
  for (let row = 0; row < rows - 1; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const x = column * spacing + blockInset;
      const y = row * spacing + blockInset;
      const width = spacing - blockInset * 2;
      const height = spacing - blockInset * 2;
      if (!(width > 8) || !(height > 8)) throw new Error('manzana sin superficie útil');
      const zone = zones[row * (columns - 1) + column];
      blocks.push({
        id: `block-${column}-${row}`,
        x,
        y,
        width,
        height,
        zone,
        parcels: subdivideBlock(`block-${column}-${row}`, { x, y, width, height }, zone, rng),
      });
    }
  }

  const plan = {
    format: 'nemesis.city-plan/1',
    seed: String(seed),
    grid: { columns, rows, spacing, streetWidth, sidewalkWidth, blockInset },
    water,
    nodes: decoratedNodes,
    segments,
    blocks,
    stats: {
      nodes: decoratedNodes.length,
      segments: segments.length,
      blocks: blocks.length,
      parcels: blocks.reduce((total, block) => total + block.parcels.length, 0),
      bridges: segments.filter((segment) => segment.bridge).length,
      roundabouts: decoratedNodes.filter((node) => node.piece === 'roundabout').length,
      deadEnds: decoratedNodes.filter((node) => node.piece === 'dead_end').length,
    },
  };
  return plan;
}

function buildAdjacency(nodes, segments) {
  const adjacency = new Map(nodes.map((node) => [node.id, new Set()]));
  rebuildAdjacency(adjacency, nodes, segments);
  return adjacency;
}

function rebuildAdjacency(adjacency, nodes, segments) {
  for (const node of nodes) adjacency.set(node.id, new Set());
  for (const segment of segments) {
    adjacency.get(segment.from)?.add(segment.to);
    adjacency.get(segment.to)?.add(segment.from);
  }
}

function countComponents(nodes, segments) {
  const adjacency = buildAdjacency(nodes, segments);
  const visited = new Set();
  let components = 0;
  for (const node of nodes) {
    if (visited.has(node.id)) continue;
    const degree = adjacency.get(node.id)?.size ?? 0;
    if (degree === 0) continue;
    components += 1;
    const queue = [node.id];
    visited.add(node.id);
    while (queue.length > 0) {
      const current = queue.pop();
      for (const next of adjacency.get(current) ?? []) {
        if (visited.has(next)) continue;
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return components;
}

function assignZones(columns, rows, rng) {
  const blockColumns = columns - 1;
  const blockRows = rows - 1;
  const zones = [];
  for (let row = 0; row < blockRows; row += 1) {
    for (let column = 0; column < blockColumns; column += 1) {
      const centerColumn = (blockColumns - 1) / 2;
      const centerRow = (blockRows - 1) / 2;
      const distance = Math.abs(column - centerColumn) + Math.abs(row - centerRow);
      if (distance <= 0.75 && rng.chance(0.75)) zones.push('commercial');
      else if (distance >= 2 && rng.chance(0.6)) zones.push('industrial');
      else if (rng.chance(0.18)) zones.push('green');
      else zones.push('residential');
    }
  }
  if (!zones.includes('residential')) zones[0] = 'residential';
  if (!zones.includes('green')) zones[zones.length - 1] = 'green';
  return zones;
}

function subdivideBlock(blockId, rect, zone, rng) {
  const columns = rect.width >= 36 ? 2 : 1;
  const rows = rect.height >= 36 ? 2 : 1;
  const parcels = [];
  const gap = 2;
  const parcelWidth = Math.floor((rect.width - gap * (columns - 1)) / columns);
  const parcelHeight = Math.floor((rect.height - gap * (rows - 1)) / rows);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      parcels.push({
        id: `${blockId}-parcel-${column}-${row}`,
        x: rect.x + column * (parcelWidth + gap),
        y: rect.y + row * (parcelHeight + gap),
        width: parcelWidth,
        height: parcelHeight,
        zone,
        // Reserva visual: no es una decisión de contenido, solo evita parcelas idénticas.
        variation: rng.range(0, 3),
      });
    }
  }
  return parcels;
}

/**
 * Validación semántica del plan.
 *
 * Devuelve hallazgos `error` (bloquean la publicación) y `warning` (requieren
 * revisión). Un plan que pasa no tiene tramos duplicados, piezas incoherentes,
 * rotondas imposibles, puentes fuera del agua, manzanas solapadas ni redes
 * desconectadas.
 */
export function validateCityPlan(plan) {
  const findings = [];
  const error = (code, message) => findings.push({ code, severity: 'error', message });
  const warning = (code, message) => findings.push({ code, severity: 'warning', message });
  if (!plan || !Array.isArray(plan.nodes) || !Array.isArray(plan.segments)) {
    return [{ code: 'INVALID_CITY_PLAN', severity: 'error', message: 'plan malformado' }];
  }
  const nodeById = new Map();
  for (const node of plan.nodes) {
    if (nodeById.has(node.id)) error('DUPLICATE_NODE_ID', `nodo duplicado: ${node.id}`);
    nodeById.set(node.id, node);
  }
  const blockById = new Map();
  for (const block of plan.blocks ?? []) {
    if (blockById.has(block.id)) error('DUPLICATE_BLOCK_ID', `manzana duplicada: ${block.id}`);
    blockById.set(block.id, block);
  }

  const seenEdges = new Set();
  const adjacency = new Map(plan.nodes.map((node) => [node.id, new Set()]));
  for (const segment of plan.segments) {
    const from = nodeById.get(segment.from);
    const to = nodeById.get(segment.to);
    if (!from || !to) {
      error('SEGMENT_ENDPOINT_MISSING', `el tramo ${segment.id} apunta a un nodo inexistente`);
      continue;
    }
    if (from.id === to.id)
      error('SELF_LOOP_SEGMENT', `el tramo ${segment.id} une un nodo consigo mismo`);
    const key = edgeKey(from.id, to.id);
    if (seenEdges.has(key))
      error('DUPLICATE_SEGMENT', `tramo duplicado entre ${from.id} y ${to.id}`);
    seenEdges.add(key);
    if (from.x !== to.x && from.y !== to.y) {
      error('DIAGONAL_SEGMENT', `el tramo ${segment.id} no es horizontal ni vertical`);
    }
    adjacency.get(from.id).add(to.id);
    adjacency.get(to.id).add(from.id);
    if (segment.bridge) {
      const water = plan.water;
      const crossing =
        water &&
        segment.orientation === 'vertical' &&
        Math.min(from.y, to.y) < water.y + water.height &&
        Math.max(from.y, to.y) > water.y;
      if (!crossing) error('BRIDGE_OUTSIDE_WATER', `el puente ${segment.id} no cruza agua`);
    }
  }

  // Piezas coherentes con las conexiones reales.
  for (const node of plan.nodes) {
    const directions = [];
    for (const otherId of adjacency.get(node.id) ?? []) {
      const other = nodeById.get(otherId);
      if (other.x === node.x && other.y < node.y) directions.push('north');
      else if (other.x === node.x && other.y > node.y) directions.push('south');
      else if (other.y === node.y && other.x > node.x) directions.push('east');
      else directions.push('west');
    }
    const mask = maskForDirections(directions);
    const expected = pieceForMask(mask).piece;
    const actual = node.piece === 'roundabout' ? 'cross' : node.piece;
    if (mask !== node.mask) error('NODE_MASK_MISMATCH', `la máscara de ${node.id} no coincide`);
    if (expected !== actual) {
      error(
        'ROAD_PIECE_MISMATCH',
        `${node.id} declara ${node.piece} y sus conexiones piden ${expected}`,
      );
    }
    if (node.piece === 'roundabout' && mask !== 15) {
      error('INVALID_ROUNDABOUT', `la rotonda ${node.id} no tiene cuatro brazos`);
    }
    if ((adjacency.get(node.id)?.size ?? 0) === 0) {
      error('ISOLATED_NODE', `el nodo ${node.id} no tiene ninguna calle`);
    }
  }

  const components = countComponents(plan.nodes, plan.segments);
  if (components > 1)
    error('DISCONNECTED_NETWORK', `la red tiene ${components} componentes separadas`);

  const blocks = plan.blocks ?? [];
  for (let first = 0; first < blocks.length; first += 1) {
    for (let second = first + 1; second < blocks.length; second += 1) {
      if (rectanglesOverlap(blocks[first], blocks[second])) {
        error('OVERLAPPING_BLOCKS', `${blocks[first].id} se solapa con ${blocks[second].id}`);
      }
    }
  }
  for (const block of blocks) {
    for (const parcel of block.parcels ?? []) {
      if (!contains(block, parcel)) {
        error('PARCEL_OUTSIDE_BLOCK', `${parcel.id} se sale de ${block.id}`);
      }
      if (parcel.zone !== block.zone) {
        warning(
          'PARCEL_ZONE_MISMATCH',
          `${parcel.id} declara ${parcel.zone} en una manzana ${block.zone}`,
        );
      }
    }
  }

  // Una calle no puede atravesar una manzana.
  for (const segment of plan.segments) {
    const from = nodeById.get(segment.from);
    const to = nodeById.get(segment.to);
    if (!from || !to) continue;
    const road = {
      x: Math.min(from.x, to.x) - segment.width / 2,
      y: Math.min(from.y, to.y) - segment.width / 2,
      width: Math.abs(to.x - from.x) + segment.width,
      height: Math.abs(to.y - from.y) + segment.width,
    };
    for (const block of blocks) {
      if (rectanglesOverlap(road, block)) {
        error('ROAD_THROUGH_BLOCK', `${segment.id} atraviesa ${block.id}`);
      }
    }
  }

  // Aviso de mezcla de usos: no es ilegal, pero exige revisión de diseño.
  for (const block of blocks) {
    if (block.zone !== 'industrial') continue;
    for (const other of blocks) {
      if (other.zone !== 'residential') continue;
      if (rectanglesTouch(block, other)) {
        warning('INDUSTRIAL_NEAR_RESIDENTIAL', `${block.id} linda con vivienda ${other.id}`);
      }
    }
  }

  const deadEnds = plan.nodes.filter((node) => node.piece === 'dead_end').length;
  if (deadEnds > 0) {
    warning(
      'DEAD_END_PRESENT',
      `el plan tiene ${deadEnds} fondos de saco; revisar si son intencionados`,
    );
  }

  return findings;
}

export function blockingCityFindings(findings) {
  return findings.filter((entry) => entry.severity === 'error');
}

function rectanglesOverlap(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function rectanglesTouch(a, b) {
  const expanded = { x: b.x - 1, y: b.y - 1, width: b.width + 2, height: b.height + 2 };
  return rectanglesOverlap(a, expanded);
}

function contains(outer, inner) {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

const ZONE_COLORS = Object.freeze({
  residential: [176, 138, 59, 255],
  commercial: [63, 163, 173, 255],
  industrial: [160, 140, 200, 255],
  green: [90, 154, 68, 255],
});

/**
 * Vista esquemática del plan para revisión visual.
 *
 * No es un render del juego: colorea zonas y calzadas para comprobar de un
 * vistazo que la red está conectada y que las manzanas no se pisan.
 */
export function renderCityPreview(plan, options = {}) {
  const cellPx = options.cellPx ?? 4;
  const margin = options.margin ?? 8;
  const maxX = Math.max(...plan.nodes.map((node) => node.x), 0) + margin;
  const maxY = Math.max(...plan.nodes.map((node) => node.y), 0) + margin;
  const image = createImage(maxX * cellPx, maxY * cellPx, [24, 18, 14, 255]);
  const scale = (value) => Math.round(value * cellPx);

  if (plan.water) {
    fillRect(
      image,
      scale(plan.water.x),
      scale(plan.water.y),
      scale(plan.water.width),
      scale(plan.water.height),
      [46, 111, 142, 255],
    );
  }
  for (const block of plan.blocks ?? []) {
    fillRect(
      image,
      scale(block.x),
      scale(block.y),
      Math.max(1, scale(block.width)),
      Math.max(1, scale(block.height)),
      ZONE_COLORS[block.zone] ?? ZONE_COLORS.residential,
    );
  }
  const nodeById = new Map(plan.nodes.map((node) => [node.id, node]));
  for (const segment of plan.segments) {
    const from = nodeById.get(segment.from);
    const to = nodeById.get(segment.to);
    const half = Math.max(1, Math.floor((segment.width * cellPx) / 2));
    const color = segment.bridge ? [138, 106, 51, 255] : [37, 42, 49, 255];
    if (from.x === to.x) {
      fillRect(
        image,
        scale(from.x) - half,
        scale(Math.min(from.y, to.y)),
        half * 2,
        Math.max(1, scale(Math.abs(to.y - from.y))),
        color,
      );
    } else {
      fillRect(
        image,
        scale(Math.min(from.x, to.x)),
        scale(from.y) - half,
        Math.max(1, scale(Math.abs(to.x - from.x))),
        half * 2,
        color,
      );
    }
  }
  for (const node of plan.nodes) {
    if (node.piece === 'roundabout') {
      fillRect(image, scale(node.x) - 3, scale(node.y) - 3, 6, 6, [245, 199, 107, 255]);
    } else {
      setPixel(image, scale(node.x), scale(node.y), [247, 217, 160, 255]);
    }
  }
  return image;
}

/** Semilla estable para un plan concreto (reproducibilidad en informes). */
export function planSeed(parts) {
  return mixSeed(...parts);
}
