<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:764cb633be06e130d3b11238393ba8e49c7aa4470ec9ce5a8771a08ac0b8cdbb -->

# Matriz de pruebas y resultados

## Cobertura de consolidación (12 de diciembre de 2026)

Validar con PostgreSQL 17 y 18: `npm run test:migrations` (0016 a 0031, datos y reintento), `test:game`, `test:institutions`, `test:ledger`, `test:economy-core` y `test:economy-world` mediante npm run. Ejecutar `npm run test:e2e` en 360×640, 390×844, 768×1024, 1280×720 y 1366×768, y por separado `npm run test:e2e:two-player`. Son requisitos, no resultados de CI.

## Evidencia histórica

<!-- /coderabbit-ai-generated:v1 -->

**Ejecución:** 2026-12-09, PostgreSQL 17.12 embebido, Node 22/24.
**Comando:** `npm run test:all` → **EXIT 0**.

## 1. Resumen

| Suite | Pruebas | Resultado |
|---|---:|---|
| Workspaces (`npm test`) | 333 | PASS |
| Runtime | 74 | PASS |
| Economía pura | 39 | PASS |
| Identidad (auth lab) | 16 | PASS |
| P1 fundación | 19 | PASS |
| P2 movimiento | 18 | PASS |
| Ledger hardening | 17 | PASS |
| Economía core | 46 | PASS |
| Núcleo lúdico + NPC + misiones + eventos + social + perfiles + visitas + chat + políticas (game lab) | 64 | PASS |
| E2E navegador | 4 escenarios | PASS |
| E2E dos jugadores | 1 escenario | PASS |

Total de pruebas de workspace + laboratorios: **513**.
El E2E se ejecuta aparte. Valida registro, verificación, login, apertura de las
apps (Inicio, Gente, Cartera, Perfil, Misiones, Inventario), movimiento por
teclado y táctil, pausa de input con la escena oculta, una sola instancia de
Phaser, persistencia tras recarga, logout y el recorrido completo de dos
jugadores (amistad, chat en vivo, no leídos, bloqueo, desbloqueo y reinicio de
API).

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:8ee2cb10e464832cd211e74034d0c69dd9f5a4173890ba800c701860b03f2fcc -->

## Integración #40: comprobaciones del candidato

| Comando | Propiedad que comprueba |
|---|---|
| `test:migrations` | PostgreSQL 17/18: instalación vacía sin procesos, actualización desde 0026 con datos, catálogo completo y rechazo de checksum incompatible. |
| `test:institutions` | Plazas, permisos, invitaciones, reintentos entre instituciones y rollback de la membresía. |
| `test:game` | Consumo atómico, conservación de stock y coordinación del reloj con trabajadores concurrentes. |
| `test:e2e` | Dos sesiones, contratos NPC y jugadores, alimentación, HUD, movimiento, persistencia, chat y notificaciones en cinco tamaños. |

## 2. Matriz por módulo

<!-- /coderabbit-ai-generated:v1 -->

| Módulo | Unitarias | Integración | Seguridad | Estado |
|---|---|---|---|---|
| `packages/domain` (vida/siesta) | 25 | — | — | PASS |
| `packages/economy` (ledger, CADECA, mercados, dinero) | 39 | 46 economy + 17 ledger | doble gasto, replay, manipulación | PASS |
| `packages/economy-store` | — | 46 + 17 | concurrencia, idempotencia | PASS |
| `packages/runtime` | 74 | P1 | lease, recuperación | PASS |
| `packages/kernel` | 23 | causal lab + ciclo de vida | TEST_ONLY | PASS |
| `services/api` (auth, movimiento, economía, vida, NPC, misiones, eventos, social, perfiles, visitas, chat, políticas, admin, salud, kernel) | 79 | auth + P2 + game | sesión, CSRF, rate limit, admin token, privacidad, búsqueda, buzón de pruebas, bloqueo de sockets | PASS |
| `packages/game-store` (reloj, vida, siesta, inventario, auditoría, NPC, misiones, eventos, social, perfiles, visitas, chat, políticas) | 9 | game lab 64 | concurrencia, pausa, NPC, recompensa idempotente, eventos, relaciones, privacidad, versión optimista, auditoría transaccional, bloqueo, límite concurrente, chat idempotente, cursor, moderación, WebSocket, políticas | PASS |
| `services/worker` | 11 | economy | ciclos, dedupe | PASS |
| `apps/web` | 23 | E2E 3 viewports + dos jugadores | — | PASS |
| `apps/admin` | 2 | — | — | PASS |
| `packages/config` | 9 | — | — | PASS |
| `packages/contracts` | 5 | — | — | PASS |
| `packages/npc` | 7 | — | acciones privilegiadas | PASS |

