# Conectividad global y experiencia offline — NÉMESIS CUBA

**Estado:** IMPLEMENTED en la rama `feat/global-connectivity-offline-ux`.
**Fuente de verdad del comportamiento:** `apps/web/src/connectivity/`.
**Alcance:** web (`apps/web`), portal público, autenticación, teléfono, mundo,
economía, inventario, misiones, notificaciones, perfil y administración.

La PWA (service worker, Cache API, IndexedDB, instalación, actualización y
sincronización en segundo plano) queda **fuera de alcance** de esta etapa.

## 1. Arquitectura

```
apps/web/src
├── api/
│   ├── client.ts             ApiClient: emite resultados reales a transportEvents
│   ├── transportEvents.ts    Canal pasivo API → monitor (sin dependencias de React)
│   ├── defaultClient.ts      Cliente único de la aplicación
│   └── csrf.ts               Token CSRF legible; la sesión sigue en cookie HttpOnly
├── notifications/notificationApi.ts  Adaptador que también informa de transporte/HTTP
├── game/httpMovementApi.ts           Adaptador de movimiento que informa al mismo canal
├── connectivity/
│   ├── types.ts              Estado, eventos, fallos y resultado de sonda
│   ├── classify.ts           Clasificación de respuestas HTTP y transporte
│   ├── machine.ts            Máquina de estados pura y detección de cambios visibles
│   ├── probe.ts              Sonda real `GET /ready` con timeout y cancelación
│   ├── monitor.ts            Monitor: eventos de red, visibilidad, timers, backoff, carreras
│   ├── defaultMonitor.ts     Instancia por defecto con `VITE_API_URL`
│   ├── ConnectivityContext.ts Contexto y hook `useConnectivity`
│   ├── ConnectivityProvider.tsx Proveedor global (montado en App, sin depender de sesión)
│   ├── ConnectivityBanner.tsx Aviso global accesible con StatusBanner/Button
│   ├── connectivity.css      Composición con tokens; sin colores ni medidas literales
│   └── index.ts              API pública del módulo
```

`App.tsx` envuelve `RouterProvider`/`SessionProvider` con `ConnectivityProvider`.
El aviso global se renderiza una sola vez para toda la aplicación; ningún módulo
mantiene su propia máquina de conexión.

### Reglas de dependencia

- `api/transportEvents.ts` no importa nada de `connectivity/` ni de React.
- `connectivity/` importa `api/transportEvents` y componentes del sistema de diseño;
  nunca al revés.
- `ui/` / `packages/design-system/` no conocen la conectividad.
- Los módulos consumen `useConnectivity()` si necesitan el estado; no duplican listeners.

## 2. Máquina de estados

Estados públicos:

| Estado | Significado |
|---|---|
| `checking` | Comprobación inicial; la interfaz no muestra aviso para evitar parpadeos |
| `online` | Red disponible y `/ready` confirma que la API está lista |
| `offline` | El navegador informa de que no hay conectividad de red |
| `server_unavailable` | Hay red, pero la API no responde, da 5xx o informa de que no está lista |
| `reconnecting` | Intento activo de recuperar una conexión perdida |

Transiciones principales:

```
checking ──/ready ok──▶ online
checking ──fallo de sonda──▶ server_unavailable | offline
online ──evento offline──▶ offline
online ──transporte/timeout/5xx──▶ server_unavailable
offline ──evento online──▶ reconnecting ──/ready ok──▶ online (aviso único)
reconnecting ──fallo con reintentos──▶ reconnecting
reconnecting ──reintentos agotados──▶ server_unavailable
server_unavailable ──/ready ok──▶ online (aviso único)
cualquier estado ──evento offline──▶ offline
```

- `RecoveryNotice.previous` conserva el estado degradado inmediatamente anterior
  (incluido `reconnecting`).
- El aviso de recuperación se emite una sola vez por episodio, se puede cerrar y
  se autodestruye a los 8 segundos.
- Las marcas de tiempo silenciosas (`lastServerResponseAt`, `lastReadyAt`) y el
  número de intentos no generan renders ni anuncios repetidos.
