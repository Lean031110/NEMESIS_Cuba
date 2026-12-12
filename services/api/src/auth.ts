/**
 * Identidad propia de NÉMESIS CUBA (P2.1).
 *
 * - Cuenta y personaje son entidades distintas; el `player_id` del movimiento
 *   es el `character_id` del personaje asociado a la cuenta.
 * - Contraseñas con Argon2id (m=19 MiB, t=2, p=1; recomendación OWASP actual).
 * - Sesiones administradas por el servidor: token aleatorio de 32 bytes; en
 *   PostgreSQL solo se guarda su SHA-256. Cookie `__Host-`, HttpOnly, Secure,
 *   SameSite=Lax, Path=/, host-only.
 * - CSRF: token por sesión (hash en BD + cookie legible) y comprobación de
 *   `Origin`/`Sec-Fetch-Site` en toda mutación.
 * - Los tokens de verificación y recuperación son de un solo uso, con
 *   expiración y almacenados mediante hash.
 * - Nunca se registra ni se devuelve una contraseña o un token en claro salvo
 *   el token de sesión en su cookie y los tokens de un solo uso en su correo.
 */
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { TEST_ZONE, isOriginTerritoryId, type OriginTerritoryId } from '@nemesis/domain';
import type { PlayerPrincipal, PlayerPrincipalResolver } from './identity.js';
import { renderPasswordResetEmail, renderVerificationEmail } from './emailTemplates.js';

export const SESSION_COOKIE = '__Host-nemesis_session';
export const CSRF_COOKIE = '__Host-nemesis_csrf';
export const SESSION_HEADER = 'x-csrf-token';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,32}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * OWASP Password Storage Cheat Sheet: Argon2id, 19 MiB, t=2, p=1.
 * `@node-rs/argon2` usa Argon2id por defecto (el hash resultante empieza por
 * `$argon2id$`); se hace explícito aquí abajo en los parámetros de coste.
 */
export const ARGON2_OPTIONS = Object.freeze({
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
});

export function validateUsername(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return USERNAME_PATTERN.test(trimmed) ? trimmed : null;
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function validateEmail(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length < 3 || trimmed.length > 254 || !EMAIL_PATTERN.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validatePassword(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  if (value.length < PASSWORD_MIN_LENGTH || value.length > PASSWORD_MAX_LENGTH) {
    return null;
  }
  return value;
}

export function validateFullName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2 || trimmed.length > 120) return null;
  return /^[\p{L}\p{M} .'-]+$/u.test(trimmed) ? trimmed : null;
}

export function validatePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < 7 || trimmed.length > 32) return null;
  if (!/^\+?[0-9][0-9 ()-]{5,30}$/.test(trimmed)) return null;
  return trimmed.replace(/[ ()-]/g, '').length >= 7 ? trimmed : null;
}

export async function hashPassword(password: string): Promise<string> {
  return argonHash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await argonVerify(passwordHash, password, ARGON2_OPTIONS);
  } catch {
    return false;
  }
}

/** Hash de relleno para igualar el coste cuando la cuenta no existe. */
let dummyHash: Promise<string> | null = null;
async function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(24).toString('base64url'));
  return dummyHash;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function randomToken(): { readonly token: string; readonly hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

function sameHex(left: string, right: string): boolean {
  const a = Buffer.from(left.trim(), 'hex');
  const b = Buffer.from(right.trim(), 'hex');
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Correo
// ---------------------------------------------------------------------------

export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html?: string;
}

export interface EmailTransport {
  readonly kind: 'capture' | 'smtp' | 'brevo_api' | 'disabled';
  send(message: EmailMessage): Promise<void>;
}

export class EmailUnavailableError extends Error {
  constructor() {
    super('no hay transportista de correo configurado');
    this.name = 'EmailUnavailableError';
  }
}

/** Captura exclusiva de pruebas: guarda los mensajes para inspeccionarlos. */
export class CaptureEmailTransport implements EmailTransport {
  readonly kind = 'capture' as const;
  readonly messages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.messages.push(message);
  }
}

/** Producción sin transportista: el registro público queda deshabilitado. */
export class DisabledEmailTransport implements EmailTransport {
  readonly kind = 'disabled' as const;

  async send(): Promise<void> {
    throw new EmailUnavailableError();
  }
}

/**
 * Transportista SMTP genérico. No elige proveedor: se configura con `SMTP_URL`
 * (por ejemplo smtp://usuario:clave@host:587). Las credenciales viven en el
 * entorno del despliegue, nunca en el repositorio.
 */
export class SmtpEmailTransport implements EmailTransport {
  readonly kind = 'smtp' as const;
  readonly #send: (message: EmailMessage) => Promise<void>;

  constructor(smtpUrl: string, from: string) {
    this.#send = async (message) => {
      const module = (await import('nodemailer')) as unknown as {
        createTransport: (url: string) => { sendMail: (mail: unknown) => Promise<unknown> };
        default?: {
          createTransport: (url: string) => { sendMail: (mail: unknown) => Promise<unknown> };
        };
      };
      const createTransport = module.createTransport ?? module.default?.createTransport;
      if (typeof createTransport !== 'function') {
        throw new Error('nodemailer no está disponible');
      }
      const transport = createTransport(smtpUrl);
      await transport.sendMail({
        from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        ...(message.html === undefined ? {} : { html: message.html }),
      });
    };
  }

  async send(message: EmailMessage): Promise<void> {
    await this.#send(message);
  }
}

export interface BrevoApiOptions {
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
  readonly endpoint?: string;
}