## 3. Casos críticos cubiertos

### Contabilidad

- diario vacío, una línea, desbalanceado, monedas mezcladas;
- asiento/diario/cuenta inmutables;
- saldo manipulado directamente;
- diario compensatorio;
- conservación por moneda;
- idempotencia por actor;
- bootstrap concurrente, corrupto y repetido.

### Economía

- compra/venta estatal, impuesto y stock;
- Revolico con escrow y banda de precio;
- CADECA unidireccional, spread, tope diario y tasa histórica;
- reposición acotada por stock y presupuesto;
- cierre fiscal idempotente;
- ajuste administrativo auditado;
- reinicio y persistencia.

### Chat

- dos jugadores con contextos de navegador aislados;
- solicitud de amistad sin mensaje opcional;
- primer `subscribe` del WebSocket no se pierde si llega antes de autenticar;
- mensaje recibido por WebSocket y frame real inspeccionado;
- reinicio de API con 502/503 transitorio tolerado por el arnés;
- fallback HTTP por `afterSeq` tras logout/login;
- badge de no leídos y marcado de lectura;
- bloqueo que retira el privado para ambos y rechaza el envío directo;
- desbloqueo que vuelve a habilitar la solicitud;
- canal nacional idempotente y de solo lectura;
- privado idempotente, secuencia y cursor;
- bloqueo que impide crear y enviar;
- mute, enlaces, longitud y edad de cuenta;
- límite de ritmo y 20 envíos concurrentes sin `seq` duplicada;
- reporte, resolución y retirada lógica sin borrar historial;
- canales `test_only` fuera de la lista sin flag;
- API HTTP con 401/403, idempotencia y administración;
- WebSocket con backlog y mensaje confirmado, y cierre 1008 sin sesión.

### Núcleo lúdico

- reloj avanza, pausa y reanuda sin perder tiempo;
- siesta de 30 s, sin desgaste durante la ventana y recuperación única;
- dos inicios concurrentes no duplican la siesta;
- inventario refleja la compra estatal;
- auditoría registra y pagina acciones;
- `ADMIN_TOKEN` deny-by-default y validación de motivo;
- estado sobrevive a un pool nuevo.

### NPC

- estado persistido y versión optimista;
- decisión determinista registrada con percepción;
- acción permitida aplicada;
- acción privilegiada `admin.*` rechazada;
- API de administración deny-by-default.

### Misiones

- condición verificada en servidor;
- recompensa contabilizada como faucet con contrapartida;
- reclamo repetido devuelve el mismo diario;
- dos reclamos concurrentes no duplican el pago;
- misión incompleta rechazada;
- recompensa 0 no crea asiento.

### Eventos

- lectura autenticada y autorizada por mundo;
- límite validado;
- orden descendente y hash encadenado del runtime.

### Chat, aislamiento y concurrencia

- mensajes con el mismo `seq` en dos conversaciones no se mezclan;
- deduplicación por `(conversationId, seq)`, no solo por `messageId`;
- `subscribed` de una conversación anterior no actualiza la activa;
- cambio rápido de conversación con envío diferido no contamina ni borra el
  borrador ajeno;
- carga de mensajes anteriores diferida no se inserta en otra conversación;
- backlog de más de 100 mensajes se pagina con `afterSeq` sin huecos ni
  duplicados;
- `closePair()` cierra solo la pareja bloqueada y no otros sockets;
- bloqueo durante una suscripción en vuelo: no se entrega backlog después del
  cierre 1008;
- `SearchWindowLimiter`: 30 permitidas, 31 rechazada, ventana recuperada y
  capacidad máxima sin expulsar identidades activas;
