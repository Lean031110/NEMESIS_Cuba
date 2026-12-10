# Matriz de pruebas y resultados

**Ejecución:** 2026-12-09, PostgreSQL 17.12 embebido, Node 22/24.
**Comando:** `npm run test:all` → **EXIT 0**.

## 1. Resumen

| Suite | Pruebas | Resultado |
|---|---:|---|
| Workspaces (`npm test`, 14 workspaces) | 499 | PASS |
| Runtime (incluido en workspaces) | 74 | PASS |
| Economía pura (incluida en workspaces) | 39 | PASS |
| Identidad (auth lab) | 16 | PASS |
| P1 fundación | 19 | PASS |
| P2 movimiento | 18 | PASS |
| Notificaciones | 26 | PASS |
| Autonomía NPC | 16 | PASS |
| Ledger hardening | 17 | PASS |
| Economía core | 46 | PASS |
| Núcleo lúdico + metabolismo + NPC + misiones + eventos + social + perfiles + visitas + chat + políticas (game lab) | 85 | PASS |
| Instituciones y membresías (PostgreSQL real) | 35 | PASS |
| Benchmark metabolismo 100/1.000/10.000 | 3 poblaciones | MEDIDO |
| E2E navegador | recorrido completo × 3 viewports | PASS |
| E2E dos jugadores | 1 escenario | PASS |

Total de pruebas de workspace + laboratorios: **777** (499 + 278 de laboratorios).
El E2E y el benchmark se ejecutan aparte. El E2E valida registro, verificación,
login, apertura de las apps (Inicio, Gente, Cartera, Perfil, Misiones,
Inventario, Instituciones), consulta de necesidades, consumo de un alimento con
confirmación y valores actualizados, fundación de una institución con su padrón,
movimiento por teclado y táctil, pausa de input con la escena oculta, una sola
instancia de Phaser, persistencia tras recarga, logout y el recorrido completo
de dos jugadores (amistad, chat en vivo, no leídos, bloqueo, desbloqueo y
reinicio de API) en 360×640, 768×1024 y 1280×720.

## 2. Matriz por módulo

| Módulo | Unitarias | Integración | Seguridad | Estado |
|---|---|---|---|---|
| `packages/domain` (vida, saciedad, siesta, instituciones, misiones) | 60 | — | — | PASS |
| `packages/economy` (ledger, CADECA, mercados, dinero) | 39 | 46 economy + 17 ledger | doble gasto, replay, manipulación | PASS |
| `packages/economy-store` | — | 46 + 17 | concurrencia, idempotencia | PASS |
| `packages/runtime` | 74 | P1 | lease, recuperación | PASS |
| `packages/kernel` | 23 | causal lab + ciclo de vida | TEST_ONLY | PASS |
| `services/api` (auth, movimiento, economía, vida, alimentación, instituciones, NPC, misiones, eventos, social, perfiles, visitas, chat, políticas, admin, salud, kernel) | 110 | auth + P2 + game + instituciones | sesión, CSRF, rate limit, admin token, privacidad, búsqueda, buzón de pruebas, bloqueo de sockets, idempotencia de consumo, principal derivado, aislamiento por mundo | PASS |
| `packages/game-store` (reloj, vida, metabolismo, alimentación, inventario, instituciones, auditoría, NPC, misiones, eventos, social, perfiles, visitas, chat, políticas) | 11 | game lab 85 + instituciones 35 | concurrencia, pausa, metabolismo por lotes, idempotencia de consumo, inventario, creación/invitación idempotente, rangos, bloqueo `FOR UPDATE`, auditoría transaccional, NPC, recompensa idempotente, eventos, relaciones, privacidad, versión optimista, chat idempotente, cursor, moderación, WebSocket, políticas | PASS |
| `services/worker` | 13 | economy + metabolismo | ciclos, dedupe, lote y reinicio | PASS |
| `apps/web` | 110 | E2E 3 viewports + dos jugadores | teléfono, instituciones, reintento idempotente, estados de error | PASS |
| `apps/admin` | 2 | — | — | PASS |
| `packages/config` | 9 | — | — | PASS |
| `packages/contracts` | 5 | — | — | PASS |
| `packages/npc` | 21 | — | acciones privilegiadas | PASS |
| `packages/notifications` | 12 | notifications lab | persistencia y reintentos | PASS |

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

