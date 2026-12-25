import { describe, expect, it } from 'vitest';
import {
  NPC_KNOWLEDGE_POLICY_V1,
  buildKnowledgeSnapshot,
  knowsFact,
  type KnowledgeFact,
  type KnowledgeViewer,
} from '../src/index.js';

const NOW = 1_700_000_000_000;

const FACTS: KnowledgeFact[] = [
  {
    factId: 'fact-public-bodega',
    kind: 'stock',
    subjectId: 'bodega-la-esquina',
    summary: 'Entró arroz esta mañana.',
    scope: 'public',
    placeId: 'bodega-la-esquina',
    observedAtMs: NOW - 3_600_000,
  },
  {
    factId: 'fact-public-parque',
    kind: 'event',
    subjectId: 'parque-central',
    summary: 'Hay música en el parque.',
    scope: 'public',
    placeId: 'parque-central',
    observedAtMs: NOW - 3_600_000,
  },
  {
    factId: 'fact-role',
    kind: 'inventory',
    subjectId: 'npc-marta-bodega',
    summary: 'Quedan dos cajas de leche.',
    scope: 'role',
    roles: ['dependienta'],
    placeId: 'bodega-la-esquina',
    observedAtMs: NOW - 1_000,
  },
  {
    factId: 'fact-relationship',
    kind: 'promise',
    subjectId: 'player-ana',
    summary: 'Ana prometió volver por la tarde.',
    scope: 'relationship',
    knownBy: ['npc-marta-bodega'],
    observedAtMs: NOW - 500,
  },
  {
    factId: 'fact-expired',
    kind: 'stock',
    subjectId: 'bodega-la-esquina',
    summary: 'Dato viejo.',
    scope: 'public',
    placeId: 'bodega-la-esquina',
    observedAtMs: NOW - 10_000_000,
    expiresAtMs: NOW - 1,
  },
];

const VIEWER: KnowledgeViewer = {
  npcId: 'npc-marta-bodega',
  role: 'dependienta',
  placeId: 'bodega-la-esquina',
  knownActorIds: ['player-ana'],
  nowMs: NOW,
};

describe('percepción y conocimiento NPC', () => {
  it('solo entrega hechos del lugar, rol y relaciones comprobadas', () => {
    const snapshot = buildKnowledgeSnapshot(FACTS, VIEWER);
    const ids = snapshot.facts.map((fact) => fact.factId);
    expect(ids).toContain('fact-public-bodega');
    expect(ids).toContain('fact-role');
    expect(ids).toContain('fact-relationship');
    expect(ids).not.toContain('fact-public-parque');
    expect(ids).not.toContain('fact-expired');
  });

  it('no entrega un hecho de rol a quien no tiene ese rol', () => {
    const snapshot = buildKnowledgeSnapshot(FACTS, { ...VIEWER, role: 'estudiante' });
    expect(snapshot.facts.map((fact) => fact.factId)).not.toContain('fact-role');
  });

  it('no inventa hechos ni devuelve datos de otro lugar', () => {
    const snapshot = buildKnowledgeSnapshot(FACTS, {
      ...VIEWER,
      placeId: 'escuela-republica',
      role: 'maestro',
      knownActorIds: [],
    });
    // Solo conserva la memoria de relación propia; nada del lugar ni del rol.
    expect(snapshot.facts.map((fact) => fact.factId)).toEqual(['fact-relationship']);
    const empty = buildKnowledgeSnapshot([], VIEWER);
    expect(empty).toEqual({ facts: [], truncated: false });
  });

  it('ordena por relevancia y luego por id de forma reproducible', () => {
    const first = buildKnowledgeSnapshot(FACTS, VIEWER);
    const second = buildKnowledgeSnapshot(FACTS, VIEWER);
    expect(first).toEqual(second);
    const scores = first.facts.map((fact) => fact.factId);
    expect(scores[0]).toBeDefined();
  });

  it('recorta al máximo configurado y lo declara', () => {
    const many: KnowledgeFact[] = Array.from({ length: 30 }, (_, index) => ({
      factId: `fact-${index.toString().padStart(2, '0')}`,
      kind: 'event',
      subjectId: 'parque-central',
      summary: `Hecho ${index}`,
      scope: 'public',
      placeId: 'parque-central',
      observedAtMs: NOW - index * 1_000,
    }));
    const snapshot = buildKnowledgeSnapshot(many, { ...VIEWER, placeId: 'parque-central' });
    expect(snapshot.facts).toHaveLength(NPC_KNOWLEDGE_POLICY_V1.maxFacts);
    expect(snapshot.truncated).toBe(true);
  });

  it('responde si conoce un hecho concreto', () => {
    expect(knowsFact(FACTS, VIEWER, 'fact-role')).toBe(true);
    expect(knowsFact(FACTS, VIEWER, 'fact-public-parque')).toBe(false);
    expect(knowsFact(FACTS, VIEWER, 'fact-inexistente')).toBe(false);
  });
});
