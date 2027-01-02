import { describe, expect, it } from 'vitest';
import {
  HELP_ARTICLES,
  emptyMemory,
  getHelpDialogueEngine,
  helpArticlesFor,
  type DialogueContext,
} from '../src/index.js';
import { BASE_NOW } from './helpers.js';

function helpContext(app: string | null, articles = HELP_ARTICLES): DialogueContext {
  return {
    worldId: 'cuba',
    conversationId: 'help-conv',
    npcId: 'help-assistant',
    playerId: 'player-ana',
    nowMs: BASE_NOW,
    localHour: 10,
    localWeekday: 3,
    npc: {
      npcId: 'help-assistant',
      displayName: 'Asistente',
      traits: ['servicial', 'practica'],
      placeId: 'barrio',
      placeName: 'Barrio',
      activity: 'idle',
      activityLabel: 'Disponible',
      onShift: true,
      scheduleLabel: 'siempre',
      knowsPlayer: true,
    },
    player: {
      displayName: 'Ana',
      isReturning: true,
      firstMeeting: false,
      relationship: { familiarity: 0, trust: 0, affinity: 0, conflict: 0, meetings: 0 },
    },
    place: null,
    economy: { stock: 'unknown', recentDelivery: false, prices: [], shortages: [] },
    events: [],
    work: null,
    weather: null,
    help: { app, screen: null, articles },
    memory: emptyMemory(BASE_NOW),
  };
}

describe('asistente de ayuda', () => {
  it('orienta con artículos reales', () => {
    const engine = getHelpDialogueEngine();
    const result = engine.respond(helpContext('economy'), { text: '¿cómo compro en la bodega?' });
    expect(result.intentId).toBe('help.economy');
    expect(result.text).toContain('/ayuda');
    expect(result.text).not.toContain('{{');
  });

  it('no inventa una respuesta cuando no hay artículo', () => {
    const engine = getHelpDialogueEngine();
    const result = engine.respond(helpContext(null, []), { text: '¿cuál es el precio del arroz?' });
    expect(result.text.toLowerCase()).toContain('no tengo');
    expect(result.text).not.toContain('CUP');
  });

  it('falla de forma segura con texto sin intención', () => {
    const engine = getHelpDialogueEngine();
    const result = engine.respond(helpContext('missions'), { text: 'zxcvbnm' });
    expect(result.source).toBe('fallback');
    expect(result.options.length).toBeGreaterThan(0);
  });

  it('selecciona artículos por aplicación sin rutas inventadas', () => {
    const routes = new Set(HELP_ARTICLES.map((article) => article.route));
    for (const app of ['economy', 'missions', 'social', 'chat', 'profile', 'world']) {
      const articles = helpArticlesFor(app, 'inicio');
      expect(articles.length).toBeGreaterThan(0);
      for (const article of articles) expect(routes.has(article.route)).toBe(true);
    }
    expect(helpArticlesFor('desconocida', null).length).toBeGreaterThan(0);
  });

  it('es determinista', () => {
    const engine = getHelpDialogueEngine();
    const first = engine.respond(helpContext('missions'), { text: '¿cómo gano una misión?' });
    const second = engine.respond(helpContext('missions'), { text: '¿cómo gano una misión?' });
    expect(first.variantId).toBe(second.variantId);
    expect(first.text).toBe(second.text);
  });
});
