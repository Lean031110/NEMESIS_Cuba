// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import type { InstitutionsApi } from './InstitutionsApp';
import type {
  PlayerInstitutionInvitationView,
  PlayerInstitutionMemberView,
  PlayerInstitutionView,
} from '../api/types';
import { InstitutionsApp } from './InstitutionsApp';

const INSTITUTION_ID = '33333333-3333-4333-8333-333333333333';
const INVITATION_ID = '44444444-4444-4444-8444-444444444444';

const INSTITUTION: PlayerInstitutionView = {
  institutionId: INSTITUTION_ID,
  worldId: 'world',
  kind: 'community',
  name: 'Bodega Central',
  slug: 'bodega-central',
  description: 'Compra y trueque',
  status: 'active',
  ownerCharacterId: 'character-1',
  memberCount: 1,
  myRole: {
    key: 'owner',
    displayName: 'Presidente/a',
    rank: 100,
    permissions: [
      'view_members',
      'invite_members',
      'manage_members',
      'manage_institution',
      'archive_institution',
    ],
  },
  version: 1,
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};

const MEMBER: PlayerInstitutionMemberView = {
  version: 1,
  characterId: 'character-1',
  name: 'Ana',
  roleKey: 'owner',
  roleDisplayName: 'Presidente/a',
  rank: 100,
  status: 'active',
  joinedAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};

const INVITATION: PlayerInstitutionInvitationView = {
  invitationId: INVITATION_ID,
  worldId: 'world',
  institutionId: INSTITUTION_ID,
  institutionName: 'Hospital del Vedado',
  institutionKind: 'hospital',
  inviteeCharacterId: 'character-2',
  invitedByCharacterId: 'character-1',
  invitedByName: 'Ana',
  roleKey: 'nurse',
  roleDisplayName: 'Enfermero/a',
  status: 'pending',
  expiresAt: '2026-12-16T00:00:00.000Z',
  createdAt: '2026-12-09T00:00:00.000Z',
  expired: false,
};

function fakeApi(overrides: Partial<InstitutionsApi> = {}): InstitutionsApi {
  return {
    characterId: MEMBER.characterId,
    myInstitutions: vi.fn(async () => ({ items: [INSTITUTION] })),
    institutions: vi.fn(async () => ({ items: [INSTITUTION], total: 1 })),
    myInvitations: vi.fn(async () => ({ items: [] })),
    institution: vi.fn(async (id: string) => ({
      ...INSTITUTION,
      institutionId: id,
      name: id === INSTITUTION_ID ? INSTITUTION.name : 'Segunda',
    })),
    institutionMembers: vi.fn(async () => ({ items: [MEMBER] })),
    createInstitution: vi.fn(async () => ({ ...INSTITUTION, name: 'Nueva' })),
    inviteToInstitution: vi.fn(async () => INVITATION),
    respondInvitation: vi.fn(async () => ({
      invitation: { ...INVITATION, status: 'accepted' as const },
      membership: MEMBER,
      replayed: false,
    })),
    changeInstitutionMemberRole: vi.fn(async () => MEMBER),
    removeInstitutionMember: vi.fn(async () => ({ removed: true })),
    leaveInstitution: vi.fn(async () => ({ left: true })),
    archiveInstitution: vi.fn(async () => ({ ...INSTITUTION, status: 'archived' as const })),
    ...overrides,
  };
}