### Metabolismo y alimentación

- desgaste tras una hora y proporcionalidad de energía/saciedad;
- límites 0–100 y tasas acotadas;
- determinismo e instantes inválidos;
- siesta normal, solapada y recuperación única;
- consumo correcto, inventario insuficiente y producto no comestible;
- dos consumos simultáneos del mismo producto: descuenta una sola vez;
- dos peticiones con la misma `Idempotency-Key`: un solo descuento y recibo
  reproducido;
- rollback ante error de auditoría o de efecto;
- persistencia tras reiniciar API y trabajador;
- dos trabajadores compitiendo por el mismo personaje;
- recuperación tras interrumpir el trabajador, sin saltos ni duplicados;
- procesamiento de personajes desconectados;
- aislamiento entre jugadores y mundos;
- jugador A no modifica vida ni inventario de B;
- no se aceptan cantidades de recuperación ni `characterId` del cliente;
- E2E: consulta de necesidades, inventario, efecto, consumo, confirmación y
  valores actualizados en 360×640, 768×1024 y 1280×720.
- web: un reintento tras fallo de red reutiliza la misma clave de idempotencia.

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
- recompensa 0 no crea asiento;
- ventana programada no permite reclamar;
- ventana caducada no permite reclamar y un pago previo se reproduce;
- ventana invertida no se escribe;
- catálogo tutorial idempotente sin cambio de versión;
- condición de comida avanza con un consumo real.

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

### Instituciones y membresías

- fundar con clave idempotente; repetir devuelve la misma institución;
- misma clave con otro contenido → `idempotency_conflict`;
- nombre inválido y tipo inválido rechazados antes de escribir;
- dos personajes pueden usar el mismo nombre con `slug` distinto;
- límite de 10 instituciones por personaje;
- invitar, listar y aceptar una membresía;
- aceptar dos veces no duplica la membresía (`replayed: true`);
- reinvitar con otra clave reutiliza la invitación pendiente;
- rechazar y no poder aceptar después;
- invitación vencida → 410 y estado `expired`;
- no se invita a otro mundo ni a uno mismo;
- un administrador invita miembros, pero no iguales ni superiores;
- nadie cambia el rol ni remueve al fundador;
- un no miembro no invita ni ve el padrón;
- el fundador degrada a un miembro y este pierde permisos;
- remover quita acceso y permite reintegrar;
- el fundador no puede salir; un miembro sí;
- archivar revoca membresías e invitaciones y es idempotente;
- aislamiento entre mundos y personas;
- dos aceptaciones simultáneas dejan una sola membresía;
- dos invitaciones simultáneas dejan una sola pendiente;
- dos creaciones simultáneas con la misma clave no duplican;
- dos personajes crean el mismo nombre a la vez sin chocar;
- el listado usa un número constante de consultas;
- el estado sobrevive a un pool nuevo;
- HTTP: 401 sin sesión, 403 en mundo ajeno, 400 sin clave o con `characterId`,
  404 al aceptar una invitación ajena, 403 al ver el padrón sin membresía.

### Seguridad

- acceso sin token → 401;
- mundo ajeno → 403/404;
- doble gasto y replay;
- payload mutado con misma clave → rechazo;
- importes flotantes/negativos → rechazo;
- secretos fuera de logs y respuestas;
- escáner de secretos.

## 4. Brechas declaradas

| Brecha | Motivo | Siguiente acción |
|---|---|---|
| Producción/empresas/nómina | instituciones creadas, sin flujos económicos | conectar empresas, nómina y producción |
| Aplicación de instituciones a hospitales/gobierno | solo fundación y membresías | tratamientos, cargos y tesorería institucional |
| Carga de instituciones | sin prueba dedicada | benchmark de directorio y padrón |
| Tick automático de metabolismo | implementado y probado por lotes; 10.000 registros en 6,1 s | nutrición clínica, enfermedades y recetas siguen pendientes |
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
- `artifacts/e2e/mxgp3vtm_bpkl/` (`test:all` del 2026-12-09, tres viewports y dos jugadores)
- `artifacts/e2e/` (última ejecución)
- Salidas de laboratorio en la conversación de integración.
- `docs/status/85_TWO_PLAYER_EXPERIENCE_CLOSURE.md` §1.2 y
  `docs/audit/FINAL_AUDIT_2026-12-08.md` §7.
