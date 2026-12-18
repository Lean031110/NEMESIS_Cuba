/**
 * Migraciones versionadas y verificadas (P1).
 *
 * Contrato:
 * - **Ejecución explícita**: las migraciones no se aplican al arrancar cada
 *   réplica de la API. Se lanzan con `npm run migrate` (o el servicio
 *   `migrate` de docker-compose), una sola vez por despliegue.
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
/** Archivo de filas históricas sustituidas durante una reconciliación explícita. */
export const LEGACY_MIGRATIONS_TABLE = 'schema_migration_legacy';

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

/**
 * Reconciliación explícita del historial legado de staging.
 *
 * La rama `feature/frontend-progressive-development` aplicó en staging un portal
 * con numeración propia (`0018_public_portal.sql`, `0019_admin_presence_editorial.sql`).
 * En `main` el portal es `0025` y la administración `0026`. Este manifiesto fija
 * los checksums exactos de esos dos archivos históricos y su destino canónico.
 * No se edita ningún archivo aplicado ni se cambian checksums: las filas
 * originales se archivan íntegras en `schema_migration_legacy` y el esquema del
 * portal se repara antes de aplicar `0025`.
 */
export interface LegacyReconciliationEntry {
  readonly legacyVersion: string;
  readonly legacyName: string;
  readonly legacyChecksum: string;
  readonly canonicalVersion: string;
  readonly canonicalName: string;
  readonly reason: string;
}

export const LEGACY_PORTAL_RECONCILIATION: readonly LegacyReconciliationEntry[] = [
  {
    legacyVersion: '0018',
    legacyName: '0018_public_portal.sql',
    legacyChecksum: 'd9bbb854866de236de1ea963513cf0c305a6422479ea39a9092cbef67c0a8409',
    canonicalVersion: '0025',
    canonicalName: '0025_public_portal.sql',
    reason:
      'Portal público aplicado con numeración de la rama de staging; su contenido es un subconjunto de 0025 con character_origin.province_id heredado',
  },
  {
    legacyVersion: '0019',
    legacyName: '0019_admin_presence_editorial.sql',
    legacyChecksum: '9705ee30f59397568b71fc7ecec6ae7ec2c1e13722acb6902fd30ca707bea2b8',
    canonicalVersion: '0026',
    canonicalName: '0026_admin_presence_editorial.sql',
    reason:
      'Presencia, administración y editorial aplicadas con numeración de la rama de staging; mismas sentencias SQL que 0026, solo cambia la cabecera',
  },
];

/** Reparación del esquema del portal legado antes de aplicar 0025. */
const LEGACY_PORTAL_REPAIR_SQL = `
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'character_origin'
       AND column_name = 'province_id'
  ) THEN
    IF EXISTS (
      SELECT 1 FROM character_origin o
      LEFT JOIN origin_territory_reference r ON r.territory_id = o.province_id
      WHERE r.territory_id IS NULL
    ) THEN
      RAISE EXCEPTION 'character_origin contiene province_id sin territorio canónico';
    END IF;
    UPDATE character c
       SET origin_territory_id = o.province_id
      FROM character_origin o
     WHERE o.world_id = c.world_id
       AND o.character_id = c.character_id
       AND c.origin_territory_id IS NULL;
    ALTER TABLE character_origin DROP COLUMN province_id;
  END IF;
END $$;
`;

export interface ReconcileLegacyOptions {
  /** Solo informa; no toma lock ni escribe. */
  readonly dryRun?: boolean;
  readonly lockKey?: number;
  readonly entries?: readonly LegacyReconciliationEntry[];
}

export interface ReconcileLegacyReport {
  readonly status: 'reconciled' | 'already_reconciled';
  readonly archived: readonly string[];
  readonly applied: readonly string[];
  readonly dryRun: boolean;
}

export interface RunMigrationsOptions {
  /** Solo informa; no toma lock ni escribe. */
  readonly dryRun?: boolean;
  /** Clave del advisory lock (inyectable en pruebas). */
  readonly lockKey?: number;
}

/**
 * Aplica las migraciones pendientes con un advisory lock de sesión.
 *
 * El cliente debe ser una **conexión dedicada**: el lock es de sesión y se
 * libera en el mismo cliente que lo tomó.
 */
async function applyMigrationFile(
  client: MigrationClient,
  file: MigrationFile,
  beforeSql?: string,
): Promise<void> {
  const startedAt = Date.now();
  if (beforeSql !== undefined) {
    if (client.exec) {
      await client.exec(beforeSql);
    } else {
      await client.query(beforeSql);
    }
  }
  if (client.exec) {
    await client.exec(file.sql);
  } else {
    await client.query(file.sql);
  }
  await client.query(
    `INSERT INTO ${MIGRATIONS_TABLE} (version, name, checksum, duration_ms)
     VALUES ($1, $2, $3, $4)`,
    [file.version, file.name, file.checksum, Math.max(0, Date.now() - startedAt)],
  );
}

