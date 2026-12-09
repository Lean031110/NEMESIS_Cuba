# Instituciones y membresías

**Estado:** IMPLEMENTADO y PROBADO en rama. No fusionado.
**Fecha:** 2026-12-09.
**Migración:** `db/migrations/0025_player_institutions.sql`.
**Módulos:** `@nemesis/domain`, `@nemesis/game-store`, `@nemesis/api`,
`@nemesis/web`.

## 1. Alcance

Esta entrega crea la fundación persistente de organizaciones del barrio:
hospitales, empresas, gobierno y comunidades. Permite fundar una institución,
invitar personajes, aceptar o rechazar invitaciones, consultar el padrón,
cambiar roles, remover miembros, salir y archivar.

No implementa todavía:

- tratamientos, camas ni altas hospitalarias;
- nómina, producción o inventario propiedad de la empresa;
- cargos públicos, elecciones o presupuesto de gobierno;
- cuotas, impuestos internos o tesorería de la institución;
- jerarquías de más de un nivel;
- empleo o pertenencia automática de NPC;
- mapa nacional o multitud de barrios.

La institución es la base sobre la que se apoyarán esos sistemas; no los
sustituye.

## 2. Modelo de datos

La migración es **aditiva**. No altera tablas, columnas ni datos existentes.
Las tablas llevan prefijo `player_` porque `institution` e
`institution_member` pertenecen a las instituciones NPC de la migración `0022`.

### `player_institution`

| Columna | Tipo | Regla |
|---|---|---|
| `institution_id` | `uuid` | PK generada por el servidor |
| `world_id` | `text` | 1–64; aislamiento por mundo |
| `kind` | `text` | `hospital`, `enterprise`, `government`, `community` |
| `name` | `text` | 3–60; nombre visible, puede repetirse |
| `slug` | `text` | único por mundo; generado desde el nombre |
| `description` | `text` | 1–280 o `NULL` |
| `status` | `text` | `active` o `archived` |
| `owner_character_id` | `uuid` | fundador; FK a `character` |
| `idempotency_key` | `text` | única por mundo/fundador |
| `version` | `bigint` | versión optimista |
| `created_at`, `updated_at` | `timestamptz` | reloj de la base |

Índices: directorio por mundo/estado/tipo/nombre, y por fundador.

### `player_institution_membership`

Clave primaria `(world_id, institution_id, character_id)`. Guarda `role_key`,
`status` (`active` o `removed`), `joined_at`, `updated_at` y `version`.

`removed` conserva la historia sin dar acceso. Una reinserción reutiliza la fila
y vuelve a `active`.

### `player_institution_invitation`

Guarda `invitation_id`, mundo, institución, invitado, invitador, `role_key`,
`status` (`pending`, `accepted`, `declined`, `expired`, `revoked`),
`idempotency_key`, `expires_at`, `created_at` y `responded_at`.

Restricciones:

- una sola invitación **pendiente** por institución e invitado (índice parcial);
- una clave de idempotencia por mundo e invitador;
- una invitación respondida no puede quedar `pending`.

## 3. Reglas puras

`packages/domain/src/institution.ts` no lee reloj ni base de datos. Recibe el
instante del servidor. Sus reglas son deterministas y están cubiertas por 14
pruebas.

### Catálogo cerrado de roles

| Tipo | Rol superior (no asignable) | Roles asignables |
|---|---|---|
| `hospital` | `director` (100) | `doctor` (60), `nurse` (40) |
| `enterprise` | `owner` (100) | `manager` (70), `worker` (30) |
| `government` | `official` (100) | `clerk` (50) |
| `community` | `owner` (100) | `admin` (70), `member` (20) |

Permisos: `view_members`, `invite_members`, `manage_members`,
`manage_institution`, `archive_institution`.

Invariantes:

- solo el fundador ostenta el rol superior;
- nadie actúa sobre un rol de rango igual o mayor;
- solo se invita con roles asignables y de rango menor;
- el fundador no puede salir ni ser degradado o removido;
- el fundador puede archivar la institución;
- una persona pertenece como máximo a 10 instituciones;
- una institución admite como máximo 200 miembros activos;
- una invitación vence a los 7 días;
- nombre normalizado 3–60; descripción 1–280; sin caracteres de control;
- `slug` estable, único por mundo.

## 4. Store transaccional

`packages/game-store/src/institution.ts` implementa `InstitutionStore`.

Cada mutación usa una transacción PostgreSQL con `BEGIN`/`COMMIT`/`ROLLBACK`:

- bloquea la institución con `SELECT ... FOR UPDATE` antes de invitar, cambiar
  roles, remover, salir o archivar;
- bloquea el personaje fundador al crear para serializar reintentos;
- verifica membresía y rango dentro de la misma transacción;
- escribe la auditoría (`game_audit_log`) en la misma transacción;
- si la auditoría o cualquier paso falla, revierte todo.

Idempotencia:

- crear: clave única por mundo/fundador; repetir la misma clave y contenido
  devuelve la misma institución; otro contenido devuelve `idempotency_conflict`;
- invitar: clave única por mundo/invitador; repetir devuelve la misma invitación;
- aceptar/rechazar: una invitación ya respondida devuelve `replayed: true` sin
  duplicar la membresía.

Concurrencia:

- dos aceptaciones simultáneas dejan una sola membresía activa;
- dos invitaciones simultáneas dejan una sola pendiente;
- dos creaciones simultáneas con la misma clave devuelven la misma institución;
- dos personajes pueden crear el mismo nombre a la vez; el `slug` se resuelve
  con reintento y sufijo.

## 5. API

Contrato completo: `docs/api/INSTITUTIONS_OPENAPI.yaml`.

| Método | Ruta | Uso |
|---|---|---|
| `GET` | `/worlds/:worldId/institutions` | directorio con filtro `kind`, `q`, `limit`, `offset` |
| `POST` | `/worlds/:worldId/institutions` | fundar; exige `Idempotency-Key` |
| `GET` | `/worlds/:worldId/institutions/:institutionId` | detalle |
| `PATCH` | `/worlds/:worldId/institutions/:institutionId` | nombre/descripción |
| `GET` | `/worlds/:worldId/institutions/:institutionId/members` | padrón (solo miembros) |
| `POST` | `/worlds/:worldId/institutions/:institutionId/invitations` | invitar; exige `Idempotency-Key` |
| `PATCH` | `/worlds/:worldId/institutions/:institutionId/members/:characterId` | cambiar rol |
| `DELETE` | `/worlds/:worldId/institutions/:institutionId/members/:characterId` | remover |
| `POST` | `/worlds/:worldId/institutions/:institutionId/leave` | salir |
| `POST` | `/worlds/:worldId/institutions/:institutionId/archive` | archivar |
| `GET` | `/worlds/:worldId/players/me/institutions` | mis instituciones |
| `GET` | `/worlds/:worldId/players/me/invitations` | mis invitaciones |
| `POST` | `/worlds/:worldId/players/me/invitations/:invitationId/accept` | aceptar |
| `POST` | `/worlds/:worldId/players/me/invitations/:invitationId/decline` | rechazar |

Seguridad:

- sesión autenticada obligatoria;
- CSRF y restricciones de origen existentes;
- el personaje se deriva del principal; nunca se acepta `characterId` del
  cliente para identificar al actor;
- aislamiento por `worldId`; un principal de otro mundo recibe `403`;
- cuerpo con campos desconocidos rechazado;
- sin rutas administrativas públicas ni escritura directa de vida/inventario.

Códigos de error principales: `unauthenticated`, `forbidden`,
`invalid_request`, `invalid_idempotency_key`, `institution_not_found`,
`not_member`, `institution_archived`, `invitation_not_found`,
`invitation_expired`, `invitation_not_pending`, `owner_immutable`,
`owner_cannot_leave`, `cannot_invite_self`, `member_limit`, `membership_limit`,
`slug_taken`, `idempotency_conflict`.

## 6. Teléfono

`apps/web/src/phone/InstitutionsApp.tsx` se integra en el teléfono existente:

- pestaña **Mías** con instituciones y rol;
- pestaña **Directorio** con filtro por tipo y búsqueda;
- pestaña **Invitaciones** con aceptar/rechazar;
- formulario para fundar;
- detalle con padrón, invitación, cambio de rol, remoción, salida y archivo;
- estados de carga, error y confirmación;
- diseño responsive en 360×640, 768×1024 y 1280×720.

No se creó un segundo teléfono ni se sustituyó Phaser.

## 7. Evidencia

| Nivel | Comando | Resultado |
|---|---|---|
| Dominio | `npm test -w @nemesis/domain` | 53 PASS (14 de instituciones) |
| API | `npm test -w @nemesis/api` | 108 PASS (11 de instituciones) |
| Web | `npm test -w @nemesis/web` | 107 PASS (4 de instituciones) |
| PostgreSQL | `npm run test:institutions` | 35 PASS |
| Migraciones | `npm run test:migrations` | 0016 → 0025 PASS |
| E2E | `npm run test:e2e` | 3 viewports + dos jugadores PASS |
| Lint / typecheck / build | `npm run lint`, `npm run typecheck`, `npm run build` | PASS |

El laboratorio PostgreSQL usa una base real y efímera. No usa mocks del store.
Cubre creación, idempotencia, invitaciones, vencimiento, rangos, límites,
aislamiento entre mundos, concurrencia, persistencia con un pool nuevo y las
rutas HTTP.

## 8. Rendimiento

- `list` ejecuta 2 consultas, independientemente del número de instituciones
  devueltas (comprobado con un contador de consultas).
- `listMine` ejecuta 1 consulta.
- `get` ejecuta 1 consulta.
- Las mutaciones bloquean una sola fila de institución y, al crear, una fila de
  personaje.
- El padrón se limita a 200 miembros activos por institución.

No se ha ejecutado todavía una prueba de carga con poblaciones sintéticas de
instituciones. No se afirma soporte para miles de usuarios concurrentes.

## 9. Limitaciones y siguiente paso

- Falta aplicar las instituciones a los flujos de hospital, empresa y gobierno.
- Falta tesorería, nómina, inventario institucional y cuotas.
- Falta empleo de NPC y pertenencia automática.
- Falta una prueba de carga específica de directorio y padrón.
- Falta integrar el directorio en el HUD del barrio como lugar físico.
- La rama no está fusionada; la PR es revisable y no se despliega sin
  autorización.