/**
 * Transportista HTTP de Brevo. Render Free bloquea los puertos SMTP, así que
 * el correo transaccional sale por la API HTTPS con la clave del despliegue.
 * La clave nunca se incluye en mensajes de error ni en logs.
 */
export class BrevoApiEmailTransport implements EmailTransport {
  readonly kind = 'brevo_api' as const;
  readonly #apiKey: string;
  readonly #from: string;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;
  readonly #endpoint: string;

  constructor(apiKey: string, from: string, options: BrevoApiOptions = {}) {
    this.#apiKey = apiKey;
    this.#from = from;
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.#timeoutMs = options.timeoutMs ?? 10_000;
    this.#endpoint = options.endpoint ?? 'https://api.brevo.com/v3/smtp/email';
  }

  async send(message: EmailMessage): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.#timeoutMs);
    try {
      const response = await this.#fetch(this.#endpoint, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'api-key': this.#apiKey,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          sender: { email: this.#from },
          to: [{ email: message.to }],
          subject: message.subject,
          textContent: message.text,
          ...(message.html === undefined ? {} : { htmlContent: message.html }),
        }),
        signal: controller.signal,
      });
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`Brevo rechazó el envío (HTTP ${response.status})`);
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Brevo agotó el tiempo de espera');
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}

// ---------------------------------------------------------------------------
// Configuración y tipos
// ---------------------------------------------------------------------------

export type AuthNodeEnv = 'development' | 'test' | 'staging' | 'production';

export interface AuthConfig {
  readonly nodeEnv: AuthNodeEnv;
  readonly appOrigin: string;
  readonly mail: EmailTransport;
  /** Si es `false`, la cuenta puede entrar sin verificar el correo. */
  readonly emailVerificationRequired?: boolean;
  readonly now: () => Date;
  readonly sessionTtlMs?: number;
  readonly emailTokenTtlMs?: number;
  readonly resetTokenTtlMs?: number;
  /** Mundo del personaje creado al registrarse. El servidor lo inyecta. */
  readonly worldId?: string;
}

export function registrationWorldId(config: AuthConfig): string {
  return config.worldId ?? TEST_ZONE.id;
}

const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1_000;
const DEFAULT_EMAIL_TOKEN_TTL_MS = 24 * 60 * 60 * 1_000;
const DEFAULT_RESET_TOKEN_TTL_MS = 60 * 60 * 1_000;

export interface AccountView {
  readonly accountId: string;
  readonly username: string;
  readonly email: string;
  readonly emailVerified: boolean;
}

export interface PrivateProfileView {
  readonly username: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly fullName: string | null;
  readonly phone: string | null;
}

export interface CharacterView {
  readonly characterId: string;
  readonly name: string;
  readonly worldId: string;
  /** Territorio de origen (primer nivel) o null si aún no se eligió. */
  readonly originTerritoryId: OriginTerritoryId | null;
}

/**
 * Acepta exactamente `{ originTerritoryId }` con un id del catálogo de primer
 * nivel. Cualquier otra forma o un municipio subordinado devuelve null.
 */
export function parseOriginTerritoryBody(
  value: unknown,
): { readonly originTerritoryId: OriginTerritoryId } | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 1 || keys[0] !== 'originTerritoryId') return null;
  const id = record['originTerritoryId'];
  return isOriginTerritoryId(id) ? { originTerritoryId: id } : null;
}

export interface AuthenticatedSession {
  readonly sessionId: string;
  readonly csrfTokenHash: string;
  readonly expiresAt: Date;
  readonly account: AccountView;
  readonly character: CharacterView;
}

interface AccountRow {
  account_id: string;
  username: string;
  email: string;
  password_hash: string;
  email_verified: boolean;
  character_id: string;
  character_name: string;
  world_id: string;
  origin_territory_id: string | null;
}

function accountView(row: AccountRow): AccountView {
  return {
    accountId: row.account_id,
    username: row.username,
    email: row.email,
    emailVerified: row.email_verified,
  };
}

function characterView(row: AccountRow): CharacterView {
  const origin = row.origin_territory_id;
  return {
    characterId: row.character_id,
    name: row.character_name,
    worldId: row.world_id,
    originTerritoryId: isOriginTerritoryId(origin) ? origin : null,
  };
}

// ---------------------------------------------------------------------------
// Almacén
// ---------------------------------------------------------------------------

export interface RegisterInput {
  readonly username: string;
  readonly email: string;
  readonly password: string;
  readonly worldId?: string;
}

export type RegisterResult =
  | { readonly ok: true; readonly account: AccountView; readonly character: CharacterView }
  | { readonly ok: false; readonly reason: 'username_taken' | 'email_taken' };

export class IdentityStore {
  readonly #pool: Pool;

  constructor(pool: Pool) {
    this.#pool = pool;
  }

