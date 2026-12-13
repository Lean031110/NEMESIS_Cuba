// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { GameViewProps } from '../game/GameView';
import { WorldApp } from './WorldApp';
import { session, LIFE, clock } from './phoneFixtures.test-support';
import { PhoneApi } from '../api/phoneApi';
vi.mock('../game/GameView', () => ({
  GameView: ({ onConfirmedPosition }: GameViewProps) => (
    <button
      onClick={() =>
        onConfirmedPosition?.({
          worldId: 'world',
          playerId: 'actor',
          x: 9000,
          y: 8000,
          version: 2,
          sequence: 1,
          facing: 'south',
          updatedAtMs: 2,
        })
      }
    >
      Movimiento confirmado
    </button>
  ),
}));
it.each([false, true])(
  'una carga inicial lenta no hace retroceder el reloj ya confirmado por el sondeo (fallo inicial: %s)',
  async (retry) => {
    vi.useFakeTimers();
    try {
      let done!: () => void;
      const delay = new Promise<void>((r) => {
        done = r;
      });
      const latest = Date.UTC(2026, 0, 1, 12, 0, 5);
      const api = new PhoneApi({ worldId: 'world', characterId: 'actor' });
      const life = { ...LIFE, worldId: api.worldId, characterId: api.characterId };
      vi.spyOn(api, 'clock')
        .mockResolvedValueOnce({ ...clock, worldId: api.worldId, worldTimeMs: latest - 5000 })
        .mockResolvedValue({ ...clock, worldId: api.worldId, worldTimeMs: latest });
      vi.spyOn(api, 'life').mockResolvedValue({ ...life, energy: 92, hunger: 75, version: 3 });
      vi.spyOn(api, 'rest').mockImplementation(async () => {
        await delay;
        return { ...life, energy: 40, hunger: 12, version: 2 };
      });
      vi.spyOn(api, 'position').mockImplementation(async () => {
        await delay;
        return {
          worldId: 'world',
          playerId: 'actor',
          x: 1000,
          y: 1000,
          version: 1,
          sequence: 0,
          facing: 'south' as const,
          updatedAtMs: 1,
        };
      });
      const neighborhood = vi.spyOn(api, 'neighborhood').mockResolvedValue({
        id: 'lab',
        name: 'Lab',
        municipality: 'Lab',
        testOnly: true,
        width: 12000,
        height: 12000,
        spawn: { x: 1000, y: 1000 },
        obstacles: [],
        places: [],
      });
      if (retry) neighborhood.mockRejectedValueOnce(new Error('offline'));
      vi.spyOn(api, 'events').mockResolvedValue({ items: [] });
      vi.spyOn(api, 'npcs').mockResolvedValue({ worldId: 'world', items: [] });
      render(
        <WorldApp
          api={api}
          active
          session={{
            ...session,
            character: { characterId: 'actor', worldId: 'world', name: 'Prueba' },
          }}
          onUnauthorized={() => {}}
          onNavigate={() => {}}
        />,
      );
      await act(async () => {
        screen.getByRole('button', { name: 'Descansar' }).click();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      if (retry) {
        expect(neighborhood).toHaveBeenCalledTimes(2);
        await act(async () => {
          done();
          await delay;
        });
      }
      const value = new Date(latest).toLocaleTimeString('es-CU');
      expect(screen.getByText(value)).toBeTruthy();
      await act(async () => {
        screen.getByRole('button', { name: 'Movimiento confirmado' }).click();
      });
      expect(screen.getByText('9, 8')).toBeTruthy();
      await act(async () => {
        done();
        await delay;
      });
      expect(screen.getByText(value)).toBeTruthy();
      expect(screen.getByText('9, 8')).toBeTruthy();
      expect(screen.getByText('92 / 75')).toBeTruthy();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  },
);
