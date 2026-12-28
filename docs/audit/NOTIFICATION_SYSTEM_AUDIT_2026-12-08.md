# Auditoría de integración — sistema de notificaciones

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Este documento conserva el estado, SHA, ramas, PR, pruebas y resultados del momento descrito en su contenido. No representa el estado actual de `main` ni autoriza a repetir acciones de integración/despliegue. Consulta [CURRENT_STATUS](../status/CURRENT_STATUS.md) y la fuente normativa del dominio antes de actuar.


Fecha: 2026-12-08. Base: `main` en `38f53d2`.

## Estado de `main`

`main` contiene ya el chat multinivel, moderación y WebSocket (PR #34 y #36),
además de las migraciones 0016 y 0017. El sistema `runtime_events` /
`runtime_outbox` y el worker durable están operativos. La migración de
notificaciones es la **0018**, el siguiente número libre.

## PR abiertas

| PR | Rama | Base | HEAD | Estado | Relación con esta rama |
|---|---|---|---|---|---|
| #1 | `feature/phase-a-foundation` | `main` | `3d48639` | Draft, `DIRTY` | Histórica. No se toca. |
| #11 | `feature/web-visual-notifications` | `feature/phase-a-foundation` | `df38430` | Draft, `CLEAN` | Aporta UI-001. Portada de forma selectiva. |
| #14 | `feature/ui-002-notification-queue-management` | `feature/web-visual-notifications` | `0da9d92` | Draft, `CLEAN` | Aporta UI-002. Portada de forma selectiva. |

Ninguna rama de UI tiene `main` como ancestro: nacen de `feature/phase-a-foundation`.
Por eso no se fusionaron completas ni se reemplazaron archivos actuales con
versiones antiguas.

## Qué se portó de UI-001/UI-002

Se conservaron contratos y pruebas de:

- `apps/web/src/notifications/notificationStore.ts` y su prueba (29 casos).
- `NotificationCenter.tsx` y su prueba (6 casos).
- `notificationCenter.css` y la API visual de avisos emergentes.

Se añadió una capa nueva, sin convertir el store visual en repositorio:

- `notificationApi.ts`: cliente HTTP de la bandeja.
- `inboxStore.ts`: estado de la bandeja persistente, paginación, contadores,
  lectura y archivo.
- `PhoneShell.tsx` + `phone.css`: campana, badge, bandeja, detalle,
  preferencias y estados responsive.

El resultado no sustituye el historial de revisión de #11/#14; las
complementa. No se cierran ni se reescriben.

## Chat, migraciones y eventos

- Migraciones auditadas: 0016 y 0017 (chat). No se modificaron.
- `runtime_events` / `runtime_outbox`: se reutilizan para trabajos del kernel y
  economía; las notificaciones usan su propia cola `notification_event` para
  no mezclar semánticas ni bloquear el outbox general.
- Worker: consume `notification_event` con lease, backoff y dead-letter.
- Eventos reales encontrados y conectados: amistad (solicitud/aceptación),
  mensajes de chat privados y de canal, menciones, moderación, transferencia,
  compra estatal, venta Revolico, conversión CADECA, anuncio nacional y
  `mission.claimed`.
- Sin publicador real todavía: reembolso, rechazo, instituciones sociales con
  membresías, canales territoriales y eventos del mundo. Se documentan como
  pendientes o bloqueados; no se inventaron entidades.
- Revisión 2026-12-09: la rama integra el HEAD de la PR #38 (`516330d`) y el
  laboratorio ampliado verifica 26 casos, incluidos compra, venta, conversión y
  TTL por defecto de 24 h.

## Decisión de integración

Rama de trabajo: `feature/notification-system-completion`, creada desde
`main` (`38f53d2`) e integrada después con el HEAD de la PR #38 (`516330d`).
No se modificó `main`, no se fusionó ninguna PR en GitHub y no se desplegó.

La PR de esta rama debe abrirse como **Draft** contra `main`. No depende de #1,
#11 ni #14 para compilar o probar, porque el trabajo visual se portó al árbol
actual.

## Evidencia

- `npm run build`: OK.
- `npm run test`: suites del monorepo; incluye 9 pruebas nuevas de
  `@nemesis/notifications`.
- `npm run test:notifications`: laboratorio PostgreSQL con dos jugadores.
- `npm run test:e2e`: tres viewports (360×640, 768×1024, 1280×720), flujo
  completo desde una solicitud de amistad real hasta la lectura y archivo en la
  bandeja.
- Regresión corregida: el worker armaba su temporizador de apagado al arrancar
  y se mataba a los pocos segundos; ahora solo se arma al recibir SIGTERM/SIGINT.
