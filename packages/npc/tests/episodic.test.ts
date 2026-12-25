import { describe, expect, it } from 'vitest';
import {
  NPC_EPISODIC_POLICY_V1,
  consolidateEpisodes,
  effectiveEpisodeSalience,
  recallEpisodes,
  type EpisodicMemory,
} from '../src/index.js';

const NOW = Date.UTC(2026, 11, 25, 12, 0, 0);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function episode(overrides: Partial<EpisodicMemory> = {}): EpisodicMemory {
  return {
    episodeId: 'ep-1',
    npcId: 'npc-marta-bodega',
    kind: 'conversation',
    subjectId: 'player-ana',
    summary: 'Conversamos sobre el pedido de arroz.',
    placeId: 'bodega-la-esquina',
    participants: ['npc-marta-bodega', 'player-ana'],
    occurredAtMs: NOW - HOUR,
    salience: 0.6,
    privacy: 'private',
    outcome: 'positive',
    ...overrides,
  };
}

describe('memoria episódica', () => {
  it('aplica decadencia temporal reproducible', () => {
    const recent = effectiveEpisodeSalience(episode(), NOW);
    const old = effectiveEpisodeSalience(episode({ occurredAtMs: NOW - 5 * DAY }), NOW);
    expect(recent).toBeGreaterThan(old);
    expect(recent).toBeLessThanOrEqual(1);
  });

  it('elimina episodios fuera de retención según privacidad', () => {
    const episodes = [
      episode({ episodeId: 'public-old', privacy: 'public', occurredAtMs: NOW - 20 * DAY }),
      episode({ episodeId: 'private-old', privacy: 'private', occurredAtMs: NOW - 10 * DAY }),
      episode({ episodeId: 'sensitive-old', privacy: 'sensitive', occurredAtMs: NOW - 10 * DAY }),
      episode({ episodeId: 'public-ok', privacy: 'public', occurredAtMs: NOW - 2 * DAY }),
    ];
    const kept = consolidateEpisodes(episodes, NOW).map((item) => item.episodeId);
    expect(kept).toContain('public-ok');
    expect(kept).not.toContain('private-old');
    expect(kept).not.toContain('sensitive-old');
    expect(kept).not.toContain('public-old');
  });

  it('fusiona episodios equivalentes cercanos y conserva participantes', () => {
    const consolidated = consolidateEpisodes(
      [
        episode({ episodeId: 'ep-a', occurredAtMs: NOW - HOUR, participants: ['player-ana'] }),
        episode({
          episodeId: 'ep-b',
          occurredAtMs: NOW - HOUR - 1_000,
          participants: ['player-luis'],
        }),
      ],
      NOW,
    );
    expect(consolidated).toHaveLength(1);
    expect(consolidated[0]?.participants).toEqual(['player-ana', 'player-luis']);
  });

  it('recorta al máximo y ordena por relevancia', () => {
    const many = Array.from({ length: 80 }, (_, index) =>
      episode({
        episodeId: `ep-${index.toString().padStart(3, '0')}`,
        subjectId: `subject-${index}`,
        occurredAtMs: NOW - index * 1_000,
        salience: (index % 10) / 10,
      }),
    );
    const consolidated = consolidateEpisodes(many, NOW);
    expect(consolidated).toHaveLength(NPC_EPISODIC_POLICY_V1.maxEpisodes);
    for (let index = 1; index < consolidated.length; index += 1) {
      expect(
        (consolidated[index - 1]?.occurredAtMs ?? 0) >= (consolidated[index]?.occurredAtMs ?? 0),
      ).toBe(true);
    }
  });

  it('no revela memoria privada de terceros', () => {
    const episodes = [
      episode({ episodeId: 'public', privacy: 'public' }),
      episode({ episodeId: 'private-other', privacy: 'private', subjectId: 'player-otro' }),
      episode({ episodeId: 'sensitive', privacy: 'sensitive' }),
    ];
    const own = recallEpisodes(episodes, { viewerId: 'player-ana' }, NOW);
    expect(own.episodes.map((item) => item.episodeId)).toContain('public');
    expect(own.episodes.map((item) => item.episodeId)).not.toContain('sensitive');
    expect(own.withheld).toBeGreaterThan(0);

    const outsider = recallEpisodes(episodes, { viewerId: 'player-desconocido' }, NOW);
    expect(outsider.episodes.map((item) => item.episodeId)).toEqual(['public']);
  });

  it('filtra por sujeto y tipo', () => {
    const episodes = [
      episode({ episodeId: 'conv', kind: 'conversation', subjectId: 'player-ana' }),
      episode({ episodeId: 'trade', kind: 'transaction', subjectId: 'player-ana' }),
      episode({ episodeId: 'other', kind: 'conversation', subjectId: 'player-luis' }),
    ];
    const result = recallEpisodes(
      episodes,
      { subjectId: 'player-ana', kinds: ['transaction'] },
      NOW,
    );
    expect(result.episodes.map((item) => item.episodeId)).toEqual(['trade']);
  });
});
