// Human-readable reports. Output is deterministic: no timestamps, no locale
// formatting, no machine-specific paths — the same catalog always renders the
// same bytes, so reports can be committed and diffed.

import { SEVERITY } from './validator.mjs';

const SEVERITY_LABEL = {
  [SEVERITY.ERROR]: 'ERROR',
  [SEVERITY.WARNING]: 'WARNING',
  [SEVERITY.PENDING]: 'PENDING',
};

export function renderValidationReport({ bundle, validation, contentHash, source, graph }) {
  const lines = [];
  lines.push(`# World Content — validation report`);
  lines.push('');
  lines.push(`Catalog: \`${bundle.id}\` (content version ${bundle.contentVersion})`);
  lines.push('');
  lines.push(`- Source: \`${displayPath(source)}\``);
  lines.push(`- Data provenance: \`${bundle.dataProvenance}\``);
  lines.push(`- Catalog role: \`${bundle.catalogRole ?? 'playable'}\``);
  lines.push(`- Schema version: ${bundle.schemaVersion ?? validation.counts.schemaVersion ?? 2}`);
  lines.push(`- SHA-256 (content): \`${contentHash}\``);
  lines.push('');
  lines.push(`## Result`);
  lines.push('');
  lines.push(
    validation.valid
      ? '**VALID** — no blocking errors.'
      : '**INVALID** — blocking errors must be fixed before export.',
  );
  lines.push('');
  lines.push('| Metric | Count |');
  lines.push('| --- | ---: |');
  lines.push(`| Files | ${validation.counts.files} |`);
  lines.push(`| Worlds | ${validation.counts.worlds} |`);
  lines.push(`| Locations | ${validation.counts.locations} |`);
  lines.push(`| Scenes | ${validation.counts.scenes} |`);
  lines.push(`| Connections | ${validation.counts.connections} |`);
  lines.push(`| Errors (blocking) | ${validation.counts.errors} |`);
  lines.push(`| Warnings | ${validation.counts.warnings} |`);
  lines.push(`| Pending | ${validation.counts.pending} |`);
  lines.push('');

  if (graph) {
    const stats = graph.stats();
    lines.push('## Route graph');
    lines.push('');
    lines.push(`- Nodes: ${stats.nodes}`);
    lines.push(`- Connections: ${stats.connections} (${stats.passableConnections} traversable)`);
    lines.push(`- Directed traversable arcs: ${stats.directionallyPassableArcs}`);
    lines.push(`- Walkable components: ${stats.passableComponents.length}`);
    for (const component of stats.passableComponents) {
      lines.push(`  - ${component.size} node(s): ${component.ids.join(', ')}`);
    }
    lines.push('');
  }

  for (const severity of [SEVERITY.ERROR, SEVERITY.WARNING, SEVERITY.PENDING]) {
    const items = validation.findings.filter((f) => f.severity === severity);
    lines.push(`## ${SEVERITY_LABEL[severity]} (${items.length})`);
    lines.push('');
    if (items.length === 0) {
      lines.push('_None._');
      lines.push('');
      continue;
    }
    lines.push('| Code | Location | Detail |');
    lines.push('| --- | --- | --- |');
    for (const item of items) {
      lines.push(
        `| \`${item.code}\` | \`${escapePipes(item.path)}\` | ${escapePipes(item.message)} |`,
      );
    }
    lines.push('');
  }

  lines.push('## How to reproduce');
  lines.push('');
  lines.push('```sh');
  lines.push('node tools/world-content/src/cli.mjs validate');
  lines.push('```');
  lines.push('');
  return `${lines.join('\n')}`;
}

