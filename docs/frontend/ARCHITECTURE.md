# Arquitectura del frontend — NÉMESIS CUBA

**Estado:** vigente para la Entrega 2 (`feature/frontend-progressive-development`).
**Stack:** React 19 + Vite 7 + TypeScript estricto + Phaser 4, dentro de un monorepo npm workspaces.

---

## 1. Principios

1. **El servidor es la autoridad.** La interfaz presenta posición, saldos, energía, permisos e inventario que devuelve la API. Nunca los calcula ni los inventa.
2. **Una capa HTTP, no veinte `fetch`.** Todo pasa por `src/api/client.ts`. Los módulos de dominio (`authApi`, `httpMovementApi`, `playerStatusApi`, `characterApi`) solo declaran rutas, tipos y validación de respuesta.
3. **Presentación separada de datos.** `App` compone; los componentes de feature cargan; `ui/` no conoce la API.
4. **Reutilizar antes de crear.** Toda pantalla nueva usa `src/ui/` o amplía un componente existente con una variante justificada.
5. **Carga diferida de lo pesado.** Phaser vive en un chunk separado que solo se descarga tras autenticar.
6. **Estados explícitos.** Cada consulta tiene carga, error y vacío. No hay valores de reserva que oculten fallos.

---

## 2. Capas y límites

```
apps/web/src
├── main.tsx              Montaje React + orden de estilos
├── App.tsx               Sesión, shell, navegación world/character, lazy GameView
├── connectivity/         Estado global de conectividad y aviso offline
│   ├── machine.ts        Máquina de estados pura
│   ├── monitor.ts        Sonda /ready, eventos, visibilidad, backoff, limpieza
│   ├── ConnectivityProvider.tsx Proveedor global montado en App
│   ├── ConnectivityBanner.tsx Aviso accesible con StatusBanner/Button
│   └── probe.ts          Sonda real de readiness con timeout y cancelación
├── api/                  Infraestructura HTTP compartida
│   ├── client.ts         ApiClient: URL, cabeceras, CSRF, JSON, timeout, cancelación, parser
│   ├── transportEvents.ts Canal pasivo API → monitor de conectividad
│   ├── csrf.ts           Lectura de la cookie CSRF
│   ├── defaultClient.ts  Instancia única para la app
│   ├── messages.ts       Errores de API → mensajes de UI
│   └── validation.ts     Lectores runtime (string, number, array, boolean, nullable)
├── auth/                 Identidad
│   ├── authApi.ts        Contratos de /auth/* + parsers
│   └── AuthPanel.tsx     Login, registro, verificación, recuperación
├── character/            Perfil e inventario
│   ├── characterApi.ts   GET/PUT profile + GET inventory + parsers
│   ├── CharacterPage.tsx Pestañas accesibles y carga de paneles
│   ├── ProfilePanel.tsx  Perfil público y edición con expectedVersion
│   ├── InventoryPanel.tsx Inventario confirmado, solo lectura
│   ├── inventoryView.ts  Presentación de categorías/unidades
│   └── character.css     Estilos de la pantalla
├── game/                 Mundo y movimiento
│   ├── GameView.tsx      HUD + canvas + controles (carga diferida)
│   ├── movementClient.ts Cola, idempotencia, reconciliación (sin cambios)
│   ├── httpMovementApi.ts Adaptador HTTP
│   └── TestZoneScene.ts  Escena TEST_ONLY
├── player/               Estado del jugador
│   ├── playerStatusApi.ts Contratos de life, economy/me y world-clock
│   ├── statusView.ts      Formato y umbrales de presentación
│   └── PlayerStatusPanel.tsx Panel de necesidades, cartera y reloj
├── ui/                   Design System
│   ├── tokens.css        Variables visuales
│   ├── ui.css            Estilos de primitivas
│   └── *.tsx             Button, Card, Badge, Meter, Field, StatusBanner, Avatar, Toggle, …
├── lib/version.ts        Identidad de fase
└── styles.css            Composición del shell y del juego
```