  async register(input: RegisterInput, _now: Date): Promise<RegisterResult> {
    const client = await this.#pool.connect();
    const accountId = randomUUID();
    const characterId = randomUUID();
    const worldId = input.worldId ?? TEST_ZONE.id;
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO account
           (account_id, username, username_normalized, email, email_normalized, password_hash)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          accountId,
          input.username,
          normalizeUsername(input.username),
          input.email,
          normalizeEmail(input.email),
          input.password,
        ],
      );
      await client.query(
        `INSERT INTO character (character_id, account_id, name, world_id)
         VALUES ($1, $2, $3, $4)`,
        [characterId, accountId, input.username, worldId],
      );
      await client.query('COMMIT');
      return {
        ok: true,
        account: {
          accountId,
          username: input.username,
          email: input.email,
          emailVerified: false,
        },
        character: { characterId, name: input.username, worldId, originTerritoryId: null },
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      const constraint = (error as { constraint?: unknown }).constraint;
      if (constraint === 'account_username_normalized_key') {
        return { ok: false, reason: 'username_taken' };
      }
      if (constraint === 'account_email_normalized_key') {
        return { ok: false, reason: 'email_taken' };
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteAccount(accountId: string): Promise<void> {
    await this.#pool.query('DELETE FROM account WHERE account_id = $1', [accountId]);
  }

  async createVerificationToken(accountId: string, now: Date, ttlMs: number): Promise<string> {
    const { token, hash } = randomToken();
    await this.#pool.query(
      `UPDATE email_verification_token SET used_at = $2
        WHERE account_id = $1 AND used_at IS NULL`,
      [accountId, now],
    );
    await this.#pool.query(
      `INSERT INTO email_verification_token (token_id, account_id, token_hash, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), accountId, hash, now, new Date(now.getTime() + ttlMs)],
    );
    return token;
  }

  async verifyEmail(token: string, now: Date): Promise<boolean> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<{ account_id: string }>(
        `UPDATE email_verification_token
            SET used_at = $2
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
          RETURNING account_id`,
        [hashToken(token), now],
      );
      const row = result.rows[0];
      if (row === undefined) {
        await client.query('ROLLBACK');
        return false;
      }
      await client.query(
        `UPDATE account
            SET email_verified_at = COALESCE(email_verified_at, $2), updated_at = $2
          WHERE account_id = $1`,
        [row.account_id, now],
      );
      await client.query(
        `UPDATE email_verification_token SET used_at = $2
          WHERE account_id = $1 AND used_at IS NULL`,
        [row.account_id, now],
      );
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async findAccountByEmail(
    email: string,
  ): Promise<{ accountId: string; verified: boolean } | null> {
    const result = await this.#pool.query<{ account_id: string; email_verified: boolean }>(
      `SELECT account_id, email_verified_at IS NOT NULL AS email_verified
         FROM account WHERE email_normalized = $1`,
      [normalizeEmail(email)],
    );
    const row = result.rows[0];
    return row === undefined ? null : { accountId: row.account_id, verified: row.email_verified };
  }

  async findAccountByIdentifier(identifier: string): Promise<AccountRow | null> {
    const normalized = identifier.trim().toLowerCase();
    const result = await this.#pool.query<AccountRow>(
      `SELECT a.account_id, a.username, a.email, a.password_hash,
              a.email_verified_at IS NOT NULL AS email_verified,
              c.character_id, c.name AS character_name, c.world_id,
              c.origin_territory_id
         FROM account a
         JOIN character c ON c.account_id = a.account_id
        WHERE a.username_normalized = $1 OR a.email_normalized = $1`,
      [normalized],
    );
    return result.rows[0] ?? null;
  }

  async passwordHashOf(identifier: string): Promise<string> {
    const normalised = identifier.trim().toLowerCase();
    const result = await this.#pool.query<{ password_hash: string }>(
      `SELECT password_hash FROM account
        WHERE username_normalized = $1 OR email_normalized = $1`,
      [normalised],
    );
    return result.rows[0]?.password_hash ?? (await dummyPasswordHash());
  }

  async createSession(
    accountId: string,
    characterId: string,
    now: Date,
    ttlMs: number,
    previousToken: string | null,
  ): Promise<{ token: string; csrfToken: string; expiresAt: Date }> {
    const sessionToken = randomToken();
    const csrf = randomToken();
    const expiresAt = new Date(now.getTime() + ttlMs);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      if (previousToken !== null) {
        await client.query(
          `UPDATE player_session SET revoked_at = $2
            WHERE token_hash = $1 AND revoked_at IS NULL`,
          [hashToken(previousToken), now],
        );
      }
      await client.query(
        `INSERT INTO player_session
           (session_id, account_id, character_id, token_hash, csrf_token_hash,
            created_at, last_seen_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $6, $7)`,
        [randomUUID(), accountId, characterId, sessionToken.hash, csrf.hash, now, expiresAt],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return { token: sessionToken.token, csrfToken: csrf.token, expiresAt };
  }

  async getSession(token: string, now: Date): Promise<AuthenticatedSession | null> {
    const result = await this.#pool.query<{
      session_id: string;
      csrf_token_hash: string;
      expires_at: Date;
      account_id: string;
      username: string;
      email: string;
      email_verified: boolean;
      character_id: string;
      character_name: string;
      world_id: string;
      origin_territory_id: string | null;
    }>(
      `SELECT s.session_id, s.csrf_token_hash, s.expires_at,
              a.account_id, a.username, a.email,
              a.email_verified_at IS NOT NULL AS email_verified,
              c.character_id, c.name AS character_name, c.world_id,
              c.origin_territory_id
         FROM player_session s
         JOIN account a ON a.account_id = s.account_id
         JOIN character c ON c.character_id = s.character_id
        WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > $2`,
      [hashToken(token), now],
    );
    const row = result.rows[0];
    if (row === undefined) {
      return null;
    }
    await this.#pool.query(`UPDATE player_session SET last_seen_at = $2 WHERE session_id = $1`, [
      row.session_id,
      now,
    ]);
    return {
      sessionId: row.session_id,
      csrfTokenHash: row.csrf_token_hash,
      expiresAt: row.expires_at,
      account: {
        accountId: row.account_id,
        username: row.username,
        email: row.email,
        emailVerified: row.email_verified,
      },
      character: {
        characterId: row.character_id,
        name: row.character_name,
        worldId: row.world_id,
        originTerritoryId: isOriginTerritoryId(row.origin_territory_id)
          ? row.origin_territory_id
          : null,
      },
    };
  }

  async getCharacterOrigin(
    characterId: string,
  ): Promise<{ characterId: string; originTerritoryId: string | null } | null> {
    const result = await this.#pool.query<{
      character_id: string;
      origin_territory_id: string | null;
    }>('SELECT character_id, origin_territory_id FROM character WHERE character_id = $1', [
      characterId,
    ]);
    const row = result.rows[0];
    return row === undefined
      ? null
      : {
          characterId: row.character_id,
          originTerritoryId: isOriginTerritoryId(row.origin_territory_id)
            ? row.origin_territory_id
            : null,
        };
  }

  /**
   * Establece el origen una sola vez. Es un dato histórico: no se sobrescribe.
   *
   * La condición `origin_territory_id IS NULL` vive en el UPDATE, así que dos
   * solicitudes simultáneas no pueden escribir dos valores distintos: una gana
   * y la otra comprueba el valor ya guardado. Repetir la misma selección es
   * idempotente; un valor distinto devuelve `conflict`.
   */
  async setCharacterOrigin(
    characterId: string,
    originTerritoryId: OriginTerritoryId,
  ): Promise<'set' | 'unchanged' | 'conflict' | 'missing'> {
    const updated = await this.#pool.query(
      `UPDATE character SET origin_territory_id = $2, updated_at = now()
        WHERE character_id = $1 AND origin_territory_id IS NULL`,
      [characterId, originTerritoryId],
    );
    if ((updated.rowCount ?? 0) > 0) return 'set';
    const current = await this.#pool.query<{ origin_territory_id: string | null }>(
      'SELECT origin_territory_id FROM character WHERE character_id = $1',
      [characterId],
    );
    const row = current.rows[0];
    if (row === undefined) return 'missing';
    return row.origin_territory_id === originTerritoryId ? 'unchanged' : 'conflict';
  }

  async getPrivateProfile(accountId: string): Promise<PrivateProfileView | null> {
    const result = await this.#pool.query<{
      username: string;
      email: string;
      email_verified: boolean;
      full_name: string | null;
      phone: string | null;
    }>(
      `SELECT a.username, a.email,
              a.email_verified_at IS NOT NULL AS email_verified,
              p.full_name, p.phone
         FROM account a
         LEFT JOIN account_private_profile p ON p.account_id = a.account_id
        WHERE a.account_id = $1`,
      [accountId],
    );
    const row = result.rows[0];
    if (row === undefined) return null;
    return {
      username: row.username,
      email: row.email,
      emailVerified: row.email_verified,
      fullName: row.full_name,
      phone: row.phone,
    };
  }

  async updatePrivateProfile(
    accountId: string,
    input: { fullName: string | null; phone: string | null },
  ): Promise<PrivateProfileView | null> {
    const result = await this.#pool.query<{ account_id: string }>(
      `INSERT INTO account_private_profile (account_id, full_name, phone, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (account_id) DO UPDATE
          SET full_name = EXCLUDED.full_name,
              phone = EXCLUDED.phone,
              updated_at = now()
       RETURNING account_id`,
      [accountId, input.fullName, input.phone],
    );
    return result.rowCount === 0 ? null : this.getPrivateProfile(accountId);
  }

  async revokeSession(token: string, now: Date): Promise<boolean> {
    const result = await this.#pool.query(
      `UPDATE player_session SET revoked_at = $2
        WHERE token_hash = $1 AND revoked_at IS NULL`,
      [hashToken(token), now],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async revokeAllSessions(accountId: string, now: Date): Promise<void> {
    await this.#pool.query(
      `UPDATE player_session SET revoked_at = $2
        WHERE account_id = $1 AND revoked_at IS NULL`,
      [accountId, now],
    );
  }

  async createResetToken(accountId: string, now: Date, ttlMs: number): Promise<string> {
    const { token, hash } = randomToken();
    await this.#pool.query(
      `UPDATE password_reset_token SET used_at = $2
        WHERE account_id = $1 AND used_at IS NULL`,
      [accountId, now],
    );
    await this.#pool.query(
      `INSERT INTO password_reset_token (token_id, account_id, token_hash, created_at, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), accountId, hash, now, new Date(now.getTime() + ttlMs)],
    );
    return token;
  }

  async resetPassword(token: string, passwordHash: string, now: Date): Promise<boolean> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<{ account_id: string }>(
        `UPDATE password_reset_token SET used_at = $2
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > $2
          RETURNING account_id`,
        [hashToken(token), now],
      );
      const row = result.rows[0];
      if (row === undefined) {
        await client.query('ROLLBACK');
        return false;
      }
      await client.query(
        `UPDATE account SET password_hash = $2, updated_at = $3 WHERE account_id = $1`,
        [row.account_id, passwordHash, now],
      );
      await client.query(
        `UPDATE password_reset_token SET used_at = $2
          WHERE account_id = $1 AND used_at IS NULL`,
        [row.account_id, now],
      );
      await client.query(
        `UPDATE player_session SET revoked_at = $2
          WHERE account_id = $1 AND revoked_at IS NULL`,
        [row.account_id, now],
      );
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async consumeRateLimit(
    scope: string,
    limit: number,
    windowMs: number,
    now: Date,
  ): Promise<boolean> {
    const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
    const result = await this.#pool.query<{ attempts: number }>(
      `INSERT INTO auth_rate_limit (scope, window_start, attempts)
       VALUES ($1, $2, 1)
       ON CONFLICT (scope, window_start)
       DO UPDATE SET attempts = auth_rate_limit.attempts + 1
       RETURNING attempts`,
      [scope, windowStart],
    );
    return (result.rows[0]?.attempts ?? limit + 1) <= limit;
  }
}

