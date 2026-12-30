# Migraciones de base de datos — NÉMESIS CUBA

Convenciones obligatorias (doc 48 §2.3 y AGENT_GUIDE §6):

- PostgreSQL; migraciones SQL versionadas y revisables por PR.
- Nombre: `NNNN_descripcion_corta.sql` con `NNNN` secuencial (p. ej. `0001_initial_schema.sql`).
- **Nunca** incluir `BEGIN;`/`COMMIT;`: la transacción y el registro del checksum los controla `runMigrations()` en `packages/runtime/src/migrations.ts`. Un `COMMIT` dentro del archivo cerraría la transacción externa.
- Cambios incompatibles por expand/contract: primero ampliar, luego contraer en una migración posterior.
- Cada migración tiene prueba de integración asociada en `tests/` o en el módulo dueño.
- Rollback documentado en la PR que introduce la migración.
- Nunca se edita una migración ya fusionada: se añade una nueva.

La secuencia vigente en `main` es `0001`–`0032` (32 archivos SQL). `0031` añade la ruta de destino del jugador y `0032` el reloj continuo. No se reescribe una migración ya aplicada: se añade una nueva.