### Reglas de dependencia

| Desde | Puede importar | No puede importar |
|---|---|---|
| `ui/` | React, tokens, `ui.css` | `api/`, `auth/`, `character/`, `game/`, `player/` |
| `api/` | Dominio de navegador, `csrf` | `ui/`, features |
| `auth/`, `player/`, `character/` | `api/`, `ui/`, `@nemesis/domain` | `game/` |
| `game/` | `api/`, `ui/`, Phaser, `@nemesis/domain` | `auth/` (recibe `onUnauthorized`) |
| `App.tsx` | Todas las features | Lógica de negocio |

`App` inyecta las dependencias: construye `HttpMovementApi` con el `worldId` de la sesión y pasa `PlayerStatusApi` y `CharacterPage`. Las features no leen cookies de sesión ni conocen el `accountId`. `CharacterPage` recibe `worldId`; `ProfilePanel` e `InventoryPanel` reciben `worldId` y `onUnauthorized`.

---

## 3. Flujo de sesión

```
GET /auth/session
  ├── 200 → AuthSession { account, character, expiresAt }
  └── 401 → null → AuthPanel
```

1. Al montar, `App` consulta la sesión. Mientras responde muestra `SessionLoading`; no asume “sin sesión”.
2. `AuthPanel` ejecuta login/registro/verificación y entrega `AuthSession` a `App`.
3. `App` crea `HttpMovementApi` con `session.character.worldId` y renderiza la vista `world`: `GameView` + `PlayerStatusPanel`.
4. La barra «Mundo / Mi personaje» cambia `view`; la primera visita a `character` carga el chunk lazy de `CharacterPage`. `characterVisited` evita desmontarla al volver al mundo.
5. Cualquier `401` en una consulta de feature llama a `onUnauthorized` una sola vez; `App` limpia la sesión y vuelve a la entrada.
6. Logout llama a `POST /auth/logout` y después limpia el estado local. La cookie la borra el servidor.

La cookie de sesión es `__Host-` + `HttpOnly` + `SameSite`; JavaScript no la lee. El token CSRF se lee de una cookie legible y se envía en `x-csrf-token` en mutaciones.

---

## 4. Capa HTTP

`ApiClient` centraliza:

- Base URL (`VITE_API_URL` o mismo origen).
- `credentials: 'same-origin'`.
- `accept: application/json` y `content-type` cuando hay cuerpo.
- `x-csrf-token` en métodos mutantes.
- `Idempotency-Key` e `If-Match` opcionales.
- Cancelación con `AbortSignal` y timeout de 15 s configurable.
- Lectura de JSON; si un 2xx no trae cuerpo válido, se devuelve `invalid_response`.
- `parse` opcional por petición: valida la forma antes de entregar el dato; un fallo también es `invalid_response`.
- Normalización de errores a `ApiFailure { status, error, reason? }`.
- Transporte caído → `status: 0`, `error: 'transport'`; timeout → `timeout`; cancelación → `cancelled`; nunca se confunden con éxito.
- Notificación pasiva a `api/transportEvents.ts` del resultado real (respuesta,
  timeout, transporte, cancelación, respuesta inválida) para que el monitor de
  conectividad actualice el estado global. Los 401/403/404/409/429 no se
  interpretan como desconexión y los adaptadores de dominio conservan sus
  contratos.

Los dominios declaran sus contratos, sus parsers y traducen errores de UI. `authApi` mantiene su propia unión de errores porque el backend devuelve códigos específicos de identidad. `characterApi` valida perfil e inventario y conserva `profile_version_conflict` como conflicto accionable.

### Regla de seguridad

El frontend **no envía** `playerId`, saldos, precios, recompensas, permisos ni propiedad de objetos. Esos valores salen del principal autenticado en el servidor. `GameView` solo envía dirección, secuencia, versión e idempotencia.

---

## 5. Carga y rendimiento