// ---------------------------------------------------------------------------
// Cookies, origen y CSRF
// ---------------------------------------------------------------------------

interface CookieOptions {
  readonly maxAgeSeconds: number;
  readonly httpOnly: boolean;
}

function serializeCookie(name: string, value: string, options: CookieOptions): string {
  const parts = [
    `${name}=${value}`,
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
    'Secure',
    'SameSite=Lax',
  ];
  if (options.httpOnly) {
    parts.splice(3, 0, 'HttpOnly');
  }
  return parts.join('; ');
}

function appendCookie(reply: FastifyReply, cookie: string): void {
  const previous = reply.getHeader('set-cookie');
  if (previous === undefined) {
    reply.header('set-cookie', cookie);
    return;
  }
  const list = Array.isArray(previous) ? previous.map(String) : [String(previous)];
  reply.header('set-cookie', [...list, cookie]);
}

export function readCookie(header: string | undefined, name: string): string | null {
  if (typeof header !== 'string' || header.length === 0) {
    return null;
  }
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) {
      continue;
    }
    if (part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }
  return null;
}

export function originAllowed(request: FastifyRequest, config: AuthConfig): boolean {
  const origin = request.headers.origin;
  if (typeof origin === 'string' && origin !== '') {
    if (origin === config.appOrigin) {
      return true;
    }
    if (
      (config.nodeEnv === 'development' || config.nodeEnv === 'test') &&
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin)
    ) {
      return true;
    }
    return false;
  }
  return request.headers['sec-fetch-site'] !== 'cross-site';
}

