# Estrategia de pruebas del frontend — NÉMESIS CUBA

**Principio:** una prueba debe verificar comportamiento real. No se considera validación completa que un componente “renderice”.

---

## 1. Pirámide actual

| Nivel | Herramienta | Qué cubre |
|---|---|---|
| Unitario | Vitest | Lógica de movimiento, cliente HTTP, formato de estado, parsers |
| Componentes | Vitest + jsdom + Testing Library | Primitivas, `PlayerStatusPanel`, `AuthPanel`, perfil e inventario |
| Integración de contrato | Vitest + `fetch` simulado | Rutas, cabeceras, errores, parcialidad, perfiles e inventario |
| E2E | Playwright + API real + PostgreSQL real | Registro, login, mundo, estado, perfil, inventario, movimiento, persistencia, logout |
| Build | `vite build` + `tsc` | Tipos y artefactos de producción |

No se usan mocks de la API en E2E. En unitarios/componentes se inyecta `fetch` o una implementación de la interfaz de dominio (`PlayerStatusApi`, `AuthPanelApi`, `ProfileApi`, `InventoryApi`); se prueba el código real del cliente y del componente, no una copia.

---

## 2. Comandos

```bash
npm run typecheck -w @nemesis/web
npm run test -w @nemesis/web
npm run lint
npm run build
npm run test:e2e
```

`npm run test:e2e` requiere Chromium de Playwright y PostgreSQL embebido. En este entorno se instaló Chromium y se rehidrataron los symlinks de `@embedded-postgres/linux-x64` (el `postinstall` estaba bloqueado por npm). No se modificó código del repositorio para ello.

---

## 3. Cobertura por archivo

| Archivo | Pruebas | Casos |
|---|---|---|
| `game/movementClient.test.ts` | 14 | Cola, secuencia, 409, idempotencia, cancelación |
| `api/client.test.ts` | 11 | GET, POST+CSRF, error, 204, red, no-JSON, cancelación, timeout, parser |
| `api/messages.test.ts` | 6 | Conexión, sesión, permisos, códigos desconocidos, conflicto de perfil |
| `auth/authApi.test.ts` | 3 | Login, registro, errores de identidad |
| `auth/AuthPanel.test.tsx` | 9 | Login, error, doble envío, registro, verificación, reset, validación nativa |
| `player/playerStatusApi.test.ts` | 4 | 3 endpoints, parcialidad, codificación de URL, parser |
| `player/statusView.test.ts` | 4 | Ánimo, umbrales, siesta, formato |
| `player/PlayerStatusPanel.test.tsx` | 4 | Carga, éxito, reintento, 401, fallo total |
| `character/characterApi.test.ts` | 6 | Perfil, actualización, inventario, validación runtime |
| `character/characterPanels.test.tsx` | 12 | Perfil: carga, guardado, deduplicación, error, visibilidad; inventario: carga, vacío, error, reintento |
| `ui/primitives.test.tsx` | 8 | Button, Meter, Field, StatusBanner, Badge, Avatar, Toggle |
| `lib/version.test.ts` | 2 | Identidad de fase |

**Total: 83 pruebas de workspace, 12 archivos.**

---

## 4. Resultados de la Entrega 2

| Comprobación | Resultado | Evidencia |
|---|---|---|
| `typecheck` | PASS | `tsc -p tsconfig.json` sin salida |
| `test -w @nemesis/web` | PASS 83/83 | Vitest, 12 archivos |
| `eslint apps/web/src tools/e2e/run.mjs` | PASS | Sin errores |
| `prettier --check` | PASS | Sin diferencias |
| `build -w @nemesis/web` | PASS | 72 módulos; `CharacterPage` en chunk propio (~13,33 kB) |
| `test:e2e` | PASS 5 viewports | PostgreSQL 17.12 real; 12 pasos por viewport |
| Responsive | PASS | 360, 390, 768, 1280 y 1366 sin overflow horizontal |
| Revisión visual | PASS | Capturas de registro, perfil, edición e inventario |
| Accesibilidad automática (axe) | NO EJECUTADA | Pendiente |

---

## 5. Qué se comprueba en E2E

Por cada viewport (360×640, 390×844, 768×1024, 1280×720, 1366×768):

