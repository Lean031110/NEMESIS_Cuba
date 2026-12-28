# Reconciliación del historial de migraciones de staging — 2026-12-17

**Estado:** implementado y probado en PostgreSQL 17 desechable. **No aplicado
todavía a la base activa de staging**: falta una copia recuperable nueva.

## 1. Diagnóstico

El servicio Render de staging aplicó 19 migraciones desde la rama
`feature/frontend-progressive-development`:

```
0001 … 0017   (idénticas a main)
0018_public_portal.sql
0019_admin_presence_editorial.sql
```

`main` renumeró el portal y la administración:

```
0018_notifications.sql
0019_notification_retention_and_chat_mute.sql
0020 … 0024
0025_public_portal.sql
0026_admin_presence_editorial.sql
0027 … 0030
```

El migrador rechaza cualquier diferencia de nombre o checksum. Por eso el
deploy del 14 de diciembre terminó en `update_failed` con
`nombre distinto para la migración 0018`.

Comparación comprobada con `git diff` y `sha256sum`:

| Histórico (rama staging) | Canónico (`main`) | Relación |
|---|---|---|
| 0001–0017 | 0001–0017 | Checksums idénticos. |
| `0018_public_portal.sql` (checksum `d9bbb854…a8409`) | `0025_public_portal.sql` (`adcf85de…e7f1`) | `0025` es superconjunto: añade `municipality_reference` (167 filas), triggers de origen/municipio y FK. El legado tiene `character_origin.province_id NOT NULL`, columna que `0025` ya no define. |
| `0019_admin_presence_editorial.sql` (`9705ee30…a2b8`) | `0026_admin_presence_editorial.sql` (`28911745…bf53`) | Mismas sentencias SQL; solo cambia el comentario de cabecera. |

## 2. Estrategia

Reconciliación hacia delante, explícita y atómica. No se edita ningún archivo
aplicado, no se cambian checksums, no se borra historial ni se ejecuta reset.

1. Exigir el estado exacto: 0001–0017 canónicas y las dos filas legadas con sus
   checksums de manifiesto. Cualquier otra cosa aborta.
2. Archivar las dos filas completas (incluidas `applied_at` y `duration_ms`) en
   `schema_migration_legacy`, con motivo y versión canónica.
3. Retirar solo esas dos filas de `schema_migrations`.
4. Aplicar 0018–0024 canónicas.
5. Reparar el portal legado: pasar `character_origin.province_id` a
   `character.origin_territory_id` solo si es NULL y la provincia existe en
   `origin_territory_reference` (si no, abortar); retirar `province_id`.
6. Aplicar 0025 y 0026 canónicas (idempotentes sobre las tablas ya creadas).
7. Aplicar 0027–0030 y posteriores.

Todo ocurre en una transacción con advisory lock. `--dry-run` no escribe.

## 3. Procedimiento operativo

1. **Copia recuperable**: crear una rama Neon desde `staging` y verificar que se
   puede consultar. Sin este paso, no continuar.
2. **Ensayo en copia**:
   ```bash
   MIGRATION_DATABASE_URL=<conexión directa a la copia> \
   NODE_ENV=staging \
   node packages/runtime/dist/migrate-cli.js --reconcile-legacy-portal --dry-run
   ```
   Revisar que `status = reconciled`, `archived` contiene las dos filas legadas
   y `applied` llega a `0030_economy_production.sql`.
3. Ejecutar sin `--dry-run` sobre la copia. Comprobar:
   - `schema_migrations` tiene 0001–0030 canónicas y ningún nombre legado.
   - `schema_migration_legacy` tiene las 2 filas.
   - `SELECT count(*) FROM municipality_reference` = 167.
   - Los datos previos (cuentas, personajes, `character_origin`, reportes)
     siguen presentes; `character.origin_territory_id` recibe la provincia
     legada cuando estaba vacío.
4. Repetir el comando: debe responder `already_reconciled`.
5. Ejecutar el migrador normal: debe informar 0 pendientes y `/ready` con 30
   esperadas.
6. Repetir sobre la base de staging en ventana de mantenimiento, con los
   escritores detenidos.
7. Desplegar el SHA candidato y comprobar `/health/live` y `/ready`.

## 4. Prueba automatizada

`npm run test:migrations` reproduce el estado legado con los fixtures exactos
(`tools/migrations/fixtures/legacy-portal/`) sobre PostgreSQL real y prueba
dry-run, reconciliación, preservación de datos, esquema resultante,
idempotencia y migrador normal. Resultado local 2026-12-17 (PG17 embebido):

```
RESULTADO: MIGRACIONES OK — 0016 → 0030, origen cerrado por FK, portal sobre 0024, economía viva y actualización desde 0021 con datos preservados
RESULTADO: RECONCILIACIÓN LEGADO OK — 0018/0019 legados archivados, portal 0025 reparado, historial 0001 → 0030 sin reescribir archivos
```

## 5. Rollback

- Antes de confirmar: rollback automático de la transacción; nada queda escrito.
- Después de confirmar: restaurar la copia previa de staging y desplegar el
  binario anterior (`fe4dd71`), que espera 19 migraciones. Mantener
  `schema_migration_legacy` como evidencia de auditoría.