- El monitor no pasa a `online` por un evento del navegador ni por una petición
  de dominio aislada: la recuperación se confirma con la sonda `/ready`.

## 3. Monitor

- Comprobación inicial al montar; si `navigator.onLine` es `false`, pasa a
  `offline` sin lanzar la sonda.
- Eventos `online`/`offline` reaccionan de inmediato; `online` cancela la sonda
  en curso y lanza una nueva.
- Sonda periódica cada 30 s solo en `online` y con la pestaña visible.
- Pestaña oculta: se limpia el temporizador y se suspenden las comprobaciones;
  al volver a ser visible se relanza una sonda con límite de frecuencia.
- Backoff exponencial con jitter acotado: base 1 s, tope 16 s. En `reconnecting`
  se permiten 5 intentos antes de pasar a `server_unavailable`; en
  `server_unavailable` continúa un reintento lento con el mismo tope.
- Reintento manual desde el aviso: invalida la sonda en curso y comprueba ya.
- Cancelación con `AbortController`; cada sonda tiene secuencia propia para
  ignorar respuestas tardías. `stop()` limpia timers, listeners, suscripción de
  transporte y solicitudes en curso. Es idempotente y admite `start()` posterior
  (StrictMode de React).
- No lanza dos sondas simultáneas.
- La sonda usa `GET /ready` real con `accept: application/json`,
  `credentials: 'same-origin'`, `cache: 'no-store'` y timeout de 5 s.

### Interpretación de respuestas

| Resultado | Clasificación |
|---|---|
| `GET /ready` 200 `{status:'ready'}` | `online` |
| `GET /ready` 503 o `{status:'not_ready'}` | `server_unavailable` (`not_ready`) |
| 500 u otro 5xx | `server_unavailable` (`not_ready`) |
| 502 / 504 | `server_unavailable` (`unreachable`) |
| 401, 403, 404, 409, 429 u otro 4xx | Contacto con el servidor; **no** desconexión |
| Error de red / fetch rechazado | `server_unavailable` (`unreachable`) o `offline` si el navegador ya está sin red |
| Timeout | `server_unavailable` (`timeout`) |
| Cancelación | Ignorada |
| Respuesta inválida | Contacto con el servidor; no se presenta como caída |

## 4. Integración HTTP

`ApiClient.request()` emite a `api/transportEvents.ts` el resultado real:
respuesta HTTP (éxito o error de dominio), respuesta inválida, timeout,
cancelación o transporte. El monitor traduce ese resultado sin convertir un
error de negocio en desconexión.

- Los errores de transporte y timeout pueden degradar el estado global.
- Los 5xx también actualizan el último contacto real y degradan a
  `server_unavailable`.
- 401/403/404/409/429 y las respuestas inválidas no marcan desconexión.
- `notifications/notificationApi.ts` y `game/httpMovementApi.ts` informan del
  mismo canal sin crear otro cliente ni cambiar sus contratos.
- Los adaptadores de dominio conservan sus tipos y funciones de error; no se
  añade una segunda infraestructura HTTP.

### Límites de seguridad

- El servidor sigue siendo la única autoridad de saldos, inventario, propiedad,
  posición, permisos y publicaciones.
- Al perder conexión se conserva la interfaz y los datos ya cargados en memoria;
  se muestran como posiblemente desactualizados.
- No se confirma ninguna compra, transferencia, pago, recompensa, movimiento o
  posición sin respuesta del servidor. No se modifican saldos localmente.
- Las operaciones que necesitan el servidor fallan con el error del servidor y
  no generan recibos ni resultados inventados.
- No se reproducen automáticamente POST/PUT/PATCH/DELETE al reconectar.
- No hay colas automáticas de operaciones económicas.
- No se guardan contraseñas, cookies de sesión ni datos privados en el módulo.
- La última respuesta real del servidor (`lastServerResponseAt`) se muestra
  separada de la última sincronización de datos de cada módulo; no se presentan
  como lo mismo.

## 5. Componentes visuales

`ConnectivityBanner` reutiliza `StatusBanner` y `Button` de
`packages/design-system` y se monta dentro de `ConnectivityProvider`.

