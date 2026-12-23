// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SettlementAtlas } from './SettlementAtlas';
const content = readFileSync('../../tools/world-content/data/settlements/30.json');
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('carga solo la provincia, comprueba integridad y recupera el municipio sin pedir Cuba', async () => {
  vi.stubGlobal('crypto', webcrypto);
  const damaged = Buffer.from(content);
  damaged[15] = 0;
  const fetchPart = vi
    .fn()
    .mockResolvedValueOnce(new Response(damaged))
    .mockResolvedValueOnce(new Response(content));
  vi.stubGlobal('fetch', fetchPart);
  render(<SettlementAtlas code="3008" />);
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  await screen.findByRole('link', { name: 'Camagüey' });
  expect(fetchPart.mock.calls.map((args) => args[0])).toEqual([
    expect.stringContaining('/30.json'),
    expect.stringContaining('/30.json'),
  ]);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'camaguey' } });
  expect(screen.getByRole('link', { name: 'Camagüey' }).closest('li')?.textContent).toContain(
    '21.38083, -77.91694',
  );
  expect(screen.queryByRole('link', { name: 'Florida' })).toBeNull();
  expect(screen.getByRole('list').textContent).not.toContain('Florida');
  fireEvent.change(screen.getByRole('combobox', { name: 'Referencia de destino' }), {
    target: { value: '3558771' },
  });
  expect(screen.getByRole('img', { name: 'Trazado aproximado hacia Florida' })).toBeTruthy();
  expect(screen.getByText(/41\.4 km entre vértices/).textContent).toContain('1233 m en destino');
});
