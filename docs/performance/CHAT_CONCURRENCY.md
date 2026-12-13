# Rendimiento y concurrencia del chat

**Medición:** 2026-12-09, PostgreSQL 17.12 local, Node 22, una sola instancia del API. No es una declaración de capacidad de producción.

## Cambios medidos

- El WebSocket ya no se abre con `afterSeq=0` antes de la primera página HTTP. `ChatApp` espera a que `loadActive()` reciba la página más reciente; el socket sincroniza solo desde esa secuencia. El historial largo se recupera con `beforeSeq` por HTTP.
- Un mensaje recibido actualiza el hilo y el contador con la respuesta de `markRead`; no dispara un `GET /chat/conversations` completo.
- `loadConversations()`, `older()`, `send()`, búsqueda y carga social tienen tokens de generación. Una respuesta vieja no reemplaza el estado nuevo.
- El sondeo de no leídos de `PhoneShell` baja de 5 s a 15 s y se omite mientras Chat está abierto.
- El backlog WebSocket está acotado a 20 páginas de 100. Si quedan páginas, se informa `backlog_incomplete`; no se declara el historial completo.

## Resultado del laboratorio de 25 jugadores

Comando: `npm run test:game`.

```text
25 jugadores · 100 mensajes · 336.5 ms (297.2 msg/s) · heap 51.2 MB (Δ 15.4 MB)
```

Cada jugador se registró por el servicio de identidad real, se creó un privado, se enviaron cuatro mensajes concurrentes por conversación y se comprobó:

- 100 mensajes persistidos.
- Secuencias contiguas y sin duplicados por conversación.
- Lectura concurrente con `unreadCount = 0`.
- Bloqueo que impide el historial privado.

## Backlog de 10.500 mensajes

La prueba `10.500 mensajes se recuperan por HTTP sin huecos ni duplicados` siembra 10.500 mensajes reales en PostgreSQL y recorre `beforeSeq` en páginas de 100. Comprueba 105 páginas, 10.500 secuencias contiguas, sin duplicados y sin bucle.

## Límites reales

- WebSocket, hub y limitador de búsqueda viven en memoria de una instancia.
- No hay bus distribuido ni sesiones compartidas para escalar horizontalmente.
- La prueba de 25 jugadores usa llamadas directas al servicio, no 25 navegadores.
- El E2E de dos navegadores sigue siendo la prueba de integración real.
- Las cifras son de un entorno local; no se extrapolan a producción.
