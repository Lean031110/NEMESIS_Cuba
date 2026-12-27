// Adaptador para planos explícitos. La huella exterior no determina el interior.
import { findPath, TEST_ZONE } from '@nemesis/domain';

function requirePlan(condition, id, reason) {
  if (!condition) throw new RangeError('interior ' + id + ': ' + reason);
}

export function interiorZones(bundle, graph, plans) {
  if (!Array.isArray(plans) || !plans.length || plans.length > 256)
    throw new RangeError('Se requieren 1–256 planos interiores');
  const seen = new Set();
  const buildings = new Map(
    bundle.features
      .filter((f) => f.kind === 'building' && f.renderable !== false && f.bbox)
      .map((f) => [f.id, f]),
  );
  return plans.map((plan) => {
    const { id, buildingId, entryNodeId, width, height, spawn, obstacles, service, sourceId } =
      plan;
    requirePlan(
      typeof id === 'string' && /^[a-z0-9-]{1,48}$/.test(id) && !seen.has(id),
      id,
      'id inválido o duplicado',
    );
    seen.add(id);
    const building = buildings.get(buildingId);
    requirePlan(building, id, 'edificio no disponible');
    requirePlan(
      bundle.sources.some((s) => s.id === sourceId && s.kind === 'synthetic'),
      id,
      'se requiere fuente de prueba',
    );
    const node = graph.node(entryNodeId);
    requirePlan(
      node && graph.adjacency('pedestrian').get(entryNodeId)?.length,
      id,
      'sin acceso peatonal',
    );
    const [x0, y0, x1, y1] = building.bbox;
    const distance = Math.hypot(
      Math.max(x0 - node.x, 0, node.x - x1),
      Math.max(y0 - node.y, 0, node.y - y1),
    );
    requirePlan(distance > 0 && distance <= 15, id, 'acceso fuera de alcance');
    const size = (n) => Number.isSafeInteger(n) && n > 0 && n <= 50000;
    requirePlan(size(width) && width > 1 && size(height) && height > 1, id, 'dimensiones');
    const inside = (p) =>
      Number.isSafeInteger(p?.x) &&
      Number.isSafeInteger(p?.y) &&
      p.x >= 0 &&
      p.y >= 0 &&
      p.x < width &&
      p.y < height;
    requirePlan(inside(spawn) && inside(service), id, 'entrada o servicio fuera del plano');
    requirePlan(Array.isArray(obstacles) && obstacles.length <= 128, id, 'obstáculos');
    const zone = {
      id,
      testOnly: true,
      // P2 incluye el máximo de zona y excluye el extremo de los rectángulos.
      width: width - 1,
      height: height - 1,
      spawn: { x: spawn.x, y: spawn.y },
      speedPerSecond: TEST_ZONE.speedPerSecond,
      maxStepMs: TEST_ZONE.maxStepMs,
      obstacles: obstacles.map((o, i) => {
        requirePlan(
          inside(o) &&
            size(o.width) &&
            size(o.height) &&
            o.x + o.width <= width &&
            o.y + o.height <= height,
          id,
          'obstáculo ' + i,
        );
        return { x: o.x, y: o.y, width: o.width, height: o.height, visualId: id + '-' + i };
      }),
    };
    requirePlan(findPath(zone, spawn, service) !== null, id, 'servicio inaccesible');
    return {
      zone,
      buildingId,
      sourceId,
      service: { x: service.x, y: service.y },
      entry: { nodeId: entryNodeId, x: node.x, y: node.y },
    };
  });
}

// Solo planes TEST_ONLY validados y estado leído por el servidor bajo bloqueo.
// El llamante decide permisos y persiste el cambio con su control de versión.
export function resolveInteriorDoor(scene, state, { allowed = false, available = false } = {}) {
  if (
    allowed !== true ||
    available !== true ||
    scene?.lod !== 'interior' ||
    scene.status !== 'draft' ||
    scene.interior?.zone?.testOnly !== true ||
    state.route?.status === 'active'
  )
    return null;
  const { zone, entry } = scene.interior;
  if (state.sceneId === scene.sceneId) {
    if (
      !Number.isSafeInteger(state.x) ||
      !Number.isSafeInteger(state.y) ||
      state.x < 0 ||
      state.y < 0 ||
      state.x > zone.width ||
      state.y > zone.height ||
      Math.hypot(state.x - zone.spawn.x, state.y - zone.spawn.y) > 700
    )
      return null;
    return { bundleId: scene.bundleId, nodeId: entry.nodeId };
  }
  if (state.sceneId != null || state.bundleId !== scene.bundleId || state.nodeId !== entry.nodeId)
    return null;
  return { sceneId: scene.sceneId, ...zone.spawn };
}
