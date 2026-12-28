/**
 * Reconciliación de historial para bases creadas con el linaje de la PR #44.
 *
 * Contexto verificado (2026-12-17):
 * - La base de staging se creó con `feature/national-territory-frontend`
 *   (PR #44): 19 migraciones donde 0018 era `0018_public_portal.sql` y 0019
 *   era `0019_admin_presence_editorial.sql`.
 * - `main` renumeró el linaje: 0018 es `0018_notifications.sql`, 0019 es
 *   `0019_notification_retention_and_chat_mute.sql`, 0020–0024 son NPC y
 *   territorio, 0025 es el portal público ampliado y 0026 la presencia
 *   administrativa y editorial.
 * - Por eso el migrador falla con:
 *   `nombre distinto para la migración 0018: aplicada 0018_public_portal.sql,
 *    en disco 0018_notifications.sql`.
 *
 * Estrategia compatible y sin pérdida de datos:
 * 1. Solo lectura (`--inspect`): informa estado sin tocar nada.
 * 2. Corte controlado: archiva las dos filas históricas en
 *    `schema_migrations_legacy` conservando nombre, checksum y fecha, y las
 *    retira de `schema_migrations`. No se modifica ningún archivo histórico
 *    ni se falsifica un checksum.
 * 3. Aparta las tablas del portal heredado con prefijo `legacy_0018_*` (y
 *    `legacy_0019_public_report_note`) y renombra sus índices para no colidir.
 * 4. Ejecuta el migrador canónico (0018–0031) con las migraciones reales.
 * 5. Copia los datos del portal heredado a las tablas canónicas y reconstruye
 *    `character_origin` + `character.origin_territory_id` cuando el catálogo
 *    lo permite. Las tablas heredadas se conservan como evidencia.
 *
 * Requisitos de seguridad:
 * - Nunca se ejecuta sin `--apply`, `--backup-verified` y `--confirm-host`.
 * - La base debe estar en mantenimiento: el script toma un advisory lock y
 *   no sustituye el drenaje de escritores antiguos.
 * - Si existe una siesta abierta (0027 la rechaza) el script aborta.
 */
import {
  loadMigrations,
  runMigrations,
  sqlClientFrom,
  MIGRATION_LOCK_KEY,
} from '../../packages/runtime/dist/index.js';

export const LEGACY_MANIFEST = Object.freeze({
  '0018': Object.freeze({
    name: '0018_public_portal.sql',
    checksum: 'd9bbb854866de236de1ea963513cf0c305a6422479ea39a9092cbef67c0a8409',
  }),
  '0019': Object.freeze({
    name: '0019_admin_presence_editorial.sql',
    checksum: '9705ee30f59397568b71fc7ecec6ae7ec2c1e13722acb6902fd30ca707bea2b8',
  }),
});

/** Tablas creadas por 0018_public_portal.sql (linaje PR #44). */
export const LEGACY_0018_TABLES = Object.freeze([
  'character_origin',
  'character_appearance',
  'community_thread',
  'community_post',
  'community_reaction',
  'public_report',
  'public_suggestion',
  'suggestion_vote',
]);

/** Tablas de 0019 cuyo nombre o FK colisiona con el linaje canónico. */
export const LEGACY_0019_CONFLICT_TABLES = Object.freeze(['public_report_note']);

/** Tablas cuyos datos se copian a las tablas canónicas. */
const COPY_TABLES = Object.freeze([
  'character_appearance',
  'community_thread',
  'community_post',
  'community_reaction',
  'public_suggestion',
  'suggestion_vote',
  'public_report',
  'public_report_note',
]);

async function tableExists(client, name) {
  const result = await client.query(`SELECT to_regclass($1) AS reg`, [`public.${name}`]);
  return result.rows[0]?.reg !== null && result.rows[0]?.reg !== undefined;
}

async function readHistory(client) {
  const exists = await tableExists(client, 'schema_migrations');
  if (!exists) return [];
  const result = await client.query(
    'SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version',
  );
  return result.rows.map((row) => ({
    version: String(row.version),
    name: String(row.name),
    checksum: String(row.checksum).trim(),
    appliedAt: row.applied_at,
  }));
}

function canonicalMismatch(files, applied) {
  const byVersion = new Map(files.map((file) => [file.version, file]));
  const problems = [];
  for (const row of applied) {
    if (LEGACY_MANIFEST[row.version]?.name === row.name) continue;
    const file = byVersion.get(row.version);
    if (file === undefined) {
      problems.push(`${row.version}: aplicada (${row.name}) y ausente del repositorio`);
    } else if (file.name !== row.name) {
      problems.push(`${row.version}: nombre aplicado ${row.name} ≠ ${file.name}`);
    } else if (file.checksum !== row.checksum) {
      problems.push(`${row.version}: checksum aplicado distinto de ${file.name}`);
    }
  }
  return problems;
}

