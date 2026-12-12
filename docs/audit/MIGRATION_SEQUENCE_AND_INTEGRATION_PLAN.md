<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:99e5ee41236aaf9999905d1959e0ff5abe3f885289054759f6027a56ef861aa1 -->

# Plan histórico de migraciones del 11 de diciembre de 2026

> No ejecutar como procedimiento vigente. El portal ocupó 0025–0026; metabolismo, alimentos, instituciones, OMEGA y misiones usan 0027–0031 en el candidato. Consultar el [runbook de instalación y actualización](../../db/migrations/README.md).

<!-- /coderabbit-ai-generated:v1 -->

## 0.1 Ejecución real (2026-12-11)

- PR #39 fusionada con el SHA esperado `0b24db6e150cd3dafd48b9dc5fa24427d546edfa`.
  SHA de merge: `d93bb5a0e27cca015977f7b5478de839dc830225`.
- `main` pasa a `d93bb5a` y contiene `0018`–`0022` de #39.
- PR #38 cerrada como fusionada por GitHub (`516330d`); no queda trabajo suyo
  fuera de `main`.
- Ninguna otra PR se fusionó. La secuencia propuesta `0018`–`0031` sigue sin
  aplicarse: #44 no se puede actualizar sin resolver el conflicto funcional de
  las dos superficies de juego (`docs/status/91_NATIONAL_TERRITORY_FINAL_READINESS.md` §0.1).
- El ejecutor de migraciones no se ha vuelto a probar contra PostgreSQL en este
  entorno (no hay servidor local); la validación de la CI de #39 es la única
  evidencia de la secuencia `0016 → 0022`.

**Repositorio:** `Lean031110/NEMESIS_Cuba`
**Rama auditada:** `feature/national-territory-frontend` (PR #43, Draft)
**Base de PR #43:** `feature/notification-system-completion` (PR #39)
**`main` verificado por API:** `71e9eaeb981a7027ad5f6744954c4d604479e075`
**HEAD de #43 verificado por API:** `23c64731c537e2d1c41dce4d4c1f8b7b5a597e61`
**Migración máxima en `main`:** `0017_chat_admin_announcements.sql`

No se fusionó ninguna PR, no se renumeró ninguna migración de otra rama y no se
modificó `main`, #39, #40, #41, #42 ni #44.

## 0. Corrección de la premisa del encargo

Una versión anterior de este documento registraba `3b399c2` como HEAD de #43 y
afirmaba que los cambios posteriores de `main` eran solo documentales. Ambas
cosas son falsas:

- `main` no solo avanzó en documentación. Desde `cf2d85c` hasta `71e9eae`
  entraron 68 commits, entre ellos refactorizaciones de tokens de diseño en
  `apps/web/src/styles.css`, `App.tsx`, pruebas de diseño y cambios de CI.
- El HEAD real de #43 es `23c6473`, no `3b399c2`.
- #39 ya no está divergida: su rama contiene `main` mediante el merge
  `9a421e1` ("merge: integrate main into notification system completion") y su
  base de PR es `main`. La reconciliación de #39 con `main` ya está hecha y su
  CI está verde. El estado `mergeable:false` que citaba el encargo ya no aplica.

## 1. Migraciones reales por rama (verificado por `git ls-tree`)

| PR | Rama | Migraciones propias | Estado |
| --- | --- | --- | --- |
| #39 | `feature/notification-system-completion` | `0018_notifications`, `0019_notification_retention_and_chat_mute`, `0020_npc_autonomy`, `0021_npc_lease_fencing`, `0022_npc_needs_economy_institutions` | Abierta, base `main`, mergeable, 12 checks verdes |
| #40 | `feature/metabolism-nutrition` | `0023_metabolism_food`, `0024_food_catalog_base`, `0025_player_institutions` | Abierta, base antigua de #39 (`e9168ed`) |
| #41 | `feature/mission-windows-tutorial` | `0026_mission_windows` (hereda 0018–0025 de #40) | Abierta, base #40 `b3a3e51`, mergeable |
| #42 | `feature/phase-6-npc-ai` | `0023_npc_phase6` | Abierta, base #39 `c7597c2` (antigua) |
| #43 | `feature/national-territory-frontend` | `0023_character_origin_territory`, `0024_origin_territory_reference` | Abierta, Draft, base #39 `c7597c2` (antigua) |
| #44 | `feature/frontend-progressive-development` | `0018_public_portal`, `0019_admin_presence_editorial` | Abierta, base `main`, mergeable, 14 checks verdes |

**Corrección importante:** #44 tiene **dos** migraciones propias, no una. Este
documento decía antes que solo tenía `0018_public_portal`. La segunda,
`0019_admin_presence_editorial.sql`, también colisiona con la cadena de #39.

#42 queda confirmada por API como `feature/phase-6-npc-ai` (base
`c7597c2`, HEAD `7f4d215`).

