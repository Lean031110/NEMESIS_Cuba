# Secuencia definitiva de migraciones y plan de integración — 2026-12-10

**Repositorio:** `Lean031110/NEMESIS_Cuba`
**Rama auditada:** `feature/national-territory-frontend` (PR #43, Draft)
**Base de PR #43:** `feature/notification-system-completion` (PR #39)
**HEAD de `main` según GitHub (indicado por el propietario):** `71e9eaeb981a7027ad5f6744954c4d604479e075`.
El sandbox local aún ve `cf2d85c`; la diferencia se debe a que el fetch local no
incluye los commits posteriores de documentación VIS-001. El HEAD actual de la rama remota de #43 es `3b399c2` (antes `e5aa218`, `f176dce`,
`96abd9d`). Los commits de la tercera pasada (`e4d15d6`…`d5fb4a6`) quedaron
superseded por las pasadas siguientes.
**Migración máxima en `main`:** `0017_chat_admin_announcements.sql`.

No se fusionó ninguna PR, no se renumeró ninguna migración de otra rama y no se
modificó `main`, #39, #40, #41, #42 ni #44.

## 1. Migraciones reales por rama

| PR | Rama | Migraciones propias | Estado |
| --- | --- | --- | --- |
| #39 | `feature/notification-system-completion` | `0018_notifications`, `0019_notification_retention_and_chat_mute`, `0020_npc_autonomy`, `0021_npc_lease_fencing`, `0022_npc_needs_economy_institutions` | Abierta, base de #43 |
| #40 | `feature/metabolism-nutrition` | `0018`–`0022` (heredadas de #39), `0023_metabolism_food`, `0024_food_catalog_base`, `0025_player_institutions` | Abierta |
| #41 | `feature/mission-windows-tutorial` | hereda #40 (`0018`–`0025`) y añade `0026_mission_windows` | Abierta, depende de #40 |
| #42 | `feature/phase-6-npc-ai` | `0018`–`0022` (heredadas de #39), `0023_npc_phase6` | Abierta |
| #43 | `feature/national-territory-frontend` | `0018`–`0022` (heredadas de #39), `0023_character_origin_territory`, `0024_origin_territory_reference` | Abierta, Draft |
| #44 | `feature/frontend-progressive-development` | `0018_public_portal` (solo una migración propia) | Abierta |

Hecho que corrige la premisa del encargo: **#44 no tiene 0018–0019; solo tiene
`0018_public_portal.sql`**. #42 no está confirmado por API; la única rama con una
migración `0023` exclusiva distinta es `feature/phase-6-npc-ai`
(`0023_npc_phase6.sql`). Se usa como candidata y se marca para confirmación del
propietario.

## 2. Colisiones reales

- `0018`: #39 (`notifications`) y #44 (`public_portal`).
- `0023`: #40 (`metabolism_food`), #42 (`npc_phase6`) y #43
  (`character_origin_territory`). #41 hereda la de #40 por dependencia.
- `0024`: #40 (`food_catalog_base`) y #43 (`origin_territory_reference`).
- `0025`: #40 (`player_institutions`).
- `0026`: #41 (`mission_windows`).

Ninguna migración ya publicada en `main` se renumera. Las no integradas sí.

## 3. Comparación de los dos órdenes

### Alternativa 1 — #44 primero y después #39

- #44 conserva `0018_public_portal`.
- #39 debe renumerar sus cinco migraciones a `0019`–`0023`.
- #43, que depende de #39, hereda el desplazamiento y sus dos migraciones pasan a
  `0024`–`0025`.
- #40 pasa a `0026`–`0028`, #41 a `0029` y #42 a `0030`.
- Hay que reescribir el ejecutor y las pruebas de #39 y volver a ejecutar su CI,
  más el de #43, #40, #41 y #42.

### Alternativa 2 — #39 primero, después #44 (recomendada)

- #39 conserva `0018`–`0022`.
- #44 renumera una sola migración: `0018_public_portal` → `0023_public_portal`.
- #43, ya basada en #39, conserva sus números relativos y pasa a
  `0024_character_origin_territory` y `0025_origin_territory_reference`.
- #40 → `0026`–`0028`; #41 → `0029_mission_windows` (hereda las 0023–0025 de
  #40); #42 → `0030_npc_phase6`.
- Solo se renumera un archivo de #44 y no se toca la cadena backend de #39.

**Recomendación:** alternativa 2. Producen la misma secuencia final
(`0018`–`0030`), pero la alternativa 2 renumera 1 archivo en vez de 5 y no obliga
a repetir la validación PostgreSQL de toda la cadena de #39. El frontend de #44
debe adaptarse después a la base de #39, no al revés.

### Riesgo de la recomendación

#44 introduce el sistema de diseño y el router nuevo; #39 y #43 modifican
`App.tsx`, `AuthPanel.tsx`, `authApi.ts`, `styles.css`, `client.ts`,
`services/api/src/auth.ts`, `tools/e2e/run.mjs` y `tools/migrations/run.mjs`. Tras
integrar #39, #44 debe rehacer su capa visual sobre esos contratos y volver a
pasar `design:check`. Ese trabajo pertenece a #44; #43 solo debe adaptar su
onboarding al router y a los tokens compartidos cuando el orden se autorice.

## 4. Secuencia definitiva propuesta

| Orden | PR | Migración final | Acción |
| --- | --- | --- | --- |
| 1 | #39 | `0018_notifications` … `0022_npc_needs_economy_institutions` | Integrar sin renumerar |
| 2 | #44 | `0023_public_portal` | Renumerar `0018_public_portal`; adaptar diseño a #39 |
| 3 | #43 | `0024_character_origin_territory`, `0025_origin_territory_reference` | Merge no destructivo de #39; renumerar `0023`/`0024` |
| 4 | #40 | `0026_metabolism_food`, `0027_food_catalog_base`, `0028_player_institutions` | Renumerar `0023`–`0025` |
| 5 | #41 | `0029_mission_windows` | Conservar 0023–0025 de #40; renumerar `0026` |
| 6 | #42 | `0030_npc_phase6` | Renumerar `0023` |

Reglas de ejecución:

1. Renumerar es renombrar el archivo y actualizar el ejecutor y las pruebas de la
   misma PR; nunca cambiar el contenido de una migración ya aplicada en `main`.
2. Cada integración vuelve a ejecutar: base nueva (`0017`→HEAD) y actualización
   desde el esquema real anterior, con PostgreSQL 17 y 18.
3. Un CI verde de otra rama no se hereda: se repite sobre la base fusionada.
4. No se cambia la base de #43 a `main` hasta que #39 esté integrada o se
   autorice explícitamente otra secuencia.

## 5. Estado de #43 en esta pasada

- Base sin cambios: `feature/notification-system-completion`.
- Draft: sí.
- Migraciones de la rama: `0023` y `0024` (se renumerarán solo al autorizarse la
  secuencia; no se hace por iniciativa propia).
- Conflicto de migración conocido y documentado; el código de #43 no depende de
  los números de archivo, solo del orden del ejecutor.
