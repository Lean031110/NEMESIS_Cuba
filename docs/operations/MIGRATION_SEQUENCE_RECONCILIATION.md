# Reconciliación de la secuencia de migraciones (#143, #142 y #139)

**Fecha:** 2027-01-02
**Base auditada:** `main` = `61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba` (0001–0032)
**Estado:** auditoría y plan. Ninguna de las tres PR se ha fusionado ni modificado.
**Límites:** no se tocó Neon ni ninguna base real. Las pruebas usan PostgreSQL
desechable (17 y 18) con datos sintéticos. **No se decide el modelo de zona ni
se renumera ninguna migración en este documento.**

---

## 1. Inventario

### 1.1 Historial vigente en `main`

`db/migrations` contiene 32 migraciones aplicadas, `0001_initial_schema` … `0032_continuous_world_clock.sql`, más el README. Este historial no se edita ni se renumera: cualquier archivo aplicado conserva nombre y checksum.

### 1.2 Migraciones nuevas de cada PR

| PR | Rama | HEAD | Archivo en la PR | Versión que ocupa | Contenido | Dependencias |
| --- | --- | --- | --- | --- | --- | --- |
| #143 | `feat/national-geography-complete` | `3c466cf2d614` | `0033_player_geography_zone.sql` | `0033` | Añade `municipality_code` y `scene_id` a `world_player_state` (backfill `2301` / `barrio-primer-encuentro`), crea `player_geography_travel` y su índice. | `world_player_state` (0003/0031). Aditiva. |
| #139 | `integration/base-ready-v1` | `97a7c318963e` (base `387e84ac`) | `0033_player_zone.sql` | `0033` | Añade `zone_id` a `world_player_state` (default `barrio-primer-encuentro`) y normaliza filas. | `world_player_state`. Aditiva. |
| #139 | `integration/base-ready-v1` | `97a7c318963e` (base `387e84ac`) | `0034_route_zone.sql` | `0034` | Añade `zone_id` a `player_movement_route` y su índice. | `player_movement_route` (0031). Aditiva. |
| #142 | `feat/ai-native-intelligences-2026-12-25` | `1f43da0a9e67` | `0033_npc_dialogue.sql` | `0033` | `npc_dialogue_session`, `npc_dialogue_turn`. | `npc_agent` (0008). |
| #142 | id. | id. | `0034_npc_social_bonds.sql` | `0034` | `npc_social_bond`, `npc_social_encounter`. | `npc_agent`. |
| #142 | id. | id. | `0035_world_narrative.sql` | `0035` | `world_narrative_state`. | `world`/`game_world_clock`. |
| #142 | id. | id. | `0036_world_safety_heartbeat.sql` | `0036` | `world_safety_heartbeat`. | `world`. |
| #142 | id. | id. | `0037_npc_market_quotes.sql` | `0037` | `npc_market_quote`. | `world`, `npc_agent`/economía. |
| #142 | id. | id. | `0038_state_intelligence.sql` | `0038` | `state_service_request`, decisiones y snapshots. | `world`, `character`. |
| #142 | id. | id. | `0039_npc_employment_households.sql` | `0039` | `npc_household`, `npc_household_member`, turnos. | `npc_agent`, `npc_provision` (0022/0030). |
| #142 | id. | id. | `0040_npc_activity_buying.sql` | `0040` | Sustituye la restricción `npc_agent_activity_kind_check` para añadir `buying`. | `npc_agent` (0008, 0020). |

Estado de las fuentes al 2027-01-02: #143 y #142 tienen base `61009d39` y
`mergeable_state=clean`; #139 conserva base `387e84ac` y
`mergeable_state=dirty`. Los fixtures del laboratorio son **byte a byte
idénticos** a las migraciones de esos tres heads (comparado con `diff`), aunque
el campo `head` de `fixtures/manifest.json` sigue citando los heads originales
(`9ce85c3a` y `6590d0e6`). Se actualizará la procedencia cuando el titular
apruebe la secuencia; no se toca aquí.

Todas las migraciones nuevas son aditivas o amplían restricciones. Ninguna usa
`DROP TABLE` ni borra datos. Los consumidores son los stores y rutas de cada PR
(`services/api/src/*`, `packages/npc`, `packages/narrative`, `packages/geography`,
`packages/game-store`), no otros módulos de `main`.

## 2. Colisiones reales

