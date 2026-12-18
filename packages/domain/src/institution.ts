/**
 * Instituciones y membresías: reglas puras y deterministas.
 *
 * Una institución es una organización persistente de un mundo (hospital,
 * empresa, gobierno o comunidad). Cada tipo tiene un catálogo cerrado de roles
 * con rango y permisos. El rango decide quién puede invitar, cambiar roles o
 * remover a quién: nunca se puede actuar sobre un rol de rango igual o mayor.
 *
 * No hay relojes ni base de datos aquí. Las fechas se calculan con el instante
 * que recibe la función, para que el servidor sea la única autoridad temporal.
 */

export const INSTITUTION_KINDS = ['hospital', 'enterprise', 'government', 'community'] as const;
export type InstitutionKind = (typeof INSTITUTION_KINDS)[number];

export const INSTITUTION_PERMISSIONS = [
  'view_members',
  'invite_members',
  'manage_members',
  'manage_institution',
  'archive_institution',
] as const;
export type InstitutionPermission = (typeof INSTITUTION_PERMISSIONS)[number];

export interface InstitutionRoleDefinition {
  readonly key: string;
  readonly displayName: string;
  /** 0–100. Un rol solo puede actuar sobre rangos estrictamente menores. */
  readonly rank: number;
  readonly permissions: readonly InstitutionPermission[];
  /** `false` para el rol superior: solo lo ostenta quien funda la institución. */
  readonly assignable: boolean;
}

export const MIN_INSTITUTION_NAME_LENGTH = 3;
export const MAX_INSTITUTION_NAME_LENGTH = 60;
export const MAX_INSTITUTION_DESCRIPTION_LENGTH = 280;
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_INSTITUTIONS_PER_CHARACTER = 10;
export const MAX_MEMBERS_PER_INSTITUTION = 200;

export class InstitutionRuleError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'InstitutionRuleError';
    this.code = code;
  }
}

function role(
  key: string,
  displayName: string,
  rank: number,
  permissions: readonly InstitutionPermission[],
  assignable: boolean,
): InstitutionRoleDefinition {
  return Object.freeze({
    key,
    displayName,
    rank,
    permissions: Object.freeze([...permissions]),
    assignable,
  });
}

const ALL: readonly InstitutionPermission[] = INSTITUTION_PERMISSIONS;

/**
 * Catálogo cerrado por tipo. El rol de mayor rango no es asignable: se otorga
 * al fundador y no se puede repartir por invitación.
 */
export const INSTITUTION_ROLE_CATALOG: Readonly<
  Record<InstitutionKind, readonly InstitutionRoleDefinition[]>
> = Object.freeze({
  hospital: Object.freeze([
    role('director', 'Director/a', 100, ALL, false),
    role('doctor', 'Médico/a', 60, ['view_members', 'invite_members'], true),
    role('nurse', 'Enfermero/a', 40, ['view_members'], true),
  ]),
  enterprise: Object.freeze([
    role('owner', 'Dueño/a', 100, ALL, false),
    role('manager', 'Gerente', 70, ['view_members', 'invite_members', 'manage_members'], true),
    role('worker', 'Trabajador/a', 30, ['view_members'], true),
  ]),
  government: Object.freeze([
    role('official', 'Funcionario/a', 100, ALL, false),
    role('clerk', 'Oficinista', 50, ['view_members'], true),
  ]),
  community: Object.freeze([
    role('owner', 'Presidente/a', 100, ALL, false),
    role(
      'admin',
      'Administrador/a',
      70,
      ['view_members', 'invite_members', 'manage_members'],
      true,
    ),
    role('member', 'Miembro', 20, ['view_members'], true),
  ]),
});

export function isInstitutionKind(value: unknown): value is InstitutionKind {
  return typeof value === 'string' && (INSTITUTION_KINDS as readonly string[]).includes(value);
}

export function institutionRoles(kind: InstitutionKind): readonly InstitutionRoleDefinition[] {
  return INSTITUTION_ROLE_CATALOG[kind];
}

export function institutionRole(
  kind: InstitutionKind,
  key: string,
): InstitutionRoleDefinition | null {
  return INSTITUTION_ROLE_CATALOG[kind].find((candidate) => candidate.key === key) ?? null;
}

export function requireInstitutionRole(
  kind: InstitutionKind,
  key: string,
): InstitutionRoleDefinition {
  const found = institutionRole(kind, key);
  if (found === null) {
    throw new InstitutionRuleError('invalid_role', `el rol ${key} no existe para ${kind}`);
  }
  return found;
}

export function topInstitutionRole(kind: InstitutionKind): InstitutionRoleDefinition {
  const roles = institutionRoles(kind);
  let top = roles[0];
  if (top === undefined) {
    throw new InstitutionRuleError('invalid_kind', `el tipo ${kind} no tiene roles`);
  }
  for (const candidate of roles) {
    if (candidate.rank > top.rank) top = candidate;
  }
  return top;
}