- `GameView` y `CharacterPage` se importan con `React.lazy` y `<Suspense>`; ni Phaser ni el perfil se descargan en la pantalla de entrada.
- `ErrorBoundary` cubre fallos de carga/render del mundo y ofrece recarga.
- `PlayerStatusPanel` consulta tres endpoints en paralelo y tolera que falle una sección.
- `ProfilePanel` e `InventoryPanel` cargan al activarse su pestaña; el perfil se mantiene montado para no perder el formulario.
- La siesta solo activa un temporizador de 1 s cuando hay una siesta en curso; no hay `setInterval` permanente.
- El panel no hace sondeo: se actualiza al entrar y con el botón «Actualizar».

Presupuesto medido en la Entrega 2:

| Chunk | Tamaño | Gzip |
|---|---|---|
| Entrada (React + UI + API) | 259,98 kB | 80,76 kB |
| `GameView` (Phaser) | 1 394,22 kB | 374,29 kB |
| `CharacterPage` | 13,33 kB | 4,30 kB |
| CSS de entrada | 17,02 kB | 3,70 kB |
| CSS de personaje | 5,02 kB | 1,14 kB |

Antes de la Entrega 1 el bundle inicial era 1 631 kB (448 kB gzip). La separación redujo la carga inicial ~84 % y la pantalla de personaje añade solo su chunk bajo demanda.

---

## 6. Manejo de errores

| Situación | Comportamiento |
|---|---|
| Red caída | `StatusBanner` danger con mensaje de conexión y reintento. |
| 401 | Se notifica a `App`, que vuelve a la entrada. |
| 403 | Mensaje de permiso insuficiente; no se reintenta en bucle. |
| 404/409/503 | Mensaje específico por dominio; se conserva el código. |
| `409 profile_version_conflict` | Se conserva el formulario y se pide recargar; no se sobrescribe. |
| Respuesta no JSON o forma inválida | `invalid_response`; no se presenta como dato. |
| Sección aislada caída | El resto del panel sigue visible. |
| Fallo de render | `ErrorBoundary` con recarga. |

No se usan datos de ejemplo en producción. Los fixtures viven en pruebas (`*.test.ts(x)`) y nunca se importan desde código de app.

---

## 7. Decisiones pendientes

- **Router:** implementado en `app/router.tsx` (ADR-017). Las rutas profundas
  recargan directamente; el hosting debe devolver `index.html` en rutas no
  encontradas.
- **Estado global:** `SessionProvider` conserva la sesión y `ConnectivityProvider`
  conserva el estado global de conectividad. El resto de cada página usa `useApi`
  con cancelación; si economía, misiones y social comparten más estado, se
  evaluará un store por dominio.
- **Conectividad:** `apps/web/src/connectivity/` implementa el monitor global,
  la máquina de estados, la sonda `/ready`, la integración pasiva con `ApiClient`
  y el aviso accesible. Véase [CONNECTIVITY_AND_OFFLINE_UX.md](CONNECTIVITY_AND_OFFLINE_UX.md).
- **PWA:** manifest y service worker pendientes; fuera de alcance del sistema de
  conectividad actual. La estrategia no debe cachear operaciones autoritativas ni
  respuestas personalizadas.
- **`apps/admin`:** el shell separado sigue pendiente; la consola real vive en
  `/admin` de `apps/web` con sesión MFA, RBAC, CSRF y auditoría.
- **Inventario paginado:** el contrato actual devuelve la lista completa; se
  añadirá paginación o virtualización cuando el volumen lo exija.
- **Mapa territorial:** no hay geometría en el catálogo; no se dibujan límites.

---

## 8. Referencias

- `docs/architecture/FRONTEND_CONTRACT.md` — contratos HTTP.
- `docs/frontend/API_INTEGRATION.md` — uso real por pantalla.
- `docs/frontend/DESIGN_SYSTEM.md` — tokens y reglas visuales.
- `docs/frontend/TESTING_STRATEGY.md` — pirámide y comandos.
- Doc 47 (especificación UI) y doc 24 (dirección «Costumbrismo Pixel Caribeño»).