## 2. Colisiones reales

- `0018`: #39 (`notifications`) y #44 (`public_portal`).
- `0019`: #39 (`notification_retention_and_chat_mute`) y #44
  (`admin_presence_editorial`).
- `0023`: #40 (`metabolism_food`), #42 (`npc_phase6`) y #43
  (`character_origin_territory`). #41 hereda la de #40 por dependencia.
- `0024`: #40 (`food_catalog_base`) y #43 (`origin_territory_reference`).
- `0025`: #40 (`player_institutions`).
- `0026`: #41 (`mission_windows`).

Ninguna migración ya publicada en `main` se renumera. Las no integradas sí.

## 3. Consecuencia de la segunda migración de #44

La matriz pedida por el propietario (`#43` → `0024`/`0025`, `#40` → `0026`–`0028`,
`#41` → `0029`, `#42` → `0030`) supone que #44 aporta una sola migración. Con
dos, la secuencia real cambia.

### Secuencia A — respetar las dos migraciones de #44 (recomendada)

| Orden | PR | Migraciones finales |
| --- | --- | --- |
| 1 | #39 | `0018`–`0022` |
| 2 | #44 | `0023_public_portal`, `0024_admin_presence_editorial` |
| 3 | #43 | `0025_character_origin_territory`, `0026_origin_territory_reference` |
| 4 | #40 | `0027_metabolism_food`, `0028_food_catalog_base`, `0029_player_institutions` |
| 5 | #41 | `0030_mission_windows` |
| 6 | #42 | `0031_npc_phase6` |

### Secuencia B — conservar la matriz `0018`–`0030`

Exige que #44 entregue una sola migración (por ejemplo, unir
`0018_public_portal` y `0019_admin_presence_editorial` en un archivo). No es
recomendable: cada migración tiene su prueba y su rollback documentado, y unir
dos cambios aplicados por separado complica la actualización del esquema.

**Decisión pendiente del propietario.** Este documento no la toma por su cuenta.
Recomendación: secuencia A, con migraciones finales `0018`–`0031`.

## 4. Reglas de ejecución

1. Renumerar es renombrar el archivo y actualizar el ejecutor y las pruebas de la
   misma PR; nunca cambiar el contenido de una migración ya aplicada en `main`.
2. Cada integración vuelve a ejecutar: base nueva (`0017`→HEAD) y actualización
   desde el esquema real anterior, con PostgreSQL 17 y 18.
3. Un CI verde de otra rama no se hereda: se repite sobre la base fusionada.
4. No se cambia la base de #43 hasta que #39 y #44 estén en `main`.

## 5. Estado real de cada PR (API de GitHub, 2026-12-11)

| PR | HEAD | Base | Mergeable | Checks |
| --- | --- | --- | --- | --- |
| #37 | `e2b5ee8` | `main` `26f5acc` (antigua) | sí (clean) | — |
| #38 | `516330d` | `main` `38f53d2` (antigua) | no (dirty) | — |
| #39 | `0b24db6` | `main` `71e9eae` | sí (clean) | 12/12 verdes |
| #40 | `b3a3e51` | #39 `e9168ed` (antigua) | desconocido | no verificado en esta pasada |
| #41 | `9b49f57` | #40 `b3a3e51` | sí (clean) | 12/12 verdes |
| #42 | `7f4d215` | #39 `c7597c2` (antigua) | desconocido | no verificado en esta pasada |
| #43 | `23c6473` | #39 `c7597c2` (antigua) | desconocido | 12/12 verdes |
| #44 | `c22bc64` | `main` `71e9eae` | sí (clean) | 14/14 verdes |

Hechos de historia:

- #38: su HEAD `516330d` es ancestro de #39. Cuando #39 se fusione, #38 quedará
  contenida; se puede cerrar entonces, con evidencia.
- #37: su HEAD `e2b5ee8` **no** está en `main`, ni en #43, ni en #44. No está
  incorporada; sigue siendo trabajo único y abierto.
- #40 y #42 siguen colgando de commits antiguos de #39. Deben reconciliarse antes
  de su turno.

## 6. Bloqueo actual de la integración

La secuencia no puede ejecutarse desde este entorno:

- No hay `gh` ni token de la API de GitHub.
- `git push` a las ramas del repositorio falla por falta de credenciales
  (`could not read Username`).
- La única escritura remota disponible es `cloud_git push`, que empuja a `main`
  directamente. Usarla violaría la protección de ramas y la regla de fusionar
  solo mediante PR.

Por eso no se ha fusionado nada ni se ha actualizado la descripción de #43 en
GitHub. Los cambios locales de esta pasada (informes y texto de aserción del
E2E) quedan en el árbol de trabajo, sin publicar.