1. **registro** — formulario real, aviso de verificación.
2. **verificacion** — token del buzón de pruebas.
3. **login** — cookie de sesión y diagnóstico de posición.
4. **estado-del-jugador** — energía/saciedad/saldo coinciden con la API; reloj visible; «Actualizar» consulta de nuevo.
5. **perfil-edicion** — abre el formulario y comprueba que no desborda horizontalmente.
6. **mi-personaje** — guarda perfil, verifica `PUT` y la vista previa; comprueba dos tipos de inventario reales.
7. **volver-al-mundo** — la navegación conserva la sesión y el HUD.
8. **escena-phaser** — canvas con colores reales y personaje naranja.
9. **teclado-movimiento** — `POST movement` 200 y HUD actualizado.
10. **tactil-movimiento** — botón táctil y HUD actualizado.
11. **recarga-y-persistencia** — posición y perfil confirmados sobreviven a la recarga.
12. **perfil-persistente** — el perfil editado sigue en el servidor y en la UI.
13. **logout** — sesión revocada (401).

Además, se revisa que no haya errores de consola distintos de los 401 esperados. Cada paso ejecuta `scrollWidth <= innerWidth + 1`; la edición de perfil también se comprueba antes de guardar.

---

## 6. Deuda de pruebas

| Falta | Prioridad | Cuándo |
|---|---|---|
| `axe-core` en E2E | Media | Fase de pulido |
| Pruebas de zoom 200 % y 320 px | Media | Fase de pulido |
| Pruebas de PWA/offline | Baja | Cuando exista service worker |
| Pruebas de carga/estrés del panel | Baja | Cuando haya sondeo o WebSocket |
| Paginación/virtualización de inventario | Media | Cuando el contrato pagine o la lista crezca |
| Pruebas de lector de pantalla real | Media | Fase de pulido |

No se añaden pruebas que solo verifiquen “renderiza sin lanzar”. Las pruebas de primitivas comprueban ARIA, límites y clases; las de panel, estados y datos.


---

## Entrega 3 — pruebas añadidas

| Nivel | Archivo | Qué cubre |
|---|---|---|
| Unitario | `app/router.test.ts` | Coincidencia, parámetros, búsqueda, títulos |
| Unitario | `api/publicApi.test.ts` | Validación de estado, estadísticas, debates y errores |
| Unitario | `character/onboardingApi.test.ts` | Validación, carga, guardado y mensajes |
| Componente | `auth/pages/AuthPages.test.tsx` | Reglas de registro, envío, login y destino |
| Componente | `character/onboarding/CharacterOnboardingPage.test.tsx` | Seis pasos, validación, guardado, bloqueo |
| Componente | `public/pages/WorldPage.test.tsx` | 16 territorios, municipios, búsqueda y vacío |
| Componente | `public/pages/HomePage.test.tsx` | Identidad, datos reales y enlaces |
| Integración | `tools/portal-lab/run.mjs` | 17 pruebas contra PostgreSQL real |
| E2E | `tools/e2e/run.mjs` | 5 viewports, 16 pasos, axe WCAG 2.2 AA |

Comandos:

```bash
npm run typecheck
npm test
npm run build
node tools/portal-lab/run.mjs
npm run test:e2e
```


---

## Conectividad global y experiencia offline

La rama `feat/global-connectivity-offline-ux` añade pruebas deterministas sin
red real: sonda simulada, relojes falsos, entorno de navegador inyectable y
Playwright con `context.setOffline` y rutas abortadas.

| Nivel | Archivo | Qué cubre |
|---|---|---|
| Unitario | `connectivity/machine.test.ts` | Estados, transiciones, aviso único, cambios silenciosos |
| Unitario | `connectivity/classify.test.ts` | HTTP 200/4xx/5xx, timeout, transporte, cancelación |
| Unitario | `connectivity/probe.test.ts` | `GET /ready` real, 503, 502, timeout, red |
| Unitario | `connectivity/monitor.test.ts` | Sonda inicial, offline/online, backoff 1-2-4-8-16 s, límite de reintentos, pestaña oculta, carreras, limpieza, sin sondas duplicadas |
| Integración | `connectivity/httpIntegration.test.ts` | `ApiClient` real + canal de eventos + monitor |
| Integración React | `connectivity/ConnectivityProvider.test.tsx` | Proveedor, hook, varios consumidores, avisos, portal público, área protegida, recuperación |
| E2E | `tools/e2e/run.mjs` | `conectividad-portal-publico`, `conectividad-inicio`, `conectividad-economia-offline`, `conectividad-navegacion-degradada`, `conectividad-servidor-no-disponible`, `conectividad-sesion-caducida` |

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

Detalle de arquitectura y límites:
[CONNECTIVITY_AND_OFFLINE_UX.md](CONNECTIVITY_AND_OFFLINE_UX.md).