### 2.1 Numeración

| Versión | #143 | #139 | #142 |
| --- | --- | --- | --- |
| `0033` | `0033_player_geography_zone.sql` | `0033_player_zone.sql` | `0033_npc_dialogue.sql` |
| `0034` | — | `0034_route_zone.sql` | `0034_npc_social_bonds.sql` |
| `0035`–`0040` | — | — | `0035` … `0040` |

El migrador (`parseMigrations`) rechaza versiones duplicadas y huecos. Hoy `main`
termina en `0032`; las tres PR parten de bases antiguas y cada una propone su
propio `0033`.

### 2.2 Solapamiento funcional entre #139 y #143

Ambas PR amplían la zona jugable más allá del primer barrio, ambas escriben en
`world_player_state` y ambas compiten por las mismas rutas de movimiento. La
diferencia no es solo de nombres de columna:

| Aspecto | #143 (`3c466cf2`) | #139 (`97a7c318`) |
| --- | --- | --- |
| Columnas en `world_player_state` | `municipality_code` (`^[0-9]{4}$`) y `scene_id` | `zone_id` (texto 1–64) |
| Unidad de ubicación | Municipio + escena/mapa municipal | Zona/barrio del registro cerrado `AUTHORITATIVE_NEIGHBORHOODS` |
| Transición de ubicación | `POST /worlds/:worldId/players/me/travel` con `{destination, mode}`; valida geometría municipal | `POST /worlds/:worldId/players/me/zone` con `{zoneId, sequence}`; valida contra el registro de zonas |
| Historial de viaje | Tabla `player_geography_travel` (origen, destino, modo, distancia, duración, transportes) | No añade historial; el viaje queda en la ruta de movimiento |
| Rutas | No añade `zone_id` a `player_movement_route` | Añade `zone_id` a `player_movement_route` y su índice |
| Consumidores de servidor | `services/api/src/geography.ts` (rutas públicas y viaje), `geography-zone.ts`, `app.ts` | `services/api/src/player-store.ts`, `movement.ts`, `app.ts` |
| Consumidores de web | `GameView.tsx` (formulario «Viajar»), `httpMovementApi.ts`, `movementClient.ts`, `NeighborhoodScene.ts`, `zoneClient.ts` | `GameView.tsx`, `httpMovementApi.ts`, `movementClient.ts`, `NeighborhoodScene.ts`, `WorldApp.tsx` |
| Contrato de movimiento | Mantiene `POST /movement` y `/movement/destination`; añade `/travel` | Cambia el cuerpo de movimiento a `{zoneId, sequence}` y añade `/zone` |

Las columnas SQL son compatibles entre sí (nombres distintos, ambas aditivas),
pero el código que las consume compite por las mismas rutas y modelos:
`services/api/src/app.ts`, `movement.ts`, `player-store.ts`,
`apps/web/src/game/GameView.tsx`, `movementClient.ts` y `NeighborhoodScene.ts`
aparecen en ambas PR. **No se deben fusionar ambas sin una decisión explícita de
modelo de ubicación.** La numeración resuelta no elimina ese conflicto de
producto.

### 2.3 Opción técnica a evaluar (no decidida)

Para que el titular elija con datos, la opción con menos duplicación es tratar
#143 como fuente canónica de ubicación:

1. `municipality_code` + `scene_id` identifican la ubicación autoritativa y
   `player_geography_travel` conserva el historial del viaje intermunicipal.
2. `zone_id` de #139 se deriva de `scene_id` (o se conserva como clave de
   validación de movimiento equivalente) y `player_movement_route.zone_id` se
   rellena con esa misma clave. No se mantienen dos verdades de ubicación.
3. `/travel` es la única transición intermunicipal. `/zone` solo se conserva si
   resuelve un cambio de escena intra-municipal que `/travel` no cubra; si no,
   se retira antes de fusionar #139.
4. El cliente no calcula ubicación: recibe `municipalityCode`, `sceneId` y
   `zoneId` coherentes del servidor y solo dibuja.

La opción simétrica (si el titular prefiere `zone_id` como canónico) es alinear
`scene_id` a `zone_id` y dejar `player_geography_travel` como historial. En
ambas, la decisión de producto es la misma: **una sola clave de ubicación
autoritativa**, no dos columnas que puedan divergir.

Pruebas que debe exigir cualquier opción antes de fusionar:

1. Migración desde `0032` con jugador, ruta y viaje sintéticos: defaults
   correctos, sin nulos y sin pérdida de posición, dirección ni versión.
2. `POST /travel` y `POST /zone` (si sobrevive) exigen `If-Match` e
   `Idempotency-Key`; sin `If-Match` responden 428; una repetición con la misma
   clave devuelve el mismo resultado y no incrementa la versión dos veces.
3. `GET /movement` devuelve `municipalityCode`, `sceneId` y `zoneId`
   coherentes; una ruta nueva guarda la misma clave que el estado; un viaje
   cierra la ruta anterior y actualiza el estado en una sola transacción.
4. Rechazo de municipio/escena/zona desconocidos, geometría inválida,
   secuencia no monotónica y petición de otro `worldId`/jugador.
5. Cliente: el formulario de viaje y el control de movimiento leen la misma
   respuesta del servidor; ninguna posición se inventa en el cliente.
6. Rollback: retirar solo tablas/columnas/índices nuevos; en #142, restaurar la
   restricción `npc_agent_activity_kind_check` previa a `buying`.
7. Repetición del laboratorio `tools/migrations/sequence-lab/run.mjs` en PG17 y
   PG18 con los SQL definitivos, no solo con los fixtures actuales.

### 2.4 Guardas y documentación

- `tools/ci/workflow-consistency.test.mjs` anuncia hoy `0001 → 0032` y compara
  con la última migración de `db/migrations`; al integrar la primera PR con
  migraciones, el rango anunciado en `pg-lab.yml` y el README deben actualizarse
  en el mismo cambio.
- `tools/migrations/run.mjs`, `render.yaml` y los documentos de estado fijan
  `0032`; cada PR debe actualizar sus propias referencias al rebasar.
- El checksum de cada archivo queda en `schema_migrations`; renumerar solo es
  válido para migraciones **no aplicadas**. Las PR #139 y #142 no están
  fusionadas, así que sus archivos aún pueden renumerarse antes de integrar.

## 3. Secuencia canónica propuesta

**Opción A (secuencia probada): #143 → #139 → #142**

> La §7.4, añadida tras re-ejecutar el laboratorio el 2027-01-02, recomienda como
> menor riesgo integrar #143 y **aparcar #139** hasta decidir el modelo de zona.
> Eso reduciría #142 a `0034`–`0041`. La elección sigue pendiente del titular;
> este documento no la decide.

| Orden de integración | PR | Archivo origen | Nombre canónico | Versión |
| --- | --- | --- | --- | --- |
| 1 | #143 | `0033_player_geography_zone.sql` | `0033_player_geography_zone.sql` | `0033` |
| 2 | #139 | `0033_player_zone.sql` | `0034_player_zone.sql` | `0034` |
| 3 | #139 | `0034_route_zone.sql` | `0035_route_zone.sql` | `0035` |
| 4 | #142 | `0033_npc_dialogue.sql` | `0036_npc_dialogue.sql` | `0036` |
| 5 | #142 | `0034_npc_social_bonds.sql` | `0037_npc_social_bonds.sql` | `0037` |
| 6 | #142 | `0035_world_narrative.sql` | `0038_world_narrative.sql` | `0038` |
| 7 | #142 | `0036_world_safety_heartbeat.sql` | `0039_world_safety_heartbeat.sql` | `0039` |
| 8 | #142 | `0037_npc_market_quotes.sql` | `0040_npc_market_quotes.sql` | `0040` |
| 9 | #142 | `0038_state_intelligence.sql` | `0041_state_intelligence.sql` | `0041` |
| 10 | #142 | `0039_npc_employment_households.sql` | `0042_npc_employment_households.sql` | `0042` |
| 11 | #142 | `0040_npc_activity_buying.sql` | `0043_npc_activity_buying.sql` | `0043` |

Motivos:

1. #143 ya está validada contra un `main` reciente y su documentación, pruebas y
   E2E citan `0033`; mantenerla en `0033` minimiza cambios en la PR activa.
2. #142 permanece en Draft y no tiene consumidores en `main`; desplazar sus 8
   archivos +3 es inocuo y concentra la renumeración en una sola PR.
3. #139 es la PR más antigua y amplia; aplicar su renumeración después de #143
   obliga a decidir antes el solapamiento de zona descrito en §2.2.

