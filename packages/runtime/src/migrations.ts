/**
 * Migraciones versionadas y verificadas (P1).
 *
 * Contrato:
 * - **Ejecución explícita**: las migraciones no se aplican al arrancar cada
 *   réplica de la API. Se lanzan con `npm run migrate -- --apply` durante mantenimiento.
 * - **Historial con checksum**: cada migración aplicada queda en
 *   `schema_migrations` con el SHA-256 exacto del SQL ejecutado. Si el archivo
 *   cambia después, la siguiente ejecución falla: nunca se aplica en silencio
 *   un esquema distinto al registrado.
 * - **Advisory lock**: dos ejecuciones simultáneas no se pisan; la segunda
 *   espera y encuentra el trabajo hecho.
 * - **Detección de duplicados y de huecos**: dos archivos con la misma versión,
 *   una migración aplicada que ya no existe en disco, o una versión nueva
 *   menor que la última aplicada son errores, no advertencias.
 * - **Secuencia contigua**: la numeración debe empezar en `0001` y no dejar
 *   huecos (`0001`, `0002`, `0003`…). Un salto como `0001` → `0003` casi siempre
 *   significa un archivo perdido; se rechaza en lugar de aplicar un historial
 *   que nadie puede reconstruir.
 *
 * Las migraciones son SQL expand-only: no se reescribe una ya publicada.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Clave del advisory lock. Estable en el tiempo: cambiarla permitiría dos runners. */
export const MIGRATION_LOCK_KEY = 0x6e656d65; // "neme" en ASCII: clave estable del advisory lock
export const MIGRATIONS_TABLE = 'schema_migrations';

export interface MigrationFile {
  /** Versión de cuatro dígitos, p. ej. `0003`. */
  readonly version: string;
  /** Nombre completo del archivo, p. ej. `0003_player_state.sql`. */
  readonly name: string;
  readonly sql: string;
  readonly checksum: string;
}

/** Identidad mínima que un servicio necesita para verificar el esquema. */
export interface MigrationIdentity {
  readonly version: string;
  readonly name: string;
  readonly checksum: string;
}

/**
 * Control de transacciones prohibido dentro de un archivo de migración.
 *
 * La única autoridad transaccional es `runMigrations()`. Si un archivo
 * ejecutara su propio `BEGIN`/`COMMIT`, el `COMMIT` cerraría la transacción
 * externa **antes** de registrar el checksum en `schema_migrations`: el
 * historial podría quedar vacío con el DDL ya aplicado, o al revés. Por eso
 * el parseo rechaza estos comandos en vez de confiar en la disciplina del
 * autor de la migración.
 */
const TRANSACTION_CONTROL =
  /(?:^|;)\s*(BEGIN|START\s+TRANSACTION|COMMIT|ROLLBACK|END|SAVEPOINT\s+[A-Za-z0-9_]+|RELEASE\s+SAVEPOINT\s+[A-Za-z0-9_]+)\s*(?:;|$)/i;

/**
 * Elimina comentarios y literales (incluidos bloques `$tag$…$tag$`) para que
 * la detección no confunda texto documental ni código PL/pgSQL con comandos
 * transaccionales de nivel superior.
 */
function stripCommentsAndLiterals(sql: string): string {
  return sql
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)?\$[\s\S]*?\$\1\$/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .replace(/'(?:[^']|'')*'/g, " '' ");
}

export function assertNoTransactionControl(name: string, sql: string): void {
  if (TRANSACTION_CONTROL.test(stripCommentsAndLiterals(sql))) {
    throw new MigrationError(
      `la migración ${name} contiene control de transacciones (BEGIN/COMMIT/ROLLBACK/END); ` +
        'solo runMigrations() puede abrir y cerrar la transacción',
    );
  }
}

/** Proyección pública del historial esperado, compartida con `/ready`. */
export function migrationIdentities(files: readonly MigrationFile[]): MigrationIdentity[] {
  return files.map((file) => ({
    version: file.version,
    name: file.name,
    checksum: file.checksum,
  }));
}

export interface AppliedMigration {
  readonly version: string;
  readonly name: string;
  readonly checksum: string;
}

export interface MigrationClient {
  query(text: string, params?: readonly unknown[]): Promise<{ rows: readonly unknown[] }>;
  exec?(text: string): Promise<void>;
}

export interface MigrationReport {
  readonly applied: readonly string[];
  readonly alreadyApplied: readonly string[];
  readonly pending: readonly string[];
  readonly dryRun: boolean;
}

export class MigrationError extends Error {
  override readonly name: string = 'MigrationError';
}

const FILE_PATTERN = /^(\d{4})_[a-z0-9_]+\.sql$/;

export function checksumOf(sql: string): string {
  return createHash('sha256').update(sql, 'utf8').digest('hex');
}

/**
 * Valida y ordena las migraciones en memoria. Separa el parseo del acceso a
 * disco para poder probar duplicados y huecos sin un sistema de archivos.
 */
