# Fase 1 — endurecimiento multijugador del teléfono

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, cobertura, capturas y pruebas descritas corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Estado:** READY_FOR_REVIEW (PR #38, Draft).
**Rama:** `feature/two-player-phone-experience`.
**Base de la entrega:** `bf678b72e160438605074d598247beb6258a1f2b`.

## 1. Cambios funcionales

- `ChatApp` espera la primera página HTTP antes de abrir el WebSocket. La suscripción usa la última secuencia conocida; un historial de 10.500 mensajes no se reproduce dentro del socket.
- `loadConversations()`, `older()`, `send()` y las cargas de `SocialApp` tienen tokens de generación. Una respuesta tardía no reemplaza la conversación ni la búsqueda activa.
- `markRead()` aplica la vista exacta del servidor y no fuerza una recarga completa. El contador se publica desde el estado local reconciliado.
- El envío y la carga de páginas anteriores están aislados por conversación; el cierre de una app no aplica actualizaciones después del desmontaje.
- El backlog WebSocket está acotado a 20 páginas de 100. Si queda historial, se informa `backlog_incomplete`; nunca se declara completo.
- Los errores del socket distinguen cierre terminal (`invalid_json`, `unsupported`, `invalid_conversation`, `chat_blocked`, etc.) de un fallo transitorio. Los terminales no reconectan; los transitorios usan backoff y un máximo de ocho intentos.
- `PhoneShell` reduce el sondeo de no leídos de 5 s a 15 s y lo omite mientras Chat está abierto.

## 2. Pruebas añadidas

- `10.500 mensajes se recuperan por HTTP sin huecos ni duplicados`: 105 páginas de 100, secuencias contiguas y sin duplicados.
- `25 jugadores concurrentes: mensajes, lectura y bloqueo`: 25 cuentas reales, 100 mensajes concurrentes, lectura concurrente, bloqueo y medición.
- E2E de dos jugadores ajustado para cargar la página anterior cuando un mensaje histórico queda fuera de la primera página HTTP.

Resultado local:

```text
25 jugadores · 100 mensajes · 336.5 ms (297.2 msg/s) · heap 51.2 MB (Δ 15.4 MB)
RESULTADO: 64 PASS, 0 FAIL
E2E 360×640 + dos jugadores: OK
```

## 3. Límites

- Hub WebSocket, sesiones y limitador de búsqueda son de una instancia.
- La prueba de 25 jugadores usa el servicio directo; el E2E de dos navegadores sigue siendo la prueba de integración real.
- No se declara capacidad de producción.
