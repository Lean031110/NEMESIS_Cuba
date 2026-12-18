import { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { PlayerInstitutionError } from '@nemesis/game-store';
import { IdentityStore, CaptureEmailTransport } from './auth.js';
import { buildApp } from './app.js';
import { createStaticTokenPrincipalResolver } from './identity.js';
import {
  parseCreateInstitutionBody,
  parseInstitutionListQuery,
  parseInviteInstitutionBody,
  parseRoleBody,
  parseUpdateInstitutionBody,
  type PlayerInstitutionService,
} from './institutions.js';
import type {
  PlayerInstitutionInvitationView,
  PlayerInstitutionMemberView,
  PlayerInstitutionView,
} from '@nemesis/game-store';

const CHARACTER_A = '11111111-1111-4111-8111-111111111111';
const CHARACTER_B = '22222222-2222-4222-8222-222222222222';
const INSTITUTION_ID = '33333333-3333-4333-8333-333333333333';
const INVITATION_ID = '44444444-4444-4444-8444-444444444444';

const INSTITUTION: PlayerInstitutionView = {
  institutionId: INSTITUTION_ID,
  worldId: 'cuba',
  kind: 'community',
  name: 'Bodega Central',
  slug: 'bodega-central',
  description: null,
  status: 'active',
  ownerCharacterId: CHARACTER_A,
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
  characterId: CHARACTER_A,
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
  worldId: 'cuba',
  institutionId: INSTITUTION_ID,
  institutionName: 'Bodega Central',
  institutionKind: 'community',
  inviteeCharacterId: CHARACTER_B,
  invitedByCharacterId: CHARACTER_A,
  invitedByName: 'Ana',
  roleKey: 'member',
  roleDisplayName: 'Miembro',
  status: 'pending',
  expiresAt: '2026-12-16T00:00:00.000Z',
  createdAt: '2026-12-09T00:00:00.000Z',
  expired: false,
};

function fakeService(): PlayerInstitutionService {
  return {
    create: vi.fn(async () => INSTITUTION),
    list: vi.fn(async () => ({ items: [INSTITUTION], total: 1 })),
    listMine: vi.fn(async () => ({ items: [INSTITUTION] })),
    get: vi.fn(async () => INSTITUTION),
    listMembers: vi.fn(async () => ({ items: [MEMBER] })),
    invite: vi.fn(async () => INVITATION),
    listInvitations: vi.fn(async () => ({ items: [INVITATION] })),
    respondInvitation: vi.fn(async () => ({
      invitation: { ...INVITATION, status: 'accepted' as const },
      membership: MEMBER,
      replayed: false,
    })),
    changeRole: vi.fn(async () => MEMBER),
    removeMember: vi.fn(async () => ({ removed: true })),
    leave: vi.fn(async () => ({ left: true })),
    archive: vi.fn(async () => ({ ...INSTITUTION, status: 'archived' as const })),
    update: vi.fn(async () => INSTITUTION),
  };
}

function build(service: PlayerInstitutionService) {
  const pool = new Pool();
  vi.spyOn(pool, 'query').mockImplementation(() => {
    throw Error('Unexpected database access');
  });
  return buildApp({
    pool,
    nodeEnv: 'test',
    logger: false,
    expectedMigrations: [],
    auth: {
      store: new IdentityStore(pool),
      config: {
        nodeEnv: 'test',
        appOrigin: 'https://institutions.example.test',
        now: () => new Date(),
        mail: new CaptureEmailTransport(),
      },
    },
    institutions: {
      service,
      principals: createStaticTokenPrincipalResolver({
        'token-a': { playerId: CHARACTER_A, worldIds: ['cuba'] },
        'token-b': { playerId: CHARACTER_B, worldIds: ['other-world'] },
      }),
      now: () => 1_000,
    },
  });
}

const auth = { origin: 'https://institutions.example.test', authorization: 'Bearer token-a' };

describe('validación del cuerpo de instituciones', () => {
  it('acepta solo kind, name y description', () => {
    expect(parseCreateInstitutionBody({ kind: 'community', name: 'Bodega Central' })).toEqual({
      kind: 'community',
      name: 'Bodega Central',
    });
    expect(
      parseCreateInstitutionBody({ kind: 'hospital', name: 'Clínica', description: '  ' }),
    ).toEqual({ kind: 'hospital', name: 'Clínica', description: '  ' });
    expect(
      parseCreateInstitutionBody({ kind: 'community', name: 'Bodega', characterId: CHARACTER_B }),
    ).toBeNull();
    const unicode = { name: 'AB' + '𐐀'.repeat(58), description: '😀'.repeat(280) };
    expect(parseUpdateInstitutionBody(unicode)).toEqual(unicode);
    expect(parseCreateInstitutionBody({ kind: 'community', ...unicode })).toEqual({
      kind: 'community',
      ...unicode,
    });
    expect(parseCreateInstitutionBody({ kind: 'nope', name: 'Bodega' })).toBeNull();
    expect(parseCreateInstitutionBody({ kind: 'community', name: '' })).toBeNull();
  });

  it('rechaza actualizaciones vacías o con campos ajenos', () => {
    expect(parseUpdateInstitutionBody({})).toBeNull();
    expect(parseUpdateInstitutionBody({ name: 'Nueva' })).toEqual({ name: 'Nueva' });
    expect(parseUpdateInstitutionBody({ description: null })).toEqual({ description: null });
    expect(parseUpdateInstitutionBody({ name: 'Nueva', extra: true })).toBeNull();
  });

  it('la invitación no acepta el personaje del actor ni roles arbitrarios', () => {
    expect(
      parseInviteInstitutionBody({ inviteeCharacterId: CHARACTER_B, roleKey: 'member' }),
    ).toEqual({ inviteeCharacterId: CHARACTER_B, roleKey: 'member' });
    expect(
      parseInviteInstitutionBody({
        inviteeCharacterId: '01900000-0000-7000-8000-000000000001',
        roleKey: 'member',
      }),
    ).toBeNull();
    expect(parseInviteInstitutionBody({ characterId: CHARACTER_B, roleKey: 'member' })).toBeNull();
    expect(
      parseInviteInstitutionBody({ inviteeCharacterId: CHARACTER_B, roleKey: 'ROOT' }),
    ).toBeNull();
    expect(parseRoleBody({ roleKey: 'admin' })).toBeNull();
    expect(parseRoleBody({ roleKey: 'admin', expectedVersion: 2 })).toEqual({
      roleKey: 'admin',
      expectedVersion: 2,
    });
    expect(parseRoleBody({ roleKey: 'admin', expectedVersion: 2, extra: 1 })).toBeNull();
  });

  it('valida la consulta de listado', () => {
    expect(parseInstitutionListQuery({ q: 'A\0B' })).toBeNull();
    expect(parseInstitutionListQuery({})).toEqual({ limit: 50, offset: 0 });
    expect(parseInstitutionListQuery({ kind: 'community', q: ' bodega ', limit: '10' })).toEqual({
      kind: 'community',
      query: 'bodega',
      limit: 10,
      offset: 0,
    });
    expect(parseInstitutionListQuery({ limit: '0' })).toBeNull();
    expect(parseInstitutionListQuery({ offset: '-1' })).toBeNull();
    expect(parseInstitutionListQuery({ kind: 'nope' })).toBeNull();

    const supplementary = 'AB' + '𐐀'.repeat(30);
    expect(supplementary.length).toBe(62);
    expect([...supplementary]).toHaveLength(32);
    expect(parseInstitutionListQuery({ q: supplementary })).toEqual({
      query: supplementary,
      limit: 50,
      offset: 0,
    });
    expect(parseInstitutionListQuery({ q: '  ' + supplementary + '  ' })).toEqual(
      parseInstitutionListQuery({ q: supplementary }),
    );
    expect(parseInstitutionListQuery({ q: 'x'.repeat(61) })).toBeNull();
  });
});

describe('API de instituciones', () => {
  it('exige sesión autenticada', async () => {
    const app = build(fakeService());
    const response = await app.inject({ method: 'GET', url: '/worlds/cuba/player-institutions' });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it('respeta el aislamiento entre mundos', async () => {
    const app = build(fakeService());
    const response = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/player-institutions',
      headers: { authorization: 'Bearer token-b' },
    });
    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it('normaliza espacios de búsqueda antes del límite', () => {
    expect(parseInstitutionListQuery({ q: ' Bodega' + ' '.repeat(80) + 'Central ' })).toMatchObject(
      { query: 'Bodega Central' },
    );
  });
  it('la salida condicionada comprueba la versión sin cambiar la petición histórica sin cuerpo', async () => {
    const service = fakeService(),
      app = build(service),
      key = 'leave-version-0001';
    const base = {
      method: 'POST' as const,
      url: `/worlds/cuba/player-institutions/${INSTITUTION_ID}/leave`,
      headers: { ...auth, 'idempotency-key': key },
    };
    try {
      expect((await app.inject({ ...base, payload: { expectedVersion: 0 } })).statusCode).toBe(400);
      expect(service.leave).not.toHaveBeenCalled();
      expect((await app.inject({ ...base, payload: { expectedVersion: 3 } })).statusCode).toBe(200);
      expect(service.leave).toHaveBeenLastCalledWith('cuba', CHARACTER_A, INSTITUTION_ID, key, 3);
      const second = '55555555-5555-4555-8555-555555555555',
        bodylessKey = 'leave-bodyless-0001';
      expect(
        (
          await app.inject({
            ...base,
            url: `/worlds/cuba/player-institutions/${second}/leave`,
            headers: { ...auth, 'idempotency-key': bodylessKey },
          })
        ).statusCode,
      ).toBe(200);
      expect(service.leave).toHaveBeenLastCalledWith('cuba', CHARACTER_A, second, bodylessKey);
    } finally {
      await app.close();
    }
  });
  it('exige clave de idempotencia al crear', async () => {
    const service = fakeService();
    const app = build(service);
    const response = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/player-institutions',
      headers: auth,
      payload: { kind: 'community', name: 'Bodega Central' },
    });
    expect(response.statusCode).toBe(400);
    expect(service.create).not.toHaveBeenCalled();
    await app.close();
  });

  it('deriva el personaje del principal y rechaza un characterId ajeno', async () => {
    const service = fakeService();
    const app = build(service);
    const rejected = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/player-institutions',
      headers: { ...auth, 'idempotency-key': 'institution-create-0001' },
      payload: { kind: 'community', name: 'Bodega', characterId: CHARACTER_B },
    });
    expect(rejected.statusCode).toBe(400);
    expect(service.create).not.toHaveBeenCalled();

    const accepted = await app.inject({
      method: 'POST',
      url: '/worlds/cuba/player-institutions',
      headers: { ...auth, 'idempotency-key': 'institution-create-0001' },
      payload: { kind: 'community', name: 'Bodega Central' },
    });
    expect(accepted.statusCode).toBe(201);
    expect(service.create).toHaveBeenCalledWith(
      'cuba',
      CHARACTER_A,
      { kind: 'community', name: 'Bodega Central' },
      'institution-create-0001',
    );
    await app.close();
  });

  it('devuelve el directorio de instituciones y sus miembros', async () => {
    const service = fakeService();
    const app = build(service);
    const list = await app.inject({
      method: 'GET',
      url: '/worlds/cuba/player-institutions?kind=community&q=bodega',
      headers: auth,
    });
    expect(list.headers['cache-control']).toBe('no-store');
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({ total: 1 });
    expect(service.list).toHaveBeenCalledWith('cuba', CHARACTER_A, {
      kind: 'community',
      query: 'bodega',
      limit: 50,
      offset: 0,
    });

    const members = await app.inject({
      method: 'GET',
      url: `/worlds/cuba/player-institutions/${INSTITUTION_ID}/members`,
      headers: auth,
    });
    expect(members.statusCode).toBe(200);
    expect(service.listMembers).toHaveBeenCalledWith('cuba', CHARACTER_A, INSTITUTION_ID);
    await app.close();
  });

  it('mapea los errores de dominio sin filtrar detalles internos', async () => {
    const service = fakeService();
    service.get = vi.fn(async () => {
      throw new PlayerInstitutionError('institution_not_found', 'no existe', 404);
    });
    const app = build(service);
    const response = await app.inject({
      method: 'GET',
      url: `/worlds/cuba/player-institutions/${INSTITUTION_ID}`,
      headers: auth,
    });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'institution_not_found' });
    await app.close();
  });

  it.each([
    `${INSTITUTION_ID}/archive`,
    `me/invitations/${INVITATION_ID}/accept`,
    `me/invitations/${INVITATION_ID}/decline`,
  ])('rechaza identidad inyectada en %s', async (path) => {
    const service = fakeService();
    const app = build(service);
    try {
      const args = {
        method: 'POST' as const,
        url: '/worlds/cuba/player-institutions/' + path,
        headers: { ...auth, 'idempotency-key': 'spoof-check' },
      };
      expect(
        (await app.inject({ ...args, payload: { characterId: CHARACTER_B } })).statusCode,
      ).toBe(400);
      expect(service.archive).not.toHaveBeenCalled();
      expect(service.respondInvitation).not.toHaveBeenCalled();
      expect((await app.inject({ ...args, payload: {} })).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
  it('responde invitaciones con el personaje de la sesión', async () => {
    const service = fakeService();
    const app = build(service);
    const response = await app.inject({
      method: 'POST',
      url: `/worlds/cuba/player-institutions/me/invitations/${INVITATION_ID}/accept`,
      headers: { ...auth, 'idempotency-key': 'accept-key' },
    });
    expect(response.statusCode).toBe(200);
    expect(service.respondInvitation).toHaveBeenCalledWith(
      'cuba',
      CHARACTER_A,
      INVITATION_ID,
      'accept',
      expect.any(Function),
      'accept-key',
    );
    await app.close();
  });
});
