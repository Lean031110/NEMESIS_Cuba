import { describe, expect, it } from 'vitest';
import { parseWorkerEnv } from './env.js';
import { NARRATIVE_CYCLE_TICKS, narrativeBeatKey, narrativeTags } from './narrative.js';

describe('services/worker — narrativa autónoma', () => {
  it('agrupa ticks en ventanas idempotentes', () => {
    expect(NARRATIVE_CYCLE_TICKS).toBe(360);
    expect(narrativeBeatKey(0)).toBe('narrative:0');
    expect(narrativeBeatKey(359)).toBe('narrative:0');
    expect(narrativeBeatKey(360)).toBe('narrative:1');
    expect(() => narrativeBeatKey(-1)).toThrow();
    expect(() => narrativeBeatKey(1, 0)).toThrow();
  });

  it('deriva etiquetas escritas del clima', () => {
    const tags = narrativeTags('cuba', Date.UTC(2026, 6, 15, 16, 0, 0));
    expect(tags).toContain('dia');
    expect(tags).toContain('rainy');
    expect(tags.length).toBe(4);
  });

  it('permite apagar o espaciar la narrativa por entorno', () => {
    const disabled = parseWorkerEnv({
      DATABASE_URL: 'postgres://user:pass@localhost:5432/nemesis',
      NARRATIVE_ENABLED: 'false',
    });
    expect(disabled.env?.narrativeEnabled).toBe(false);
    const spaced = parseWorkerEnv({
      DATABASE_URL: 'postgres://user:pass@localhost:5432/nemesis',
      NARRATIVE_CYCLE_TICKS: '720',
    });
    expect(spaced.env?.narrativeCycleTicks).toBe(720);
    const invalid = parseWorkerEnv({
      DATABASE_URL: 'postgres://user:pass@localhost:5432/nemesis',
      NARRATIVE_ENABLED: 'quizá',
    });
    expect(invalid.issues[0]?.field).toBe('NARRATIVE_ENABLED');
  });
});
