# Arquitectura de base de datos

**Motor:** PostgreSQL 17/18.
**Fuente de verdad:** PostgreSQL. El saldo de una cuenta es una proyección; los
asientos son la verdad contable.
**Migraciones en `main` al corte 2026-12-28:** `db/migrations/0001..0032` (32 archivos SQL contiguos). La secuencia se comprueba directamente en `db/migrations/` y su README; no añadir aquí migraciones candidatas que solo existan en PR.

## 1. Migraciones

| Versión | Archivo | Contenido |
|---|---|---|
| 0001 | `0001_runtime_core.sql` | reloj, scheduler, outbox/inbox, checkpoints |
| 0002 | `0002_outbox_durable_lease.sql` | lease y recuperación del outbox |
| 0003 | `0003_player_state.sql` | estado de jugador y movimiento |
| 0004 | `0004_account_identity.sql` | cuentas, personajes, sesiones, tokens |
| 0005 | `0005_economy_core.sql` | instituciones, libros, cuentas, diarios, asientos, mercados, CADECA, tesorería |
| 0006 | `0006_ledger_integrity.sql` | inmutabilidad, cuadre, reconciliación, bootstrap atómico, idempotencia por actor |
| 0007 | `0007_game_core.sql` | reloj del mundo, vida/siesta por personaje y auditoría general |
| 0008 | `0008_npc_core.sql` | estado persistente de NPC y registro inmutable de decisiones |
| 0009 | `0009_missions_core.sql` | definiciones de misión y reclamos idempotentes con recompensa congelada |
| 0010 | `0010_social_core.sql` | relaciones sociales unidireccionales (`friend`, `neighbor`, `blocked`) |
| 0011 | `0011_policy_engine.sql` | políticas versionadas con una sola versión activa por identificador |
| 0012 | `0012_character_time_offset.sql` | añade offset de tiempo individual y ancla de siesta (esquema heredado; supersedido por NC-101/102) |
| 0013 | `0013_policy_gate.sql` | vigencia de reglas y traza durable de decisiones de políticas |
| 0014 | `0014_social_network.sql` | perfiles, solicitudes bilaterales y visitas |
| 0015 | `0015_social_integrity.sql` | integridad y auditoría de relaciones sociales |
| 0016 | `0016_chat.sql` | conversaciones, miembros, mensajes, reportes y moderación |
| 0017 | `0017_chat_admin_announcements.sql` | anuncios y funciones administrativas de chat |
| 0018 | `0018_notifications.sql` | bandeja de notificaciones, eventos y preferencias |
| 0019 | `0019_notification_retention_and_chat_mute.sql` | retención, archivado y silencio por conversación |
| 0020 | `0020_npc_autonomy.sql` | autonomía y persistencia de NPC |
| 0021 | `0021_npc_lease_fencing.sql` | lease y fencing para simulación NPC |
| 0022 | `0022_npc_needs_economy_institutions.sql` | necesidades NPC e instituciones económicas |
| 0023 | `0023_character_origin_territory.sql` | territorio de origen del personaje |
| 0024 | `0024_origin_territory_reference.sql` | catálogo territorial referencial e integridad por FK |
| 0025 | `0025_public_portal.sql` | contenido y entidades del portal público |
| 0026 | `0026_admin_presence_editorial.sql` | presencia administrativa y contenido editorial |
| 0027 | `0027_metabolism_food.sql` | metabolismo y alimentación |
| 0028 | `0028_food_catalog_base.sql` | catálogo base de alimentos |
| 0029 | `0029_player_institutions.sql` | instituciones/cuentas de jugador |
| 0030 | `0030_economy_production.sql` | producción nacional, compañías, empleo, inventario y logística |
| 0031 | `0031_player_destination_route.sql` | ruta persistente de movimiento por destino, progreso y estado auditable |
| 0032 | `0032_continuous_world_clock.sql` | reloj mundial continuo; limpia marcadores heredados y prohíbe pausas/compensaciones futuras |

`runMigrations` registra versión, nombre y checksum en `schema_migrations`; una
migración ya aplicada no se reejecuta y un checksum distinto se rechaza.

## 2. Esquema económico