export function parseMigrations(files: readonly { name: string; sql: string }[]): MigrationFile[] {
  const migrations: MigrationFile[] = [];
  const seen = new Map<string, string>();

  for (const file of files) {
    const match = FILE_PATTERN.exec(file.name);
    if (!match) {
      throw new MigrationError(
        `nombre de migración inválido: ${file.name} (se esperaba NNNN_nombre.sql)`,
      );
    }
    const version = match[1] ?? '';
    const previous = seen.get(version);
    if (previous !== undefined) {
      throw new MigrationError(
        `versión de migración duplicada ${version}: ${previous} y ${file.name}`,
      );
    }
    if (file.sql.trim().length === 0) {
      throw new MigrationError(`la migración ${file.name} está vacía`);
    }
    assertNoTransactionControl(file.name, file.sql);
    seen.set(version, file.name);
    migrations.push({
      version,
      name: file.name,
      sql: file.sql,
      checksum: checksumOf(file.sql),
    });
  }

  migrations.sort((a, b) => (a.version < b.version ? -1 : a.version > b.version ? 1 : 0));

  // Política de versiones: contigua desde 0001. Un hueco no se tolera porque
  // el historial aplicado quedaría ambiguo (¿falta un archivo o se saltó una
  // versión a propósito?) y `schema_migrations` no puede demostrarlo después.
  for (const [index, migration] of migrations.entries()) {
    const expected = String(index + 1).padStart(4, '0');
    if (migration.version !== expected) {
      throw new MigrationError(
        `secuencia de migraciones incompleta: se esperaba ${expected} y aparece ` +
          `${migration.version} (${migration.name})`,
      );
    }
  }

  return migrations;
}

/** Lee `db/migrations` y devuelve las migraciones validadas en orden. */
export function loadMigrations(directory: string): MigrationFile[] {
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch (error) {
    throw new MigrationError(
      `no se pudo leer el directorio de migraciones ${directory}: ${String(error)}`,
    );
  }
  const sqlFiles = entries.filter((name) => name.endsWith('.sql'));
  const files = sqlFiles.map((name) => ({
    name,
    sql: readFileSync(path.join(directory, name), 'utf8'),
  }));
  return parseMigrations(files);
}

interface AppliedRow {
  version: unknown;
  name: unknown;
  checksum: unknown;
}

async function readApplied(client: MigrationClient): Promise<AppliedMigration[]> {
  const result = await client.query(
    `SELECT version, name, checksum FROM ${MIGRATIONS_TABLE} ORDER BY version`,
  );
  return (result.rows as AppliedRow[]).map((row) => ({
    version: String(row.version),
    name: String(row.name),
    checksum: String(row.checksum),
  }));
}

async function ensureHistoryTable(client: MigrationClient): Promise<void> {
  await client.query(
    `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
       version      text        PRIMARY KEY,
       name         text        NOT NULL CHECK (length(name) > 0),
       checksum     char(64)    NOT NULL,
       applied_at   timestamptz NOT NULL DEFAULT now(),
       duration_ms  integer     NOT NULL CHECK (duration_ms >= 0)
     )`,
  );
}

/**
 * Comprueba el historial contra los archivos. Devuelve las pendientes y lanza
 * si el estado es incoherente.
 */
export function planMigrations(
  files: readonly MigrationFile[],
  applied: readonly AppliedMigration[],
): { pending: MigrationFile[]; alreadyApplied: string[] } {
  const byVersion = new Map(files.map((file) => [file.version, file]));
  const appliedVersions = applied.map((row) => row.version);

  for (const row of applied) {
    const file = byVersion.get(row.version);
    if (file === undefined) {
      throw new MigrationError(
        `la migración ${row.version} (${row.name}) está aplicada pero no existe en el repositorio`,
      );
    }
    if (file.name !== row.name) {
      throw new MigrationError(
        `nombre distinto para la migración ${row.version}: aplicada ${row.name}, en disco ${file.name}`,
      );
    }
    if (file.checksum !== row.checksum) {
      throw new MigrationError(
        `checksum distinto para la migración ${row.name}: aplicada ${row.checksum.slice(0, 12)}…, ` +
          `en disco ${file.checksum.slice(0, 12)}…`,
      );
    }
  }

  const lastApplied = appliedVersions.at(-1);
  const pending = files.filter((file) => !appliedVersions.includes(file.version));

  if (lastApplied !== undefined) {
    for (const file of pending) {
      if (file.version < lastApplied) {
        throw new MigrationError(
          `la migración ${file.name} es anterior a la última aplicada (${lastApplied})`,
        );
      }
    }
  }

  return { pending, alreadyApplied: appliedVersions };
}

/** Una sola lectura sobre la base de la API. Sin inicialización, lock ni DDL. */
export async function verifySchema(
  client: MigrationClient,
  files: readonly MigrationFile[],
): Promise<void> {
  if (!files.length) throw new MigrationError('manifiesto vacío');
  const applied = await readApplied(client);
  const { pending } = planMigrations(files, applied);
  if (pending.length)
    throw new MigrationError(
      `${pending[0]?.version} requiere un corte de mantenimiento: esquema pendiente`,
    );
  if (applied.length !== files.length) throw new MigrationError('historial duplicado');
}

