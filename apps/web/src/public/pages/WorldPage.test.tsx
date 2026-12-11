// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider } from '../../app/router';
import { WorldPage } from './WorldPage';

function renderWorld(path = '/mundo'): void {
  window.history.replaceState({}, '', path);
  render(
    <RouterProvider>
      <WorldPage />
    </RouterProvider>,
  );
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
});

describe('explorador territorial', () => {
  it('lista las 15 provincias y el municipio especial', () => {
    renderWorld();
    expect(screen.getByText('Pinar del Río')).toBeTruthy();
    expect(screen.getByText('La Habana')).toBeTruthy();
    expect(screen.getByText('Isla de la Juventud')).toBeTruthy();
    expect(screen.getByText(/184 registros/)).toBeTruthy();
  });

  it('abre la ficha de una provincia y lista sus municipios', () => {
    renderWorld();
    fireEvent.click(screen.getByText('La Habana').closest('button') as HTMLButtonElement);
    expect(window.location.search).toBe('?t=cu-la-habana');
    expect(screen.getAllByText('La Habana').length).toBeGreaterThan(0);
    expect(screen.getByText('Plaza de la Revolución')).toBeTruthy();
    expect(screen.getByText('15')).toBeTruthy();
  });

  it('permite abrir un municipio y no lo presenta como jugable', () => {
    renderWorld('/mundo?t=cu-la-habana');
    fireEvent.click(screen.getByText('Playa').closest('button') as HTMLButtonElement);
    expect(window.location.search).toBe('?t=cu-la-habana-playa');
    expect(screen.getByText(/Municipio registrado/)).toBeTruthy();
  });

  it('filtra el listado por búsqueda', () => {
    renderWorld();
    fireEvent.change(screen.getByPlaceholderText('Buscar provincia…'), {
      target: { value: 'pinar' },
    });
    expect(screen.getByText('Pinar del Río')).toBeTruthy();
    expect(screen.queryByText('Granma')).toBeNull();
  });

  it('muestra un estado vacío honesto cuando no hay coincidencias', () => {
    renderWorld();
    fireEvent.change(screen.getByPlaceholderText('Buscar provincia…'), {
      target: { value: 'atlantida' },
    });
    expect(screen.getByText(/No hay provincias que coincidan/)).toBeTruthy();
  });
});