/**
 * Reconciliación atómica y explícita de una instalación de staging con el
 * portal numerado como 0018/0019 de la rama histórica. Nunca se ejecuta sola:
 * requiere `--reconcile-legacy-portal` o `MIGRATION_RECONCILE_LEGACY_PORTAL=yes`.
 *
 * Garantías:
 * - Exige el estado exacto de partida (0001–0017 canónicas + las dos filas
 *   legadas con sus checksums conocidos) o informa que ya está reconciliada.
 * - Conserva las filas originales completas en `schema_migration_legacy`.
 * - No reescribe migraciones ni checksums históricos.
 * - Repara `character_origin` (mueve province_id al origen canónico y retira la
 *   columna heredada) antes de aplicar 0025.
 * - Todo ocurre en una única transacción con advisory lock: si algo falla no
 *   queda historial parcial.
 */
export async function reconcileLegacyPortalHistory(
  client: MigrationClient,
  files: readonly MigrationFile[],
  options: ReconcileLegacyOptions = {},
): Promise<ReconcileLegacyReport> {
  const dryRun = options.dryRun === true;
  const lockKey = options.lockKey ?? MIGRATION_LOCK_KEY;
  const entries = options.entries ?? LEGACY_PORTAL_RECONCILIATION;
  const byVersion = new Map(files.map((file) => [file.version, file]));

  const canonical = entries.map((entry) => {
    const file = byVersion.get(entry.canonicalVersion);
    if (file === undefined || file.name !== entry.canonicalName) {
      throw new MigrationError(
        `reconciliación: falta la migración canónica ${entry.canonicalName} en el repositorio`,
      );
    }
    return { entry, file };
  });
  const legacyVersions = new Set(entries.map((entry) => entry.legacyVersion));
  const pendingFromLegacy = files.filter(
    (file) => legacyVersions.has(file.version) || file.version > '0019',
  );

  const evaluate = async (): Promise<'apply' | 'already'> => {
    const applied = await readApplied(client);
    const byAppliedVersion = new Map(applied.map((row) => [row.version, row]));
    const hasLegacyRow = entries.some((entry) => {
      const row = byAppliedVersion.get(entry.legacyVersion);
      return row !== undefined && row.name === entry.legacyName;
    });
    if (!hasLegacyRow) {
      // Ya reconciliada: 0025/0026 canónicas presentes y ninguna fila legada.
      const reconciled = canonical.every(({ entry, file }) => {
        const row = byAppliedVersion.get(entry.canonicalVersion);
        return row !== undefined && row.name === file.name && row.checksum === file.checksum;
      });
      if (reconciled) {
        return 'already';
      }
      throw new MigrationError(
        'reconciliación: el historial no contiene las filas legadas 0018/0019 ni las canónicas 0025/0026; usa el migrador normal',
      );
    }
    for (const entry of entries) {
      const row = byAppliedVersion.get(entry.legacyVersion);
      if (
        row === undefined ||
        row.name !== entry.legacyName ||
        row.checksum !== entry.legacyChecksum
      ) {
        throw new MigrationError(
          `reconciliación: la fila ${entry.legacyVersion} no coincide con el historial legado conocido ` +
            `(${entry.legacyName} ${entry.legacyChecksum.slice(0, 12)}…)`,
        );
      }
    }
    const expectedBase = files.filter((file) => file.version < '0018');
    const appliedBase = applied.filter((row) => !legacyVersions.has(row.version));
    if (
      appliedBase.length !== expectedBase.length ||
      appliedBase.some((row, index) => row.version !== expectedBase[index]?.version)
    ) {
      throw new MigrationError(
        `reconciliación: el historial base debe contener exactamente ${expectedBase[0]?.version}–` +
          `${expectedBase.at(-1)?.version} (${expectedBase.length} filas) y contiene ` +
          `${appliedBase.length}`,
      );
    }
    for (const row of appliedBase) {
      const file = byVersion.get(row.version);
      if (file === undefined || file.name !== row.name || file.checksum !== row.checksum) {
        throw new MigrationError(
          `reconciliación: la fila aplicada ${row.version} (${row.name}) no coincide con el repositorio`,
        );
      }
      if (row.version > '0019') {
        throw new MigrationError(
          `reconciliación: existe la fila ${row.version} posterior a 0019; estado no soportado`,
        );
      }
    }
    return 'apply';
  };

  if (dryRun) {
    const exists = await client.query(`SELECT to_regclass($1) IS NOT NULL AS exists`, [
      `public.${MIGRATIONS_TABLE}`,
    ]);
    if ((exists.rows[0] as { exists?: boolean } | undefined)?.exists !== true) {
      throw new MigrationError('reconciliación: no existe schema_migrations en la base');
    }
    const mode = await evaluate();
    return {
      status: mode === 'already' ? 'already_reconciled' : 'reconciled',
      archived:
        mode === 'already'
          ? []
          : entries.map((entry) => `${entry.legacyVersion}:${entry.legacyName}`),
      applied: mode === 'already' ? [] : pendingFromLegacy.map((file) => file.name),
      dryRun: true,
    };
  }

  await client.query('SELECT pg_advisory_lock($1)', [lockKey]);
  try {
    await ensureHistoryTable(client);
    const mode = await evaluate();
    if (mode === 'already') {
      return { status: 'already_reconciled', archived: [], applied: [], dryRun: false };
    }
    await client.query('BEGIN');
    try {
      await client.query(
        `CREATE TABLE IF NOT EXISTS ${LEGACY_MIGRATIONS_TABLE} (
           version           text        NOT NULL,
           name              text        NOT NULL,
           checksum          char(64)    NOT NULL,
           applied_at        timestamptz NOT NULL,
           duration_ms       integer     NOT NULL,
           archived_at       timestamptz NOT NULL DEFAULT now(),
           reason            text        NOT NULL,
           canonical_version text        NOT NULL,
           PRIMARY KEY (version, checksum)
         )`,
      );
      const archived: string[] = [];
      for (const entry of entries) {
        const archivedInsert = await client.query(
          `INSERT INTO ${LEGACY_MIGRATIONS_TABLE}
             (version, name, checksum, applied_at, duration_ms, reason, canonical_version)
           SELECT version, name, checksum, applied_at, duration_ms, $4, $5
             FROM ${MIGRATIONS_TABLE}
            WHERE version = $1 AND name = $2 AND checksum = $3
           ON CONFLICT (version, checksum) DO NOTHING
           RETURNING version`,
          [
            entry.legacyVersion,
            entry.legacyName,
            entry.legacyChecksum,
            entry.reason,
            entry.canonicalVersion,
          ],
        );
        const inserted = archivedInsert.rows as { version?: string }[];
        if (inserted.length !== 1) {
          throw new MigrationError(
            `reconciliación: no se pudo archivar ${entry.legacyName} sin duplicados`,
          );
        }
        const deleted = await client.query(
          `DELETE FROM ${MIGRATIONS_TABLE}
            WHERE version = $1 AND name = $2 AND checksum = $3
           RETURNING version`,
          [entry.legacyVersion, entry.legacyName, entry.legacyChecksum],
        );
        if ((deleted.rows as unknown[]).length !== 1) {
          throw new MigrationError(
            `reconciliación: no se pudo retirar la fila legada ${entry.legacyName}`,
          );
        }
        archived.push(`${entry.legacyVersion}:${entry.legacyName}`);
      }

      const appliedNames: string[] = [];
      for (const file of pendingFromLegacy) {
        const canonicalEntry = canonical.find((item) => item.file.version === file.version);
        try {
          await applyMigrationFile(
            client,
            file,
            canonicalEntry === undefined ? undefined : LEGACY_PORTAL_REPAIR_SQL,
          );
        } catch (error) {
          throw new MigrationError(`falló la migración ${file.name}: ${String(error)}`);
        }
        appliedNames.push(file.name);
      }
      await client.query('COMMIT');
      return { status: 'reconciled', archived, applied: appliedNames, dryRun: false };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [lockKey]).catch(() => undefined);
  }
}

export async function runMigrations(
  client: MigrationClient,
  files: readonly MigrationFile[],
  options: RunMigrationsOptions = {},
): Promise<MigrationReport> {
  const dryRun = options.dryRun === true;
  const lockKey = options.lockKey ?? MIGRATION_LOCK_KEY;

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
    const plan = planMigrations(files, applied);
    return {
      applied: [],
      alreadyApplied: plan.alreadyApplied,
      pending: plan.pending.map((file) => file.name),
      dryRun: true,
    };
  }

  await client.query('SELECT pg_advisory_lock($1)', [lockKey]);
  try {
    await ensureHistoryTable(client);
    const applied = await readApplied(client);
    const plan = planMigrations(files, applied);
    const appliedNow: string[] = [];

    for (const file of plan.pending) {
      await client.query('BEGIN');
      try {
        await applyMigrationFile(client, file);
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
