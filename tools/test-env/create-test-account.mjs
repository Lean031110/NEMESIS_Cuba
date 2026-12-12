/**
 * Crea o repara una cuenta sintética verificada en un entorno de pruebas.
 * Nunca debe ejecutarse contra producción.
 *
 *   ALLOW_TEST_ACCOUNT=yes TEST_ACCOUNT_CONFIRM_HOST=<host de la URL> \
 *     DATABASE_URL=postgres://… TEST_USERNAME=qa_test \
 *     TEST_EMAIL=qa@example.test TEST_PASSWORD=… \
 *     node tools/test-env/create-test-account.mjs
 */
import { createPgPool } from '../../packages/runtime/dist/index.js';
import {
  IdentityStore,
  hashPassword,
  normalizeEmail,
  normalizeUsername,
} from '../../services/api/dist/auth.js';

const allow = process.env['ALLOW_TEST_ACCOUNT'] === 'yes';
const nodeEnv = process.env['NODE_ENV'] ?? 'development';
const databaseUrl = process.env['DATABASE_URL'] ?? '';
const username = (process.env['TEST_USERNAME'] ?? '').trim();
const email = (process.env['TEST_EMAIL'] ?? '').trim();
const password = process.env['TEST_PASSWORD'] ?? '';
const worldId = (process.env['WORLD_ID'] ?? 'cuba-dev').trim();
const confirmHost = (process.env['TEST_ACCOUNT_CONFIRM_HOST'] ?? '').trim();
let targetHost = '';
try {
  targetHost = databaseUrl === '' ? '' : new URL(databaseUrl).hostname;
} catch {
  console.error('DATABASE_URL no es una URL válida.');
  process.exit(2);
}

if (!allow || nodeEnv === 'production') {
  console.error('Rechazado: usa ALLOW_TEST_ACCOUNT=yes y NODE_ENV distinto de production.');
  process.exit(2);
}
if (databaseUrl === '' || username === '' || email === '' || password.length < 12) {
  console.error('Faltan DATABASE_URL, TEST_USERNAME, TEST_EMAIL o TEST_PASSWORD (12+).');
  process.exit(2);
}
if (targetHost === '' || confirmHost !== targetHost) {
  console.error(
    `Rechazado: TEST_ACCOUNT_CONFIRM_HOST debe coincidir con el host de DATABASE_URL (${targetHost || 'inválido'}).`,
  );
  process.exit(2);
}

const pool = createPgPool({ connectionString: databaseUrl, maxConnections: 1 });
const store = new IdentityStore(pool);

try {
  const passwordHash = await hashPassword(password);
  const registered = await store.register({ username, email, password: passwordHash, worldId });
  if (!registered.ok) {
    const existing = await pool.query(
      `SELECT account_id FROM account
        WHERE username_normalized = $1 AND email_normalized = $2
        LIMIT 1`,
      [normalizeUsername(username), normalizeEmail(email)],
    );
    if (existing.rowCount === 0) throw new Error(`registro rechazado: ${registered.reason}`);
    await pool.query(
      `UPDATE account
          SET password_hash = $2, email_verified_at = now(), updated_at = now()
        WHERE account_id = $1`,
      [existing.rows[0].account_id, passwordHash],
    );
  } else {
    await pool.query(
      `UPDATE account SET email_verified_at = now(), updated_at = now() WHERE account_id = $1`,
      [registered.account.accountId],
    );
  }
  console.log(
    JSON.stringify({ result: 'OK', username, email, worldId, host: targetHost, verified: true }),
  );
} finally {
  await pool.end();
}
