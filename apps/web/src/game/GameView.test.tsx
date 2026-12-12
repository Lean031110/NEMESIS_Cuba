// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GameView } from './GameView';
import type { MovementApi } from './movementClient';
import type { LifeSnapshot } from '../api/types';
vi.mock('phaser', () => ({
  default: {
    Game: class {
      destroy() {}
    },
    Scale: {},
  },
}));
const { setPlaceSelection } = vi.hoisted(() => ({ setPlaceSelection: vi.fn() }));
vi.mock('./NeighborhoodScene', () => ({
  NeighborhoodScene: class {
    setNpcs() {}
    setPlaceSelection = setPlaceSelection;
  },
}));
afterEach(cleanup);
it('no muestra cantidades de vida hasta conocerlas y conserva los ceros confirmados', () => {
  const api = { getState: () => new Promise(() => {}) } as unknown as MovementApi;
  const view = render(<GameView api={api} />);
  expect(screen.getByText('Energía: —')).toBeTruthy();
  expect(screen.getByText('Saciedad: —')).toBeTruthy();
  expect(view.container.querySelector('progress')).toBeNull();
  view.rerender(
    <GameView
      api={api}
      life={{ energy: 0, hunger: 0 } as LifeSnapshot}
      selectedPlaceId="bodega-la-esquina"
      placeAvailable
    />,
  );
  expect(setPlaceSelection).toHaveBeenLastCalledWith('bodega-la-esquina', true);
  expect(screen.getAllByText('0/100')).toHaveLength(2);
});
