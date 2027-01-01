# Secuencia de migraciones #139 → #142

**Estado:** propuesta verificable; no ejecutada sobre `main` ni sobre staging.
**Base actual:** `main` en `d1a0ccd544dacbda7a48448fe2db0c02d40f7abc`.
**Decisión pendiente del propietario:** orden de integración y, por tanto, los
nombres definitivos de las migraciones no aplicadas. Esta rama no renumeró ni
editó migraciones; la base se actualizó con `git merge origin/main` en
`be0b91b4955c96ad03ccfe54b3222eef75c02ca6`.

## 1. Historial real comprobado

| Ref | SHA | Migraciones |
| --- | --- | --- |
| `main` | `1c651d49c7668750a96a8fda77b25a4ab53663f1` | 0001–0032; los commits nuevos son assets, interiores, web, lockfile y documentación, sin migraciones |
| PR #139 `integration/base-ready-v1` | `97a7c318963e64b8e52a00b3e0149f32ef7ccde9` | añade 0033_player_zone, 0034_route_zone |
| PR #142 `feat/ai-native-intelligences-2026-12-25` | `5cc1c5fe4377ed8908c31253d0b95b0e8e2271c0` | añade 0033–0040; fusiona main hasta `bbbbcb4` y recibe `1c651d4` en el merge documental posterior |

Ambas PR comparten el merge-base histórico `387e84aca6fff6a4f9b6764265e5f3fe072abcf5`.
Desde entonces `main` recibió documentación, assets, interiores y la fase 2 del
barrio, pero **no** hay una migración posterior a 0032 en `main`. Por eso la
base real de una actualización sigue siendo 0032.

## 2. Camino recomendado: #139 primero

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

## 3. Condición que no se puede saltar

Antes de renumerar, en cada entorno que se vaya a actualizar:

```sql
SELECT version, name, checksum
  FROM schema_migrations
 ORDER BY version;
```

- Debe terminar en `0032` (o en `0034` después de #139).
- No debe contener `0033_npc_dialogue.sql` … `0040_npc_activity_buying.sql`.
- Si ya existen esas filas, **no se renombran**. Hay que conservar el historial
  y acordar una migración de avance/reconciliación explícita con el propietario.

No se ha asumido que staging esté limpio. No se tocó staging compartido. La
rama #142 conserva hoy sus archivos 0033–0040: la renumeración es una propuesta,
no un cambio silencioso.

## 4. Ensayo ejecutable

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

## 5. Alternativa si el propietario integra #142 primero

También es viable y requiere menos renumeraciones: #139 renombraría solo sus
dos archivos a 0041/0042. No la ejecuta esta rama porque #139 pertenece a otro
propietario y porque la base V1 es anterior. Si se elige, la condición de
historial es la misma: comprobar que 0033–0040 no estén aplicadas antes de
renombrar las dos de #139.

## 6. Límites explícitos

- No se modificó `main`.
- No se fusionó ninguna PR.
- No se renumeró ninguna migración aplicada.
- No se desplegó sobre staging compartido.
- La decisión final de secuencia sigue siendo del propietario.