**Opción B (si el titular integra #139 primero):** #139 = `0033`–`0034`, #143 =
`0035`, #142 = `0036`–`0043`. Es compatible con SQL, pero cambia las
referencias de #143 y mantiene el mismo conflicto funcional de zona.

**Opción C:** #142 conserva `0033`–`0040`, #139 = `0041`–`0042`, #143 = `0043`.
Solo tiene sentido si #142 deja de ser Draft antes que las otras. No se
recomienda: #142 es la PR con más migraciones y menos base estable.

**No se propone** integrar #139 y #143 en el mismo merge ni reescribir
`0001`–`0032`.

## 4. Rollback y preservación

- Todas las migraciones nuevas son aditivas; el rollback documentado es
  inverso y manual: eliminar las tablas/columnas/índices añadidos por la PR en
  orden inverso y borrar las filas de `schema_migrations` de esas versiones.
  No se ejecutará sobre una base con datos reales sin copia verificada.
- `0043` sustituye una restricción `CHECK`: el rollback debe restaurar la
  definición previa (la de 0020) y retirar `'buying'`.
- No se renombra ni edita ninguna migración aplicada. Renumerar #139 y #142 es
  seguro solo porque sus archivos no existen en `main` ni han corrido en staging.

## 5. Laboratorio reproducible

`tools/migrations/sequence-lab/run.mjs` usa PostgreSQL real desechable:

- Local: `npm ci --prefix tools/runtime-hardening-pg17` y
  `node tools/migrations/sequence-lab/run.mjs`.
- PostgreSQL 18 local: `PGBIN=/ruta/a/postgres-18/bin node ...`.
- CI: el paso nuevo del job `lab` de `pg-lab.yml` usa el servicio
  `postgres:17-alpine` y `postgres:18-alpine` con `NEMESIS_TEST_PG_URL`, sin
  base real.

Los 11 SQL de la secuencia están copiados como fixtures inertes (`.sql.txt`) de
solo lectura en `tools/migrations/sequence-lab/fixtures/` con `manifest.json`
(PR, archivo origen, HEAD y SHA-256). No sustituyen a las PR: sirven para probar la
combinación antes de tocar ninguna rama.

Comprobaciones ejecutadas por el laboratorio:

1. Checksums de fixtures contra el manifiesto.
2. Instalación desde cero `0001 → 0043` y reejecución idempotente.
3. Actualización desde `0032` con jugador, ruta y NPC sintéticos: se conservan
   posición, dirección y versión; las columnas nuevas toman su default; las 15
   tablas nuevas existen.
4. Detección de deriva de checksum al modificar una migración ya aplicada.
5. Rollback atómico: un error dentro de `0043` deja el historial en `0042`, sin
   tabla nueva ni cambio de restricción.

Evidencia registrada el 2027-01-01: el laboratorio pasó en PostgreSQL 17 y 18
embebidos (versiones impresas en la salida), exit 0. **No se repitió en la
revisión del 2027-01-02**: los fixtures se compararon con `diff` contra los
heads actuales y son idénticos, pero el laboratorio no se volvió a ejecutar en
esta sesión. La evidencia de CI se publica en los artefactos `pg17-evidence` y
`pg18-evidence` del job «Laboratorio PG17/PG18», que ejecuta el paso «Secuencia
canónica 0033 → 0043».

## 6. Pasos de integración cuando el titular apruebe

1. Elegir Opción A o B y resolver el solapamiento funcional #139/#143.
2. Integrar #143 (si Opción A) tras rebasar con `main`; actualizar el rango
   anunciado (`0032 → 0033`) y sus pruebas en la misma PR.
3. En #139, renumerar en su rama sus dos migraciones no aplicadas, actualizar
   comentarios, `tools/migrations/run.mjs` y documentación, y repetir CI.
4. En #142, renumerar sus 8 migraciones no aplicadas, actualizar su
   `tools/migrations/run.mjs` y documentación, y repetir CI.
5. Cada integración se hace con squash y CI verde sobre el HEAD exacto. No se
   reutilizan checks antiguos.

Hasta entonces, #143, #142 y #139 permanecen abiertas y sin fusionar.

## 7. Re-verificación 2027-01-02

Esta rama se actualizó con `main@61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba`
mediante merge normal, sin conflictos. El diff frente a `main` queda reducido a
los 15 archivos propios de esta auditoría (documento, laboratorio y fixtures).

### 7.1 Los fixtures siguen siendo válidos

Los 11 fixtures se compararon byte a byte (SHA-256) contra el head **vigente**
de cada PR, no contra el que se registró al capturarlos:

| PR | Head actual | Fixtures | Resultado |
| --- | --- | --- | --- |
| #143 | `3c466cf2d614` | `0033_player_geography_zone` | coincide |
| #139 | `97a7c318963e` | `0033_player_zone`, `0034_route_zone` | coincide |
| #142 | `1f43da0a9e67` | `0033`–`0040` (8 archivos) | coincide |

Ningún `checksum` cambió. Lo único obsoleto era el campo informativo `head` del
manifiesto, que apuntaba a los heads `9ce85c3a` (#143) y `6590d0e6` (#142) del
momento de la captura: esas PR se actualizaron con `main` sin tocar el SQL de
migraciones. Se actualizó `head` a los valores vigentes y se añadió `verifiedAt`
y `headNote`; el invariante que el laboratorio exige sigue siendo `checksum`.

### 7.2 Resultado del laboratorio (PostgreSQL 17 desechable)

Ejecutado en este checkout con PostgreSQL 17.12 embebido, sin tocar Neon ni
ninguna base real:

```text
fresh:        applied 43, historial 0001 → 0043
upgrade:      applied 11 desde 0032, 15 tablas nuevas
preservado:   x_milli=100, y_milli=200, facing=north, version=1,
              municipality_code=2301, scene_id y zone_id del barrio piloto
checksumDrift: detectada
rollback:     historial vuelve a 0042, restricción restaurada
```

También se ejecutó la suite del repositorio sobre el `main` actual:

```text
npm run test:migrations
RESULTADO: MIGRACIONES OK — 0016 → 0032, origen cerrado por FK, portal sobre
0024, economía viva, ruta de destino persistente, reloj continuo sin pausa y
actualización desde 0021 con datos preservados
RESULTADO: RECONCILIACIÓN LEGADO OK — 0018/0019 legados archivados, portal 0025
reparado, historial 0001 → 0032 sin reescribir archivos
```

Esto confirma dos cosas: `0032` sigue siendo la última migración de `main` y la
propuesta `0033 → 0043` se aplica sobre ella sin perder datos sintéticos.

### 7.3 Lo que no se ejecutó aquí

**PostgreSQL 18 no se ejecutó en local.** No hay Docker ni servicio PostgreSQL
18 disponible en este entorno y el laboratorio embebido solo trae 17.12. La
cobertura de PG18 depende del job `Laboratorio PG18` de `pg-lab.yml`, que ya
incluye el paso de secuencia canónica; el resultado se lee en el SHA que se
empuje, no se infiere de ejecuciones anteriores. Ninguna afirmación de PG18 en
este documento procede de una ejecución local.

### 7.4 Recomendación sobre #139 y #143 (no la decide este documento)

El solapamiento de §2.2 sigue intacto y **no se resuelve renumerando**. Tres
opciones coherentes, en orden de menor riesgo:

1. **#143 primero, #139 aparcada.** Integrar #143 como `0033` (geografía
   municipal, `municipio` + `scene_id`, ya con base actual y CI verde). Dejar
   #139 fuera hasta que exista una decisión de modelo de zona. #142 pasaría a
   `0034`–`0041`. Es la opción con menos superficie de conflicto porque #143 ya
   está reconciliada con `main` y #139 está `dirty`.
2. **#139 primero, #143 encima.** Integrar #139 como `0033`–`0034` y reescribir
   #143 para componer sobre `zone_id`. Exige que el titular confirme que
   `zone_id` y `municipio`/`scene_id` conviven como conceptos distintos.
3. **Ambas con renumeración doble (propuesta actual de este documento).**
   `0033` #143, `0034`–`0035` #139, `0036`–`0043` #142. Válida técnicamente y
   probada, pero mantiene dos modelos de zona en el mismo `world_player_state`
   y deja la decisión de producto para después.

**No se renumeró ninguna migración, no se modificó ninguna de esas PR y no se
fusionó nada.** La elección entre 1, 2 y 3 es del titular; este documento solo
deja el coste de cada camino y la evidencia de que la secuencia 3 es aplicable.
Si se elige 1 o 2, el manifiesto y los fixtures deben regenerarse antes de
volver a ejecutar el laboratorio.