/** Inspección de solo lectura. No escribe ni toma locks de escritura. */
export async function inspectLegacy(pool, files) {
  const client = await pool.connect();
  try {
    await client.query('SET default_transaction_read_only = on');
    const applied = await readHistory(client);
    const legacyRows = applied.filter((row) => {
      const expected = LEGACY_MANIFEST[row.version];
      return expected !== undefined && row.name === expected.name;
    });
    const legacyMatch = legacyRows.every((row) => {
      const expected = LEGACY_MANIFEST[row.version];
      return row.name === expected.name && row.checksum === expected.checksum;
    });
    const archived = (await tableExists(client, 'schema_migrations_legacy'))
      ? (await client.query('SELECT count(*)::int AS n FROM schema_migrations_legacy')).rows[0].n
      : 0;
    const openSiestas = (await tableExists(client, 'game_character_life'))
      ? (
          await client.query(
            'SELECT count(*)::int AS n FROM game_character_life WHERE siesta_started_ms IS NOT NULL',
          )
        ).rows[0].n
      : 0;
    const presentLegacyTables = [];
    for (const table of [...LEGACY_0018_TABLES, ...LEGACY_0019_CONFLICT_TABLES]) {
      if (await tableExists(client, `legacy_0018_${table}`)) {
        presentLegacyTables.push(`legacy_0018_${table}`);
      } else if (await tableExists(client, `legacy_0019_${table}`)) {
        presentLegacyTables.push(`legacy_0019_${table}`);
      }
    }
    const canonicalApplied = applied.filter(
      (row) => LEGACY_MANIFEST[row.version]?.name !== row.name,
    );
    const problems = canonicalMismatch(files, applied);

    let state;
    if (problems.length > 0) {
      state = 'inconsistent';
    } else if (legacyRows.length > 0) {
      state = legacyMatch ? 'legacy_pr44_pending' : 'legacy_unknown_checksum';
    } else if (canonicalApplied.length === files.length) {
      state = 'canonical_complete';
    } else if (archived > 0) {
      state = 'reconciliation_incomplete';
    } else {
      state = 'canonical_pending';
    }

    const pending = files
      .filter((file) => !applied.some((row) => row.version === file.version))
      .map((file) => file.name);

    return {
      state,
      applied: applied.map((row) => ({
        version: row.version,
        name: row.name,
        checksum: row.checksum,
      })),
      legacyRows,
      legacyMatch,
      archived,
      openSiestas,
      presentLegacyTables,
      problems,
      pending,
      canAutoReconcile:
        state === 'legacy_pr44_pending' && problems.length === 0 && openSiestas === 0,
    };
  } finally {
    await client.query('SET default_transaction_read_only = off').catch(() => undefined);
    client.release();
  }
}

async function renameTableAndIndexes(client, from, to, indexPrefix) {
  if (!(await tableExists(client, from))) return false;
  const indexes = await client.query(
    `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = $1`,
    [from],
  );
  await client.query(`ALTER TABLE public."${from}" RENAME TO "${to}"`);
  for (const row of indexes.rows) {
    const oldName = String(row.indexname);
    const newName = `${indexPrefix}_${oldName}`;
    await client.query(`ALTER INDEX public."${oldName}" RENAME TO "${newName}"`);
  }
  return true;
}

