import { describe, expect, it } from 'vitest';
import {
  MigrationError,
  migrationIdentities,
  parseMigrations,
  planMigrations,
  verifySchema,
  type AppliedMigration,
} from '../migrations.js';

function file(name: string, sql = 'CREATE TABLE t (id integer);') {
  return { name, sql };
}

function appliedFrom(files: ReturnType<typeof parseMigrations>): AppliedMigration[] {
  return files.map((migration) => ({
    version: migration.version,
    name: migration.name,
    checksum: migration.checksum,
  }));
}

describe('migrations — parseo y autoridad transaccional', () => {
  it('ordena por versión y calcula el checksum del SQL exacto', () => {
    const files = parseMigrations([
      file('0002_b.sql', 'SELECT 2;'),
      file('0001_a.sql', 'SELECT 1;'),
    ]);

    expect(files.map((migration) => migration.version)).toEqual(['0001', '0002']);
    expect(files[0]?.checksum).toHaveLength(64);
  });

  it('rechaza versiones duplicadas, nombres inválidos y archivos vacíos', () => {
    expect(() => parseMigrations([file('0001_a.sql'), file('0001_b.sql')])).toThrow(MigrationError);
    expect(() => parseMigrations([file('1_a.sql')])).toThrow(/nombre de migración inválido/);
    expect(() => parseMigrations([file('0001_a.sql', '   ')])).toThrow(/está vacía/);
  });

  it.each([
    ['BEGIN; CREATE TABLE t (id integer);', 'BEGIN'],
    ['CREATE TABLE t (id integer); COMMIT;', 'COMMIT'],
    ['CREATE TABLE t (id integer);\nROLLBACK;', 'ROLLBACK'],
    ['CREATE TABLE t (id integer); END;', 'END'],
  ])('rechaza control de transacciones en el archivo (%s)', (sql) => {
    expect(() => parseMigrations([file('0001_bad.sql', sql)])).toThrow(/control de transacciones/);
  });

  it('no confunde comentarios, literales ni bloques DO con control de transacciones', () => {
    const sql = `
      -- BEGIN; COMMIT; en un comentario no cuenta
      /* tampoco aquí: ROLLBACK; */
      SELECT 'COMMIT; dentro de un literal';
      DO $$
      BEGIN
        CREATE TABLE t (id integer);
        COMMIT;
      END $$;
      SELECT CASE WHEN true THEN 1 ELSE 2 END;
      INSERT INTO t VALUES (1);
    `;

    expect(() => parseMigrations([file('0001_ok.sql', sql)])).not.toThrow();
  });
});

describe('migrations — coherencia del historial', () => {
  const files = parseMigrations([file('0001_a.sql'), file('0002_b.sql')]);

  it('detecta una migración aplicada que ya no existe', () => {
    const applied = [
      ...appliedFrom(files),
      { version: '0003', name: '0003_c.sql', checksum: 'c'.repeat(64) },
    ];

    expect(() => planMigrations(files, applied)).toThrow(/no existe en el repositorio/);
  });

  it('detecta un nombre distinto', () => {
    const applied = appliedFrom(files).map((row) =>
      row.version === '0001' ? { ...row, name: '0001_otro.sql' } : row,
    );

    expect(() => planMigrations(files, applied)).toThrow(/nombre distinto/);
  });

  it('detecta un checksum distinto', () => {
    const applied = appliedFrom(files).map((row) =>
      row.version === '0002' ? { ...row, checksum: 'd'.repeat(64) } : row,
    );

    expect(() => planMigrations(files, applied)).toThrow(/checksum distinto/);
  });

  it('detecta una migración nueva anterior a la última aplicada', () => {
    const pendingFiles = parseMigrations([
      file('0001_a.sql'),
      file('0002_b.sql'),
      file('0003_c.sql'),
    ]);
    // Historial sintético: "0003" aplicada sin "0002" (nunca lo produce el
    // runner, pero el planificador debe rechazar el orden igualmente).
    const applied: AppliedMigration[] = [
      { version: '0001', name: '0001_a.sql', checksum: pendingFiles[0]?.checksum ?? '' },
      { version: '0003', name: '0003_c.sql', checksum: pendingFiles[2]?.checksum ?? '' },
    ];

    expect(() => planMigrations(pendingFiles, applied)).toThrow(/anterior a la última aplicada/);
  });

  it('rechaza una secuencia incompleta (0001 seguida de 0003)', () => {
    expect(() => parseMigrations([file('0001_a.sql'), file('0003_c.sql')])).toThrow(
      /secuencia de migraciones incompleta: se esperaba 0002/,
    );
    expect(() => parseMigrations([file('0002_b.sql')])).toThrow(
      /secuencia de migraciones incompleta: se esperaba 0001/,
    );
  });

  it('acepta la secuencia contigua desde 0001', () => {
    expect(
      parseMigrations([file('0001_a.sql'), file('0002_b.sql'), file('0003_c.sql')]).map(
        (migration) => migration.version,
      ),
    ).toEqual(['0001', '0002', '0003']);
  });

  it('proyecta identidades estables para /ready', () => {
    expect(migrationIdentities(files)).toEqual([
      { version: '0001', name: '0001_a.sql', checksum: files[0]?.checksum },
      { version: '0002', name: '0002_b.sql', checksum: files[1]?.checksum },
    ]);
  });
});

describe('verificación durante el arranque', () => {
  it('solo consulta el historial y exige el manifiesto exacto', async () => {
    const files = parseMigrations([file('0001_a.sql')]);
    const queries: string[] = [];
    const verify = (rows: AppliedMigration[]) =>
      verifySchema(
        {
          query: async (text) => {
            queries.push(text);
            return { rows };
          },
        },
        files,
      );
    const rows = appliedFrom(files);
    await verify(rows);
    await expect(verify([])).rejects.toThrow(/pendiente/);
    await expect(verify(rows.map((row) => ({ ...row, name: '0001_b.sql' })))).rejects.toThrow(
      /nombre distinto/,
    );
    await expect(verify([...rows, ...rows])).rejects.toThrow(/duplicado/);
    expect(queries).toEqual(
      Array(4).fill('SELECT version, name, checksum FROM schema_migrations ORDER BY version'),
    );
  });
});