- `offline`: `StatusBanner` warning, título «Sin conexión a Internet», explicación
  de modo degradado, botón «Reintentar» y hora de la última respuesta real.
- `server_unavailable`: warning, título «Servicios de NÉMESIS CUBA no
  disponibles», aclara que el problema puede estar en los servicios y no en la
  conexión del dispositivo.
- `reconnecting`: info, título «Recuperando la conexión».
- `online` con aviso de recuperación: success, título «Conexión recuperada»,
  botón «Entendido»; se muestra una vez.
- `online` sin aviso y `checking`: no se muestra nada.
- Barra `sticky` en flujo normal: no tapa cabecera, teléfono, dock ni controles;
  sin posicionamiento fijo superpuesto.
- Variables `--nc-*` exclusivamente; `prefers-reduced-motion` respetado.
- `StatusBanner` aporta `role="alert"` para warning y `role="status"` para info y
  success; solo los cambios de estado relevantes provocan anuncios.
- Responsive de 360 a 1366 px sin desbordamiento horizontal; textos con
  `overflow-wrap: anywhere` y ancho máximo de panel.

## 6. Pruebas

| Nivel | Archivo | Casos |
|---|---|---|
| Unitario | `connectivity/machine.test.ts` | Estado inicial, transiciones, aviso único, 4xx, backoff lógico, reintentos, cambios silenciosos |
| Unitario | `connectivity/classify.test.ts` | Respuestas HTTP y errores de transporte |
| Unitario | `connectivity/probe.test.ts` | `/ready` real, 200, 503, 4xx, 502/504, timeout, red |
| Unitario | `connectivity/monitor.test.ts` | Sonda inicial, offline/online, backoff 1-2-4-8-16 s, límite de reintentos, pestaña oculta, carreras, cancelación, limpieza, sin duplicados |
| Integración | `connectivity/httpIntegration.test.ts` | `ApiClient` real emitiendo resultados al monitor |
| Integración React | `connectivity/ConnectivityProvider.test.tsx` | Proveedor, hook, varios consumidores, avisos, recuperación única, Reintentar, portal público, área protegida con sesión, error sin proveedor |
| E2E | `tools/e2e/run.mjs` | Inicio normal, portal público offline y navegación en memoria, recuperación, economía offline sin confirmación, servidor no disponible con navegador online, reintentos y recuperación, sesión caducada durante la interrupción; en los 5 viewports (360×640, 390×844, 768×1024, 1280×720, 1366×768) |

Comandos:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run design:check
npm run test:design-system
npm run test:e2e
```

El E2E usa `apps/web/dist`; ejecutar `npm run build` antes. En entornos sin
`libpq.so.5` usar `LD_LIBRARY_PATH=$PWD/tools/runtime-hardening-pg17/node_modules/@embedded-postgres/linux-x64/native/lib`.

## 7. Economía sin confirmación

Cuando el estado no es `online`, la cartera y el Inicio muestran `—` en lugar de
un saldo cacheado. Las acciones económicas (comprar, emplearse, producir,
reservar, pedidos) quedan desactivadas y la cartera indica que el saldo no está
confirmado. Al volver `online`, el módulo vuelve a leer el saldo del servidor y
solo entonces lo muestra. Un fallo de transporte nunca se presenta como una
compra confirmada. Esto se cubre en `EconomyApp.test.tsx` y en el paso E2E
`conectividad-economia-offline`.

## 8. Límites conocidos y siguientes pasos

- Sin service worker ni caché offline persistente: si se recarga el documento
  completo sin red, el navegador no puede servir la aplicación. La navegación
  degradada cubre lo ya cargado en memoria en la pestaña actual.
- La reconexión no recarga la página ni repite operaciones; cada módulo
  actualiza sus datos con sus propios botones y sondeos existentes.
- La PWA, las colas persistentes y la sincronización en segundo plano quedan
  para una etapa posterior. **No existe una PWA offline**: no hay service
  worker, Cache API ni IndexedDB, y el producto no debe anunciarlo como tal.