async function commonColumns(client, left, right) {
  const result = await client.query(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ANY($1::text[])
      ORDER BY ordinal_position`,
    [[left, right]],
  );
  const leftCols = new Set();
  const rightCols = new Set();
  const ordered = [];
  for (const row of result.rows) {
    const name = String(row.column_name);
    if (!ordered.includes(name)) ordered.push(name);
  }
  // information_schema no distingue de qué tabla es cada fila sin consultar tabla por tabla.
  const a = await client.query(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
    [left],
  );
  const b = await client.query(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
    [right],
  );
  for (const row of a.rows) leftCols.add(String(row.column_name));
  for (const row of b.rows) rightCols.add(String(row.column_name));
  return ordered.filter((name) => leftCols.has(name) && rightCols.has(name));
}

async function copyLegacyData(client, sourceMap, log) {
  // Orden compatible con las claves foráneas.
  for (const table of COPY_TABLES) {
    const source = sourceMap[table];
    if (source === undefined) continue;
    const targetExists = await tableExists(client, table);
    const sourceExists = await tableExists(client, source);
    if (!targetExists || !sourceExists) continue;
    const columns = await commonColumns(client, table, source);
    if (columns.length === 0) continue;
    const list = columns.map((name) => `"${name}"`).join(', ');
    const result = await client.query(
      `INSERT INTO public."${table}" (${list})
       SELECT ${list} FROM public."${source}"
       ON CONFLICT DO NOTHING`,
    );
    log(`datos copiados ${source} → ${table}: ${result.rowCount ?? 0} filas`);
  }
}

async function migrateCharacterOrigin(client, log) {
  if (!(await tableExists(client, 'legacy_0018_character_origin'))) return;
  const origins = await client.query(
    `UPDATE character c
        SET origin_territory_id = l.province_id
       FROM legacy_0018_character_origin l
       JOIN origin_territory_reference r ON r.territory_id = l.province_id
      WHERE l.world_id = c.world_id
        AND l.character_id = c.character_id
        AND c.origin_territory_id IS NULL
      RETURNING c.character_id`,
  );
  log(`origen de primer nivel reconstruido: ${origins.rowCount ?? 0} personajes`);
  const detached = await client.query(
    `SELECT count(*)::int AS n
       FROM legacy_0018_character_origin l
       JOIN character c ON c.world_id = l.world_id AND c.character_id = l.character_id
      WHERE c.origin_territory_id IS NULL OR c.origin_territory_id <> l.province_id`,
  );
  if (detached.rows[0].n > 0) {
    log(
      `aviso: ${detached.rows[0].n} orígenes heredados no coinciden con el catálogo vigente; se conservan en legacy_0018_character_origin`,
    );
  }
  const inserted = await client.query(
    `INSERT INTO character_origin
       (world_id, character_id, municipality_id, catalog_version, created_at, updated_at)
     SELECT l.world_id, l.character_id, l.municipality_id, l.catalog_version,
            l.created_at, l.updated_at
       FROM legacy_0018_character_origin l
       JOIN character c ON c.world_id = l.world_id AND c.character_id = l.character_id
       JOIN municipality_reference m ON m.municipality_id = l.municipality_id
      WHERE m.province_id = c.origin_territory_id
     ON CONFLICT (world_id, character_id) DO NOTHING`,
  );
  log(`detalle municipal migrado a character_origin: ${inserted.rowCount ?? 0} filas`);
}

/**
 * Ejecuta la reconciliación. Con `apply: false` solo inspecciona.
 */
export async function reconcileLegacyPortal({ pool, files, apply = false, log = () => {} }) {
  const report = await inspectLegacy(pool, files);
  if (!apply) return { report, reconciliation: 'dry-run' };
  if (report.state === 'canonical_complete') {
    return { report, reconciliation: 'already-complete' };
  }
  if (report.state === 'legacy_pr44_pending' && !report.canAutoReconcile) {
    throw new Error(
      `no se puede reconciliar: hay ${report.openSiestas} siestas abiertas; liquídalas antes del corte`,
    );
  }
  if (report.state !== 'legacy_pr44_pending' && report.state !== 'reconciliation_incomplete') {
    throw new Error(`estado no reconciliable automáticamente: ${report.state}`);
  }

  const client = await pool.connect();
  const sourceMap = {};
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    if (report.state === 'legacy_pr44_pending') {
      await client.query('BEGIN');
      try {
        // Verifica otra vez bajo lock: nadie migró mientras inspeccionábamos.
        const history = await readHistory(client);
        const legacy = history.filter((row) => {
          const expected = LEGACY_MANIFEST[row.version];
          return expected !== undefined && row.name === expected.name;
        });
        for (const row of legacy) {
          const expected = LEGACY_MANIFEST[row.version];
          if (row.name !== expected.name || row.checksum !== expected.checksum) {
            throw new Error(`historial heredado inesperado en ${row.version}: ${row.name}`);
          }
        }
        await client.query(
          `CREATE TABLE IF NOT EXISTS schema_migrations_legacy (
             version    text        NOT NULL,
             name       text        NOT NULL,
             checksum   char(64)    NOT NULL,
             applied_at timestamptz,
             archived_at timestamptz NOT NULL DEFAULT now(),
             reason     text        NOT NULL,
             PRIMARY KEY (version, archived_at)
           )`,
        );
        for (const row of legacy) {
          await client.query(
            `INSERT INTO schema_migrations_legacy (version, name, checksum, applied_at, reason)
             VALUES ($1, $2, $3, $4, 'linaje PR #44 anterior a la renumeración de main')`,
            [row.version, row.name, row.checksum, row.appliedAt],
          );
        }
        await client.query(`DELETE FROM schema_migrations WHERE version = ANY($1::text[])`, [
          legacy.map((row) => row.version),
        ]);

        const renamed = [];
        for (const table of LEGACY_0018_TABLES) {
          const target = `legacy_0018_${table}`;
          if (await renameTableAndIndexes(client, table, target, 'legacy_0018')) {
            renamed.push(`${table} → ${target}`);
            sourceMap[table] = target;
          }
        }
        for (const table of LEGACY_0019_CONFLICT_TABLES) {
          const target = `legacy_0019_${table}`;
          if (await renameTableAndIndexes(client, table, target, 'legacy_0019')) {
            renamed.push(`${table} → ${target}`);
            sourceMap[table] = target;
          }
        }
        await client.query('COMMIT');
        log(`historial heredado archivado (${legacy.length} filas)`);
        log(`tablas heredadas apartadas: ${renamed.join(', ')}`);
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      }
    } else {
      // Reconciliación ya iniciada: localiza las tablas heredadas existentes.
      for (const table of [...LEGACY_0018_TABLES, ...LEGACY_0019_CONFLICT_TABLES]) {
        for (const prefix of ['legacy_0018', 'legacy_0019']) {
          const candidate = `${prefix}_${table}`;
          if (await tableExists(client, candidate)) sourceMap[table] = candidate;
        }
      }
    }

    const migrationReport = await runMigrations(sqlClientFrom(client), files);
    log(
      `migraciones canónicas aplicadas: ${migrationReport.applied.length > 0 ? migrationReport.applied.join(', ') : 'ninguna'}`,
    );

    await client.query('BEGIN');
    try {
      if (!(await tableExists(client, 'staging_reconciliation_log'))) {
        await client.query(
          `CREATE TABLE IF NOT EXISTS staging_reconciliation_log (
             id          bigserial PRIMARY KEY,
             applied_at  timestamptz NOT NULL DEFAULT now(),
             kind        text        NOT NULL,
             detail      jsonb       NOT NULL DEFAULT '{}'::jsonb
           )`,
        );
      }
      await copyLegacyData(client, sourceMap, log);
      await migrateCharacterOrigin(client, log);
      await client.query(
        `INSERT INTO staging_reconciliation_log (kind, detail)
         VALUES ('legacy_pr44_0018_to_canonical', $1::jsonb)`,
        [
          JSON.stringify({
            archivedVersions: Object.keys(LEGACY_MANIFEST),
            legacyTables: Object.values(sourceMap),
            canonicalMigrations: migrationReport.applied,
          }),
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    }

    const after = await inspectLegacy(pool, files);
    return { report: after, reconciliation: 'applied', migrationReport };
  } finally {
    await client
      .query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY])
      .catch(() => undefined);
    client.release();
  }
}

/** CLI: node tools/migrations/reconcile-legacy-portal.mjs --inspect|--apply ... */
async function main(argv) {
  const args = new Set(argv);
  const inspect = args.has('--inspect') || args.size === 0;
  const apply = args.has('--apply');
  const backupVerified = args.has('--backup-verified');
  const confirmHostArg = argv.find((arg) => arg.startsWith('--confirm-host='));
  const migrationsDir = new URL('../../db/migrations', import.meta.url).pathname;
  const files = loadMigrations(migrationsDir);

  const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (url === undefined || url.trim() === '') {
    throw new Error('define MIGRATION_DATABASE_URL o DATABASE_URL (conexión directa, no pooled)');
  }
  const host = new URL(url).hostname;
  if (apply) {
    if (!backupVerified) {
      throw new Error('--apply exige --backup-verified tras probar la restauración de la copia');
    }
    if (confirmHostArg === undefined || confirmHostArg.slice('--confirm-host='.length) !== host) {
      throw new Error(`--apply exige --confirm-host=${host}`);
    }
  }
  const { createPgPool } = await import('../../packages/runtime/dist/index.js');
  const pool = createPgPool({
    connectionString: url,
    maxConnections: 2,
    applicationName: 'nemesis-reconcile-legacy',
  });
  try {
    const result = await reconcileLegacyPortal({
      pool,
      files,
      apply,
      log: (line) => console.log(`[reconcile] ${line}`),
    });
    console.log(JSON.stringify(result.report, null, 2));
    if (inspect && !apply && result.report.state === 'legacy_pr44_pending') {
      console.log(
        'Siguiente paso: copia recuperable verificada, mantenimiento y escritores drenados; luego --apply --backup-verified --confirm-host=<host>.',
      );
    }
  } finally {
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`[reconcile] ERROR: ${error.message}`);
    process.exitCode = 1;
  });
}