function csrfHeaderMatches(request: FastifyRequest, hash: string): boolean {
  const header = request.headers[SESSION_HEADER];
  if (typeof header !== 'string' || header.length === 0) {
    return false;
  }
  return sameHex(hashToken(header), hash);
}

function sessionCookie(token: string, maxAgeSeconds: number): string {
  return serializeCookie(SESSION_COOKIE, token, { maxAgeSeconds, httpOnly: true });
}

function csrfCookie(token: string, maxAgeSeconds: number): string {
  return serializeCookie(CSRF_COOKIE, token, { maxAgeSeconds, httpOnly: false });
}

function clearSessionCookies(reply: FastifyReply): void {
  appendCookie(reply, sessionCookie('', 0));
  appendCookie(reply, csrfCookie('', 0));
}

// ---------------------------------------------------------------------------
// Resolver de principal desde la sesión
// ---------------------------------------------------------------------------

export class SessionPrincipalResolver implements PlayerPrincipalResolver {
  readonly #store: IdentityStore;
  readonly #now: () => Date;

  constructor(store: IdentityStore, now: () => Date) {
    this.#store = store;
    this.#now = now;
  }

  async resolve(request: FastifyRequest): Promise<PlayerPrincipal | null> {
    const token = readCookie(request.headers.cookie, SESSION_COOKIE);
    if (token === null || token === '') {
      return null;
    }
    const session = await this.#store.getSession(token, this.#now());
    if (session === null) {
      return null;
    }
    return {
      playerId: session.character.characterId,
      worldIds: [session.character.worldId],
    };
  }
}

// ---------------------------------------------------------------------------
// Rutas
// ---------------------------------------------------------------------------

export interface AuthRouteOptions {
  readonly store: IdentityStore;
  readonly config: AuthConfig;
  /** Se invoca al cerrar sesión para invalidar la presencia de esa sesión. */
  readonly onSessionRevoked?: (sessionId: string) => Promise<void>;
}

type ValidationFailure = {
  readonly ok: false;
  readonly status: number;
  readonly error: string;
};

const INVALID: ValidationFailure = { ok: false, status: 400, error: 'invalid_request' };

function exactBody(body: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return null;
  }
  const record = body as Record<string, unknown>;
  const actual = Object.keys(record).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    return null;
  }
  return record;
}

function clientIp(request: FastifyRequest): string {
  return request.ip.replace(/^::ffff:/, '');
}

function isLoopback(request: FastifyRequest): boolean {
  const ip = clientIp(request);
  return ip === '127.0.0.1' || ip === '::1' || ip === 'localhost';
}

function sessionTtl(config: AuthConfig): number {
  return config.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
}

function emailTtl(config: AuthConfig): number {
  return config.emailTokenTtlMs ?? DEFAULT_EMAIL_TOKEN_TTL_MS;
}

function resetTtl(config: AuthConfig): number {
  return config.resetTokenTtlMs ?? DEFAULT_RESET_TOKEN_TTL_MS;
}

function verificationEmail(config: AuthConfig, to: string, token: string): EmailMessage {
  return {
    to,
    ...renderVerificationEmail(config.appOrigin, token, emailTtl(config)),
  };
}

function resetEmail(config: AuthConfig, to: string, token: string): EmailMessage {
  return {
    to,
    ...renderPasswordResetEmail(config.appOrigin, token, resetTtl(config)),
  };
}

