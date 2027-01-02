import { describe, expect, it } from 'vitest';
import {
  emptyMemory,
  getNpcDialogueEngine,
  type DialogueContext,
  type DialogueTurnResult,
} from '../src/index.js';
import { makeContext } from './helpers.js';

function marta(): NonNullable<ReturnType<typeof getNpcDialogueEngine>> {
  const engine = getNpcDialogueEngine('npc-marta-bodega');
  if (engine === null) throw new Error('falta el motor de Marta');
  return engine;
}

function respond(context: DialogueContext, text: string): DialogueTurnResult {
  return marta().respond(context, { text });
}

describe('motor de diálogo — selección contextual', () => {
  it('responde a un saludo con opciones escritas', () => {
    const result = respond(makeContext({ firstMeeting: true }), 'hola');
    expect(result.intentId).toBe('greeting.hello');
    expect(result.source).toBe('text');
    expect(result.text.length).toBeGreaterThan(0);
    expect(result.options.length).toBeGreaterThan(0);
    expect(result.contentVersion).toHaveLength(16);
  });

  it('una intención tiene varias variantes válidas según el contexto', () => {
    const withDelivery = respond(
      makeContext({ stock: 'abundant', recentDelivery: true }),
      '¿qué productos tienes?',
    );
    const empty = respond(makeContext({ stock: 'empty' }), '¿qué productos tienes?');
    const unknown = respond(makeContext({ stock: 'unknown' }), '¿qué productos tienes?');
    const texts = new Set([withDelivery.text, empty.text, unknown.text]);
    expect(texts.size).toBeGreaterThanOrEqual(2);
    expect(withDelivery.text.toLowerCase()).toContain('mercancía');
    expect(empty.text.toLowerCase()).toContain('no queda');
  });

  it('no afirma existencias cuando el inventario es desconocido', () => {
    const result = respond(makeContext({ stock: 'unknown' }), '¿hay pan?');
    expect(result.intentId).toBe('economy.stock');
    expect(result.text.toLowerCase()).not.toContain('hay surtido');
    expect(result.text.toLowerCase()).not.toContain('no faltan');
    expect(result.text.toLowerCase()).toContain('no');
  });

  it('no afirma stock cuando la bodega está vacía', () => {
    const result = respond(makeContext({ stock: 'empty' }), '¿qué queda?');
    expect(result.text.toLowerCase()).toContain('no queda');
  });

  it('un NPC fuera de turno no responde como trabajador activo', () => {
    const context = makeContext({
      onShift: false,
      activity: 'resting',
      activityLabel: 'Descansando',
      stock: 'abundant',
    });
    const schedule = respond(context, '¿cuál es tu horario?' as string);
    expect(schedule.nodeId).toBe('marta-schedule');
    expect(schedule.variantId).toContain('off');
    const occupation = respond(context, '¿en qué trabajas?');
    expect(occupation.variantId).toContain('off');
  });

  it('los precios solo aparecen cuando el servidor los confirma', () => {
    const withPrices = respond(
      makeContext({
        prices: [
          { productId: 'pan', displayName: 'Pan', priceMinor: 1_200 },
          { productId: 'arroz', displayName: 'Arroz', priceMinor: 4_800 },
        ],
      }),
      '¿cuánto cuesta el pan?',
    );
    expect(withPrices.text).toContain('12,00 CUP');
    expect(withPrices.text).toContain('48,00 CUP');
    const withoutPrices = respond(makeContext({ prices: [] }), '¿cuánto cuesta el pan?');
    expect(withoutPrices.text).not.toContain('CUP');
  });

  it('el mismo contexto produce la misma selección', () => {
    const context = makeContext({ stock: 'available' });
    expect(respond(context, '¿qué productos tienes?')).toEqual(
      respond(context, '¿qué productos tienes?'),
    );
  });

  it('varía entre turnos sin contradecir los hechos', () => {
    let context = makeContext({ stock: 'abundant', recentDelivery: true });
    const variants = new Set<string>();
    const texts: string[] = [];
    for (let turn = 0; turn < 12; turn += 1) {
      const result = respond(context, '¿qué productos tienes?');
      variants.add(result.variantId ?? 'none');
      texts.push(result.text);
      context = { ...context, memory: result.memory };
    }
    expect(variants.size).toBeGreaterThan(1);
    for (const text of texts) {
      expect(text.length).toBeGreaterThan(0);
      expect(text).not.toContain('undefined');
      expect(text).not.toContain('{{');
    }
  });

  it('penaliza la repetición inmediata cuando hay alternativas', () => {
    let context = makeContext({ stock: 'abundant', recentDelivery: true });
    const first = respond(context, '¿qué productos tienes?');
    context = { ...context, memory: first.memory };
    const second = respond(context, '¿qué productos tienes?');
    expect(second.variantId).not.toBe(first.variantId);
  });

  it('interpreta una opción ofrecida en el turno anterior', () => {
    const first = respond(makeContext(), 'hola');
    const option = first.options.find((item) => item.intentId === 'npc.identity');
    expect(option).toBeDefined();
    const context = { ...makeContext(), memory: first.memory };
    const second = marta().respond(context, { optionId: option?.id ?? '' });
    expect(second.source).toBe('option');
    expect(second.intentId).toBe('npc.identity');
    expect(second.nodeId).toBe('marta-identity');
  });

  it('rechaza una opción que el servidor no ofreció', () => {
    const result = marta().respond(makeContext(), { optionId: 'inventada:1' });
    expect(result.source).toBe('fallback');
  });

  it('pide aclaración cuando dos intenciones están empatadas', () => {
    const result = respond(makeContext(), '¿qué hay?');
    expect(result.source).toBe('clarify');
    expect(result.options.length).toBeGreaterThan(1);
    expect(result.text.toLowerCase()).toMatch(/refieres|no te segu/);
  });

  it('usa fallback escrito para entradas sin intención', () => {
    const result = respond(makeContext(), 'qwzx vbnm asdf');
    expect(result.source).toBe('fallback');
    expect(result.intentId).toBeNull();
    expect(result.options.length).toBeGreaterThan(0);
  });

  it('no devuelve HTML ni placeholders sin resolver', () => {
    const result = respond(
      makeContext({ firstMeeting: false, knowsPlayer: true }),
      '<script>alert(1)</script> hola',
    );
    expect(result.text).not.toContain('<script>');
    expect(result.text).not.toContain('{{');
  });

  it('mantiene continuidad de tema entre turnos', () => {
    let context = makeContext({ stock: 'available' });
    const first = respond(context, '¿qué productos tienes?');
    context = { ...context, memory: first.memory };
    expect(first.memory.openTopicId).toBe('economia');
    const second = respond(context, 'cuéntame más');
    expect(second.intentId).toBe('dialogue.more');
    expect(second.memory.openTopicId).toBe('conversacion');
  });

  it('recuerda una pregunta previa en la memoria acotada', () => {
    let context = makeContext({ stock: 'scarce', shortages: ['Arroz'] });
    const first = respond(context, '¿qué hay hoy?');
    context = { ...context, memory: first.memory };
    const second = respond(context, '¿qué hay hoy?');
    expect(second.variantId).toBe('marta-stock-repeat');
  });

  it('el nombre del jugador se resuelve o cae a un trato neutro', () => {
    const known = respond(
      makeContext({ knowsPlayer: true, firstMeeting: false, displayName: 'Ana' }),
      '¿nos conocemos?',
    );
    expect(known.text).toContain('Ana');
    const anonymous = respond(
      makeContext({ knowsPlayer: true, firstMeeting: false, displayName: null }),
      '¿nos conocemos?',
    );
    expect(anonymous.text).not.toContain('null');
  });

  it('los eventos solo aparecen si el NPC los conoce', () => {
    const known = respond(
      makeContext({
        events: [
          {
            eventId: 'e1',
            topic: 'bodega',
            summary: 'Llegó el pedido de arroz.',
            knownByNpc: true,
          },
        ],
      }),
      '¿qué ha pasado?',
    );
    expect(known.text).toContain('Llegó el pedido de arroz.');
    const unknown = respond(
      makeContext({
        events: [
          {
            eventId: 'e1',
            topic: 'bodega',
            summary: 'Llegó el pedido de arroz.',
            knownByNpc: false,
          },
        ],
      }),
      '¿qué ha pasado?',
    );
    expect(unknown.text).not.toContain('Llegó el pedido de arroz.');
  });

  it('un NPC distinto tiene su propio catálogo y no responde como Marta', () => {
    const engine = getNpcDialogueEngine('npc-ernesto-escuela');
    expect(engine).not.toBeNull();
    const result = engine?.respond(makeContext({ npcId: 'npc-ernesto-escuela' }), {
      text: '¿qué productos tienes?',
    });
    expect(result?.text).toContain('Marta');
    expect(result?.nodeId).toBe('ernesto-stock');
  });

  it('no existe motor para un NPC sin perfil', () => {
    expect(getNpcDialogueEngine('npc-inexistente')).toBeNull();
  });
});

describe('motor de diálogo — memoria y reinicio', () => {
  it('serializa y restaura la continuidad sin transcripción', () => {
    const context = makeContext();
    const first = respond(context, 'hola');
    const serialized = JSON.parse(JSON.stringify(first.memory)) as unknown;
    const restored = {
      ...context,
      memory: { ...emptyMemory(context.nowMs), ...(serialized as object) },
    };
    const second = respond(restored as DialogueContext, '¿en qué trabajas?');
    expect(second.intentId).toBe('npc.occupation');
    expect(JSON.stringify(first.memory)).not.toContain('hola');
  });
});
