// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { RouterProvider } from '../router';
import { AuthLayout } from './AuthLayout';

function renderAuth(): void {
  window.history.replaceState({}, '', '/entrar');
  render(
    <RouterProvider>
      <AuthLayout>
        <section aria-labelledby="login-title" data-testid="auth-form">
          <h1 id="login-title">Entrar en NÉMESIS CUBA</h1>
          <form>
            <label htmlFor="auth-username">Usuario</label>
            <input id="auth-username" name="username" autoComplete="username" />
            <button type="submit">Entrar</button>
          </form>
        </section>
      </AuthLayout>
    </RouterProvider>,
  );
}

afterEach(() => {
  cleanup();
  window.history.replaceState({}, '', '/');
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
});

describe('AuthLayout', () => {
  it('expone landmarks, enlace de salto y foco programático en el contenido', () => {
    renderAuth();
    const skip = screen.getByRole('link', { name: 'Saltar al contenido' });
    expect(skip.getAttribute('href')).toBe('#auth-main');

    const main = screen.getByRole('main', { name: 'Contenido de acceso' });
    expect(main.id).toBe('auth-main');
    expect(main.tabIndex).toBe(-1);
    main.focus();
    expect(document.activeElement).toBe(main);

    expect(screen.getByRole('complementary', { name: 'Sobre el acceso' })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('mantiene el formulario antes de la descripción en DOM, foco y tamaño móvil', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 360 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 640 });
    renderAuth();

    const form = screen.getByTestId('auth-form');
    const aside = screen.getByRole('complementary', { name: 'Sobre el acceso' });
    expect(form.compareDocumentPosition(aside) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const user = userEvent.setup();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Saltar al contenido' }));
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('link', { name: 'NÉMESIS CUBA, inicio' }),
    );
    await user.tab();
    const back = screen.getByRole('button', { name: 'Volver al portal' });
    expect(document.activeElement).toBe(back);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByLabelText('Usuario'));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Entrar' }));
  });

  it('permite volver al portal con teclado y usa el botón compartido', async () => {
    renderAuth();
    const user = userEvent.setup();
    const back = screen.getByRole('button', { name: 'Volver al portal' });
    expect(back.className).toContain('nc-button');
    back.focus();
    await user.keyboard('{Enter}');
    expect(window.location.pathname).toBe('/');
  });
});