/** Buzón de captura: solo existe en desarrollo y pruebas, nunca en staging ni producción. */
export function testMailboxEnabled(config: Pick<AuthConfig, 'mail' | 'nodeEnv'>): boolean {
  return (
    config.mail.kind === 'capture' &&
    (config.nodeEnv === 'development' || config.nodeEnv === 'test')
  );
}

export function registerAuthRoutes(app: FastifyInstance, options: AuthRouteOptions): void {
  const { store, config } = options;
  const now = (): Date => config.now();

  app.post<{ Body: unknown }>('/auth/register', async (request, reply) => {
    if (!originAllowed(request, config)) {
      return reply.code(403).send({ error: 'forbidden_origin' });
    }
    const verificationRequired = config.emailVerificationRequired ?? true;
    if (verificationRequired && config.mail.kind === 'disabled') {
      return reply.code(503).send({ error: 'email_unavailable' });
    }
    const ip = clientIp(request);
    if (!(await store.consumeRateLimit(`register:ip:${ip}`, 5, 60 * 60 * 1_000, now()))) {
      return reply.code(429).send({ error: 'rate_limited' });
    }
    const body = exactBody(request.body, ['username', 'email', 'password']);
    const username = body === null ? null : validateUsername(body['username']);
    const email = body === null ? null : validateEmail(body['email']);
    const password = body === null ? null : validatePassword(body['password']);
    if (username === null || email === null || password === null) {
      return reply.code(400).send({
        error: 'invalid_request',
        reason: `usuario 3-32 [A-Za-z0-9_], correo válido y contraseña de ${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} caracteres`,
      });
    }

    const passwordHash = await hashPassword(password);
    const registered = await store.register(
      { username, email, password: passwordHash, worldId: registrationWorldId(config) },
      now(),
    );
    if (!registered.ok) {
      return reply.code(409).send({ error: registered.reason });
    }

    if (!verificationRequired) {
      const session = await store.createSession(
        registered.account.accountId,
        registered.character.characterId,
        now(),
        sessionTtl(config),
        null,
      );
      appendCookie(reply, sessionCookie(session.token, sessionTtl(config) / 1_000));
      appendCookie(reply, csrfCookie(session.csrfToken, sessionTtl(config) / 1_000));
      return reply.code(201).send({
        account: registered.account,
        character: registered.character,
        csrfToken: session.csrfToken,
        expiresAt: session.expiresAt.toISOString(),
        verification: { required: false },
      });
    }

    try {
      const token = await store.createVerificationToken(
        registered.account.accountId,
        now(),
        emailTtl(config),
      );
      await config.mail.send(verificationEmail(config, email, token));
    } catch {
      // Sin correo real no se deja una cuenta inutilizable a medias.
      await store.deleteAccount(registered.account.accountId).catch(() => undefined);
      return reply.code(503).send({ error: 'email_unavailable' });
    }

    return reply.code(201).send({
      account: { username: registered.account.username },
      verification: { required: true },
    });
  });

  app.post<{ Body: unknown }>('/auth/verify-email', async (request, reply) => {
    if (!originAllowed(request, config)) {
      return reply.code(403).send({ error: 'forbidden_origin' });
    }
    const ip = clientIp(request);
    if (!(await store.consumeRateLimit(`verify:ip:${ip}`, 20, 15 * 60 * 1_000, now()))) {
      return reply.code(429).send({ error: 'rate_limited' });
    }
    const body = exactBody(request.body, ['token']);
    const token = body?.['token'];
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) {
      return reply.code(400).send({ error: 'invalid_token' });
    }
    const verified = await store.verifyEmail(token, now());
    if (!verified) {
      return reply.code(400).send({ error: 'invalid_token' });
    }
    return reply.send({ verified: true });
  });

  app.post<{ Body: unknown }>('/auth/resend-verification', async (request, reply) => {
    if (!originAllowed(request, config)) {
      return reply.code(403).send({ error: 'forbidden_origin' });
    }
    if (!(config.emailVerificationRequired ?? true)) {
      return reply.code(409).send({ error: 'verification_not_required' });
    }
    if (config.mail.kind === 'disabled') {
      return reply.code(503).send({ error: 'email_unavailable' });
    }
    const body = exactBody(request.body, ['email']);
    const email = body === null ? null : validateEmail(body['email']);
    if (email === null) {
      return reply.code(INVALID.status).send({ error: INVALID.error });
    }
    const ip = clientIp(request);
    const allowed =
      (await store.consumeRateLimit(`resend:ip:${ip}`, 5, 15 * 60 * 1_000, now())) &&
      (await store.consumeRateLimit(
        `resend:email:${normalizeEmail(email)}`,
        3,
        15 * 60 * 1_000,
        now(),
      ));
    if (!allowed) {
      return reply.code(429).send({ error: 'rate_limited' });
    }
    const account = await store.findAccountByEmail(email);
    if (account !== null && !account.verified) {
      const token = await store.createVerificationToken(account.accountId, now(), emailTtl(config));
      await config.mail.send(verificationEmail(config, email, token)).catch(() => undefined);
    }
    // Respuesta uniforme: no revela si la cuenta existe.
    return reply.code(202).send({ status: 'accepted' });
  });

  app.post<{ Body: unknown }>('/auth/login', async (request, reply) => {
    if (!originAllowed(request, config)) {
      return reply.code(403).send({ error: 'forbidden_origin' });
    }
    const body = exactBody(request.body, ['identifier', 'password']);
    const identifier = body?.['identifier'];
    const password = body?.['password'];
    if (
      typeof identifier !== 'string' ||
      identifier.trim().length < 3 ||
      identifier.length > 254 ||
      typeof password !== 'string' ||
      password.length === 0 ||
      password.length > PASSWORD_MAX_LENGTH
    ) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    const ip = clientIp(request);
    const allowed =
      (await store.consumeRateLimit(`login:ip:${ip}`, 20, 15 * 60 * 1_000, now())) &&
      (await store.consumeRateLimit(
        `login:id:${identifier.trim().toLowerCase()}`,
        10,
        15 * 60 * 1_000,
        now(),
      ));
    if (!allowed) {
      return reply.code(429).send({ error: 'rate_limited' });
    }

    const row = await store.findAccountByIdentifier(identifier);
    const passwordHash = row?.password_hash ?? (await store.passwordHashOf(identifier));
    const valid = await verifyPassword(passwordHash, password);
    if (row === null || !valid) {
      return reply.code(401).send({ error: 'invalid_credentials' });
    }
    if ((config.emailVerificationRequired ?? true) && !row.email_verified) {
      return reply.code(403).send({ error: 'email_not_verified' });
    }

    const previous = readCookie(request.headers.cookie, SESSION_COOKIE);
    const session = await store.createSession(
      row.account_id,
      row.character_id,
      now(),
      sessionTtl(config),
      previous,
    );
    appendCookie(reply, sessionCookie(session.token, sessionTtl(config) / 1_000));
    appendCookie(reply, csrfCookie(session.csrfToken, sessionTtl(config) / 1_000));
    return reply.send({
      account: accountView(row),
      character: characterView(row),
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt.toISOString(),
    });
  });

  app.get('/auth/session', async (request, reply) => {
    const token = readCookie(request.headers.cookie, SESSION_COOKIE);
    if (token === null) {
      return reply.code(401).send({ error: 'unauthenticated' });
    }
    const session = await store.getSession(token, now());
    if (session === null) {
      return reply.code(401).send({ error: 'unauthenticated' });
    }
    return reply.send({
      account: session.account,
      character: session.character,
      expiresAt: session.expiresAt.toISOString(),
    });
  });

  app.get('/auth/character/origin', async (request, reply) => {
    const token = readCookie(request.headers.cookie, SESSION_COOKIE);
    if (token === null) return reply.code(401).send({ error: 'unauthenticated' });
    const session = await store.getSession(token, now());
    if (session === null) return reply.code(401).send({ error: 'unauthenticated' });
    const origin = await store.getCharacterOrigin(session.character.characterId);
    if (origin === null) return reply.code(404).send({ error: 'character_not_found' });
    return reply.send(origin);
  });

  app.put<{ Body: unknown }>('/auth/character/origin', async (request, reply) => {
    const token = readCookie(request.headers.cookie, SESSION_COOKIE);
    if (token === null) return reply.code(401).send({ error: 'unauthenticated' });
    const session = await store.getSession(token, now());
    if (session === null) return reply.code(401).send({ error: 'unauthenticated' });
    if (!csrfHeaderMatches(request, session.csrfTokenHash)) {
      return reply.code(403).send({ error: 'invalid_csrf' });
    }
    const body = parseOriginTerritoryBody(request.body);
    if (body === null) {
      return reply.code(400).send({
        error: 'invalid_request',
        reason: 'originTerritoryId debe ser un territorio de primer nivel del catálogo',
      });
    }
    const saved = await store.setCharacterOrigin(
      session.character.characterId,
      body.originTerritoryId,
    );
    if (saved === 'missing') return reply.code(404).send({ error: 'character_not_found' });
    if (saved === 'conflict') {
      return reply.code(409).send({
        error: 'origin_already_set',
        reason: 'el origen ya está establecido y no se puede cambiar desde el juego',
      });
    }
    return reply.send({
      characterId: session.character.characterId,
      originTerritoryId: body.originTerritoryId,
    });
  });

  app.get('/auth/account/private', async (request, reply) => {
    const token = readCookie(request.headers.cookie, SESSION_COOKIE);
    if (token === null) return reply.code(401).send({ error: 'unauthenticated' });
    const session = await store.getSession(token, now());
    if (session === null) return reply.code(401).send({ error: 'unauthenticated' });
    const profile = await store.getPrivateProfile(session.account.accountId);
    if (profile === null) return reply.code(404).send({ error: 'account_not_found' });
    return reply.send(profile);
  });

  app.put<{ Body: unknown }>('/auth/account/private', async (request, reply) => {
    const token = readCookie(request.headers.cookie, SESSION_COOKIE);
    if (token === null) return reply.code(401).send({ error: 'unauthenticated' });
    const session = await store.getSession(token, now());
    if (session === null) return reply.code(401).send({ error: 'unauthenticated' });
    if (!csrfHeaderMatches(request, session.csrfTokenHash)) {
      return reply.code(403).send({ error: 'invalid_csrf' });
    }
    if (
      !(await store.consumeRateLimit(
        `profile:account:${session.account.accountId}`,
        20,
        60 * 60 * 1_000,
        now(),
      ))
    ) {
      return reply.code(429).send({ error: 'rate_limited' });
    }
    const body = exactBody(request.body, ['fullName', 'phone']);
    if (body === null) return reply.code(400).send({ error: 'invalid_request' });
    const rawFullName = body['fullName'] ?? null;
    const rawPhone = body['phone'] ?? null;
    const fullName = rawFullName === null ? null : validateFullName(rawFullName);
    const phone = rawPhone === null ? null : validatePhone(rawPhone);
    if ((rawFullName !== null && fullName === null) || (rawPhone !== null && phone === null)) {
      return reply.code(400).send({
        error: 'invalid_request',
        reason: 'nombre completo (2-120 letras) y teléfono (7-32 caracteres) opcionales',
      });
    }
    const profile = await store.updatePrivateProfile(session.account.accountId, {
      fullName,
      phone,
    });
    if (profile === null) return reply.code(404).send({ error: 'account_not_found' });
    return reply.send(profile);
  });

  app.post('/auth/logout', async (request, reply) => {
    if (!originAllowed(request, config)) {
      return reply.code(403).send({ error: 'forbidden_origin' });
    }
    const token = readCookie(request.headers.cookie, SESSION_COOKIE);
    if (token === null) {
      return reply.code(401).send({ error: 'unauthenticated' });
    }
    const session = await store.getSession(token, now());
    if (session === null) {
      clearSessionCookies(reply);
      return reply.code(401).send({ error: 'unauthenticated' });
    }
    if (!csrfHeaderMatches(request, session.csrfTokenHash)) {
      return reply.code(403).send({ error: 'invalid_csrf' });
    }
    await store.revokeSession(token, now());
    await options.onSessionRevoked?.(session.sessionId).catch(() => undefined);
    clearSessionCookies(reply);
    return reply.code(204).send();
  });

  app.post<{ Body: unknown }>('/auth/password/forgot', async (request, reply) => {
    if (!originAllowed(request, config)) {
      return reply.code(403).send({ error: 'forbidden_origin' });
    }
    if (config.mail.kind === 'disabled') {
      return reply.code(503).send({ error: 'email_unavailable' });
    }
    const body = exactBody(request.body, ['email']);
    const email = body === null ? null : validateEmail(body['email']);
    if (email === null) {
      return reply.code(INVALID.status).send({ error: INVALID.error });
    }
    const ip = clientIp(request);
    const allowed =
      (await store.consumeRateLimit(`forgot:ip:${ip}`, 5, 60 * 60 * 1_000, now())) &&
      (await store.consumeRateLimit(
        `forgot:email:${normalizeEmail(email)}`,
        5,
        60 * 60 * 1_000,
        now(),
      ));
    if (!allowed) {
      return reply.code(429).send({ error: 'rate_limited' });
    }
    const account = await store.findAccountByEmail(email);
    if (account !== null) {
      const token = await store.createResetToken(account.accountId, now(), resetTtl(config));
      await config.mail.send(resetEmail(config, email, token)).catch(() => undefined);
    }
    return reply.code(202).send({ status: 'accepted' });
  });

  app.post<{ Body: unknown }>('/auth/password/reset', async (request, reply) => {
    if (!originAllowed(request, config)) {
      return reply.code(403).send({ error: 'forbidden_origin' });
    }
    const body = exactBody(request.body, ['token', 'password']);
    const token = body?.['token'];
    const password = body === null ? null : validatePassword(body['password']);
    if (typeof token !== 'string' || token.length < 20 || token.length > 200 || password === null) {
      return reply.code(400).send({ error: 'invalid_request' });
    }
    const ip = clientIp(request);
    if (!(await store.consumeRateLimit(`reset:ip:${ip}`, 10, 15 * 60 * 1_000, now()))) {
      return reply.code(429).send({ error: 'rate_limited' });
    }
    const passwordHash = await hashPassword(password);
    const reset = await store.resetPassword(token, passwordHash, now());
    if (!reset) {
      return reply.code(400).send({ error: 'invalid_token' });
    }
    clearSessionCookies(reply);
    return reply.send({ reset: true });
  });

  if (testMailboxEnabled(config)) {
    app.get('/auth/test/mailbox', async (request, reply) => {
      if (!isLoopback(request)) {
        return reply.code(404).send({ error: 'not_found' });
      }
      const transport = config.mail as CaptureEmailTransport;
      return reply.send({ messages: transport.messages });
    });
  }
}

