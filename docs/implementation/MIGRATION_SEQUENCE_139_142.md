# Secuencia de migraciones #139, #143 → #142

**Estado:** propuesta verificable; no ejecutada sobre `main` ni sobre staging.
**Base actual:** `main` en `61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba`.
**HEAD de integración:** `e457ee059f518ea130ed6adb028b4b3340672939`, merge
normal de `main` `61009d3` sobre la rama.
**Decisión pendiente del propietario:** orden de integración y, por tanto, los
nombres definitivos de las migraciones no aplicadas. Esta rama no renumeró ni
editó migraciones; la base se actualizó con merges no destructivos.

## 1. Historial real comprobado

| Ref | SHA | Migraciones |
| --- | --- | --- |
| `main` | `61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba` | 0001–0032; los commits nuevos son contratos, CSRF, Android, assets y documentación, sin migraciones |
| PR #139 `integration/base-ready-v1` | `97a7c318963e64b8e52a00b3e0149f32ef7ccde9` | añade 0033_player_zone, 0034_route_zone |
| PR #143 `feat/national-geography-complete` | `9ce85c3ad337cbbc6766361de63f7ff1b0a70ff8` | añade 0033_player_geography_zone |
| PR #142 `feat/ai-native-intelligences-2026-12-25` | `e457ee059f518ea130ed6adb028b4b3340672939` | añade 0033–0040; fusiona main hasta `61009d3` en merges no destructivos |

#139 y #142 comparten el merge-base histórico
`387e84aca6fff6a4f9b6764265e5f3fe072abcf5`. #143 declara base `474e615` y
también parte de una `main` sin migraciones posteriores a 0032. Desde entonces
`main` recibió documentación, assets, interiores, contratos, CSRF, Android y la
fase 2 del barrio, pero **no** hay una migración posterior a 0032. Por eso la
base real de una actualización sigue siendo 0032.

Las tres PR reclaman la versión **0033**. La colisión es solo de nombre y
versión: no se ha detectado DDL destructivo compartido entre ellas.

## 2. Revisión de #143 y matriz de versiones

#143 (`feat/national-geography-complete`, head
`9ce85c3ad337cbbc6766361de63f7ff1b0a70ff8`) añade un solo archivo,
`0033_player_geography_zone.sql`, con DDL aditivo:

- `world_player_state.municipality_code` y `scene_id`, con relleno previo,
  `NOT NULL`, valores por defecto `2301` y `barrio-primer-encuentro`, y checks
  de formato.
- índice por `municipality_code`.
- tabla `player_geography_travel` con FK a `world_player_state`, checks de
  secuencia, distancia y duración, y dos índices.

No añade `zone_id`; #139 no añade `municipality_code` ni `scene_id`. #142 no
consulta ninguna de esas columnas y sus tablas solo referencian
`world_player_state` por sus claves existentes. La revisión no encontró DDL
destructivo compartido, `DROP` de columnas ajenas ni escritura de datos de
negocio. El riesgo real es la **versión duplicada 0033**.

Matriz de versiones, solo como análisis. Ninguna fila se ejecutó:

| Orden hipotético | Versiones de #142 | Nota |
| --- | --- | --- |
| Ninguna predecesora | 0033–0040 | Estado actual de la rama |
| #143 primero | 0034–0041 | #143 conserva 0033 |
| #139 primero | 0035–0042 | #139 ocupa 0033–0034 |
| #143 y #139 antes | 0036–0043 | #143 0033 y #139 0034–0035, o #139 0033–0034 y #143 0035 |
| #142 primero | 0033–0040 | #139 pasaría a 0041–0042 y #143 a 0043, o variante equivalente |

La decisión de orden y la renumeración de archivos **no aplicadas** pertenecen
al propietario. Esta rama no renombró `0033–0040` ni tocó `schema_migrations`.

## 3. Camino recomendado si solo compite #139

#139 es la base V1 de movimiento/zonas, es anterior y solo añade dos columnas
aditivas (`world_player_state.zone_id` y `player_movement_route.zone_id`).
#142 no consulta esas columnas, pero sí comparte `world_player_state`, así que
la secuencia natural es integrar primero la base y después la inteligencia.

