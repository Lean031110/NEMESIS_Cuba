// Extract only Natural Earth's generalized regional line, not turn-by-turn instructions.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { createLocalFrame, buildRoadGraph } from '../src/geo/index.mjs';
const hash = '66a0c7b438e92fd124822cc5921cfa11042f48c294ade5e0f03f2c6640fd0248';
const path = new URL('../data/camaguey-road.json', import.meta.url);
const out = new URL('../data/camaguey-itineraries.json', import.meta.url);
const raw = process.argv[2];
if (raw) {
  const bytes = readFileSync(raw);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
  const roads = JSON.parse(bytes).features.filter(
    (f) => f.properties.sov_a3 === 'CUB' && f.properties.uident === 250205,
  );
  assert.equal(roads.length, 1);
  writeFileSync(path, JSON.stringify(roads[0]) + '\n');
}
assert.equal(
  createHash('sha256').update(readFileSync(path)).digest('hex'),
  'e4c484d06ba30de2bba5d4fc8cc151e38f9ef14ecd0ef84f73a5916d6974d7be',
);
const road = JSON.parse(readFileSync(path));
assert.equal(road.properties.type, 'Secondary Highway');
assert.equal(road.properties.question, 0);
assert.equal(road.properties.ignore, 0);
assert.equal(road.geometry.type, 'LineString');
assert.equal(road.geometry.coordinates.length, 38);
const places = JSON.parse(readFileSync(new URL('../data/settlements/30.json', import.meta.url)));
const city = places.find((p) => p.id === '3566067');
const frame = createLocalFrame({ longitude: city.lon, latitude: city.lat });
const normalized = frame.toLocalGeometry(road.geometry);
// Isolated distance graph, never registered with the game's movement service.
const graph = buildRoadGraph({
  features: [
    {
      kind: 'road',
      id: 'ne-250205',
      normalized,
      accessibility: { vehicle: true, pedestrian: false },
    },
  ],
});
const stops = [];
for (const p of places.filter((p) => ['PPLA', 'PPLA2'].includes(p.kind))) {
  const nearest = graph.nearestNode(frame.toLocal({ longitude: p.lon, latitude: p.lat }), {
    mode: 'vehicle',
    maxDistance: 3000,
  });
  if (nearest)
    stops.push({
      id: p.id,
      name: p.name,
      node: nearest.node.id,
      gap: Math.round(nearest.distance),
    });
}
assert.equal(stops.length, 5);
const start = stops.find((s) => s.id === city.id);
const routes = stops
  .filter((s) => s !== start)
  .map((stop) => {
    const route = graph.route(start.node, stop.node, { mode: 'vehicle' });
    assert.ok(route.found && route.distance > 0);
    const points = route.nodeIds.map((id) => graph.node(id));
    const minX = Math.min(...points.map((p) => p.x)),
      maxX = Math.max(...points.map((p) => p.x));
    const minY = Math.min(...points.map((p) => p.y)),
      maxY = Math.max(...points.map((p) => p.y));
    const scale = Math.min(450 / (maxX - minX), 180 / (maxY - minY));
    return {
      to: stop.name,
      id: stop.id,
      gap: stop.gap,
      meters: Math.round(route.distance),
      line: points.map((p) => [
        Math.round(250 + (p.x - (minX + maxX) / 2) * scale),
        Math.round(110 - (p.y - (minY + maxY) / 2) * scale),
      ]),
    };
  });
const data = JSON.stringify({ from: start.name, gap: start.gap, routes }) + '\n';
if (raw) writeFileSync(out, data);
else assert.equal(readFileSync(out, 'utf8'), data);
console.log(routes.map((r) => [r.to, r.meters, r.gap]));
