import { describe, expect, it } from 'vitest';
import { CORE_ES, buildIntentIndex, detectIntents, normalizeText, tokenize } from '../src/index.js';

const index = buildIntentIndex(CORE_ES.intents);

describe('normalización', () => {
  it('quita diacríticos, mayúsculas y puntuación', () => {
    expect(normalizeText('¿QUÉ Productos TIENES?')).toBe('que productos tienes');
    expect(tokenize('¡Hola, vecino!')).toEqual(['hola', 'vecino']);
  });

  it('entiende jerga cubana sin cambiar la intención', () => {
    expect(detectIntents(index, 'que bola')[0]?.intentId).toBe('greeting.hello');
    expect(detectIntents(index, 'klk')[0]?.intentId).toBe('greeting.hello');
  });
});

describe('detección de intención', () => {
  const positives: readonly [string, string][] = [
    ['hola, buenos días', 'greeting.hello'],
    ['¿cómo está la bodega hoy?', 'economy.stock'],
    ['¿qué productos tienes?', 'economy.stock'],
    ['¿cuánto cuesta el pan?', 'economy.price'],
    ['¿en qué trabajas?', 'npc.occupation'],
    ['¿cómo te llamas?', 'npc.identity'],
    ['¿a qué hora abres?', 'npc.schedule'],
    ['¿nos conocemos?', 'social.relationship'],
    ['¿hay trabajo aquí?', 'work.vacancies'],
    ['¿va a llover?', 'world.weather'],
    ['dame una pista', 'quest.hint'],
    ['muchas gracias', 'social.gratitude'],
  ];

  for (const [input, expected] of positives) {
    it(`reconoce "${input}"`, () => {
      const [first] = detectIntents(index, input);
      expect(first?.intentId).toBe(expected);
    });
  }

  it('tolera erratas acotadas', () => {
    const [first] = detectIntents(index, 'ola buenos dias');
    expect(first?.intentId).toBe('greeting.hello');
    const [second] = detectIntents(index, 'cuanto custa el pan');
    expect(second?.intentId).toBe('economy.price');
  });

  it('no confunde una frase sin intención con una intención', () => {
    expect(detectIntents(index, 'xyzzy plugh foobar')).toEqual([]);
    expect(detectIntents(index, '')).toEqual([]);
  });

  it('respeta los patrones negativos', () => {
    const [first] = detectIntents(index, 'no me interesa el precio');
    expect(first?.intentId).not.toBe('economy.price');
  });

  it('ordena candidatas por puntuación descendente', () => {
    const candidates = detectIntents(index, 'hola, ¿qué productos tienes y cuánto cuestan?');
    expect(candidates.length).toBeGreaterThan(0);
    for (let index = 1; index < candidates.length; index += 1) {
      expect((candidates[index - 1]?.score ?? 0) >= (candidates[index]?.score ?? 0)).toBe(true);
    }
  });

  it('es determinista', () => {
    const first = detectIntents(index, '¿qué hay hoy en la bodega?');
    const second = detectIntents(index, '¿qué hay hoy en la bodega?');
    expect(first).toEqual(second);
  });
});
