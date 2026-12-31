# Reconciliación del historial de migraciones de staging — 2026-12-17

**Estado (actualizado 2026-12-31):** implementado, probado en PostgreSQL 17
desechable, ensayado sobre una copia real de Neon (PostgreSQL 18) —**rehearsal
PASS**— y **aplicado a la rama activa de staging** el 2026-12-30 —**active
staging RECONCILED PASS**, 32 migraciones canónicas—. El deploy manual de Render
terminó **live** sobre `77ba3931` —**Render live PASS**—, sin relación con
`main@507aaee0`, que no está desplegado. Evidencia en
[`STAGING_READINESS_2026-12-30.md`](STAGING_READINESS_2026-12-30.md) §1b.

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
0027 … 0032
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
7. Aplicar 0027–0032 (incluidas `0031_player_destination_route.sql` y
   `0032_continuous_world_clock.sql`) y posteriores.

Todo ocurre en una transacción con advisory lock. `--dry-run` no escribe.

## 3. Procedimiento operativo

1. **Copia recuperable**: crear una rama Neon desde `staging` y verificar que se
   puede consultar. Sin este paso, no continuar. **Hecho el 2026-12-30:**
   `staging-pre-reconcile-2026-12-30` (`br-polished-leaf-bdvh1d6m`) desde
   `staging` y `staging-reconcile-rehearsal-2026-12-30`
   (`br-mute-pond-bd7uzzwu`) desde la copia. Ninguna de las dos se borra.
2. **Ensayo en copia**:
   ```bash
   MIGRATION_DATABASE_URL=<conexión directa a la copia> \
   NODE_ENV=staging \
   node packages/runtime/dist/migrate-cli.js --reconcile-legacy-portal --dry-run
   ```
   Revisar que `status = reconciled`, `archived` contiene las dos filas legadas
   y `applied` llega a `0032_continuous_world_clock.sql`.
3. Ejecutar sin `--dry-run` sobre la copia. Comprobar:
   - `schema_migrations` tiene 0001–0032 canónicas y ningún nombre legado.
   - `schema_migration_legacy` tiene las 2 filas.
   - `SELECT count(*) FROM municipality_reference` = 167.
   - Los datos previos (cuentas, personajes, `character_origin`, reportes)
     siguen presentes; `character.origin_territory_id` recibe la provincia
     legada cuando estaba vacío.
4. Repetir el comando: debe responder `already_reconciled`.
5. Ejecutar el migrador normal: debe informar 0 pendientes y `/ready` con 32
   esperadas.
6. Repetir sobre la base de staging en ventana de mantenimiento, con los
   escritores detenidos. **Hecho el 2026-12-30: active staging RECONCILED PASS.**
   Se suspendió reversiblemente el servicio Render para evitar escritores y se
   aplicó el mismo lote transaccional de 214 sentencias.
7. Desplegar el SHA candidato y comprobar `/health/live` y `/ready`.
   **Hecho el 2026-12-31: Render live PASS** (`dep-dcqoc8qvcj2c73a97c80` sobre
   `77ba3931`): build successful, `migrate pending=[]`, `kernel.started READY`
   y `/ready` con **200** en los logs, con `mailTransport=brevo_api`. El commit
   live es `77ba3931`, no `507aaee0`.

Los pasos 1 a 7 están hechos y documentados en
[`STAGING_READINESS_2026-12-30.md`](STAGING_READINESS_2026-12-30.md) §1b:
**rehearsal PASS** sobre `br-mute-pond-bd7uzzwu` y **active staging RECONCILED
PASS** sobre `br-misty-sky-bdjuwvex`, con 32 filas canónicas, 2 legadas
archivadas con `applied_at` y `duration_ms` originales, 167 municipios, 3
cuentas, 3 personajes, 1 `character_origin`, 0 reportes, 0 sugerencias antes y
después, 0 orígenes sin territorio canónico, `province_id` retirada y checksums
idénticos a las 32 migraciones de `main`. Las ramas
`staging-pre-reconcile-2026-12-30` y `staging-reconcile-rehearsal-2026-12-30`
siguen intactas.

## 4. Prueba automatizada

`npm run test:migrations` reproduce el estado legado con los fixtures exactos
(`tools/migrations/fixtures/legacy-portal/`) sobre PostgreSQL real y prueba
dry-run, reconciliación, preservación de datos, esquema resultante,
idempotencia y migrador normal. Resultado local 2026-12-17 (PG17 embebido):

```
RESULTADO: MIGRACIONES OK — 0016 → 0032, origen cerrado por FK, portal sobre 0024, economía viva, ruta de destino persistente, reloj continuo sin pausa y actualización desde 0021 con datos preservados
RESULTADO: RECONCILIACIÓN LEGADO OK — 0018/0019 legados archivados, portal 0025 reparado, historial 0001 → 0032 sin reescribir archivos
```

El ensayo real del 2026-12-30 sobre la copia de Neon (PostgreSQL 18) reprodujo
ese mismo resultado sobre datos reales de staging (**rehearsal PASS**) y la
aplicación posterior sobre la rama activa confirmó los mismos 32 checksums
(**active staging RECONCILED PASS**). La prueba automatizada sigue siendo la red
de seguridad, no la evidencia de la base real.

## 5. Rollback

- Antes de confirmar: rollback automático de la transacción; nada queda escrito.
- Después de confirmar: restaurar la copia previa de staging
  (`staging-pre-reconcile-2026-12-30`, `br-polished-leaf-bdvh1d6m`) y desplegar
  el binario anterior (`fe4dd71`), que espera 19 migraciones. Mantener
  `schema_migration_legacy` como evidencia de auditoría. La copia y la rama de
  ensayo (`staging-reconcile-rehearsal-2026-12-30`, `br-mute-pond-bd7uzzwu`) no
  se borran: son el rollback y la evidencia del **rehearsal PASS**.
