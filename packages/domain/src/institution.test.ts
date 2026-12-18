import { describe, expect, it } from 'vitest';
import {
  INSTITUTION_KINDS,
  INSTITUTION_PERMISSIONS,
  INSTITUTION_ROLE_CATALOG,
  INVITATION_TTL_MS,
  MAX_INSTITUTIONS_PER_CHARACTER,
  MAX_MEMBERS_PER_INSTITUTION,
  InstitutionRuleError,
  assignableInstitutionRoles,
  canAssignInstitutionRole,
  canInviteWithInstitutionRole,
  canManageInstitutionMember,
  hasInstitutionPermission,
  institutionRole,
  institutionDirectoryQuery,
  invitationExpiresAt,
  isInvitationExpired,
  normalizeInstitutionDescription,
  normalizeInstitutionName,
  requireInstitutionRole,
  roleHasPermission,
  slugifyInstitutionName,
  topInstitutionRole,
} from './institution.js';

describe('catálogo de instituciones', () => {
  it('rechaza sustitutos aislados sin rechazar pares válidos', () => {
    expect(institutionDirectoryQuery('A\uD800B')).toBeNull();
    expect(institutionDirectoryQuery('A\uDC00B')).toBeNull();
    expect(institutionDirectoryQuery('🌴'.repeat(60))).toBe('🌴'.repeat(60));
  });
  it('cada tipo tiene roles únicos, rangos válidos y un solo rol superior', () => {
    for (const kind of INSTITUTION_KINDS) {
      const roles = INSTITUTION_ROLE_CATALOG[kind];
      expect(roles.length).toBeGreaterThan(1);
      const keys = new Set(roles.map((role) => role.key));
      expect(keys.size).toBe(roles.length);
      const ranks = roles.map((role) => role.rank);
      expect(new Set(ranks).size).toBe(ranks.length);
      for (const role of roles) {
        expect(role.rank).toBeGreaterThanOrEqual(0);
        expect(role.rank).toBeLessThanOrEqual(100);
        expect(role.displayName.length).toBeGreaterThan(0);
        for (const permission of role.permissions) {
          expect(INSTITUTION_PERMISSIONS).toContain(permission);
        }
      }
      const top = topInstitutionRole(kind);
      expect(top.rank).toBe(Math.max(...ranks));
      expect(top.assignable).toBe(false);
      const expectedKeys = {
        hospital: ['doctor', 'nurse'],
        enterprise: ['manager', 'worker'],
        government: ['clerk'],
        community: ['admin', 'member'],
      };
      expect(
        assignableInstitutionRoles(kind)
          .map((role) => role.key)
          .sort(),
      ).toEqual(expectedKeys[kind]);
      expect(assignableInstitutionRoles(kind).every((role) => role.rank < top.rank)).toBe(true);
    }
  });

  it('el rol superior concentra todos los permisos', () => {
    for (const kind of INSTITUTION_KINDS) {
      const top = topInstitutionRole(kind);
      for (const permission of INSTITUTION_PERMISSIONS) {
        expect(roleHasPermission(top, permission)).toBe(true);
      }
    }
  });

  it('rechaza roles que no pertenecen al tipo', () => {
    expect(institutionRole('hospital', 'owner')).toBeNull();
    expect(() => requireInstitutionRole('hospital', 'owner')).toThrow(InstitutionRuleError);
    expect(() => requireInstitutionRole('hospital', 'nurse')).not.toThrow();
  });

  it('un actor solo gestiona rangos estrictamente menores', () => {
    const owner = requireInstitutionRole('community', 'owner');
    const admin = requireInstitutionRole('community', 'admin');
    const member = requireInstitutionRole('community', 'member');

    expect(canAssignInstitutionRole(owner, admin)).toBe(true);
    expect(canAssignInstitutionRole(admin, member)).toBe(true);
    expect(canAssignInstitutionRole(admin, admin)).toBe(false);
    expect(canAssignInstitutionRole(admin, owner)).toBe(false);
    expect(canAssignInstitutionRole(member, member)).toBe(false);
    const doctor = requireInstitutionRole('hospital', 'doctor');
    const nurse = requireInstitutionRole('hospital', 'nurse');
    expect(canInviteWithInstitutionRole(doctor, nurse)).toBe(true);
    expect(canManageInstitutionMember(doctor, nurse)).toBe(false);
    expect(canManageInstitutionMember(owner, admin)).toBe(true);
    expect(canManageInstitutionMember(admin, owner)).toBe(false);
    expect(canInviteWithInstitutionRole(admin, member)).toBe(true);
    expect(canInviteWithInstitutionRole(member, member)).toBe(false);
  });

  it('el rol superior no se puede asignar por invitación', () => {
    const owner = requireInstitutionRole('enterprise', 'owner');
    const manager = requireInstitutionRole('enterprise', 'manager');
    expect(canAssignInstitutionRole(owner, owner)).toBe(false);
    expect(canInviteWithInstitutionRole(owner, owner)).toBe(false);
    expect(canInviteWithInstitutionRole(owner, manager)).toBe(true);
  });

  it('consulta permisos por tipo y rol', () => {
    expect(hasInstitutionPermission('hospital', 'doctor', 'invite_members')).toBe(true);
    expect(hasInstitutionPermission('hospital', 'nurse', 'invite_members')).toBe(false);
    expect(hasInstitutionPermission('hospital', 'desconocido', 'view_members')).toBe(false);
  });
});

