// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GeographyAtlas, clampMapPan } from './GeographyAtlas';

afterEach(() => {
  cleanup();
});

async function openScene(): Promise<HTMLElement> {
  render(<GeographyAtlas />);
  fireEvent.click(screen.getByTestId('atlas-province-30'));
  fireEvent.click(screen.getByTestId('atlas-municipality-3008'));
  return screen.findByTestId('atlas-scene');
}

function sceneTransform(scene: HTMLElement): string | null {
  return scene.querySelector('g')?.getAttribute('transform') ?? null;
}

describe('GeographyAtlas', () => {
  it('muestra los 16 territorios de primer nivel del mundo generado', () => {
    render(<GeographyAtlas />);
    expect(screen.getAllByTestId(/^atlas-province-/)).toHaveLength(16);
    expect(screen.getByTestId('atlas-province-30')).toBeTruthy();
    expect(screen.getByTestId('atlas-province-4001')).toBeTruthy();
    expect(screen.getByTestId('atlas-notice').textContent).toContain('GAME_GENERATED');
    expect(screen.getByTestId('atlas-notice').textContent).toMatch(/no es cartografía oficial/i);
  });

  it('abre una provincia y muestra sus municipios', () => {
    render(<GeographyAtlas />);
    fireEvent.click(screen.getByTestId('atlas-province-30'));
    expect(screen.getAllByTestId(/^atlas-municipality-30/)).toHaveLength(13);
    expect(screen.getByTestId('atlas-municipality-3008')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Niveles del mapa' }).textContent).toContain(
      'Camagüey',
    );
  });

  it('abre la trama urbana de un municipio con edificios y servicios', async () => {
    render(<GeographyAtlas />);
    fireEvent.click(screen.getByTestId('atlas-province-30'));
    fireEvent.click(screen.getByTestId('atlas-municipality-3008'));
    const scene = await screen.findByTestId('atlas-scene', undefined, { timeout: 5000 });
    expect(within(scene).getAllByTestId(/^atlas-building-/).length).toBeGreaterThan(5);
    expect(within(scene).getByText(/unidades · zoom/)).toBeTruthy();
    expect(screen.getByTestId('atlas-detail').textContent).toContain('Camagüey');
    expect(screen.getByTestId('atlas-detail').textContent).toContain('3008');
  });

  it('busca municipios por nombre y navega al resultado', async () => {
    render(<GeographyAtlas />);
    const input = screen.getByLabelText('Buscar provincia o municipio');
    fireEvent.change(input, { target: { value: 'Baracoa' } });
    const results = screen.getByRole('list', { name: 'Resultados de búsqueda' });
    const baracoa = within(results).getByRole('button', { name: /Baracoa/ });
    fireEvent.click(baracoa);
    await screen.findByTestId('atlas-scene', undefined, { timeout: 5000 });
    expect(screen.getByTestId('atlas-detail').textContent).toContain('Baracoa');
    expect(screen.getByTestId('atlas-detail').textContent).toContain('Guantánamo');
  });

  it('limita el desplazamiento a los bordes y lo anula en zoom 1', () => {
    const bounds = { x: 0, y: 0, width: 1_000, height: 500 };
    expect(clampMapPan({ x: 500, y: 200 }, bounds, 1)).toEqual({ x: 0, y: 0 });
    expect(clampMapPan({ x: -5_000, y: -5_000 }, bounds, 2)).toEqual({ x: -1_000, y: -500 });
    expect(clampMapPan({ x: 300, y: 100 }, bounds, 2)).toEqual({ x: 0, y: 0 });
  });

  it('aplica el zoom a la geometría municipal, no solo al texto', async () => {
    const scene = await openScene();
    await screen.findByText(/unidades · zoom 1×/);
    expect(sceneTransform(scene)).toBe('translate(0 0) scale(1)');
    fireEvent.click(screen.getByRole('button', { name: 'Acercar' }));
    expect(sceneTransform(scene)).toBe('translate(0 0) scale(1.5)');
    expect(screen.getByTestId('atlas-viewport-status').textContent).toContain('Zoom 1.5×');
  });

  it('desplaza la trama municipal con puntero y teclado dentro de los límites', async () => {
    const scene = await openScene();
    await screen.findByText(/unidades · zoom 1×/);
    Object.defineProperty(scene, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ width: 100, height: 100, top: 0, left: 0, right: 100, bottom: 100 }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Acercar' }));
    fireEvent.pointerDown(scene, { clientX: 50, clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(scene, { clientX: 25, clientY: 50, pointerId: 1 });
    fireEvent.pointerUp(scene, { clientX: 25, clientY: 50, pointerId: 1 });
    expect(sceneTransform(scene)).toBe('translate(-475 0) scale(1.5)');
    fireEvent.keyDown(scene, { key: 'ArrowDown' });
    expect(screen.getByTestId('atlas-viewport-status').textContent).toContain(
      'desplazamiento -475, -152',
    );
    fireEvent.keyDown(scene, { key: '+' });
    expect(screen.getByTestId('atlas-viewport-status').textContent).toContain('Zoom 2×');
    fireEvent.keyDown(scene, { key: 'Home' });
    expect(screen.getByTestId('atlas-viewport-status').textContent).toContain(
      'Zoom 1×; desplazamiento 0, 0',
    );
  });

  it('permite acercar, alejar y centrar el mapa', () => {
    render(<GeographyAtlas />);
    const initial = screen.getByText('1×');
    expect(initial).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Acercar' }));
    expect(screen.getByText('1.5×')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Alejar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Alejar' }));
    expect(screen.getByText('1×')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Centrar' }));
    expect(screen.getByText('1×')).toBeTruthy();
  });

  it('abre una provincia con el teclado', () => {
    render(<GeographyAtlas />);
    const province = screen.getByTestId('atlas-province-35');
    fireEvent.keyDown(province, { key: 'Enter' });
    expect(screen.getAllByTestId(/^atlas-municipality-35/)).toHaveLength(10);
  });

  it('vuelve al mapa nacional desde la miga de pan', () => {
    render(<GeographyAtlas />);
    fireEvent.click(screen.getByTestId('atlas-province-21'));
    expect(screen.getAllByTestId(/^atlas-municipality-21/)).toHaveLength(11);
    fireEvent.click(screen.getByRole('button', { name: 'Cuba' }));
    expect(screen.getAllByTestId(/^atlas-province-/)).toHaveLength(16);
  });
});