```mermaid
erDiagram
  ECONOMY_INSTITUTION ||--o{ ECONOMY_LEDGER_BOOK : owns
  ECONOMY_LEDGER_BOOK ||--o{ ECONOMY_ACCOUNT : contains
  ECONOMY_JOURNAL ||--o{ ECONOMY_POSTING : has
  ECONOMY_ACCOUNT ||--o{ ECONOMY_POSTING : receives
  ECONOMY_OPERATION ||--|| ECONOMY_JOURNAL : records
  ECONOMY_WORLD_BOOTSTRAP ||--|| WORLD : marks
```

Tablas principales:

- `economy_institution`: BCN, NEMESIS_BANK, TREASURY.
- `economy_ledger_book`: libros por moneda y función.
- `economy_account`: cuenta, tipo, propietario, moneda, saldo proyectado y
  `allow_negative`.
- `economy_journal`: cabecera inmutable, operación, regla, actor, clave de
  idempotencia y sello.
- `economy_posting`: línea con signo, moneda y cuenta; inmutable.
- `economy_operation`: respuesta idempotente por actor y operación.
- `economy_cadeca_rate`: tasa versionada, banda, spread y estado.
- `economy_cadeca_conversion`: conversión con la tasa aplicada.
- `economy_state_product`: catálogo, stock y reposición.
- `economy_revolico_listing`: publicación P2P con escrow.
- `economy_treasury_period`: cierre fiscal idempotente.
- `economy_world_bootstrap`: marca atómica de inicialización.

## 2b. Esquema lúdico (0007)

| Tabla | Función |
|---|---|
| `game_world_clock` | epoch del mundo, última sincronización real y tick; `paused_at_ms`/`pause_reason` son columnas de compatibilidad histórica, normalizadas a NULL por 0032 y protegidas por `game_world_clock_never_paused` |
| `game_character_life` | energía, hambre, ánimo y ventana de siesta; `time_offset_ms` y `siesta_world_start_ms` se conservan por compatibilidad histórica, con valores normalizados y CHECK `game_character_life_no_time_offset` para que no creen otra hora |
| `game_audit_log` | acciones de jugador, admin, sistema o NPC con sujeto, detalles y correlación |
| `npc_agent` | identidad, ubicación, estado jsonb, política y versión optimista |
| `npc_decision_log` | percepción y decisión inmutables para auditoría |
| `game_mission` | definición, condición, recompensa y estado administrable |
| `game_mission_claim` | reclamo por personaje, recompensa congelada, estado y diario |
| `game_relationship` | relación explícita por dueño, objetivo y tipo; sin amistad inferida |
| `game_policy` | versión, estado, prioridad, ámbito, condiciones, acciones y autor |
| `game_profile` | perfil público editable y visibilidad por campo |
| `game_friend_request` | solicitud pendiente/aceptada/rechazada/cancelada, una por pareja |
| `game_profile_visit` | visita única por visitante, anfitrión y día UTC |

**Compatibilidad heredada tras 0032:** las columnas `paused_at_ms`, `pause_reason`, `time_offset_ms` y `siesta_world_start_ms` permanecen físicamente por compatibilidad con el historial; 0032 normaliza las pausas abiertas sin descontar el tiempo transcurrido, deja los marcadores de pausa vacíos, fija los offsets a cero y añade CHECKs (`game_world_clock_never_paused`, `game_character_life_no_time_offset`) para impedir que escritores antiguos vuelvan a pausar el mundo o compensar el tiempo personal. Por tanto, la mera presencia de esas columnas no significa que la pausa o la hora individual sigan activas. NC-101/102 están integradas en `main`. No eliminar ni reescribir migraciones aplicadas.

## 3. Invariantes en la base

La migración 0006 instala:

| Invariante | Mecanismo |
|---|---|
| Diario con ≥ 2 líneas | trigger diferido `economy_journal_complete` |
| Una sola moneda por diario | trigger diferido |
| Suma por moneda = 0 | trigger diferido + `economy_posting_balanced` |
| Asientos inmutables | trigger `economy_posting_immutable` |
| Diario inmutable salvo sellado | trigger `economy_journal_guard` |
| No añadir líneas a diario sellado | trigger `economy_posting_before_insert` |
| Saldo = suma de asientos | triggers diferidos de cuenta y asiento |
| No editar metadatos de cuenta | trigger `economy_account_guard` |
| Idempotencia por actor | índice único `(world_id, actor_id, idempotency_key)` |
| Bootstrap completo o nada | lock asesor + marca `economy_world_bootstrap` |

## 4. Aislamiento y concurrencia

