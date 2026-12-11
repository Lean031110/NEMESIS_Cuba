// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Avatar, Badge, Button, Field, Meter, StatusBanner, Toggle } from './index';

afterEach(cleanup);

describe('ui — primitivas compartidas', () => {
  it('Button usa type button por defecto y no dispara la acción si está cargando', () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Guardar
      </Button>,
    );

    const button = screen.getByRole('button', { name: /Guardar/ });
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect((button as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('Button aplica variante, tamaño y bloque', () => {
    render(
      <Button variant="primary" size="sm" block>
        Entrar
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Entrar' });
    expect(button.className).toContain('nc-button--primary');
    expect(button.className).toContain('nc-button--sm');
    expect(button.className).toContain('nc-button--block');
  });

  it('Meter limita el valor al rango y lo expone con ARIA', () => {
    render(<Meter label="Energía" value={150} max={100} />);
    const bar = screen.getByRole('progressbar', { name: 'Energía' });
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');

    cleanup();
    render(<Meter label="Saciedad" value={-4} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
  });

  it('Field asocia etiqueta, ayuda y error al control', () => {
    render(
      <Field id="email" label="Correo" hint="Usa uno real" error="Correo inválido">
        {(control) => <input {...control} />}
      </Field>,
    );

    const input = screen.getByLabelText('Correo');
    expect(input.id).toBe('email');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const describedBy = input.getAttribute('aria-describedby') ?? '';
    expect(describedBy).toContain('email-hint');
    expect(describedBy).toContain('email-error');
    expect(screen.getByRole('alert').textContent).toBe('Correo inválido');
  });

  it('StatusBanner usa alert para peligro y status para información', () => {
    render(
      <StatusBanner tone="danger" title="Error">
        No se pudo guardar
      </StatusBanner>,
    );
    expect(screen.getByRole('alert').textContent).toContain('No se pudo guardar');

    cleanup();
    render(<StatusBanner tone="info">Todo listo</StatusBanner>);
    expect(screen.getByRole('status').textContent).toContain('Todo listo');
  });

  it('Badge no añade modificador cuando el tono es neutral', () => {
    render(<Badge>neutral</Badge>);
    expect(screen.getByText('neutral').className).toBe('nc-badge');
  });

  it('Avatar usa iniciales y no finge una imagen que no existe', () => {
    render(<Avatar name="Lean Pérez" avatarKey="avatar-mecanico" size="lg" />);
    const avatar = screen.getByRole('img', { name: 'Avatar de Lean Pérez' });
    expect(avatar.textContent).toBe('LP');
    expect(avatar.getAttribute('data-avatar-key')).toBe('avatar-mecanico');
    expect(avatar.querySelector('img')).toBeNull();
  });

  it('Toggle expone role switch y cambia con una sola acción', () => {
    const onChange = vi.fn();
    render(<Toggle label="Mostrar ciudad" checked={false} onChange={onChange} />);

    const toggle = screen.getByRole('switch', { name: 'Mostrar ciudad' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
