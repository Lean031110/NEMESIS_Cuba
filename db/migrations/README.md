# Migraciones de base de datos — NÉMESIS CUBA

Convenciones obligatorias (doc 48 §2.3 y AGENT_GUIDE §6):

- PostgreSQL; migraciones SQL versionadas y revisables por PR.
- Nombre: `NNNN_descripcion_corta.sql` con `NNNN` secuencial (p. ej. `0001_initial_schema.sql`).
- Siempre `BEGIN;`/`COMMIT;` en el propio archivo.
- Cambios incompatibles por expand/contract: primero ampliar, luego contraer en una migración posterior.
- Cada migración tiene prueba de integración asociada en `tests/` o en el módulo dueño.
- Rollback documentado en la PR que introduce la migración.
- Nunca se edita una migración ya fusionada: se añade una nueva.

La primera migración llega con la Fase B (modelo de dominio e identidad). Este
directorio existe desde la Fase A para fijar la ruta y la convención.
