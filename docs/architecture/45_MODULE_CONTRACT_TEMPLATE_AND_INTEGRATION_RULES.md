# 45 — Contrato estándar de módulos e integración

**Estado:** estándar obligatorio de ingeniería. Complementa docs 03, 08, 12 y 32.

## 1. Principio

NÉMESIS CUBA empieza como monolito modular. Cada módulo es dueño de su lógica y datos; no accede a tablas internas de otro módulo ni actualiza sus saldos directamente. La comunicación se realiza mediante interfaces versionadas, commands, queries y eventos. Solo extraer servicios separados cuando métricas y operación demuestren la necesidad.

## 2. Ficha obligatoria de un módulo

Cada módulo documenta:
- ID, nombre, versión, owner funcional, estado y criticidad.
- Qué hace, para qué existe, alcance y no-alcance.
- Datos que posee y clasificación: público, privado, sensible o financiero.
- Commands y queries públicos con schemas de entrada/salida.
- Eventos publicados/consumidos y su versión.
- Roles/permisos y política de ubicación.
- Tablas, índices, migraciones y límites transaccionales.
- Idempotency keys, concurrencia, retries y expiración.
- Timeouts, rate limits, tamaño máximo y presupuesto de CPU/memoria.
- Política offline, caché, vigencia y reconciliación.
- Errores de dominio y códigos estables.
- Auditoría, logs, métricas, trazas y alertas.
- Dependencias, feature flags, health checks y rollback.
- Manual de jugador y manual operativo.
- Pruebas unitarias, property-based, contract, integración, E2E, carga y abuso.
- Criterios de aceptación y enlaces a evidencia.

## 3. Contrato de comandos

Todo comando mutador declara:
- command_id, actor/account/character, idempotency_key, schema_version, correlation_id y occurred_at informativo de cliente.
- El servidor asigna received_at y hora autoritativa.
- Autenticación, permiso, ownership, ubicación, estado y precondiciones se validan en servidor.
- La operación crítica se ejecuta en transacción ACID local al módulo o saga explícita si cruza módulos.
- Resultado: accepted/rejected, nuevo estado o versión, recibo/referencia y error tipado.
- Repetir misma key/payload devuelve el resultado previo; la misma key con payload distinto se rechaza.
- No aceptar importes, impuesto, saldo final, ganador, inventario final, propiedad ni llegada confirmada desde cliente.

## 4. Contrato de queries

Cada query define actor, alcance, filtros permitidos, paginación, orden estable, TTL, clasificación y timestamp de frescura. No revela PII ni balances de otro usuario. Caché se invalida por eventos/versiones y marca datos stale/offline.

## 5. Contrato de eventos

Envelope mínimo: event_id, event_type, event_version, aggregate_id, aggregate_version, occurred_at server-side, recorded_at, correlation_id, causation_id, actor_id interno, visibilidad/clasificación y payload tipado mínimo.

Usar transactional outbox para publicar e inbox/receipt para consumir; consumidores idempotentes. Evento no sustituye ledger ni autorización. Eventos sensibles se filtran por permisos antes de notificar.

## 6. Seguridad y privacidad

Deny-by-default. Autorizar cada HTTP y WebSocket. Verificar ownership y ubicación. Proteger CSRF/XSS/SQLi/SSRF/IDOR/replay/rate abuse. No registrar passwords, tokens, cookies, secretos, documentos o datos completos de pago. PII separada con finalidad/retención. Acciones admin sensibles con motivo/evidencia/RBAC y doble aprobación cuando riesgo lo exija. Toda sanción permite apelación.

## 7. Economía y transacciones

El ledger es el único módulo autorizado para escribir saldos. Otros módulos llaman a comandos contables con referencia, motivo y cuentas esperadas. No existe edición directa de balance.

Toda mecánica monetaria declara fuente/cuenta deudora, destino/cuenta acreedora, unidad/redondeo, límite/frecuencia, impuestos/comisiones, cancelación/reverso y efecto en oferta monetaria. Némesis Bank, BCN y Tesorería tienen cuentas separadas. Préstamos registran activo por cobrar; intereses de ahorro requieren fuente de financiación.

## 8. Scheduler y tiempo

Jobs durables con ID/version, next_run_at UTC, lock/claim, idempotency key, retries/backoff, dead-letter y resultado. Los jobs no confían en reloj del móvil. Guardar UTC y presentar America/Havana. Los límites diarios/semanales usan period IDs explícitos y reglas de cambio de día.

## 9. Modo desconectado

El cliente conserva interfaz, assets, lecturas marcadas stale y borradores seguros. No confirma economía, contratos, votos o cambios de estado. Reconexión usa cursor, snapshots/deltas y claves idempotentes. Si el estado remoto cambió se devuelve conflicto tipado y se pide reconfirmación.

## 10. Interfaz con motor 2D

El dominio no depende de clases del motor. El cliente recibe snapshots/deltas y envía intenciones. El motor realiza input, renderizado, animación, audio local, interpolación y UI. No ejecuta economía ni población nacional por frame. El contrato es independiente del renderizador, pero el motor de producción web seleccionado por NC-068 es Phaser 4 + TypeScript. Godot y Defold quedan como comparadores históricos descartados; el benchmark de Phaser en Android/navegador es una puerta de aceptación, no una selección abierta de motores.

## 11. CI y aceptación

Cada PR ejecuta format/lint, typecheck, unit tests, schema/contract tests, migrations, integration tests, security/dependency checks y build. E2E incluye reconexión y cliente manipulado. Nightly/weekly puede ejecutar carga, soak, restore drills y pruebas de inflación/anti-farming. Una prueba no ejecutada queda NOT TESTED.

## 12. Criterio de aceptación del estándar

Un módulo no pasa a IMPLEMENTED hasta tener ficha, esquema, contratos, permisos, migración, manuales base, feature flag y pruebas mínimas. No pasa a VERIFIED sin resultados reproducibles PASS y evidencia enlazada. No pasa a APPROVED_FOR_RELEASE sin pruebas de integración, seguridad, privacidad, licencia, operación y gate legal cuando aplique.