describe('InstitutionsApp', () => {
  afterEach(() => cleanup());

  it('reanuda las listas tras cancelar el cierre y usa el rol del padrón actualizado', async () => {
    const controller = new AbortController();
    const api = fakeApi({
      characterId: MEMBER.characterId,
      institution: async () => ({ ...INSTITUTION, myRole: null }),
    });
    vi.mocked(api.myInstitutions).mockImplementationOnce(() => new Promise(() => {}));
    const view = render(<InstitutionsApp api={api} sessionSignal={controller.signal} />);
    controller.abort();
    view.rerender(<InstitutionsApp api={api} sessionSignal={new AbortController().signal} />);
    fireEvent.click(await screen.findByTestId('institution-card'));
    await screen.findByText('Presidente/a', { selector: 'dd' });
    expect(api.myInvitations).toHaveBeenCalledTimes(2);
    expect(api.institutions).toHaveBeenCalledTimes(2);
  });

  it('reabre un detalle tras renovar la sesión y no entrega controles de un padrón anterior al archivo', async () => {
    let resolveOld!: () => void;
    const stale = new Promise<void>((resolve) => {
      resolveOld = resolve;
    });
    const api = fakeApi({
      institution: vi
        .fn()
        .mockImplementationOnce(async () => {
          await stale;
          return INSTITUTION;
        })
        .mockResolvedValue({ ...INSTITUTION, status: 'archived' }),
    });
    const old = new AbortController();
    const view = render(<InstitutionsApp api={api} sessionSignal={old.signal} />);
    fireEvent.click(await screen.findByTestId('institution-card'));
    await screen.findByText('Cargando miembros…');
    old.abort();
    view.rerender(<InstitutionsApp api={api} sessionSignal={new AbortController().signal} />);
    await screen.findByText('archivada', { selector: 'dd' });
    await act(async () => {
      resolveOld();
      await stale;
    });
    expect(screen.getByText('archivada', { selector: 'dd' })).toBeTruthy();
    expect(screen.queryByTestId('institution-archive')).toBeNull();
    expect(screen.queryByTestId('institution-invite-role')).toBeNull();
    expect(screen.queryByText('Ana · Presidente/a')).toBeNull();
  });
  it.each(['ausente', 'prohibido'])(
    'el detalle anterior no concede permisos si el padrón está %s',
    async (state) => {
      const api = fakeApi({
        institutionMembers: async () => {
          if (state === 'prohibido') throw new ApiError(403, 'forbidden');
          return { items: [] };
        },
      });
      render(<InstitutionsApp api={api} />);
      fireEvent.click(await screen.findByTestId('institution-card'));
      await screen.findByText('ninguno', { selector: 'dd' });
      await waitFor(() => expect(screen.queryByText('Cargando miembros…')).toBeNull());
      expect(screen.queryByTestId('institution-archive')).toBeNull();
      expect(screen.queryByTestId('institution-invite-role')).toBeNull();
    },
  );
  it('un filtro pendiente no vuelve a pedir los datos privados ni conserva el error anterior', async () => {
    const api = fakeApi({
      institutions: vi
        .fn()
        .mockRejectedValueOnce(new Error('directorio'))
        .mockImplementation(() => new Promise(() => {})),
      myInvitations: vi.fn(async () => ({ items: [INVITATION] })),
    });
    render(<InstitutionsApp api={api} />);
    fireEvent.click(screen.getByTestId('institutions-tab-directory'));
    await waitFor(() => expect(document.querySelector('.inline-error')).toBeTruthy());
    fireEvent.change(screen.getByTestId('institutions-filter-text'), {
      target: { value: 'hospital' },
    });
    expect(screen.getByRole('status').textContent).toContain('Cargando');
    expect(document.querySelector('.inline-error')).toBeNull();
    fireEvent.click(screen.getByTestId('institutions-tab-invitations'));
    expect(await screen.findByTestId('invitation-accept')).toBeTruthy();
    expect(api.myInstitutions).toHaveBeenCalledTimes(1);
    expect(api.myInvitations).toHaveBeenCalledTimes(1);
  });

  it('guardar un rol conserva el borrador vigente de otro miembro', async () => {
    const items = ['uno', 'dos'].map((id) => ({
      ...MEMBER,
      characterId: id,
      name: id,
      roleKey: 'member',
      rank: 10,
    }));
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const api = fakeApi({
      institutionMembers: vi.fn(async () => ({ items: [MEMBER, ...items] })),
      changeInstitutionMemberRole: vi.fn(async () => {
        await gate;
        items[0] = { ...items[0]!, roleKey: 'admin', version: 2 };
        return items[0];
      }),
    });
    render(<InstitutionsApp api={api} />);
    fireEvent.click(await screen.findByTestId('institution-card'));
    const first = await screen.findByTestId('member-role-uno');
    fireEvent.change(first, { target: { value: 'admin' } });
    fireEvent.change(screen.getByTestId('member-role-dos'), { target: { value: 'admin' } });
    fireEvent.click(within(first.closest('li')!).getByText('Cambiar'));
    await waitFor(() => expect(first).toHaveProperty('disabled', true));
    expect(screen.getByTestId('member-role-dos')).toHaveProperty('disabled', false);
    await act(async () => finish());
    await waitFor(() => expect(api.institutionMembers).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId('member-role-dos')).toHaveProperty('value', 'admin');
  });

  it('lista las instituciones del jugador y abre el padrón', async () => {
    const api = fakeApi();
    render(<InstitutionsApp api={api} />);

    const card = await screen.findByText('Bodega Central');
    expect(card).toBeTruthy();
    fireEvent.click(screen.getByTestId('institution-card'));

    await waitFor(() => expect(api.institutionMembers).toHaveBeenCalledWith(INSTITUTION_ID));
    expect(await screen.findByText(/Ana/)).toBeTruthy();
    expect(screen.getByTestId('institution-detail')).toBeTruthy();
  });

  it.each([true, false])(
    'mantiene el padrón de B con respuestas fuera de orden (A primero: %s)',
    async (aFirst) => {
      const pending = new Map<
        string,
        (response: { items: PlayerInstitutionMemberView[] }) => void
      >();
      const api = fakeApi({
        myInstitutions: async () => ({
          items: [INSTITUTION, { ...INSTITUTION, institutionId: 'B', name: 'Segunda' }],
        }),
        institutionMembers: (id: string) => new Promise((resolve) => pending.set(id, resolve)),
      });
      render(<InstitutionsApp api={api} />);
      const [a, b] = await screen.findAllByTestId('institution-card');
      fireEvent.click(a!);
      fireEvent.click(b!);
      for (const id of aFirst ? [INSTITUTION_ID, 'B'] : ['B', INSTITUTION_ID]) {
        await act(async () => pending.get(id)!({ items: [{ ...MEMBER, name: 'Miembro ' + id }] }));
        expect(screen.queryByText('Miembro ' + INSTITUTION_ID + ' · Presidente/a')).toBeNull();
      }
      expect(screen.getByText('Miembro B · Presidente/a')).toBeTruthy();
    },
  );
  it('pagina el directorio y reinicia la página al buscar', async () => {
    const list = vi.fn(async ({ offset, query }) => ({
      total: query ? 1 : 51,
      items: [{ ...INSTITUTION, name: offset || query ? 'Página dos' : INSTITUTION.name }],
    }));
    render(<InstitutionsApp api={fakeApi({ institutions: list })} />);
    await screen.findByText(INSTITUTION.name);
    fireEvent.click(screen.getByTestId('institutions-tab-directory'));
    fireEvent.click(await screen.findByRole('button', { name: 'Página siguiente' }));
    await screen.findByText('Página dos');
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 50 }));
    fireEvent.change(screen.getByTestId('institutions-filter-text'), {
      target: { value: 'Página dos' },
    });
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ query: 'Página dos', offset: 0 }),
      ),
    );
  });

  it('funda una institución y refresca la lista', async () => {
    const api = fakeApi();
    render(<InstitutionsApp api={api} />);
    await screen.findByText('Bodega Central');

    fireEvent.click(screen.getByTestId('institutions-create-toggle'));
    fireEvent.change(screen.getByTestId('institution-name'), {
      target: { value: 'Nueva' },
    });
    fireEvent.click(screen.getByTestId('institution-submit'));

    await waitFor(() =>
      expect(api.createInstitution).toHaveBeenCalledWith({ kind: 'community', name: 'Nueva' }),
    );
    expect(await screen.findByText(/Institución creada/)).toBeTruthy();
    await waitFor(() => expect(api.myInstitutions).toHaveBeenCalledTimes(2));
  });

  it('acepta una invitación desde la bandeja', async () => {
    const api = fakeApi({ myInvitations: vi.fn(async () => ({ items: [INVITATION] })) });
    render(<InstitutionsApp api={api} />);
    await screen.findByText('Bodega Central');

    fireEvent.click(screen.getByTestId('institutions-tab-invitations'));
    expect(await screen.findByText('Hospital del Vedado')).toBeTruthy();
    fireEvent.click(screen.getByTestId('invitation-accept'));

    await waitFor(() =>
      expect(api.respondInvitation).toHaveBeenCalledWith(INVITATION_ID, 'accept'),
    );
    expect(await screen.findByText(/Ya eres parte/)).toBeTruthy();
  });

  it('una respuesta 410 de una vista anterior actualiza la nueva bandeja', async () => {
    let expire!: () => void;
    const pending = new Promise<void>((resolve) => {
      expire = resolve;
    });
    let expired = false;
    const api = fakeApi({
      myInvitations: async () => ({ items: expired ? [] : [INVITATION] }),
      respondInvitation: async () => {
        await pending;
        expired = true;
        throw new ApiError(410, 'invitation_expired');
      },
    });
    const first = render(<InstitutionsApp api={api} />);
    fireEvent.click(screen.getByTestId('institutions-tab-invitations'));
    fireEvent.click(await screen.findByTestId('invitation-accept'));
    first.unmount();
    render(<InstitutionsApp api={api} />);
    fireEvent.click(screen.getByTestId('institutions-tab-invitations'));
    await screen.findByTestId('invitation-accept');
    await act(async () => {
      expire();
      await pending;
    });
    await waitFor(() => expect(screen.queryByTestId('invitation-card')).toBeNull());
  });
  it('conserva el siguiente destinatario mientras se confirma la invitación', async () => {
    let done!: () => void;
    const pending = new Promise<void>((r) => {
      done = r;
    });
    const api = fakeApi({
      inviteToInstitution: async () => {
        await pending;
        return INVITATION;
      },
    });
    render(<InstitutionsApp api={api} />);
    fireEvent.click(await screen.findByTestId('institution-card'));
    const input = await screen.findByTestId('institution-invite-id');
    fireEvent.change(input, { target: { value: '00000000-0000-4000-8000-000000000001' } });
    fireEvent.click(screen.getByTestId('institution-invite-submit'));
    fireEvent.change(input, { target: { value: 'siguiente' } });
    const select = screen.getByTestId('institution-invite-role') as HTMLSelectElement;
    const role = select.options[select.options.length - 1]!.value;
    fireEvent.change(select, { target: { value: role } });
    await act(async () => {
      done();
      await pending;
    });
    await waitFor(() => expect(api.institutionMembers).toHaveBeenCalledTimes(2));
    expect(((await screen.findByTestId('institution-invite-id')) as HTMLInputElement).value).toBe(
      'siguiente',
    );
    expect((screen.getByTestId('institution-invite-role') as HTMLSelectElement).value).toBe(role);
  });
  it.each([false, true])(
    'refresca una invitación caducada y conserva el diagnóstico (fallo de lectura: %s)',
    async (failRead) => {
      let expired = false;
      const api = fakeApi({
        myInvitations: async () => {
          if (expired && failRead) throw Error('offline');
          return { items: expired ? [] : [INVITATION] };
        },
        respondInvitation: async () => {
          expired = true;
          throw new ApiError(410, 'invitation_expired');
        },
      });
      render(<InstitutionsApp api={api} />);
      fireEvent.click(await screen.findByTestId('institution-card'));
      await screen.findByTestId('institution-members');
      fireEvent.click(screen.getByTestId('institutions-tab-invitations'));
      fireEvent.click(await screen.findByTestId('invitation-accept'));
      await screen.findByText('La invitación venció.');
      await waitFor(() => expect(screen.queryByTestId('invitation-card')).toBeNull());
    },
  );
  it('un archivo tardío no cierra otra institución', async () => {
    let resolve!: () => void;
    const pending = new Promise<void>((r) => {
      resolve = r;
    });
    const api = fakeApi({
      myInstitutions: async () => ({
        items: [INSTITUTION, { ...INSTITUTION, institutionId: 'B', name: 'Segunda' }],
      }),
      archiveInstitution: async () => {
        await pending;
        return { ...INSTITUTION, status: 'archived' };
      },
    });
    render(<InstitutionsApp api={api} />);
    const [a, b] = await screen.findAllByTestId('institution-card');
    fireEvent.click(a!);
    fireEvent.click(await screen.findByTestId('institution-archive'));
    fireEvent.click(b!);
    await act(async () => resolve());
    expect(screen.getByTestId('institution-detail').textContent).toContain('Segunda');
  });
  it('permite fundar con 60 letras astrales; una respuesta tardía no cambia la pestaña', async () => {
    const name = '𐐀'.repeat(60);
    let finish!: () => void;
    const pending = new Promise<void>((r) => {
      finish = r;
    });
    const createInstitution = vi.fn(async () => {
      await pending;
      return { ...INSTITUTION, name };
    });
    render(<InstitutionsApp api={fakeApi({ createInstitution })} />);
    fireEvent.click(await screen.findByTestId('institutions-create-toggle'));
    const field = screen.getByTestId('institution-name');
    expect(field.hasAttribute('maxlength')).toBe(false);
    fireEvent.change(field, { target: { value: name } });
    fireEvent.click(screen.getByTestId('institution-submit'));
    await waitFor(() =>
      expect(createInstitution).toHaveBeenCalledWith(expect.objectContaining({ name })),
    );
    fireEvent.click(screen.getByTestId('institutions-tab-directory'));
    await act(async () => finish());
    expect(screen.getByTestId('institutions-tab-directory').getAttribute('aria-selected')).toBe(
      'true',
    );
    expect(screen.queryByTestId('institution-detail')).toBeNull();
  });

  it('cerrar el detalle durante la fundación lo mantiene cerrado', async () => {
    let done!: () => void;
    const pending = new Promise<void>((r) => {
      done = r;
    });
    render(
      <InstitutionsApp
        api={fakeApi({
          createInstitution: async () => {
            await pending;
            return { ...INSTITUTION, name: 'Nueva' };
          },
        })}
      />,
    );
    fireEvent.click(await screen.findByTestId('institution-card'));
    fireEvent.click(screen.getByTestId('institutions-create-toggle'));
    fireEvent.change(screen.getByTestId('institution-name'), { target: { value: 'Nueva' } });
    fireEvent.click(screen.getByTestId('institution-submit'));
    fireEvent.click(
      within(screen.getByTestId('institution-detail')).getByRole('button', { name: 'cerrar' }),
    );
    await act(async () => done());
    expect(await screen.findByText(/Institución creada/)).toBeTruthy();
    expect(screen.queryByTestId('institution-detail')).toBeNull();
  });

  it('recorre pestañas con teclado y vincula el panel activo', async () => {
    render(<InstitutionsApp api={fakeApi()} />);
    const tabs = screen.getAllByRole('tab');
    tabs[0]!.focus();
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs.filter((t) => t.tabIndex === 0)).toEqual([tabs[1]]);
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(tabs[1]!.id);
    fireEvent.keyDown(tabs[1]!, { key: 'Home' });
    expect(document.activeElement).toBe(tabs[0]);
  });
  it('un refresco tardío fallido no invalida la aceptación tras cerrar el detalle', async () => {
    let accept!: () => void, fail!: () => void;
    const pending = new Promise<void>((resolve) => {
      accept = resolve;
    });
    const institution = vi
      .fn()
      .mockResolvedValueOnce(INSTITUTION)
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            fail = () => reject(new Error('read failed'));
          }),
      );
    const api = fakeApi({
      institution,
      myInvitations: async () => ({ items: [INVITATION] }),
      respondInvitation: async () => {
        await pending;
        return { invitation: INVITATION, membership: MEMBER, replayed: false };
      },
    });
    const view = render(<InstitutionsApp api={api} />);
    fireEvent.click(screen.getByTestId('institutions-tab-invitations'));
    fireEvent.click(await screen.findByTestId('invitation-accept'));
    fireEvent.click(screen.getByTestId('institutions-tab-directory'));
    fireEvent.click(await screen.findByTestId('institution-card'));
    await screen.findByTestId('institution-detail');
    await act(async () => accept());
    await waitFor(() => expect(institution).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'cerrar' }));
    await act(async () => fail());
    expect(screen.getByText(/Ya eres parte/)).toBeTruthy();
    expect(view.container.querySelector('.inline-error')).toBeNull();
  });

  it('aceptar desde un detalle público reemplaza el padrón prohibido por el autorizado', async () => {
    let joined = false;
    const api = fakeApi({
      myInstitutions: async () => ({ items: [] }),
      institutions: async () =>
        joined ? new Promise(() => {}) : { items: [{ ...INSTITUTION, myRole: null }], total: 1 },
      institution: async () => (joined ? INSTITUTION : { ...INSTITUTION, myRole: null }),
      institutionMembers: async () => {
        if (!joined) throw new ApiError(403, 'not_member');
        return { items: [MEMBER] };
      },
      myInvitations: async () => ({ items: joined ? [] : [INVITATION] }),
      respondInvitation: async () => {
        joined = true;
        return { invitation: INVITATION, membership: MEMBER, replayed: false };
      },
    });
    render(<InstitutionsApp api={api} />);
    fireEvent.click(screen.getByTestId('institutions-tab-directory'));
    fireEvent.click(await screen.findByTestId('institution-card'));
    await waitFor(() =>
      expect(screen.getByTestId('institution-detail').textContent).toContain('ninguno'),
    );
    fireEvent.click(screen.getByTestId('institutions-tab-invitations'));
    fireEvent.click(await screen.findByTestId('invitation-accept'));
    expect(await screen.findByText(/Ana/)).toBeTruthy();
    expect(screen.getByTestId('institution-detail').textContent).toContain('Presidente/a');
  });

  it('refresca invitaciones después de aceptar aunque el directorio falle', async () => {
    let accepted = false;
    const api = fakeApi({
      institutions: vi.fn(async () => {
        throw new Error('directorio');
      }),
      myInvitations: vi.fn(async () => {
        if (accepted) throw new Error('inbox');
        return { items: [INVITATION] };
      }),
      respondInvitation: vi.fn(async () => {
        accepted = true;
        return {
          invitation: { ...INVITATION, status: 'accepted' as const },
          membership: MEMBER,
          replayed: false,
        };
      }),
    });
    render(<InstitutionsApp api={api} />);
    fireEvent.click(screen.getByTestId('institutions-tab-invitations'));
    fireEvent.click(await screen.findByTestId('invitation-accept'));
    await screen.findByText(/Ya eres parte/);
    await waitFor(() => expect(api.myInvitations).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByTestId('invitation-accept')).toBeNull());
  });

  it.each([false, true])(
    'refresca el directorio con los filtros actuales cuando termina una mutación (remontar: %s)',
    async (remount) => {
      let complete!: (value: Awaited<ReturnType<InstitutionsApi['respondInvitation']>>) => void;
      const pending = new Promise<Awaited<ReturnType<InstitutionsApi['respondInvitation']>>>(
        (resolve) => {
          complete = resolve;
        },
      );
      const list = vi.fn(async () => ({ items: [INSTITUTION], total: 1 }));
      const api = fakeApi({
        myInvitations: vi.fn(async () => ({ items: [INVITATION] })),
        institutions: list,
        respondInvitation: vi.fn(() => pending),
      });
      const view = render(<InstitutionsApp api={api} />);

      fireEvent.click(screen.getByTestId('institutions-tab-invitations'));
      fireEvent.click(await screen.findByTestId('invitation-accept'));
      await waitFor(() => expect(api.respondInvitation).toHaveBeenCalledTimes(1));

      if (remount) {
        view.unmount();
        render(<InstitutionsApp api={api} />);
      }
      fireEvent.click(screen.getByTestId('institutions-tab-directory'));
      fireEvent.change(screen.getByTestId('institutions-filter-text'), {
        target: { value: 'Hospital' },
      });
      await waitFor(() =>
        expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ query: 'Hospital' })),
      );

      const beforeRefresh = list.mock.calls.length;
      const previousCalls = list.mock.calls.length;
      await act(async () => {
        complete({
          invitation: { ...INVITATION, status: 'accepted' },
          membership: MEMBER,
          replayed: false,
        });
        await pending;
      });
      await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(previousCalls));
      await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(beforeRefresh));
      await waitFor(() =>
        expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ query: 'Hospital' })),
      );
    },
  );

  it.each([
    [true, false],
    [false, false],
    [true, true],
    [false, true],
  ])(
    'refresca el padrón seleccionado tras una remoción (reabrir la misma: %s, remontar: %s)',
    async (reopen, remount) => {
      const secondId = '55555555-5555-4555-8555-555555555555';
      const second: PlayerInstitutionView = {
        ...INSTITUTION,
        institutionId: secondId,
        name: 'Segunda',
        slug: 'segunda',
      };
      const removable: PlayerInstitutionMemberView = {
        ...MEMBER,
        characterId: 'character-3',
        name: 'Luis',
        roleKey: 'member',
        roleDisplayName: 'Miembro/a',
        rank: 10,
      };
      let removed = false;
      let finishRemoval!: () => void;
      const pendingRemoval = new Promise<void>((resolve) => {
        finishRemoval = resolve;
      });
      const api = fakeApi({
        myInstitutions: vi.fn(async () => ({
          items: [{ ...INSTITUTION, memberCount: removed ? 1 : 2 }, second],
        })),
        institutions: vi.fn(async () => ({
          items: [{ ...INSTITUTION, memberCount: removed ? 1 : 2 }, second],
          total: 2,
        })),
        institutionMembers: vi.fn(async (id: string) => ({
          items: id === INSTITUTION_ID && !removed ? [MEMBER, removable] : [MEMBER],
        })),
        removeInstitutionMember: vi.fn(async () => {
          await pendingRemoval;
          removed = true;
          return { removed: true };
        }),
      });
      const view = render(<InstitutionsApp api={api} />);

      const cards = await screen.findAllByTestId('institution-card');
      fireEvent.click(cards[0]!);
      await screen.findByText('Luis · Miembro/a');
      expect(screen.getByRole('combobox', { name: 'Rol de Luis' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
      await waitFor(() =>
        expect(api.removeInstitutionMember).toHaveBeenCalledWith(
          INSTITUTION_ID,
          removable.characterId,
          removable.version,
        ),
      );

      if (remount) {
        view.unmount();
        render(<InstitutionsApp api={api} />);
        await screen.findAllByTestId('institution-card');
      }
      fireEvent.click(screen.getAllByTestId('institution-card')[1]!);
      await waitFor(() =>
        expect(screen.getByTestId('institution-detail').textContent).toContain('Segunda'),
      );

      if (reopen) {
        fireEvent.click(screen.getAllByTestId('institution-card')[0]!);
        await screen.findByText('Luis · Miembro/a');
      }
      await act(async () => {
        finishRemoval();
        await pendingRemoval;
      });
      await waitFor(() => {
        const firstCard = screen.getAllByTestId('institution-card')[0];
        expect(firstCard?.textContent).toContain('1 miembros');
      });
      expect(screen.getByTestId('institution-detail').textContent).toContain(
        reopen ? INSTITUTION.name : 'Segunda',
      );
      await waitFor(() => expect(screen.queryByText('Luis · Miembro/a')).toBeNull());
    },
  );

  it('muestra un mensaje claro cuando el servidor rechaza la consulta', async () => {
    const api = fakeApi({
      myInstitutions: vi.fn(async () => {
        throw new ApiError(403, 'not_member');
      }),
    });
    render(<InstitutionsApp api={api} />);
    expect(await screen.findByText('No perteneces a esa institución.')).toBeTruthy();
  });
});
