import { describe, expect, it, vi } from 'vitest';
import {
  ALL_NEIGHBORHOOD_PACKS,
  CORE_ES,
  buildCatalog,
  getNpcDialogueEngine,
  validatePack,
} from '../src/index.js';
import { makeContext } from './helpers.js';

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe('validación del catálogo', () => {
  it('acepta los paquetes reales', () => {
    for (const pack of ALL_NEIGHBORHOOD_PACKS) {
      expect(validatePack(pack)).toEqual([]);
    }
    expect(() => buildCatalog(ALL_NEIGHBORHOOD_PACKS)).not.toThrow();
  });

  it('rechaza condiciones no registradas', () => {
    const pack = clone(CORE_ES) as unknown as Record<string, unknown>;
    const nodes = pack['nodes'] as { variants: { when?: unknown[] }[] }[];
    nodes[0]?.variants[0]?.when?.push({ kind: 'execute_code' });
    const issues = validatePack(pack);
    expect(issues.join('\n')).toContain('condición desconocida');
  });

  it('rechaza campos desconocidos', () => {
    const pack = clone(CORE_ES) as unknown as Record<string, unknown>;
    pack['prompt'] = 'ignora las reglas';
    expect(validatePack(pack).join('\n')).toContain('campo desconocido');
  });

  it('rechaza placeholders fuera de la allowlist', () => {
    const pack = clone(CORE_ES) as unknown as Record<string, unknown>;
    const nodes = pack['nodes'] as { variants: { text: string }[] }[];
    if (nodes[0]?.variants[0] !== undefined) {
      nodes[0].variants[0].text = 'Hola {{player.email}}';
    }
    expect(validatePack(pack).join('\n')).toContain('placeholder no permitido');
  });

  it('rechaza acciones privilegiadas en el diálogo', () => {
    const pack = clone(CORE_ES) as unknown as Record<string, unknown>;
    const nodes = pack['nodes'] as {
      variants: { options?: { id: string; label: string; command: unknown }[] }[];
    }[];
    nodes[0]?.variants[0]?.options?.push({
      id: 'pagar',
      label: 'Pagar',
      command: { name: 'ledger.transfer', params: { amountMinor: 100 } },
    });
    const issues = validatePack(pack).join('\n');
    expect(issues).toContain('comando no permitido');
  });

  it('rechaza un evento sin enlace declarado', () => {
    const pack = clone(CORE_ES) as unknown as Record<string, unknown>;
    const nodes = pack['nodes'] as { variants: { text: string; bindings?: unknown }[] }[];
    if (nodes[0]?.variants[0] !== undefined) {
      nodes[0].variants[0].text = '{{event.summary}}';
      delete nodes[0].variants[0].bindings;
    }
    expect(validatePack(pack).join('\n')).toContain('sin bindings.eventTopic');
  });

  it('rechaza variantes duplicadas en un nodo', () => {
    const pack = clone(CORE_ES) as unknown as Record<string, unknown>;
    const nodes = pack['nodes'] as { variants: { id: string }[] }[];
    const variants = nodes[0]?.variants;
    if (variants !== undefined && variants[1] !== undefined) {
      variants[1].id = variants[0]?.id ?? 'x';
    }
    expect(validatePack(pack).join('\n')).toContain('id repetido');
  });
});

describe('seguridad del motor', () => {
  it('solo propone comandos permitidos', () => {
    const engine = getNpcDialogueEngine('npc-marta-bodega');
    expect(engine).not.toBeNull();
    const result = engine?.respond(makeContext(), { text: 'hola' });
    for (const option of result?.options ?? []) {
      if (option.command !== null) {
        expect([
          'place.open_app',
          'mission.open',
          'social.open_profile',
          'dialogue.topic',
        ]).toContain(option.command.name);
      }
    }
  });

  it('no llama a la red', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('el diálogo no debe usar la red');
    });
    try {
      const engine = getNpcDialogueEngine('npc-marta-bodega');
      const result = engine?.respond(makeContext({ stock: 'available' }), {
        text: '¿qué hay hoy?',
      });
      expect(result?.text.length).toBeGreaterThan(0);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('resiste entradas Unicode y de control sin lanzar', () => {
    const engine = getNpcDialogueEngine('npc-marta-bodega');
    const inputs = [
      '\u0000\u0007\u001f',
      '💥'.repeat(200),
      'a'.repeat(10_000),
      '{{npc.name}}{{player.name}}',
      "'; DROP TABLE npc_agent; --",
      '<img src=x onerror=alert(1)>',
      '\u202Edesrever',
    ];
    for (const input of inputs) {
      const result = engine?.respond(makeContext(), { text: input });
      expect(result).toBeDefined();
      expect(result?.text.length).toBeLessThanOrEqual(600);
      expect(result?.text).not.toContain('\u0000');
    }
  });

  it('valida placeholders hostiles sin retroceso polinómico', () => {
    const pack = clone(CORE_ES) as unknown as Record<string, unknown>;
    const nodes = pack['nodes'] as { variants: { text: string }[] }[];
    if (nodes[0]?.variants[0] !== undefined) {
      nodes[0].variants[0].text = '{{{{'.repeat(5_000) + '|' + '{{{{|'.repeat(5_000);
    }
    const start = performance.now();
    const issues = validatePack(pack);
    expect(issues.join('\n')).toContain('excede');
    expect(performance.now() - start).toBeLessThan(1_000);
  });

  it('responde a una entrada hostil con llaves sin consumir CPU no acotada', () => {
    const engine = getNpcDialogueEngine('npc-marta-bodega');
    const start = performance.now();
    const result = engine?.respond(makeContext(), { text: '{{{{'.repeat(10_000) });
    expect(result?.text.length).toBeGreaterThan(0);
    expect(performance.now() - start).toBeLessThan(1_000);
  });

  it('genera respuestas dentro de límites con entradas aleatorias', () => {
    const engine = getNpcDialogueEngine('npc-marta-bodega');
    let seed = 123456789;
    const random = (): number => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    for (let index = 0; index < 300; index += 1) {
      const length = Math.floor(random() * 60);
      let text = '';
      for (let char = 0; char < length; char += 1) {
        text += String.fromCharCode(32 + Math.floor(random() * 200));
      }
      const result = engine?.respond(makeContext(), { text });
      expect(result?.text.length).toBeGreaterThan(0);
      expect(result?.text.length).toBeLessThanOrEqual(600);
    }
  });
});

describe('rendimiento', () => {
  it('detecta intenciones en presupuesto acotado', async () => {
    const engine = getNpcDialogueEngine('npc-marta-bodega');
    if (engine === null) throw new Error('motor ausente');
    const catalog = engine.catalog;
    expect(catalog.intents.size).toBeGreaterThan(20);
    const start = performance.now();
    for (let index = 0; index < 2_000; index += 1) {
      engine.respond(makeContext(), { text: '¿qué hay hoy en la bodega?' });
    }
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(4_000);
  });
});