export function assignableInstitutionRoles(
  kind: InstitutionKind,
): readonly InstitutionRoleDefinition[] {
  return institutionRoles(kind).filter((candidate) => candidate.assignable);
}

export function roleHasPermission(
  roleDefinition: InstitutionRoleDefinition,
  permission: InstitutionPermission,
): boolean {
  return roleDefinition.permissions.includes(permission);
}

export function hasInstitutionPermission(
  kind: InstitutionKind,
  key: string,
  permission: InstitutionPermission,
): boolean {
  const found = institutionRole(kind, key);
  return found !== null && roleHasPermission(found, permission);
}

/** Un actor puede asignar un rol si tiene `manage_members` y el destino es menor. */
export function canAssignInstitutionRole(
  actor: InstitutionRoleDefinition,
  target: InstitutionRoleDefinition,
): boolean {
  return (
    roleHasPermission(actor, 'manage_members') && target.assignable && target.rank < actor.rank
  );
}

/** Un actor puede gestionar (cambiar rol o remover) a un miembro de rango menor. */
export function canManageInstitutionMember(
  actor: InstitutionRoleDefinition,
  target: InstitutionRoleDefinition,
): boolean {
  return roleHasPermission(actor, 'manage_members') && target.rank < actor.rank;
}

/** Un actor puede invitar con un rol si tiene `invite_members` y el rol es menor. */
export function canInviteWithInstitutionRole(
  actor: InstitutionRoleDefinition,
  target: InstitutionRoleDefinition,
): boolean {
  return (
    roleHasPermission(actor, 'invite_members') && target.assignable && target.rank < actor.rank
  );
}

/** Normalized literal directory filter. Null means the value cannot be searched. */
export function institutionDirectoryQuery(raw: unknown): string | null {
  if (raw === undefined) return '';
  if (typeof raw !== 'string' || /[\uD800-\uDFFF]/u.test(raw) || raw.includes('\0')) return null;
  const text = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  return [...text].length <= 60 ? text : null;
}

const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} .'’()_-]*$/u;

export function normalizeInstitutionName(raw: string): string {
  if (typeof raw !== 'string') {
    throw new InstitutionRuleError('invalid_name', 'el nombre debe ser texto');
  }
  const collapsed = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  const length = [...collapsed].length;
  if (length < MIN_INSTITUTION_NAME_LENGTH) {
    throw new InstitutionRuleError(
      'invalid_name',
      `el nombre debe tener al menos ${MIN_INSTITUTION_NAME_LENGTH} caracteres`,
    );
  }
  if (length > MAX_INSTITUTION_NAME_LENGTH) {
    throw new InstitutionRuleError(
      'invalid_name',
      `el nombre no puede superar ${MAX_INSTITUTION_NAME_LENGTH} caracteres`,
    );
  }
  if (!NAME_PATTERN.test(collapsed)) {
    throw new InstitutionRuleError('invalid_name', 'el nombre contiene caracteres no permitidos');
  }
  return collapsed;
}

export function slugifyInstitutionName(name: string, fallbackId?: string): string {
  const normalized = normalizeInstitutionName(name);
  const withoutMarks = normalized.normalize('NFD').replace(/\p{M}+/gu, '');
  const slug = withoutMarks
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_INSTITUTION_NAME_LENGTH);
  if (slug.length < 2) {
    if (fallbackId && /^[0-9a-f-]{36}$/.test(fallbackId)) return `inst-${fallbackId}`;
    throw new InstitutionRuleError('invalid_name', 'el nombre no produce un identificador válido');
  }
  return slug;
}

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 || (code >= 127 && code <= 159)) return true;
  }
  return false;
}

export function normalizeInstitutionDescription(raw: string | null | undefined): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new InstitutionRuleError('invalid_description', 'la descripción debe ser texto');
  }
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if ([...trimmed].length > MAX_INSTITUTION_DESCRIPTION_LENGTH) {
    throw new InstitutionRuleError(
      'invalid_description',
      `la descripción no puede superar ${MAX_INSTITUTION_DESCRIPTION_LENGTH} caracteres`,
    );
  }
  if (hasControlCharacter(trimmed) || /\p{Cs}/u.test(trimmed)) {
    throw new InstitutionRuleError('invalid_description', 'la descripción contiene control');
  }
  return trimmed;
}

export function invitationExpiresAt(nowMs: number, ttlMs: number = INVITATION_TTL_MS): number {
  if (!Number.isFinite(nowMs) || nowMs < 0) {
    throw new InstitutionRuleError('invalid_time', 'el instante debe ser finito y no negativo');
  }
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
    throw new InstitutionRuleError(
      'invalid_time',
      'el plazo debe ser un entero positivo de milisegundos',
    );
  }
  const expires = new Date(nowMs + ttlMs).getTime();
  if (!Number.isFinite(expires) || expires <= nowMs)
    throw new InstitutionRuleError('invalid_time', 'el vencimiento excede el intervalo de fechas');
  return expires;
}

export function isInvitationExpired(expiresAtMs: number, nowMs: number): boolean {
  return nowMs >= expiresAtMs;
}
