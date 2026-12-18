# Consolidación integral y cierre de ingeniería — 2026-12-17

**Estado:** entrega parcial verificable. **Base:** `main` en `a3e5bfd620990c62e1eed821e628b66f948f8b6e` (integradas #106 y #108; el análisis original partió de `9676288`).
**Rama de integración:** `integrate/engineering-close-2026-12-17`.

Este documento separa lo que se verificó, lo que queda implementado sin verificar,
lo que está bloqueado y el siguiente lote. No usa `VERIFIED` sin evidencia ejecutada.

## 1. Auditoría real del 2026-12-17

- Repositorio: `Lean031110/NEMESIS_Cuba`, público, rama predeterminada `main`.
- `git ls-remote` confirma `main = 9676288f503b60a70a5996f68f050aff404dbf2b`.
- PR abiertas: 50 al 2026-12-18. **#104 sigue abierta** (documentación); no se declara fusionada. **#106** se integró como squash `7332c8a`; **#108** como `a3e5bfd`.
- Ramas remotas: 51 ramas de trabajo más `main`; la rama de staging
  `feature/frontend-progressive-development` está en `ecaeaa2` y **no es
  descendiente de `main`** (historial divergente: portal numerado 0018/0019).
- CI: workflows `ci.yml`, `e2e-browser.yml`, `pg-lab.yml`, `p1-foundation.yml`,
  `p2-movement.yml`, `economy-lab.yml`, `deploy-cloudflare.yml`,
  `staging-smoke.yml`.
- Migraciones en `main`: 0001–0030 contiguas.

### 1.1 Estado real de staging (solo lectura)

| Servicio | Observación 2026-12-17 |
|---|---|
| Render `nemesis-cuba-test-api-74wj` | Servicio web `srv-dcdjqi6k1f9s738rt16g`, plan free, rama configurada **`feature/frontend-progressive-development`**, `autoDeploy` apagado (`autoDeployTrigger: off`), rama del Blueprint del repo ahora `main`. |
| Último deploy activo | `dep-dcdkg76k1f9s738u9gcg` (live), commit `fe4dd71` del 2026-12-11, **no** es el HEAD de `main`. |
| Deploy fallido | `dep-dcfuv5c0916s73cddnfg` del 2026-12-14, `update_failed`. Log citado: `nombre distinto para la migración 0018: aplicada 0018_public_portal.sql, en disco 0018_notifications.sql`. |
| `/health/live` | `200 {"status":"ok","service":"nemesis-cuba-api","version":"0.1.0"}` |
| `/ready` | `200 {"status":"ready","database":"ok","migrations":{"applied":19,"expected":19},"kernel":"READY"}` — mide el build antiguo (`fe4dd71`), que espera 19 migraciones. |
| `/health` | Sin respuesta en 15 s (se usa `/health/live`). |
| `/public/status` | `403 forbidden` sin `NEMESIS_EDGE_SECRET` (comportamiento esperado del borde). |
| Neon | Proyecto `frosty-resonance-96688864` (PG18), rama `staging` (`br-misty-sky-bdjuwvex`); copia `staging-pre-render-backup-2026-12-10`. No se creó copia nueva porque la herramienta disponible no crea ramas. |
| Cloudflare | Sin credenciales en este entorno; no se pudo inspeccionar ni desplegar. |

**Causa raíz comprobada:** la rama de staging aplicó `0018_public_portal.sql` y
`0019_admin_presence_editorial.sql` (19 filas). `main` renumero el portal como
`0025` y la administración como `0026`, con `0018_notifications.sql` en su
lugar. Comparación de archivos:

- 0001–0017: checksums idénticos entre ambas ramas.
- `0018_public_portal.sql` vs `0025_public_portal.sql`: `0025` es superconjunto;
  añade `municipality_reference` (167 municipios), funciones y triggers de
  validación municipal y FK; `character_origin` legado tiene `province_id NOT
  NULL` que `0025` ya no usa (el origen canónico vive en
  `character.origin_territory_id`, 0023/0024).
- `0019_admin_presence_editorial.sql` vs `0026_admin_presence_editorial.sql`:
  mismas sentencias SQL; solo cambia la cabecera de comentario.

### 1.2 Matriz de PR (47 abiertas)

| PR | Rama / funcionalidad | Estado real | Acción |
|---|---|---|---|
| #74 | Consolidación integral: reloj/tick atómico, recuperación worker, metabolismo, instituciones, 0031 ventanas | 188 archivos, +23.7k; base `b6e5675`; conflicto con OMEGA II (`d16260e`) y sin reconciliar. | **Rescatar selectivamente.** No fusionar tal cual. |
| #65 | Metabolismo, alimentación, instituciones | Apilada sobre #40/#41; ~19k líneas; base anterior a OMEGA II. | **Rescatar selectivamente.** |
| #95 | Worker: reintento de `world.tick` | Commit útil `0483739` depende de base no integrada. | **Mantener abierta por bloqueo.** |
| #96 | Worker: evidencia diaria UTC | Commits `5868b57`, `743f68b` dependen de #74/#95. | **Mantener abierta por bloqueo.** |
| #100 | Relevo: claves de ticks y catálogo 0027 | `5ace6f5` choca con OMEGA II en `services/worker/src/economy.ts`. | **Mantener abierta; reconciliar con OMEGA II.** |
| #98 | QA recuperación y staging | Batería sobre #74; choque actual al intentar rescatar solo el último commit. | **Mantener abierta; actualizar a la candidata.** |
| #101 | Ensayo QA conjunto | Laboratorio, explícitamente no fusionable. | **Mantener abierta como laboratorio.** |
| #99 | Acceso móvil y contraste | 3 archivos, +14/−5. Rescatada completa (commits `2421df1`, `ff810bf`) en la rama de integración. | **Sustituida por la PR de integración.** |
| #102 | Teléfono accesible (foco Misiones y contraste Avisos) | Commit `4e4e896` rescatado limpio; el resto depende de #74/#65. | **Rescate parcial; mantener abierta para el resto.** |
| #75 | Geografía nacional y piloto Camagüey | 47 archivos; pendiente de revisión de atribución ODbL y hallazgos geométricos. | **Mantener abierta; no publicar datos OSM.** |
| #42 | NPC Fase 6 | Apilada sobre ramas históricas; +2.8k. | **Auditar/rescatar selectivamente; nunca dar autoridad económica a IA.** |
| #92 | NPC propuestas trazables | 4 archivos, +281; laboratorio TEST_ONLY. | **Mantener abierta como laboratorio.** |
| #64 | Integración pack visual Plan A | 361 archivos; requiere permisos y revisión de assets. | **Mantener abierta por licencias.** |
| #2 | Lote visual 1 (base antigua) | 978 archivos; solapado con #64 y sin aprobación visual. | **Mantener abierta; no publicar assets sin permiso.** |
| #91, #90, #89, #88, #87, #86, #85, #84, #83, #82, #81 | Dependabot (Vitest 4 y 5, ESLint 10, Vite 8, Actions, jsdom, TypeScript/Node del lab) | Varias compiten por la misma dependencia; no se aceptaron en bloque. | **Aplazar.** Una sola actualización de Vitest, verificada con Node 22 y CI completo. |
| #80, #79, #73, #68, #59, #55, #53, #52, #37, #26, #20, #19, #14, #13, #11, #8, #5, #4 | Ramas históricas, docs, laboratorios o config | Sin cambios pendientes de este lote; muchas ya sustituidas por trabajo en `main`. | **Mantener abiertas / auditar en el siguiente lote.** No cerrar en bloque. |

## 2. Cambios aplicados en esta entrega

1. **Reconciliación explícita del historial legado de staging** en
   `packages/runtime/src/migrations.ts`, `migrate-cli.ts` e `index.ts`:
   - Manifiesto `LEGACY_PORTAL_RECONCILIATION` con checksums exactos de los dos
     archivos legados.
   - Comando explícito `--reconcile-legacy-portal` o
     `MIGRATION_RECONCILE_LEGACY_PORTAL=yes` (no se ejecuta nunca solo).
   - Verifica estado exacto de partida; archiva las filas legadas completas en
     `schema_migration_legacy`; retira solo esas filas de `schema_migrations`;
     aplica 0018–0024; migra `character_origin.province_id` a
     `character.origin_territory_id` (aborta si hay una provincia sin
     referencia canónica) y retira la columna heredada; aplica 0025 y 0026
     canónicas; aplica 0027–0030. Todo en una transacción con advisory lock.
   - `--dry-run` informa sin escribir. Repetirlo devuelve `already_reconciled`.
   - No modifica archivos de migración ni checksums históricos; no borra la
     base; no ejecuta reset.
2. **Prueba reproducible del estado real de staging** en
   `tools/migrations/run.mjs` con fixtures `tools/migrations/fixtures/legacy-portal/`
   (0018/0019 exactos de la rama). Primero prueba el estado legado (19 filas) y
   el dry-run; luego la reconciliación completa, datos preservados, 167
   municipios, trigger, columna `resolution`, idempotencia y migrador normal al
   día.
3. **Configuración de despliegue revisada sin activar despliegues:**
   - `render.yaml` **no se modifica en esta entrega**. Cambiar el servicio de
     staging a `main` o activar `checksPass` requiere autorización del
     propietario y una acción de dashboard; fusionar un cambio de blueprint no
     debe provocar un despliegue no autorizado.
   - `.github/workflows/pg-lab.yml` y `.github/workflows/deploy-cloudflare.yml`:
     el check obligatorio de actualización pasa a
     `Actualización 0001 → 0030 · PostgreSQL 17/18`, refleja las migraciones
     0027–0030 reales y deja de referirse a 0026.
4. **Rescate accesible:** commits de #99 (formulario primero en móvil, título sin
   guiones) y `4e4e896` de #102 (foco/scroll de Misiones y contraste de Avisos).