export interface RunMigrationsOptions {
  /** Solo informa; no toma lock ni escribe. */
  readonly dryRun?: boolean;
  /** Clave del advisory lock (inyectable en pruebas). */
  readonly lockKey?: number;
  /** Solo verificación; también para consumidores anteriores del runtime. */
  readonly serviceStartup?: boolean;
  /** Preparación explícita de catálogo, exclusivamente en una instalación nueva. */
  readonly freshFoodBootstrap?: boolean;
  readonly resumeFoodBootstrap?: boolean;
}

/**
 * Aplica las migraciones pendientes con un advisory lock de sesión.
 *
 * El cliente debe ser una **conexión dedicada**: el lock es de sesión y se
 * libera en el mismo cliente que lo tomó.
 */
export async function runMigrations(
  client: MigrationClient,
  files: readonly MigrationFile[],
  options: RunMigrationsOptions = {},
): Promise<MigrationReport> {
  if (options.serviceStartup) {
    await verifySchema(client, files);
    return { applied: [], alreadyApplied: files.map((f) => f.version), pending: [], dryRun: true };
  }
  const dryRun = options.dryRun === true;
  const lockKey = options.lockKey ?? MIGRATION_LOCK_KEY;

  const checkedPlan = (applied: readonly AppliedMigration[]) => {
    const plan = planMigrations(files, applied);
    if (
      options.resumeFoodBootstrap &&
      (!applied.length || !plan.pending.some((f) => f.version === '0027'))
    )
      throw new MigrationError('La recuperación requiere un prefijo existente anterior a 0027');
    if (
      options.freshFoodBootstrap &&
      applied.length > 0 &&
      plan.pending.some((file) => file.version === '0027')
    ) {
      throw new MigrationError(
        '0027 requiere un corte de mantenimiento: detener todos los escritores antiguos y ejecutar la migración explícita antes de iniciar el servicio',
      );
    }
    return plan;
  };

  if (dryRun) {
    // Un dry-run **no escribe**: ni siquiera crea la tabla de historial. Solo
    // informa de lo que haría, que es lo que se espera de una simulación.
    const exists = await client.query(`SELECT to_regclass($1) IS NOT NULL AS exists`, [
      `public.${MIGRATIONS_TABLE}`,
    ]);
    const applied =
      (exists.rows[0] as { exists?: boolean } | undefined)?.exists === true
        ? await readApplied(client)
        : [];
    const plan = checkedPlan(applied);
    return {
      applied: [],
      alreadyApplied: plan.alreadyApplied,
      pending: plan.pending.map((file) => file.name),
      dryRun: true,
    };
  }

  await client.query('SELECT pg_advisory_lock($1)', [lockKey]);
  try {
    if (!options.resumeFoodBootstrap) await ensureHistoryTable(client);
    const applied = await readApplied(client);
    const plan = checkedPlan(applied);
    const appliedNow: string[] = [];

    for (const file of plan.pending) {
      const startedAt = Date.now();
      await client.query('BEGIN');
      try {
        // 0030 was published with a broad owner_kind selector. Preserve its checksum,
        // but refuse to drop any additional local checks, including concurrent DDL.
        const omega = file.name === '0030_economy_production.sql';
        if (omega) {
          await client.query('LOCK TABLE economy_account IN ACCESS EXCLUSIVE MODE');
          const guards = await client.query(`SELECT conname FROM pg_constraint
            WHERE conrelid = 'economy_account'::regclass AND contype = 'c'
              AND pg_get_constraintdef(oid) LIKE '%owner_kind%'`);
          if (
            guards.rows.length !== 1 ||
            (guards.rows[0] as { conname?: unknown } | undefined)?.conname !==
              'economy_account_owner_kind_check'
          )
            throw new MigrationError(
              '0030: restricción local o inesperada de owner_kind; revisar antes de actualizar',
            );
        }
        if (client.exec) {
          await client.exec(file.sql);
        } else {
          await client.query(file.sql);
        }
        if (omega) {
          // The legacy SQL looks up names globally. A homonym in another schema
          // must not let an incomplete installation enter the migration history.
          const links = await client.query(`SELECT conname FROM pg_constraint
            WHERE conrelid='economy_facility'::regclass AND contype='f'
              AND confrelid='economy_warehouse'::regclass AND convalidated
              AND conname IN ('economy_facility_raw_warehouse_fk','economy_facility_output_warehouse_fk')`);
          if (links.rows.length !== 2)
            throw new MigrationError('0030: faltan referencias de almacenes');
        }
        await client.query(
          `INSERT INTO ${MIGRATIONS_TABLE} (version, name, checksum, duration_ms)
           VALUES ($1, $2, $3, $4)`,
          [file.version, file.name, file.checksum, Math.max(0, Date.now() - startedAt)],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw new MigrationError(`falló la migración ${file.name}: ${String(error)}`);
      }
      appliedNow.push(file.name);
    }

    return {
      applied: appliedNow,
      alreadyApplied: plan.alreadyApplied,
      pending: [],
      dryRun: false,
    };
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [lockKey]).catch(() => undefined);
  }
}