1. El propietario integra #139 en `main` (después de su propio rebase).
2. #142 se rebasa sobre el nuevo `main`. Solo entonces se renumeran **archivos
   no aplicados**:

| Archivo en #142 | Nombre tras #139 |
| --- | --- |
| `0033_npc_dialogue.sql` | `0035_npc_dialogue.sql` |
| `0034_npc_social_bonds.sql` | `0036_npc_social_bonds.sql` |
| `0035_world_narrative.sql` | `0037_world_narrative.sql` |
| `0036_world_safety_heartbeat.sql` | `0038_world_safety_heartbeat.sql` |
| `0037_npc_market_quotes.sql` | `0039_npc_market_quotes.sql` |
| `0038_state_intelligence.sql` | `0040_state_intelligence.sql` |
| `0039_npc_employment_households.sql` | `0041_npc_employment_households.sql` |
| `0040_npc_activity_buying.sql` | `0042_npc_activity_buying.sql` |

El contenido SQL no cambia; el checksum del archivo tampoco. Cambian el nombre
y la versión que registra `schema_migrations`. Eso solo es seguro si esos
nombres **nunca se aplicaron** en el entorno de destino.

## 4. Condición que no se puede saltar

Antes de renumerar, en cada entorno que se vaya a actualizar:

```sql
SELECT version, name, checksum
  FROM schema_migrations
 ORDER BY version;
```

- Debe terminar en `0032` o en la última versión que el propietario haya aplicado
  después de #139 y/o #143. Esa última versión no se supone.
- No debe contener `0033_npc_dialogue.sql` … `0040_npc_activity_buying.sql`.
- Si ya existen esas filas, **no se renombran**. Hay que conservar el historial
  y acordar una migración de avance/reconciliación explícita con el propietario.

No se ha asumido que staging esté limpio. No se tocó staging compartido. La
rama #142 conserva hoy sus archivos 0033–0040: la renumeración es una propuesta,
no un cambio silencioso.

## 5. Ensayo ejecutable

`tools/migration-reconcile/run.mjs` levanta PostgreSQL real y prueba dos
escenarios sobre una base 0001–0032 con datos sintéticos:

- **Directo:** 0001–0032 + 0033–0040 de #142.
- **#139 primero:** 0001–0032 + fixture exacta de #139 (0033/0034) + las
  migraciones de #142 renumeradas **en memoria** a 0035–0042.

Comprueba:

- checksums de 0001–0032 intactos;
- posición, ruta, personaje, presencia y NPC preservados;
- `zone_id` con su valor por defecto tras #139;
- creación de tablas de diálogo, vínculos, narrativa, seguridad, mercado,
  Estado, hogares y turnos;
- reejecución idempotente;
- rollback atómico de una migración que falla después de un `CREATE TABLE`.

```bash
npm run build -w @nemesis/runtime
npm run test:migration-reconcile
```

La fixture `tools/migration-reconcile/fixtures/pr139/` es una copia de prueba
con SHA y checksums en `manifest.json`. No es una migración de producto y no se
aplica desde `db/migrations`. CI la ejecuta en PostgreSQL 17 y 18.

#143 se revisó por lectura completa de su SQL y por la matriz de versiones. No
se añadió una fixture de #143 ni se ensayó su orden: esa decisión queda
reservada al propietario. El ensayo actual no afirma que #143 esté integrada.

## 6. Alternativa si el propietario integra #142 primero

También es viable y requiere menos renumeraciones: #139 renombraría sus dos
archivos a 0041/0042 y #143 el suyo a 0043, o #143 a 0041 y #139 a 0042/0043.
No la ejecuta esta rama porque ambas PR pertenecen a otros propietarios y porque
la base V1 es anterior. Si se elige, la condición de historial es la misma:
comprobar que 0033–0040 no estén aplicadas antes de renombrar las de #139 y
#143.

## 7. Límites explícitos

- No se modificó `main`.
- No se fusionó ninguna PR.
- No se renumeró ninguna migración aplicada.
- No se desplegó sobre staging compartido.
- La decisión final de secuencia sigue siendo del propietario.
