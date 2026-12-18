# Reconciliación de staging — 0018 divergente y alineación frontend/backend

**Fecha:** 2026-12-17
**Estado:** herramienta implementada y VERIFIED en PostgreSQL 17 embebido
(`node --test tools/migrations/reconcile-legacy.test.mjs`). La aplicación sobre
la base real de staging queda **BLOCKED** en este entorno por falta de
credenciales y de host de staging; no se ejecutó ningún cambio sobre Render,
Cloudflare ni la base real.

## 1. Causa raíz demostrada

| Linaje | 0018 | 0019 | Portal público | Presencia/editorial |
|---|---|---|---|---|
| PR #44 (`feature/national-territory-frontend`, `6c4cd77`) | `0018_public_portal.sql` | `0019_admin_presence_editorial.sql` | 0018 (151 líneas) | 0019 |
| `main` (`9676288`) | `0018_notifications.sql` | `0019_notification_retention_and_chat_mute.sql` | 0025 (399 líneas, ampliado) | 0026 |

- El archivo heredado `0018_public_portal.sql` existe en el historial de git
  (commit `6de8b93`, rama PR #44) y **no** existe en `main` ni en
  `feature/frontend-progressive-development`.
- La base de staging se creó desde el linaje PR #44. Al desplegar Render con el
  linaje de `main`, `planMigrations()` compara versión, nombre y checksum y
  aborta antes de tocar nada:
  `nombre distinto para la migración 0018: aplicada 0018_public_portal.sql, en disco 0018_notifications.sql`.
- `0019_admin_presence_editorial.sql` (PR #44) y `0026_admin_presence_editorial.sql`
  (`main`) tienen contenido idéntico salvo comentarios.
- `character_origin` difiere: la heredada exige `province_id NOT NULL`; la
  canónica (0025) usa el origen de primer nivel `character.origin_territory_id`
  (0023/0024) más el detalle municipal con FK a `municipality_reference`.
- El resto de tablas del portal (comunidad, sugerencias, reportes, apariencia)
  tienen las mismas columnas.
- El servicio Render estaba fijado a `feature/frontend-progressive-development`
  (HEAD remoto `ecaeaa2`, 2 commits por delante y 1 por detrás de `main`), no a
  `main`. Su lista de migraciones ya era la canónica.

## 2. Estrategia de reconciliación (sin pérdida y sin reescribir historia)

Herramienta: `tools/migrations/reconcile-legacy-portal.mjs`.

1. **Inspección de solo lectura** (`--inspect`, transacción `read_only`):
   informa estado, filas heredadas, siestas abiertas y pendientes. No escribe.
2. **Corte controlado** (responsabilidad del operador): copia recuperable
   verificada por restauración, modo mantenimiento, escritores antiguos
   detenidos y drenados. El script toma el advisory lock del migrador.
3. **Archivo del historial heredado:** copia las filas 0018/0019 con su nombre,
   checksum y fecha a `schema_migrations_legacy` y las retira de
   `schema_migrations`. No se modifica ningún archivo histórico ni se
   falsifican checksums.
4. **Apartado de tablas heredadas:** renombra las tablas de 0018 a
   `legacy_0018_*` (y `public_report_note` a `legacy_0019_public_report_note`)
   y sus índices con prefijo `legacy_*` para evitar colisiones de nombres.
5. **Migrador canónico real:** aplica 0018–0031 desde `db/migrations` con
   `runMigrations()`.
6. **Copia de datos:** inserta por columnas comunes con `ON CONFLICT DO NOTHING`
   en comunidad, sugerencias, reportes, notas y apariencia. Reconstruye
   `character.origin_territory_id` desde `province_id` cuando coincide con el
   catálogo vigente e inserta `character_origin` solo si el municipio pertenece
   a ese origen. Las tablas `legacy_*` se conservan como evidencia.
7. **Registro:** fila en `staging_reconciliation_log`. Reejecutar es idempotente
   (`already-complete`).

### Invariantes que el script verifica

- Las migraciones 0001–0017 aplicadas coinciden en nombre y checksum con
  `main`.
- Las filas heredadas 0018/0019 coinciden con el manifiesto de checksums:
  - `0018_public_portal.sql`: `d9bbb854866de236de1ea963513cf0c305a6422479ea39a9092cbef67c0a8409`
  - `0019_admin_presence_editorial.sql`: `9705ee30f59397568b71fc7ecec6ae7ec2c1e13722acb6902fd30ca707bea2b8`
- Aborta si existe alguna siesta abierta (0027 la rechaza).
- Aborta si el estado no es `legacy_pr44_pending` o `reconciliation_incomplete`.

## 3. Procedimiento exacto en staging

### 3.1 Copia y restauración demostrable

1. Crear una copia de la base de staging en el proveedor (snapshot/backup) o
   con `pg_dump --format=custom`. No contiene secretos en el repositorio.
2. Restaurar la copia en una base aislada y ejecutar el `--inspect` de la
   herramienta sobre la copia. Guardar el informe como evidencia.
3. Solo si la copia restaura y el informe coincide, continuar.

### 3.2 Ensayo en aislado

1. Clonar la copia restaurada a una segunda base de ensayo.
2. `npm ci && npm run build -w @nemesis/runtime`.
3. `MIGRATION_DATABASE_URL=<url-directa-ensayo> node tools/migrations/reconcile-legacy-portal.mjs --inspect`
4. `MIGRATION_DATABASE_URL=<url-directa-ensayo> node tools/migrations/reconcile-legacy-portal.mjs --apply --backup-verified --confirm-host=<host>`
5. Comprobar: `schema_migrations` llega a 0031 con checksums canónicos,
   `schema_migrations_legacy` archiva 0018/0019, los datos de portal están en
   las tablas canónicas y `/ready` (tras arrancar la API nueva) responde 200.

### 3.3 Corte de staging

1. Activar mantenimiento/drenar escritores antiguos. No reactivar el binario de
   la rama antigua.
2. Repetir 3.2 sobre la base real.
3. Desplegar el SHA candidato con frontend y backend alineados.

## 4. Alineación frontend/backend

- `render.yaml`: rama del servicio cambiada de
  `feature/frontend-progressive-development` a `main`. Sigue usando
  `autoDeployTrigger: checksPass` y `healthCheckPath: /ready`.
- `deploy-cloudflare.yml` y `pg-lab.yml`: la comprobación obligatoria pasa a
  llamarse `Actualización 0016 → 0031 · PostgreSQL 17/18`, acorde a las
  migraciones reales (0027 metabolismo, 0028 catálogo de alimentos, 0029
  instituciones, 0030 economía viva, 0031 reloj continuo y siesta).
- El SHA desplegado actualmente en Render y en Cloudflare no se pudo leer desde
  este entorno (sin token de Render ni de Cloudflare). **Bloqueo operativo:**
  hace falta `RENDER_API_KEY` o la consola del servicio y el SHA del Worker
  publicado para registrar la tabla de SHAs y disparar el despliegue.

## 5. Rollback

- Antes del corte: restaurar la copia verificada (no hay cambios aplicados).
- Después del corte: no se reejecuta el binario antiguo. Si falla, se repara
  hacia delante: las tablas `legacy_*` y `schema_migrations_legacy` permiten
  reconstruir datos; para volver a una copia anterior hay que reconciliar
  primero el máximo del reloj (`max_published_ms`) con el nuevo binario.
- Cloudflare y Render permiten volver al SHA anterior desde su historial de
  despliegues; el reloj continuo no pierde tiempo al cambiar de instancia.

## 6. Evidencia ejecutada (2026-12-17)

- `node --test tools/migrations/reconcile-legacy.test.mjs` (PostgreSQL 17
  embebido): **PASS**. Reproduce el fallo del migrador, comprueba que
  `--inspect` no escribe, reconcilia 0018–0031, conserva origen, hilo, reporte
  y nota, archiva historial, acepta escrituras nuevas y es idempotente.
- `node tools/migrations/run.mjs`: **PASS** (0016 → 0031 en base limpia y con
  datos, incluida actualización desde 0021).
- `node tools/game-core/run.mjs`: **PASS** (64 pruebas, incluye reloj continuo
  monotónico y siesta sin segunda línea temporal).