export function renderGraphReport(graph) {
  const stats = graph.stats();
  const lines = [];
  lines.push('# Route graph');
  lines.push('');
  lines.push(
    `Nodes: ${stats.nodes} · Connections: ${stats.connections} · Traversable: ${stats.passableConnections} · Directed arcs: ${stats.directionallyPassableArcs} · Walkable components: ${stats.passableComponents.length}`,
  );
  lines.push('');
  lines.push('## Departures (traversable, directed)');
  lines.push('');
  const out = graph.outEdges();
  for (const id of [...out.keys()].sort()) {
    const neighbours = [...new Set((out.get(id) ?? []).map((edge) => edge.to))].sort();
    lines.push(
      `- \`${id}\` → ${neighbours.length ? neighbours.map((n) => `\`${n}\``).join(', ') : '_none_'}`,
    );
  }
  lines.push('');
  lines.push('## Most connected nodes (weak connectivity)');
  lines.push('');
  for (const { id, degree } of stats.topDegree) {
    lines.push(`- \`${id}\`: ${degree}`);
  }
  lines.push('');
  return `${lines.join('\n')}`;
}

export function renderInspection(service, id) {
  const location = service.getLocation(id);
  const hierarchy = service.getHierarchy(id);
  const metadata = service.getBuildingMetadata(id);
  const refs = service.getContentRefs(id);
  const routes = service.getRoutes(id);
  const lines = [];
  lines.push(`${location.name}  (${location.type})`);
  lines.push(`id: ${location.id}`);
  lines.push(
    `status: ${location.status}${location.sceneId ? ` · scene: ${location.sceneId}` : ''}`,
  );
  if (location.administrativeCode)
    lines.push(`administrative code: ${location.administrativeCode}`);
  if (location.parentId) lines.push(`parent: ${location.parentId}`);
  if (location.position)
    lines.push(`position (world units): ${location.position.x}, ${location.position.y}`);
  if (location.bounds)
    lines.push(
      `bounds: x=${location.bounds.x} y=${location.bounds.y} w=${location.bounds.width} h=${location.bounds.height}`,
    );
  lines.push('');
  lines.push('Territory path:');
  lines.push(`  ${hierarchy.path.join(' / ')}`);
  const territory = service.getTerritoryOf(id);
  if (territory) lines.push(`Territory: ${territory.name} (${territory.type})`);
  lines.push('');
  lines.push(`Tags: ${(location.tags ?? []).join(', ') || '(none)'}`);
  lines.push(
    `Assets: ${refs.assets.length ? refs.assets.map((a) => `${a.assetId} [${a.reviewStatus}]`).join(', ') : '(none)'}`,
  );
  if (Object.keys(metadata.metadata).length) {
    lines.push(`Metadata: ${JSON.stringify(metadata.metadata)}`);
  }
  const children = service.getChildren(id);
  lines.push(
    `Children: ${children.length ? children.map((c) => `${c.name} (${c.id})`).join(', ') : '(none)'}`,
  );
  lines.push(
    `Connections: ${routes.length ? routes.map((r) => `${r.connectionId} [${r.type}]`).join(', ') : '(none)'}`,
  );
  const neighbours = service.getNeighbours(id);
  lines.push(`Departures: ${neighbours.length ? neighbours.join(', ') : '(none)'}`);
  lines.push(`Arrivals from: ${service.getIncoming(id).join(', ') || '(none)'}`);
  const findings = service.routes.findings().filter((f) => f.path.includes(id));
  if (findings.length) {
    lines.push('');
    lines.push('Findings mentioning this id:');
    for (const f of findings) lines.push(`  [${f.severity}] ${f.code}: ${f.message}`);
  }
  lines.push('');
  return `${lines.join('\n')}`;
}

export function renderList(entries) {
  if (entries.length === 0) return 'No locations matched.\n';
  const lines = ['ID                                    TYPE              STATUS     NAME'];
  for (const entry of entries) {
    lines.push(
      `${entry.id.padEnd(36)}  ${entry.type.padEnd(16)}  ${entry.status.padEnd(9)}  ${entry.name}`,
    );
  }
  return `${lines.join('\n')}\n`;
}

function escapePipes(text) {
  return String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function displayPath(source) {
  if (!source || source === '<memory>') return '<memory>';
  return source.replaceAll('\\', '/').split('/workspace/').pop() ?? source;
}
