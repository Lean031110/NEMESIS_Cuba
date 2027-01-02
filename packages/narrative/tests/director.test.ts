import { describe, expect, it } from 'vitest';
import {
  BARRIO_STORYLETS,
  NARRATIVE_POLICY_V1,
  advanceNarrativeTurn,
  applyStorylet,
  contentVersionOf,
  initialNarrativeState,
  selectNarrativeBeat,
  type NarrativeContext,
  type NarrativeState,
  type Storylet,
} from '../src/index.js';

const NOW = Date.UTC(2026, 11, 25, 20, 0, 0);

function context(overrides: Partial<NarrativeContext> = {}): NarrativeContext {
  return { placeId: 'bodega-la-esquina', actorIds: ['npc-marta-bodega'], tags: [], ...overrides };
}

function state(overrides: Partial<NarrativeState> = {}): NarrativeState {
  return { ...initialNarrativeState('cuba', NOW), ...overrides };
}

describe('director narrativo', () => {
  it('elige el primer latido en el estado inicial', () => {
    const selection = selectNarrativeBeat({
      storylets: BARRIO_STORYLETS,
      state: state(),
      context: context(),
    });
    expect(selection.storylet?.storyletId).toBe('primer-dia');
    expect(selection.nextState.turn).toBe(1);
    expect(selection.nextState.flags['bienvenida']).toBe(true);
  });

  it('respeta el enfriamiento y evita repetir de inmediato', () => {
    let current = state({ counters: { visitas: 5 }, tension: 0.3 });
    const seen: string[] = [];
    for (let turn = 0; turn < 12; turn += 1) {
      const selection = selectNarrativeBeat({
        storylets: BARRIO_STORYLETS,
        state: current,
        context: context(),
      });
      if (selection.storylet !== null) {
        if (seen[0] === selection.storylet.storyletId) {
          throw new Error(`repetición inmediata de ${selection.storylet.storyletId}`);
        }
        seen.push(selection.storylet.storyletId);
      }
      current = selection.nextState;
    }
    expect(seen.length).toBeGreaterThan(2);
  });

  it('progresa un arco por etapas', () => {
    let current = state({
      counters: { visitas: 3 },
      tension: 0.4,
      flags: { 'techo-revisado': false },
    });
    const arcContext = context({ placeId: 'escuela-republica', actorIds: ['npc-ernesto-escuela'] });
    const stages: number[] = [];
    for (let index = 0; index < 6; index += 1) {
      const selection = selectNarrativeBeat({
        storylets: BARRIO_STORYLETS,
        state: current,
        context: arcContext,
      });
      if (selection.storylet?.arc !== undefined) stages.push(selection.storylet.arc.stage);
      current = selection.nextState;
    }
    expect(stages).toEqual(expect.arrayContaining([1, 2, 3]));
    expect(current.flags['techo-revisado']).toBe(true);
  });

  it('no elige nada si la tensión deja fuera todo el catálogo', () => {
    const selection = selectNarrativeBeat({
      storylets: BARRIO_STORYLETS,
      state: state({ tension: 1, counters: { visitas: 0 } }),
      context: context({ placeId: 'lugar-inexistente' }),
    });
    expect(selection.storylet).toBeNull();
    expect(selection.reason).toContain('sin storylet');
  });

  it('es determinista ante el mismo estado', () => {
    const input = {
      storylets: BARRIO_STORYLETS,
      state: state({ counters: { visitas: 4 }, tension: 0.35 }),
      context: context({ placeId: 'parque-central', tags: ['social'] }),
    };
    expect(selectNarrativeBeat(input)).toEqual(selectNarrativeBeat(input));
  });

  it('penaliza lo reciente frente a una alternativa equivalente', () => {
    const base: Storylet = {
      storyletId: 'a',
      title: 'A',
      summary: 'A',
      tags: [],
      weight: 3,
      conditions: [],
      cooldownTurns: 0,
      tensionBand: [0, 1],
      effects: [],
    };
    const twin: Storylet = { ...base, storyletId: 'b' };
    const fresh = selectNarrativeBeat({
      storylets: [base, twin],
      state: state({ tension: 0.5 }),
      context: context(),
    });
    expect(fresh.ranked[0]?.storyletId).toBe('a');
    const repeated = selectNarrativeBeat({
      storylets: [base, twin],
      state: state({ tension: 0.5, recentStoryletIds: ['a'] }),
      context: context(),
    });
    expect(repeated.ranked[0]?.storyletId).toBe('b');
  });

  it('los efectos respetan límites y la tensión decae por turno', () => {
    const storylet: Storylet = {
      storyletId: 'efecto',
      title: 'Efecto',
      summary: 'Efecto',
      tags: [],
      weight: 1,
      conditions: [],
      cooldownTurns: 0,
      tensionBand: [0, 1],
      effects: [{ counter: { key: 'x', delta: -10 } }, { tensionDelta: 5 }],
    };
    const applied = applyStorylet(state({ counters: { x: 3 }, tension: 0.9 }), storylet);
    expect(applied.counters['x']).toBe(0);
    expect(applied.tension).toBe(1);
    const decayed = advanceNarrativeTurn(applied);
    expect(decayed.tension).toBeLessThan(1);
    expect(decayed.turn).toBe(applied.turn + 1);
  });

  it('la versión de contenido no depende del orden de entrada', () => {
    expect(contentVersionOf(BARRIO_STORYLETS)).toBe(
      contentVersionOf([...BARRIO_STORYLETS].reverse()),
    );
    expect(contentVersionOf(BARRIO_STORYLETS)).toHaveLength(16);
  });

  it('limita la lista clasificada y explica cada puntuación', () => {
    const selection = selectNarrativeBeat({
      storylets: BARRIO_STORYLETS,
      state: state({ counters: { visitas: 1 } }),
      context: context(),
    });
    expect(selection.ranked.length).toBeLessThanOrEqual(12);
    for (const item of selection.ranked) {
      expect(Number.isFinite(item.score)).toBe(true);
      expect(selection.policyVersion).toBe(NARRATIVE_POLICY_V1.version);
    }
  });
});
