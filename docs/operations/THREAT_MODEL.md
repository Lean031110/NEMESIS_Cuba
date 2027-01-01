# Threat model inicial — NÉMESIS CUBA (v0.1, Fase A)

Estado: DRAFT. Se amplía por módulo con la ficha 45 en las Fases B–E; fuentes canónicas: docs 06, 11, 19 y 33.

## 1. Activos y clasificación

| Activo | Clasificación | Dueño (doc 48 §5) |
|---|---|---|
| Credenciales y sesiones de cuentas | Sensible | Módulo 1 (Identidad) |
| Datos personales mínimos (username público; correo privado) | Privado/Sensible | Módulo 1 |
| Saldos CUP/NEM/CUP-R y asientos del ledger | Financiero (ficticio pero auditable) | Módulo 6 (Ledger) |
| Propiedad, inventarios y contratos | Financiero | Módulos 12/14/15 |
| Estado del mundo y NPC | Interno | Módulos 3/17 |
| Marca y activos originales | Propiedad del titular | brand/ + assets/ |
| Telemetría de cliente | Sensible (opt-in) | Módulo 22 |
| Contenido social y reportes | Privado con moderación | Módulos 19/22 |

## 2. Límites de confianza

1. Navegador del jugador (no confiable) ↔ API/WS del servidor (autoridad).
2. Dashboard admin (autenticado con MFA) ↔ resto del sistema (RBAC, doble control).
3. Procesos internos (worker/scheduler) ↔ PostgreSQL (única fuente persistente de verdad).
4. Catálogos de diálogo y motores deterministas ↔ módulos de dominio (sin llamadas externas ni inferencia generativa).

## 3. Amenazas y mitigaciones planificadas

| Amenaza | Mitigación | Fase |
|---|---|---|
| Cliente manipulado que decide saldo, posición, impuestos o recompensas | El cliente solo envía intenciones; el servidor revalida todo (doc 48 §4) | B–E |
| Replay/doble gasto en comandos económicos | Idempotencia exacta (misma key+payload → recibo original) y transacciones ACID | C |
| Carreras concurrentes sobre el mismo saldo | Locks/claims transaccionales y pruebas de concurrencia | C/D |
| IDOR y acceso entre jugadores | Deny-by-default por objeto y operación | B/E |
| Robo de sesión / credenciales | Hashing moderno, sesiones seguras, MFA admin, rate limits, reauth en acciones sensibles | B |
| XSS/CSRF/SQLi/SSRF | Validación de input, plantillas seguras, SQL parametrizado, revisión por endpoint | B–E |
| Abuso de WebSocket (flood, duplicación) | Rate limits por identidad/sesión, heartbeats, cursor con control de permisos | E |
| localStorage editable del prototipo | Fuera de producción (DISCARD; doc 51) | — |
| Incorporación accidental de inferencia generativa | Política AI-001: cero LLM local/remoto, cero SDK/endpoints/secretos; tests de dependencias y red saliente | permanente |
| Falsificación de reloj del cliente | Tiempo autoritativo del servidor, period IDs, pruebas de reloj manipulado | D |
| Escalado de infraestructura sin métricas | Sin Redis/Kafka/K8s/microservicios hasta evidencia reproducible | permanente |
| Fuga de secretos en repo o bundle | .env ignorado, sin VITE_ para secretos, revisión de bundle, entornos separados | A→ |
| Incidentes de crash usados para sancionar | Nunca baneo automático por crash; revisión humana y apelación | B+ |
| Pérdida de datos | Backups cifrados, restore drills, RPO/RTO medidos antes de producción | B+ |

## 4. Pendientes de decisión del titular

- Licencia definitiva de distribución (gate F0-003).
- Proveedor/territorios de pago y edad mínima (PAYMENT-001/AGE-001).
- Retención de chat y evidencia de moderación (SOCIAL-002).
- Conexión de Cloudflare (Workers Builds) al repositorio privado.

## 5. Registro de revisión

| Versión | Fecha | Cambio |
|---|---|---|
| 0.1 | 2026-12-03 | Borrador inicial con la Fase A (estructura, activos, límites de confianza) |