- `PhoneApi`: un 401 notifica una sola vez y luego limpia el callback;
- E2E: cambio rápido, carga anterior, revocación de sesión y redirección a
  autenticación.

### Social

- búsqueda con límite de 30 por jugador y minuto (`429`);
- búsqueda sin correo, teléfono ni nombre real;
- búsqueda de otro mundo rechazada;
- límite de longitud y `limit` inválido;
- autenticación y autorización por mundo;
- autorrelación rechazada;
- destinatario inexistente o de otro mundo rechazado;
- tipos válidos (`friend`, `neighbor`, `blocked`);
- `PUT` idempotente y con versión creciente;
- bloqueo bidireccional que elimina amistad/vecindad;
- límite de 500 relaciones por propietario;
- eliminación auditada;
- perfil público sin campos ocultos ni PII;
- solicitud idempotente y aceptación bilateral atómica;
- visita única por día y resumen verificable;
- bloqueo impide solicitud y visita;
- vista administrativa agregada sin datos privados.

### Políticas

- versión `draft` antes de activar;
- una sola versión activa por política;
- prioridad y desempate estable;
- condiciones puras y traza explicable;
- cuerpos inválidos y profundidad excesiva rechazados;
- activación y evaluación auditadas;
- `effective_to` excluye políticas expiradas;
- versión concurrente serializada;
- `PolicyGate` deniega una transferencia real y conserva la traza;
- una política que permite no altera el asiento ni el saldo;
- una política `deny` bloquea el mercado estatal sin mover el saldo.

### Seguridad

- acceso sin token → 401;
- mundo ajeno → 403/404;
- doble gasto y replay;
- payload mutado con misma clave → rechazo;
- importes flotantes/negativos → rechazo;
- secretos fuera de logs y respuestas;
- escáner de secretos.

### Administración, CMS y portal (2026-12-10)

Ejecutado con PostgreSQL 17 real:

- `tools/admin-lab/run.mjs`: TOTP incorrecto → 401; login con TOTP → 200;
  sesión administrativa; mutación sin CSRF → 403; borrador creado; borrador
  oculto en `/public/content`; publicación con versión; HTML saneado; conflicto
  de versión → 409; auditoría con login, creación y publicación. **10/10**.
- `tools/portal-lab/run.mjs`: onboarding, comunidad, sugerencias, reportes,
  moderación, estado y estadísticas. **17/17**.
- `apps/web`: 120 pruebas unitarias, incluidas las páginas públicas y el parser
  editorial.
- E2E Playwright en 360×640, 390×844, 768×1024, 1280×720 y 1366×768: portada,
  secciones públicas, registro, verificación, login, creación de personaje,
  estado del jugador, perfil, mundo, movimiento y logout.
- Escaneo de secretos: 651 archivos, sin hallazgos.

## 4. Brechas declaradas

| Brecha | Motivo | Siguiente acción |
|---|---|---|
| Producción/empresas/nómina | no implementado | fase 4/7 |
| Tick automático de metabolismo | pendiente | worker debe aplicar vida por lotes |
| Cobertura % | no se ejecutó reporte global | añadir `coverage` al CI |
| WebSocket en varias instancias | hub en memoria, sin bus distribuido | decidir bus o sticky routing al escalar |
| Límite de búsqueda | ventana en memoria por proceso | almacén compartido si hay varias instancias |
| Cloudflare/Neon | sin credenciales usadas en esta continuación | aprovisionar y desplegar |
| Carga multiusuario | sin entorno de carga | benchmark dedicado |

## 5. Evidencia

- `docs/audit/INTEGRATION_EVIDENCE_2026-12-07.md`
- `docs/status/CURRENT_STATUS.md`
- `docs/status/85_TWO_PLAYER_EXPERIENCE_CLOSURE.md`
- `artifacts/e2e/mxfcvvst_hk92/two-player/` (recorrido de dos jugadores y carreras)
- `artifacts/e2e/` (última ejecución)
- Salidas de laboratorio en la conversación de integración.
- `docs/status/85_TWO_PLAYER_EXPERIENCE_CLOSURE.md` §1.2 y
  `docs/audit/FINAL_AUDIT_2026-12-08.md` §7.
