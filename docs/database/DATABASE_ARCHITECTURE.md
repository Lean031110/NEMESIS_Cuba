# Arquitectura de base de datos

**Motor:** PostgreSQL 17/18.
**Fuente de verdad:** PostgreSQL. El saldo de una cuenta es una proyección; los
asientos son la verdad contable.
**Migraciones:** `db/migrations/0001..0011`, reproducibles desde una base vacía.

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
| `game_world_clock` | epoch del mundo, última sincronización real, tick y pausa con motivo |
| `game_character_life` | energía, hambre, ánimo, ventana de siesta y última aplicación |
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

El reloj no avanza mientras `paused_at_ms` no es nulo. La siesta se modela como
una ventana de 30 s y la vista de tiempo del personaje la excluye; no detiene el
reloj global de los demás jugadores.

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:39a6b3f9b2878e46a3a5f8177c815e9e51aa039763f115b9f1b3de6ac9d53303 -->

```bash
npm run build
npm run migrate -- --apply
npm run test:ledger
npm run test:economy-core
npm run test:pg-p1
npm run test:pg-p2
```

<!-- /coderabbit-ai-generated:v1 -->

Los laboratorios crean bases desechables, aplican todas las migraciones y
prueban desde vacío, upgrade, reejecución y rollback.

## 7. Migraciones 0012–0013

- `0012_character_time_offset.sql`: añade `time_offset_ms` (entero no negativo)
  y `siesta_world_start_ms` a `game_life`. El offset acumula tiempo de mundo
  excluido por siestas completadas; el segundo campo ancla la siesta en curso.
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

`/health/ready` exige que las 14 migraciones coincidan por versión, nombre y
checksum. El 2026-12-08 se aplicaron desde vacío en PostgreSQL 17.12 y se
verificó el reinicio de la API con los datos persistidos.