/**
 * Guardia de mutaciones: origen permitido en todo POST/PUT/PATCH/DELETE y CSRF
 * obligatorio cuando hay una sesión por cookie (salvo en las rutas públicas de
 * autenticación, que aún no tienen sesión).
 */
export function registerAuthGuard(app: FastifyInstance, options: AuthRouteOptions): void {
  const { store, config } = options;
  const publicMutations = new Set([
    '/auth/register',
    '/auth/login',
    '/auth/verify-email',
    '/auth/resend-verification',
    '/auth/password/forgot',
    '/auth/password/reset',
  ]);

  app.addHook('onRequest', async (request, reply) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
      return;
    }
    const path = request.url.split('?')[0] ?? request.url;
    // Player institution mutations require an explicit origin, including non-browser clients.
    const route = request.routeOptions.url ?? '';
    const institutions = '/worlds/:worldId/player-institutions';
    const missingOrigin =
      !request.headers.origin && (route === institutions || route.startsWith(institutions + '/'));
    if (missingOrigin || !originAllowed(request, config)) {
      return reply.code(403).send({ error: 'forbidden_origin' });
    }
    if (publicMutations.has(path)) {
      return;
    }
    const token = readCookie(request.headers.cookie, SESSION_COOKIE);
    if (token === null) {
      return;
    }
    const session = await store.getSession(token, config.now());
    if (session === null) {
      return;
    }
    if (!csrfHeaderMatches(request, session.csrfTokenHash)) {
      return reply.code(403).send({ error: 'invalid_csrf' });
    }
  });
}