describe('nombre, slug y descripción', () => {
  it('normaliza espacios y acepta acentos', () => {
    expect(normalizeInstitutionName('  Bodega   Central  ')).toBe('Bodega Central');
    expect(normalizeInstitutionName('Cafe\u0301 Ñandú')).toBe('Café Ñandú');
    expect(normalizeInstitutionName('𐐀'.repeat(60))).toBe('𐐀'.repeat(60));
    expect(() => normalizeInstitutionName('𐐀𐐀')).toThrow(InstitutionRuleError);
    expect(normalizeInstitutionName('Café Ñandú')).toBe('Café Ñandú');
    expect(normalizeInstitutionName('Casa de Ana-María')).toBe('Casa de Ana-María');
  });

  it('rechaza nombres vacíos, cortos, largos o con caracteres de control', () => {
    expect(() => normalizeInstitutionName('  ')).toThrow(InstitutionRuleError);
    expect(() => normalizeInstitutionName('ab')).toThrow(InstitutionRuleError);
    expect(() => normalizeInstitutionName('a'.repeat(61))).toThrow(InstitutionRuleError);
    expect(() => normalizeInstitutionName('Casa<script>')).toThrow(InstitutionRuleError);
    expect(() => normalizeInstitutionName('Casa\u0001Central')).toThrow(InstitutionRuleError);
  });

  it('genera un slug estable sin acentos', () => {
    expect(slugifyInstitutionName('Bodega Central')).toBe('bodega-central');
    expect(slugifyInstitutionName('Café Ñandú')).toBe('cafe-nandu');
    expect(slugifyInstitutionName('Casa de Ana-María')).toBe('casa-de-ana-maria');
    expect(slugifyInstitutionName('Bodega Central')).toBe(slugifyInstitutionName('Bodega Central'));
  });

  it('normaliza la descripción y respeta el límite', () => {
    expect(normalizeInstitutionDescription('😀'.repeat(280))).toBe('😀'.repeat(280));
    expect(() => normalizeInstitutionDescription('😀'.repeat(281))).toThrow(InstitutionRuleError);
    expect(() => normalizeInstitutionDescription('a\u0085b')).toThrow(InstitutionRuleError);
    expect(() => normalizeInstitutionDescription('a\ud800b')).toThrow(InstitutionRuleError);
    expect(normalizeInstitutionDescription('  hola  ')).toBe('hola');
    expect(normalizeInstitutionDescription('   ')).toBeNull();
    expect(normalizeInstitutionDescription(undefined)).toBeNull();
    expect(normalizeInstitutionDescription(null)).toBeNull();
    expect(() => normalizeInstitutionDescription('x'.repeat(281))).toThrow(InstitutionRuleError);
    expect(() => normalizeInstitutionDescription('a\u0000b')).toThrow(InstitutionRuleError);
  });
});

describe('invitaciones y límites', () => {
  it('calcula el vencimiento con el reloj recibido', () => {
    expect(invitationExpiresAt(1_000)).toBe(1_000 + INVITATION_TTL_MS);
    expect(() => invitationExpiresAt(1_000, 0.5)).toThrow(InstitutionRuleError);
    expect(() => invitationExpiresAt(1_000, 1.5)).toThrow(InstitutionRuleError);
    expect(invitationExpiresAt(1_000, 1)).toBe(1_001);
    expect(invitationExpiresAt(1_000, 5_000)).toBe(6_000);
    expect(invitationExpiresAt(8_640_000_000_000_000 - 1, 1)).toBe(8_640_000_000_000_000);
    expect(() => invitationExpiresAt(8_640_000_000_000_000, 1)).toThrow(InstitutionRuleError);
    expect(() => invitationExpiresAt(1e308, 1e308)).toThrow(InstitutionRuleError);
    expect(() => invitationExpiresAt(-1)).toThrow(InstitutionRuleError);
    expect(() => invitationExpiresAt(1_000, 0)).toThrow(InstitutionRuleError);
  });

  it('una invitación vence en el instante exacto', () => {
    expect(isInvitationExpired(2_000, 1_999)).toBe(false);
    expect(isInvitationExpired(2_000, 2_000)).toBe(true);
    expect(isInvitationExpired(2_000, 2_001)).toBe(true);
  });

  it('los límites son explícitos y positivos', () => {
    expect(MAX_INSTITUTIONS_PER_CHARACTER).toBeGreaterThan(0);
    expect(MAX_MEMBERS_PER_INSTITUTION).toBeGreaterThan(0);
  });

  it('es determinista: las mismas entradas producen las mismas salidas', () => {
    const first = {
      name: normalizeInstitutionName('Bodega Central'),
      slug: slugifyInstitutionName('Bodega Central'),
      expiresAt: invitationExpiresAt(1_000),
    };
    const second = {
      name: normalizeInstitutionName('Bodega Central'),
      slug: slugifyInstitutionName('Bodega Central'),
      expiresAt: invitationExpiresAt(1_000),
    };
    expect(second).toEqual(first);
  });
});
