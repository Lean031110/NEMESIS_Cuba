# Instituciones y membresías

**Estado:** candidato de integración.
**Migración:** `db/migrations/0029_player_institutions.sql`.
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
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:461f34ba65383a8fb54e4f980312531d746115049e4ee9b102bc27cd17b968d4 -->

- el fundador puede archivar la institución;
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d8999769d40cbf6274d77727e75d6bdb92897632a771be66bf39e537609a3a41 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:36aa04660a499bf20aa5e8994cd5a7140a30e10e8b7829b0c4606826287eb655 -->

- el padrón expone la versión de la membresía; la expulsión y el cambio de rol por HTTP exigen esa versión en `expectedVersion`. Con autorización vigente, una versión obsoleta devuelve 409. Si el rango actual ya no permite la operación, puede devolverse 403 antes de comprobar la versión. Ningún rechazo modifica la membresía.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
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
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:25e50a56e270ceec0ce0e593aeea791d688ada89b9ef7a4be2393e2c77f40540 -->

- un fallo antes del commit revierte todos los cambios, incluidos los de auditoría. Al aceptar o rechazar una oferta pendiente ya vencida, se confirman juntos la expiración, su auditoría y el recibo antes de devolver HTTP 410; repetir la misma clave devuelve 410. Al archivar, un único muestreo del reloj del servidor decide si cada oferta venció; su fecha de cierre respeta ese instante y las transiciones anteriores.

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:9f1cf0ae439019c2043bd3956b5da5cd474b7dce3989aabfe5cd56bb0362e686 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e6d53e6924c5e7c92a0519bf3958de35ce035c671d2ca36319bcf68572e47e0a -->

Toda mutación requiere `Idempotency-Key`. El recibo se identifica por mundo, actor autenticado, operación y clave. Guarda el hash de los parámetros y el resultado en la misma transacción que el cambio. Un reintento autorizado devuelve el resultado original; reutilizar la clave con otro contenido devuelve 409.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:814e18d4b536a57fee7fac6689fb630df9fa71c2a9d9f4df9758f28c32c01ee2 -->

**Retención y baja del actor.** La FK de 0029 exige conservar los recibos mientras exista la identidad: abandonar una institución, expulsar o archivar no los elimina. Una baja administrativa autorizada se prepara sin sesiones ni escritores del actor. En una única transacción, bloquear su personaje, comprobar las referencias como fundador, invitador original, renovador (renewed_by) y miembro, y retirar exclusivamente sus recibos por mundo e ID como parte de la eliminación de esa identidad. Si cualquier referencia impide la baja, revertir toda la transacción; no borrar recibos por antigüedad ni en el flujo normal de juego. La auditoría histórica y las restricciones sobre otros personajes se conservan. Si existe una referencia de renovación, detener la baja: no vaciar renewed_by ni sustituir al actor original. Se conserva la atribución de la renovación con la FK publicada de 0029.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

La aceptación localiza la institución, bloquea institución y personaje, y relee la invitación bajo bloqueo antes de decidir. La base exige FK compuestas de mundo y dos plazas únicas por membresía activa (1–200 por institución y 1–10 por personaje); retirar una membresía libera ambas plazas. El archivo y las modificaciones de rangos se serializan sobre la institución.

<!-- /coderabbit-ai-generated:v1 -->

## 5. API

Contrato completo: `docs/api/INSTITUTIONS_OPENAPI.yaml`.

| Método | Ruta | Uso |
|---|---|---|
| `GET` | `/worlds/:worldId/player-institutions` | directorio con filtro `kind`, `q`, `limit`, `offset` |
| `POST` | `/worlds/:worldId/player-institutions` | fundar; exige `Idempotency-Key` |
| `GET` | `/worlds/:worldId/player-institutions/:institutionId` | detalle |
| `PATCH` | `/worlds/:worldId/player-institutions/:institutionId` | nombre/descripción |
| `GET` | `/worlds/:worldId/player-institutions/:institutionId/members` | padrón (solo miembros) |
| `POST` | `/worlds/:worldId/player-institutions/:institutionId/invitations` | invitar; exige `Idempotency-Key` |
| `PATCH` | `/worlds/:worldId/player-institutions/:institutionId/members/:characterId` | cambiar rol |
| `DELETE` | `/worlds/:worldId/player-institutions/:institutionId/members/:characterId` | remover |
| `POST` | `/worlds/:worldId/player-institutions/:institutionId/leave` | salir |
| `POST` | `/worlds/:worldId/player-institutions/:institutionId/archive` | archivar |
| `GET` | `/worlds/:worldId/player-institutions/me` | mis instituciones |
| `GET` | `/worlds/:worldId/player-institutions/me/invitations` | mis invitaciones |
| `POST` | `/worlds/:worldId/player-institutions/me/invitations/:invitationId/accept` | aceptar |
| `POST` | `/worlds/:worldId/player-institutions/me/invitations/:invitationId/decline` | rechazar |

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4d0673e35f4a4f181f5851b1f8807f3f0ac06d60dc9d3b3e15adde9a51782b90 -->

## 7. Verificación

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:a6868ec882873c9a8f09a9275f9487e16d377aec52be4bacb1451dee4b5b9e8b -->

Tras `npm ci`, ejecutar `npm ci --prefix tools/runtime-hardening-pg17` para instalar el PostgreSQL embebido que usan los laboratorios. Después, ejecutar `npm run build` para generar los módulos y el cliente web. Los laboratorios arrancan PostgreSQL embebido; para un servidor externo usar únicamente una instancia desechable con `NEMESIS_TEST_PG_URL`. Ejecutar `npm run test:institutions` contra PostgreSQL real y `npm run test:e2e` para el flujo con sesiones. El contrato NPC conserva los dos GET bajo `/worlds/:worldId/institutions`; la API de jugadores registra las rutas literales `/me` y `/me/invitations` dentro de `player-institutions`.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

## 9. Limitaciones y siguiente paso

- Falta aplicar las instituciones a los flujos de hospital, empresa y gobierno.
- Falta tesorería, nómina, inventario institucional y cuotas.
- Falta empleo de NPC y pertenencia automática.
- Falta una prueba de carga específica de directorio y padrón.
- Falta integrar el directorio en el HUD del barrio como lugar físico.
- La rama no está fusionada; la PR es revisable y no se despliega sin
  autorización.
