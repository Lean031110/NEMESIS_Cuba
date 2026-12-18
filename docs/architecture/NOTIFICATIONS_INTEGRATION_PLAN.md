# Plan de integración de notificaciones (PR #39) con el teléfono de PR #38

**Estado:** plan técnico verificable. No se modifica la rama de PR #39 ni se
fusiona en esta entrega.
**PR de referencia:** https://github.com/Lean031110/NEMESIS_Cuba/pull/39
**Rama de referencia:** `feature/notification-system-completion` @ `9cf3413`
**Base de ambas entregas:** `main` @ `38f53d2`
**Rama receptora:** `feature/two-player-phone-experience` (PR #38).

> **HISTORICAL_SNAPSHOT — SUPERSEDED (2026-12-17).** Este plan describe el conflicto de integración observado entre PR #38 y PR #39 en diciembre de 2026. Ambas entregas y la integración del teléfono/notificaciones ya están presentes en `main`. Los pasos de rebase, renombrado o fusión que siguen no son instrucciones vigentes y no deben ejecutarse. Para la implementación actual, consulta `docs/notifications/README.md`, `docs/18_PHONE_PWA_NOTIFICATIONS_ANNOUNCEMENTS.md` y `apps/web/src/phone/PhoneShell.tsx`. El plan se conserva para explicar por qué se unificaron los shells, no para gobernar nuevos cambios.

## 1. Hallazgo

Las dos ramas son válidas, pero no pueden fusionarse tal como están:

| Archivo | PR #38 | PR #39 | Conflicto real |
|---|---|---|---|
| `apps/web/src/App.tsx` | Renderiza el teléfono completo `PhoneShell` | Envuelve `GameView` con `NotificationProvider` y le pasa `worldId` | Dos raíces de experiencia distintas |
| `apps/web/src/phone/PhoneShell.tsx` | Teléfono completo: chat, gente, mundo, cartera, inventario, misiones y perfil | Componente de bandeja con su propio `phone-dock`, botón de campana y panel | Dos “teléfonos” con el mismo nombre |
| `apps/web/src/game/GameView.tsx` | Escena Phaser reutilizable, sin teléfono | Monta `<PhoneShell worldId={...} />` dentro de la escena | El teléfono quedaría duplicado dentro del mundo |
| `apps/web/src/phone/phone.css` | Estilos del teléfono principal | Estilos de bandeja y `phone-dock` | Colisiones de clases y dos docks |
| `packages/game-store/src/social.ts` | Privacidad, búsqueda, bloqueo y amistad bilateral | Publica eventos de notificación en la misma transacción | Hay que conservar ambas cosas |
| `services/api/src/server.ts` | Hub de chat y rutas existentes | Registra `NotificationStore`, publisher y rutas | Orden de wiring y migraciones |
| `tools/e2e/run.mjs` | Escenario de dos jugadores | Escenario de notificaciones | Se deben sumar, no sustituir |

La PR #39 **no** debe copiarse sobre `PhoneShell.tsx` de #38. Su componente
se conserva como **app de bandeja** dentro del teléfono principal.

## 2. Arquitectura objetivo

```text
App
└── NotificationProvider (una sola instancia)
    └── PhoneShell (una sola instancia; PR #38)
        ├── dock: Inicio · Gente · Chat · Mundo · Cartera · Avisos · Perfil
        ├── HomeApp
        ├── SocialApp
        ├── ChatApp
        ├── WorldApp → GameView (Phaser; sin PhoneShell dentro)
        ├── EconomyApp
        ├── InventoryApp / MissionsApp
        ├── NotificationInboxApp (bandeja de PR #39)
        └── ProfileApp
```

Reglas:

1. Un solo `PhoneShell`, un solo dock y un solo contenedor `.phone`.
2. `NotificationProvider` vive una vez en `App`, no dentro de `GameView` ni
   de cada app.
3. La bandeja es una **app/sección** del teléfono, no un segundo teléfono.
4. El chat y la bandeja mantienen responsabilidades separadas: el chat
   persiste mensajes; la bandeja consume notificaciones persistentes y su
   outbox.
5. El botón de campana, si se conserva, es un acceso dentro del dock de
   `PhoneShell`; no crea otro `phone-dock`.

## 3. Orden de integración

La integración se hará **después** de que PR #38 esté en `main` (o en una
rama de integración creada desde `main` con #38 ya fusionado). No se reescribe
la historia de #39 ni se hace force push.

1. Crear `integration/notifications-phone` desde `main` con #38 fusionado.
2. Fusionar o rebasar `feature/notification-system-completion` sobre esa
   rama; resolver conflictos con este documento.
3. Renombrar el componente de bandeja de #39:
   - `apps/web/src/phone/PhoneShell.tsx` (de #39) → `NotificationInboxApp.tsx`
     (o `InboxPanel.tsx`).
   - Eliminar de ese componente el `phone-dock`, la campana flotante y el
     contenedor `.phone`; devolver solo el contenido de bandeja.
   - Exportar `NotificationInboxApp` y, si hace falta, `useNotificationBadge`.
4. En `apps/web/src/phone/PhoneShell.tsx` de #38:
   - añadir `notifications` a `AppId`, `DOCK` y `TITLES`;
   - renderizar `<NotificationInboxApp worldId={session.character.worldId} />`
     dentro de `.phone__screen`;
   - mostrar el badge de no leídas en el dock, no en un segundo dock;
   - mantener chat, gente, mundo, cartera, inventario, misiones y perfil.
5. En `apps/web/src/App.tsx`: conservar el `PhoneShell` de #38 y envolverlo
   una sola vez con `NotificationProvider`. No usar el `GameView` con
   `PhoneShell` de #39.
6. En `apps/web/src/game/GameView.tsx`: **no** añadir `PhoneShell` ni el prop
   `worldId` si solo sirve para montar la bandeja. `GameView` sigue recibiendo
   `api`, `active` y `onUnauthorized`.
7. En `packages/game-store`: conservar las comprobaciones de privacidad,
   bloqueo y amistad de #38 y añadir el puerto opcional de notificaciones de
   #39. El publisher debe ejecutarse dentro de la transacción existente y no
   debe cambiar la autorización.
8. En `services/api`: registrar las rutas de notificaciones después de las
   rutas actuales, manteniendo `ChatHub`, chat y social. Actualizar
   `expectedMigrations` para incluir `0018_notifications.sql`.
9. En `tools/e2e`: conservar `two-player.mjs` y añadir el escenario de
   notificaciones en un archivo o bloque separado. No duplicar el recorrido
   de dos jugadores.
10. Actualizar `docs/architecture/FRONTEND_CONTRACT.md`, `docs/status/CURRENT_STATUS.md`
    y la matriz de pruebas.

## 4. Contrato de la bandeja

La bandeja de #39 conserva su API y su outbox. Para integrarla sin acoplarla
al chat:

- `NotificationInboxApp` recibe `worldId` y usa `notificationApi`/`inboxStore`.
- Las notificaciones no se escriben directamente en `chat_message` ni en el
  libro contable; se consumen como eventos durables.
- El chat sigue siendo la fuente de verdad de los mensajes; una notificación
  de chat es un aviso, no un mensaje.
- El 401 de la bandeja debe usar el mismo camino de sesión que el teléfono
  (`onUnauthorized` o `PhoneApi`); no debe dejar una UI aparentemente
  autenticada.
- El badge de no leídas de la bandeja y el badge de chat son contadores
  distintos y no se suman en el mismo campo.

## 5. Migración y datos

- `0018_notifications.sql` se aplica después de `0017_chat_admin_announcements.sql`.
- No se reescribe ninguna migración anterior.
- `expectedMigrations` debe incluir la nueva versión; `/health/ready` falla si
  falta.
- El outbox y las notificaciones no deben mezclarse con asientos contables ni
  con `chat_message`.
- Las pruebas deben ejecutar desde una base vacía y actualizar desde 0017.

## 6. Pruebas de aceptación de la integración

1. `npm run test:all` completo en la rama de integración.
2. E2E de dos jugadores de #38 sigue pasando sin cambios de comportamiento.
3. E2E de notificaciones de #39 sigue pasando.
4. En el DOM autenticado hay exactamente un `[data-testid="phone"]` (o el
   contenedor equivalente) y un solo dock.
5. `rg "phone-dock|phone-bell" apps/web/src` no muestra un segundo dock raíz.
6. La bandeja se abre desde el dock y muestra notificaciones; el chat sigue
   abriendo conversaciones y no se contamina con notificaciones.
7. Un 401 en la bandeja lleva a autenticación, igual que en chat/economía.
8. Migración 0018 aplicada en PostgreSQL 17 y 18; `/health/ready` en verde.
9. No se exponen secretos en artefactos E2E ni en logs.

## 7. Riesgos y decisiones pendientes

- **Duplicidad de proveedor:** montar `NotificationProvider` dos veces
  duplicaría toasts, sondeos y stores. Debe quedar una sola instancia en
  `App`.
- **Dos relojes/encuestas:** la bandeja tiene su propio `setInterval`; el
  teléfono ya tiene sondeos. Se debe coordinar o aceptar el coste medido; no
  crear dos bandejas.
- **Conflicto de CSS:** `phone.css` de #39 contiene reglas de `phone-dock`.
  Al convertir la bandeja en app, se deben conservar solo las reglas del
  contenido y mover el badge al dock principal.
- **Dependencia de migración:** no fusionar #39 antes de que #38 esté en
  `main`; de lo contrario se duplican rutas y el orden de migraciones queda
  ambiguo.
- **Outbox:** el worker de #39 debe seguir siendo independiente; no se debe
  ejecutar dentro del proceso API si el diseño original lo separa.

## 8. Estado de esta entrega

Este documento **no** implementa la integración. Deja el plan y las
condiciones verificables para que la siguiente entrega fusione #39 sin perder
el teléfono principal de #38. La PR #38 permanece en Draft y no se fusiona.