- Las operaciones mutadoras usan una transacción y `SELECT ... FOR UPDATE` sobre
  las cuentas en orden estable por `id`.
- Los reintentos usan `idempotency_key`; la respuesta guardada se devuelve sin
  reejecutar.
- Las lecturas no inicializan el mundo: `world_not_bootstrapped` (503) si falta
  la marca.
- El bootstrap toma `pg_advisory_xact_lock` por mundo; dos arranques concurrentes
  no duplican instituciones, cuentas ni diarios.

## 5. Entornos

- Local: PostgreSQL de `docker-compose.yml` o binarios embebidos de los
  laboratorios.
- Neon: opción documentada; usar URL directa para migraciones y pooled para la
  aplicación. No se ha creado ni verificado ninguna base remota en esta sesión.
- Nunca se guardan credenciales en el repositorio. `.env.example` solo contiene
  placeholders.

## 6. Verificación

```bash
npm run build
npm run migrate
npm run test:ledger
npm run test:economy-core
npm run test:pg-p1
npm run test:pg-p2
```

Los laboratorios crean bases desechables, aplican todas las migraciones y
prueban desde vacío, upgrade, reejecución y rollback.

## 7. Migraciones 0012–0013

- `0012_character_time_offset.sql`: añade `time_offset_ms` y `siesta_world_start_ms` a `game_character_life`. Describe el diseño histórico de exclusión temporal personal; queda **supersedido** por NC-101/102 y no debe usarse como regla futura.
- `0013_policy_gate.sql`: añade `effective_to` a `game_policy` con ventana
  temporal válida y crea `game_policy_decision`, la traza durable de políticas
  aplicadas a operaciones económicas. La tabla guarda política, versión, ámbito,
  decisión, contexto, actor, operación, correlación y tick.

## 8. Migración 0016

`0016_chat.sql` crea conversaciones, miembros con cursor y mute, mensajes con
secuencia e idempotencia, reportes y acciones de moderación. Todas las
referencias a personajes son compuestas `(character_id, world_id)`. El canal
nacional nace `read_only`; los canales territoriales se crean `test_only`
hasta que exista una fuente de territorio aprobada. La secuencia se asigna
bajo bloqueo de la conversación y el historial se borra de forma lógica.

## 9. Migración 0015

`0015_social_integrity.sql` añade `game_profile.show_province`, una clave
única `(character_id, world_id)`, claves foráneas compuestas para perfiles,
solicitudes y visitas, y un trigger que impide relaciones entre UUIDs de mundos
distintos. Los datos existentes deben pertenecer al mismo mundo o la migración
falla de forma visible; no se corrigen filas en silencio.

## 10. Migración 0014

`0014_social_network.sql` añade:

- `game_profile`: biografía, ciudad, provincia, ocupación, avatar y cuatro
  permisos de visibilidad. Los campos privados de la cuenta siguen en
  `account_private_profile`.
- `game_friend_request`: estados `pending`, `accepted`, `rejected` y
  `cancelled`; índice único de una solicitud pendiente por pareja en cualquier
  dirección.
- `game_profile_visit`: visita única por `(world_id, visitor_id, host_id,
  visited_on)`; repetir el mismo día no infla métricas.

La amistad se representa con dos filas de `game_relationship` creadas en la
misma transacción al aceptar una solicitud. El perfil público se proyecta desde
`game_profile` y nunca lee `account`, `account_private_profile` ni saldos.

**Evidencia histórica:** el 2026-12-08 se aplicaron 14 migraciones desde vacío en PostgreSQL 17.12 y se verificó el reinicio de la API. **Estado de main al 2026-12-28:** la cadena contiene 32 migraciones `0001`–`0032`; `/health/ready` verifica la secuencia/identidad que carga el runtime actual. No atribuir el resultado histórico de 14 migraciones al HEAD actual.


## 11. Estado temporal aprobado frente al esquema heredado

El esquema de 0007/0012 conserva columnas históricas de pausa y compensación; la migración 0032 las normaliza y añade restricciones para que no puedan volver a producir una pausa global ni un offset personal. No se eliminan columnas ni se reescriben migraciones aplicadas. La regla normativa está en `docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md` y `docs/07_REAL_TIME_AND_SCHEDULING.md`: reloj continuo 1:1 y siesta como actividad de 30 s. `0031_player_destination_route.sql` y `0032_continuous_world_clock.sql` están integradas en `main` al corte 2026-12-28.
