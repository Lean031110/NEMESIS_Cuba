import type { Pool } from 'pg';
import { MIGRATIONS_TABLE, type MigrationIdentity } from '@nemesis/runtime';
import type { KernelSnapshot } from '@nemesis/kernel';

export type MigrationReadiness =
  'ready' | 'missing' | 'pending' | 'unknown' | 'incoherent' | 'unreadable';

export interface ReadinessInspection {
  readonly metabolism?: 'ok' | 'unavailable';
  readonly database: 'ok' | 'unavailable';
  readonly migrations: MigrationReadiness;
  readonly applied: number;
  readonly expected: number;
  readonly kernel: {
    readonly state: KernelSnapshot['state'];
    readonly modules: number;
    readonly notReady: readonly {
      readonly id: string;
      readonly kind: string;
      readonly status: string;
    }[];
  } | null;
}

interface AppliedMigrationRow {
  version: string;
  name: string;
  checksum: string;
}

/**
 * Inspección única de disponibilidad. La usan `/ready` y `/public/status` para
 * que no existan dos verdades distintas sobre migraciones o kernel.
 */
export async function inspectReadiness(
  pool: Pool,
  expected: readonly MigrationIdentity[],
  kernel?: { snapshot(): KernelSnapshot },
  checkMetabolismPolicy?: () => Promise<void>,
): Promise<ReadinessInspection> {
  const kernelView =
    kernel === undefined
      ? null
      : (() => {
          const snapshot = kernel.snapshot();
          return {
            state: snapshot.state,
            modules: snapshot.modules.length,
            notReady: snapshot.modules
              .filter((module) => module.kind !== 'declarative' && module.status !== 'READY')
              .map((module) => ({ id: module.id, kind: module.kind, status: module.status })),
          };
        })();

  try {
    await pool.query('SELECT 1');
  } catch {
    return {
      database: 'unavailable',
      migrations: 'unreadable',
      applied: 0,
      expected: expected.length,
      kernel: kernelView,
    };
  }

  let applied: AppliedMigrationRow[];
  try {
    const table = await pool.query<{ exists: boolean }>(
      `SELECT to_regclass($1) IS NOT NULL AS exists`,
      [`public.${MIGRATIONS_TABLE}`],
    );
    if (table.rows[0]?.exists !== true) {
      return {
        database: 'ok',
        migrations: 'missing',
        applied: 0,
        expected: expected.length,
        kernel: kernelView,
      };
    }
    const rows = await pool.query<AppliedMigrationRow>(
      `SELECT version, name, checksum FROM ${MIGRATIONS_TABLE} ORDER BY version`,
    );
    applied = rows.rows.map((row) => ({
      version: String(row.version),
      name: String(row.name),
      checksum: String(row.checksum),
    }));
  } catch {
    return {
      database: 'ok',
      migrations: 'unreadable',
      applied: 0,
      expected: expected.length,
      kernel: kernelView,
    };
  }

  const expectedByVersion = new Map(expected.map((migration) => [migration.version, migration]));
  if (applied.some((row) => !expectedByVersion.has(row.version))) {
    return {
      database: 'ok',
      migrations: 'unknown',
      applied: applied.length,
      expected: expected.length,
      kernel: kernelView,
    };
  }
  const appliedByVersion = new Map(applied.map((row) => [row.version, row]));
  if (expected.some((migration) => !appliedByVersion.has(migration.version))) {
    return {
      database: 'ok',
      migrations: 'pending',
      applied: applied.length,
      expected: expected.length,
      kernel: kernelView,
    };
  }
  const incoherent = expected.some((migration) => {
    const row = appliedByVersion.get(migration.version);
    return row === undefined || row.name !== migration.name || row.checksum !== migration.checksum;
  });
  let metabolism: ReadinessInspection['metabolism'];
  if (checkMetabolismPolicy && !incoherent) {
    try {
      await checkMetabolismPolicy();
      metabolism = 'ok';
    } catch {
      metabolism = 'unavailable';
    }
  }
  return {
    database: 'ok',
    ...(metabolism && { metabolism }),
    migrations: incoherent ? 'incoherent' : 'ready',
    applied: applied.length,
    expected: expected.length,
    kernel: kernelView,
  };
}
