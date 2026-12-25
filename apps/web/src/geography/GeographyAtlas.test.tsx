// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GeographyAtlas } from './GeographyAtlas';

afterEach(() => {
  cleanup();
});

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