## 3. Pruebas ejecutadas en este entorno

| Comando | Resultado |
|---|---|
| `npm ci` | PASS |
| `npm run design:check` | PASS |
| `npm run lint` | PASS |
| `npm run typecheck` | PASS |
| `npm run build` | PASS |
| `npm test` | PASS (todos los workspaces) |
| `npm run test:tools` | PASS |
| `npm run test:edge` | PASS |
| `npm run test:migrations` (PostgreSQL 17 real) | PASS; incluye `RECONCILIACIÓN LEGADO OK` y pruebas negativas/rollback |
| `tools/migrations/run.mjs` con PostgreSQL 18 real | PASS; misma cobertura sobre `18.7` |
| `npm run build -w @nemesis/web` | PASS |
| `npm run test:e2e` | PASS en este entorno con Chromium headless instalado; cinco viewports y recorrido de juego. |

El laboratorio PostgreSQL 18 se ejecutó localmente con binarios embebidos
`18.7` sobre bases desechables. CI repite PG17/PG18 en `pg-lab.yml` sobre el
SHA de la PR.

## 4. Bloqueos reales para desplegar staging

1. **Copia recuperable de staging:** la herramienta de Neon disponible lista y
   lee metadatos, pero no crea ramas. Antes de tocar datos de staging se requiere
   una rama/copia recuperable nueva y verificar restauración. El procedimiento
   está listo y probado en base desechable PG17.
