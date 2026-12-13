/**
 * Crea una cuenta administrativa con MFA.
 *
 * Uso:
 *   ADMIN_PASSWORD='...' ADMIN_SECRET_KEY='...' DATABASE_URL='...' \
 *     node --experimental-strip-types tools/admin/create-admin.ts <usuario> <rol>
 *
 * La contraseña no se pasa por argumentos para que no quede en el historial.
 * El secreto TOTP y los códigos de recuperación se muestran una sola vez.
 */
import { createHash, randomUUID } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { Pool } from 'pg';
import {
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  otpauthUrl,
} from '../../services/api/src/adminCrypto.ts';

const ROLES = ['superadmin', 'moderator', 'editor', 'auditor'] as const;
type Role = (typeof ROLES)[number];

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const username = process.argv[2]?.trim() ?? '';
const role = (process.argv[3] ?? '') as Role;
const password = process.env['ADMIN_PASSWORD'] ?? '';
const databaseUrl = process.env['DATABASE_URL'] ?? '';
const secretKey = process.env['ADMIN_SECRET_KEY'] ?? '';

if (!/^[A-Za-z0-9_.-]{3,64}$/.test(username))
  fail('usuario inválido (3-64: letras, números, . _ -)');
if (!ROLES.includes(role)) fail(`rol inválido; usa uno de: ${ROLES.join(', ')}`);
if (password.length < 12 || password.length > 128)
  fail('ADMIN_PASSWORD debe tener 12-128 caracteres');
if (databaseUrl === '') fail('falta DATABASE_URL');
if (secretKey.length < 32) fail('falta ADMIN_SECRET_KEY (32+ caracteres)');

const pool = new Pool({ connectionString: databaseUrl });
try {
  const totpSecret = generateTotpSecret();
  const recoveryCodes = generateRecoveryCodes();
  const recoveryHashes = recoveryCodes.map((code) =>
    createHash('sha256').update(code.toUpperCase()).digest('hex'),
  );
  await pool.query(
    `INSERT INTO admin_account
       (admin_id, username, username_normalized, password_hash, role,
        totp_secret_encrypted, totp_confirmed_at, recovery_code_hashes)
     VALUES ($1,$2,$3,$4,$5,$6,now(),$7)`,
    [
      randomUUID(),
      username,
      username.toLowerCase(),
      await hash(password, { memoryCost: 19_456, timeCost: 2, parallelism: 1 }),
      role,
      encryptSecret(secretKey, totpSecret),
      recoveryHashes,
    ],
  );
  console.log('Cuenta administrativa creada.');
  console.log(`Usuario: ${username}`);
  console.log(`Rol: ${role}`);
  console.log(`TOTP: ${otpauthUrl(totpSecret, username)}`);
  console.log('Códigos de recuperación (se muestran una sola vez):');
  for (const code of recoveryCodes) console.log(`  ${code}`);
} catch (error) {
  if ((error as { code?: string }).code === '23505') fail('ese usuario ya existe');
  fail((error as Error).message);
} finally {
  await pool.end();
}