2. **Rama del servicio Render:** `nemesis-cuba-test-api-74wj` sigue apuntando
   a `feature/frontend-progressive-development` con despliegue automático
   apagado. Cambiarla a `main` y activar `checksPass` es una acción de dashboard
   que requiere autorización expresa del propietario; esta PR no la ejecuta ni
   cambia `render.yaml`.
3. **Cloudflare:** sin `CLOUDFLARE_API_TOKEN` accesible en este entorno no se pudo
   verificar la rama desplegada ni ejecutar el Worker. El deploy se dispara por
   GitHub Actions con el Environment `staging`.
4. **Secretos de QA remoto:** `staging-smoke.yml` falla en Playwright remoto;
   no se pudieron leer sus logs desde aquí (sin `gh`/token). Se requiere revisar
   la ejecución concreta y el `E2E_BASE_URL`/cuenta sintética del Environment.

## 5. Procedimiento de rollback

- Reconciliación: es una transacción única; si falla, rollback automático y no
  queda historial parcial. Si se debiera volver atrás tras confirmar, restaurar
  la copia previa de staging (rama Neon) y desplegar el commit `fe4dd71`
  (build antiguo compatible con 19 migraciones). No ejecutar `reset` ni borrar
  filas de `schema_migration_legacy`.
- Código: revertir el merge de la PR de integración en `main`; el esquema
  0001–0030 sigue compatible con el binario anterior solo si no se aplicó la
  reconciliación. Con reconciliación aplicada, no volver a binarios que esperan
  0018_public_portal.
- Worker/economía: no se cambió el reloj ni la siesta en esta entrega.

## 6. Pendiente y siguiente lote priorizado

1. Crear copia Neon de `staging`, ensayar la reconciliación contra esa copia
   (no ejecutarla aún en la base activa), verificar `/ready` con 30 esperadas.
2. Cambiar Render a rama `main`, activar `checksPass`, desplegar el SHA exacto y
   comprobar `/health/live`, `/ready`, `/public/status` con el Worker.
3. Obtener logs reales de `staging-smoke.yml`, corregir la causa sin debilitar
   aserciones y documentar secretos faltantes.
4. Reconciliar #74 con OMEGA II: retirar pausa y `timeOffsetMs` (NC-101),
   siesta de 30 s como actividad (NC-102), movimiento por destino (NC-103),
   proximidad (NC-104) y cámara/zoom (NC-105), preservando el ledger OMEGA II.
5. Integrar #65/#95/#96/#100 tras esa base con sus pruebas reejecutadas en PG17 y
   PG18.
6. Revisar #75 (geografía) con foco en licencia ODbL, atribución, portales de
   tesela y hash de escena; mantener territorios sin geometría fuera de
   «jugable».
7. Auditar Dependabot con una sola versión de Vitest compatible con Node 22.

## 7. Estado de objetivos NC-101 a NC-105 en `main`

`main` todavía contiene el modelo heredado de pausa y compensación de siesta
(`packages/game-store/src/life.ts`, `clock.ts`, `npc-autonomy.ts`), y el
movimiento P2 sigue siendo por direcciones cardinales. **No se declara
implementado NC-101–NC-105.** La documentación canónica
`docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md` sigue siendo
la autoridad.
