# Auditoría del frontend — NÉMESIS CUBA

> **HISTORICAL_SNAPSHOT — auditoría realizada el 2026-12-09.** Las conclusiones de las secciones iniciales son anteriores a las entregas posteriores de teléfono, social, chat, economía, notificaciones y territorio. Conserva el diagnóstico como evidencia; no lo uses para afirmar el estado actual. Consulta `docs/status/CURRENT_STATUS.md` y el código del HEAD vigente.

**Fecha:** 2026-12-09
**Rama de trabajo:** `feature/frontend-progressive-development` (creada desde `main` `5a71004`)
**Alcance:** `apps/web`, `apps/admin`, contratos de `services/api`, documentación UX y pruebas existentes.
**Método:** lectura del código real, ejecución de `typecheck`, pruebas de workspace y build. No se presupone que la documentación esté actualizada.

> **Actualización 2026-12-09:** este documento conserva el diagnóstico previo a la Entrega 1. Lo construido y verificado después se registra en `PROGRESS.md` y en la sección 11 de este archivo. Las afirmaciones de las secciones 1–8 describen el estado **anterior** a la entrega.

---

## 1. Resumen ejecutivo

El repositorio contiene un **backend maduro y verificado** (identidad, movimiento autoritativo, economía/ledger, vida, inventario, social, chat, misiones, NPC, políticas) y un **frontend mínimo**:

- `apps/web` es un shell React 19 + Vite 7 con tres piezas reales: registro/login, una vista de juego Phaser con movimiento autoritativo y pruebas del cliente de movimiento.
- `apps/admin` es un esqueleto sin router, sin autenticación y sin pantallas.
- No hay router, ni gestor de estado, ni Design System, ni PWA, ni capa HTTP unificada.

El frontend **no está roto**: el flujo registro → verificación → login → mundo → movimiento → recarga → logout está cubierto por el E2E de navegador. Pero visualmente es un formulario funcional, no el juego descrito en los documentos 24, 39 y 47.

La prioridad correcta no es añadir pantallas, sino **crear los fundamentos visuales y de integración** que permitan añadirlas sin duplicar código.

---

## 2. Inventario real del frontend

### 2.1 Aplicaciones

| App | Stack | Estado | Observaciones |
|---|---|---|---|
| `apps/web` | React 19, Vite 7, Phaser 4, TypeScript estricto | FUNCIONAL (alcance mínimo) | Un solo `App.tsx`, un CSS global, sin router. |
| `apps/admin` | React 19, Vite 7 | ESQUELETO | Solo muestra un título; no comparte sesión ni Design System. |

### 2.2 Archivos de `apps/web`

| Archivo | Responsabilidad | Estado |
|---|---|---|
| `src/main.tsx` | Montaje React | Correcto |
| `src/App.tsx` | Sesión, token de verificación, layout, notas | Funcional; mezcla composición, datos y presentación |
| `src/auth/AuthPanel.tsx` | Login, registro, recuperación, verificación | Funcional; formularios con estilos ad hoc |
| `src/auth/authApi.ts` | Cliente de identidad + CSRF | Funcional; `fetch` propio, no reutilizable por otros dominios |
| `src/game/GameView.tsx` | HUD técnico + canvas + controles táctiles | Funcional; carga Phaser en el bundle inicial |
| `src/game/movementClient.ts` | Cliente autoritativo con cola, reintentos e idempotencia | Bien probado (14 pruebas) |
| `src/game/httpMovementApi.ts` | Adaptador HTTP del movimiento | Funcional |
| `src/game/TestZoneScene.ts` | Escena TEST_ONLY dibujada por geometría | Prototipo explícito |
| `src/styles.css` | Único CSS global (~250 líneas) | Sin tokens ni componentes |
| `src/lib/version.ts` | Identidad de fase | Funcional |

### 2.3 Pruebas existentes

| Prueba | Cobertura | Resultado de línea base |
|---|---|---|
| `movementClient.test.ts` | 14 casos de cola, conflicto, idempotencia, cancelación | PASS |
| `version.test.ts` | 2 casos de identidad de fase | PASS |
| `tools/e2e/run.mjs` | Flujo real en Chromium, 3 viewports, movimiento, persistencia | PASS documentado; no reejecutado aún en esta rama |

**Línea base ejecutada en esta auditoría:**

- `npm run test -w @nemesis/web` → 16/16 PASS.
- `npm run typecheck -w @nemesis/web` → PASS tras construir `@nemesis/domain`.
- `npm run build -w @nemesis/web` → PASS; bundle JS inicial **1 631 kB (448 kB gzip)**, dominado por Phaser.

---

## 3. Arquitectura encontrada

```
apps/web/src
├── App.tsx                 (sesión + composición + notas)
├── auth/                   (UI y cliente de identidad)
├── game/                   (Phaser, HUD técnico, cliente de movimiento)
├── lib/                    (identidad de fase)
└── styles.css              (estilos globales sin tokens)
```

Características:

- **Sin router:** la URL se usa solo para `?verify=` y `?reset=`. No hay rutas de portal, juego o administración.
- **Sin estado global:** `useState` en `App` para sesión; el resto vive en componentes.
- **Sin Design System:** colores, tamaños y espaciados están repetidos en `styles.css` con valores literales.
- **Una sola capa HTTP parcial:** `authApi.ts` y `httpMovementApi.ts` duplican lectura de CSRF, `credentials`, cabeceras y manejo de errores.
- **Phaser en el bundle inicial:** la pantalla de login descarga el motor aunque el jugador no haya entrado.
- **Assets:** no hay atlas ni imágenes de juego; la escena dibuja geometría. No hay `manifest`, service worker ni iconos PWA.

---

## 4. Contratos de backend disponibles y verificados

Fuente: `docs/architecture/FRONTEND_CONTRACT.md`, `services/api/src/*.ts` y pruebas del backend.

| Dominio | Endpoints | Uso frontend actual |
|---|---|---|
| Identidad | `POST /auth/register`, `/auth/login`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/password/forgot`, `/auth/password/reset`, `GET /auth/session`, `POST /auth/logout` | Implementado |
| Movimiento | `GET /worlds/:id/players/me/position`, `POST .../movement` | Implementado |
| Vida | `GET .../players/me/life`, `POST .../players/me/rest` | **No usado** |
| Inventario | `GET .../players/me/inventory` | **No usado** |
| Reloj | `GET /worlds/:id/world-clock` | **No usado** |
| Economía | `GET .../economy/me`, CADECA, mercado estatal, Revolico, vivienda, transferencias | **No usado** |
| Social | Perfiles, amigos, solicitudes, visitas, resumen | **No usado** |
| Chat | Conversaciones, mensajes, WebSocket | **No usado** |
| Misiones | `GET .../missions`, `POST .../claim` | **No usado** |
| Eventos | `GET /worlds/:id/events` | **No usado** |
| Administración | Auditoría, reloj, economía, social, chat, políticas, NPC, misiones | No usado (`apps/admin` es esqueleto) |

**Conclusión:** hay contratos suficientes para construir un HUD real sin inventar endpoints.

---

## 5. Problemas detectados

### 5.1 Bloqueantes para un frontend profesional

| ID | Problema | Impacto | Prioridad |
|---|---|---|---|
| FE-01 | No existe Design System ni tokens | Cada pantalla repetirá colores/tamaños; inconsistencias y deuda | Alta |
| FE-02 | No hay capa HTTP compartida | Duplicación de CSRF, errores, cancelación y tipado | Alta |
| FE-03 | `App.tsx` mezcla sesión, datos, composición y notas técnicas | Difícil de mantener y de probar | Alta |
| FE-04 | Phaser se descarga antes de autenticar | Primera carga lenta en móvil modesto | Alta |
| FE-05 | El HUD no muestra estado real del jugador | El jugador no ve energía, hambre, ánimo, CUP ni hora | Alta |
| FE-06 | No hay router ni superficies separadas | Portal, juego y administración no pueden crecer sin refactor | Media |
| FE-07 | No hay estados de carga/error/vacío normalizados | Cada pantalla improvisará los suyos | Alta |
| FE-08 | No hay PWA ni manifest | No instalable; sin estrategia offline | Media |
| FE-09 | No hay pruebas de componentes | La UI solo está cubierta por E2E | Media |
| FE-10 | `apps/admin` no comparte base visual | Duplicará estilos cuando se implemente | Media |

### 5.2 Riesgos técnicos

- **Bundle inicial:** 1,63 MB de JS para una pantalla de login. Debe separarse Phaser.
- **Accesibilidad:** el canvas no tiene alternativa DOM de información; los medidores no existen aún. El foco visible es mínimo.
- **Responsive:** el layout actual es una columna de 1040 px; no hay composición de escritorio con panel lateral.
- **Seguridad:** correcta en lo existente (cookie HttpOnly, CSRF, `playerId` del servidor). Cualquier pantalla nueva debe mantener esa regla: el frontend nunca envía saldos, precios, permisos ni identidad.
- **Datos:** el saldo CUP del backend está en **unidades menores** (enteros). Formatear sin dividir por 100 mostraría 100× el valor.

### 5.3 Deuda técnica existente

- `App.tsx` contiene las notas «Qué decide el servidor» como contenido permanente, no como ayuda contextual.
- `styles.css` define `color-scheme: dark` y una paleta azul genérica que no coincide con la dirección «Costumbrismo Pixel Caribeño».
- No hay separación entre presentación y obtención de datos.
- No hay convención de nombres para componentes compartidos.

---

## 6. Componentes reutilizables existentes

| Componente | Reutilizable | Nota |
|---|---|---|
| `AuthPanel` | Parcial | Funcional, pero con estilos y campos ad hoc. Se migrará a componentes base. |
| `GameView` | Sí | Debe conservarse; se cargará bajo demanda. |
| `AuthoritativeMovementClient` | Sí | Lógica de red/simulación bien probada; no tocar salvo necesidad. |
| `HttpMovementApi` | Sí | Mantener contrato. |
| `readCsrfToken` | Sí | Mover a un módulo compartido y reexportar. |

Antes de la Entrega 1 no existían Button, Card, Badge, Meter, Field, StatusBanner, EmptyState ni Spinner reutilizables. La Entrega 1 los creó en `apps/web/src/ui/` (ver `COMPONENT_CATALOG.md`). `Modal` sigue pendiente.

---

## 7. Funcionalidades que pueden desarrollarse inmediatamente

1. **Design System mínimo** (tokens + primitives) sin dependencia de backend.
2. **Capa HTTP tipada** reutilizable por todos los dominios.
3. **HUD de estado del jugador** con datos reales de `life`, `economy/me` y `world-clock`.
4. **Shell responsive** con cabecera, sesión, navegación básica y panel lateral.
5. **Code-splitting de Phaser** con `React.lazy`.
6. **Estados de carga/error/vacío** compartidos.
7. **Pruebas de componentes** con jsdom y Testing Library.

## 8. Funcionalidades bloqueadas por dependencias

| Funcionalidad | Bloqueo |
|---|---|
| Portal público con rutas | Requiere router y decisión de producto (doc 47 §4); no es urgente para el HUD. |
| Mapa nacional / ciudades / costas | El backend solo expone zona de prueba; no hay datos de mapa. |
| Banco con historial | `economy/me` devuelve saldos, pero no hay endpoint de movimientos del jugador. Documentar bloqueo antes de inventarlo. |
| Inventario visual | Endpoint disponible; puede hacerse tras el HUD. |
| Chat | Contrato y WebSocket disponibles; requiere diseño de teléfono. |
| Administración | Requiere `ADMIN_TOKEN`, MFA/RBAC y superficie separada; doc 33/48. |
| PWA offline | Requiere estrategia de caché y decisión sobre operaciones autoritativas (doc 39). |

---

## 9. Orden de desarrollo recomendado

1. **Entrega 1 (esta rama):** fundamentos visuales + capa HTTP + HUD real + shell responsive + code-splitting. Es la base que evita duplicar todo lo demás.
2. **Entrega 2:** perfil del jugador e inventario (endpoints ya disponibles).
3. **Entrega 3:** economía visible (saldos, mercado estatal, CADECA) con confirmaciones y estados.
4. **Entrega 4:** mundo 2D compartido por municipios (perfiles INLAND/COASTAL según VIS-001) cuando existan datos de mapa.
5. **Entrega 5:** social, misiones y notificaciones.
6. **Entrega 6:** PWA, accesibilidad avanzada y presupuesto de rendimiento medido.

---

## 10. Criterio de salida de la Entrega 1

- Tokens y componentes base documentados y usados por AuthPanel y el HUD.
- `ApiClient` único para identidad, movimiento y estado del jugador.
- HUD con energía, hambre, ánimo, CUP/NEM/CUP-R, hora de Cuba y siesta, con estados de carga, error y vacío.
- Phaser fuera del bundle inicial.
- `lint`, `typecheck`, pruebas de workspace y `build` en verde.
- Revisión visual a 360, 390, 768 y 1366 px.
- Documentación de frontend actualizada y honesta sobre lo no verificado.

---

## 11. Estado tras la Entrega 1 (2026-12-09)

### 11.1 Problemas resueltos

| ID | Estado | Evidencia |
|---|---|---|
| FE-01 Design System | RESUELTO | `ui/tokens.css`, `ui/ui.css`, 10 primitivas |
| FE-02 Capa HTTP | RESUELTO | `api/client.ts`; identidad, movimiento y estado lo usan |
| FE-03 `App.tsx` mezclado | MITIGADO | `App` compone; `PlayerStatusPanel` y `authApi` separados |
| FE-04 Phaser en bundle inicial | RESUELTO | `React.lazy`; entrada 251 kB vs 1 631 kB |
| FE-05 HUD sin estado real | RESUELTO | `life`, `economy/me`, `world-clock` |
| FE-07 Estados sin normalizar | RESUELTO | `StatusBanner`, `EmptyState`, `Spinner`, error por sección |
| FE-09 Sin pruebas de componentes | RESUELTO | 10 pruebas de primitivas/panel |

### 11.2 Pendientes

| ID | Estado | Motivo |
|---|---|---|
| FE-06 Router | PENDING | Solo hay una superficie real; se añadirá con perfil/inventario |
| FE-08 PWA | PENDING | Etapa 7; no debe cachear operaciones autoritativas |
| FE-10 `apps/admin` | BLOCKED | Requiere RBAC/MFA y `ADMIN_TOKEN` |

### 11.3 Verificación real

- 44 pruebas de workspace PASS (8 archivos).
- `tsc` y `eslint` PASS.
- `vite build` PASS; Phaser en chunk separado.
- E2E PASS en 360×640, 768×1024 y 1280×720 con PostgreSQL 17.12 y API reales.
- Revisión visual en 360, 390, 768 y 1366; sin scroll horizontal.

### 11.4 Nuevas deudas detectadas

- `ApiClient` no valida la forma de la respuesta en runtime; los tipos son una promesa, no una garantía.
- `AuthPanel` no tiene pruebas de componente propias.
- La accesibilidad automática (axe) y el zoom 200 % no se han ejecutado.
- `apps/admin` sigue sin compartir base visual.

---

## 12. Estado tras la Entrega 2 (2026-12-09)

### 12.1 Problemas resueltos

| ID | Estado | Evidencia |
|---|---|---|
| FE-06 Segunda superficie | MITIGADO | `view: 'world' \| 'character'`; `CharacterPage` lazy; router sigue PENDING |
| FE-09 Pruebas de identidad y personaje | RESUELTO | `AuthPanel.test.tsx` (9), `authApi.test.ts` (3), `characterPanels.test.tsx` (12) |
| FE-11 Validación runtime | RESUELTO | `api/validation.ts` + `parse` en identidad, estado, perfil e inventario |
| FE-12 Perfil sin UI | RESUELTO | `ProfilePanel` con `GET/PUT profile` y visibilidad |
| FE-13 Inventario sin UI | RESUELTO | `InventoryPanel` de solo lectura con estados |
| FE-14 Correo largo desborda en 360 px | RESUELTO | `min-width: 0` + `overflow-wrap: anywhere`; E2E lo verifica |

### 12.2 Pendientes

| ID | Estado | Motivo |
|---|---|---|
| FE-06 Router con URL profunda | PENDING | Falta estructura de URL aprobada; ver ADR-013 |
| FE-08 PWA | PENDING | Etapa 7 |
| FE-10 `apps/admin` | BLOCKED | RBAC/MFA y `ADMIN_TOKEN` |
| FE-15 Inventario paginado | PENDING | El contrato devuelve la lista completa |
| FE-16 Auditoría axe / lector de pantalla | PENDING | Fase de pulido |

### 12.3 Verificación real

- 83 pruebas de workspace PASS (12 archivos).
- `tsc`, `eslint`, `prettier --check` y `vite build` PASS.
- E2E PASS en 360×640, 390×844, 768×1024, 1280×720 y 1366×768 con PostgreSQL 17.12 y API reales.
- Revisión visual de registro, perfil, edición e inventario en los cinco viewports.
- Cero overflow horizontal detectado por el E2E tras la corrección del correo largo.


---

## 12. Auditoría de la Entrega 3 (2026-12-10)

### Estado de partida

- Rama de trabajo: `feature/frontend-progressive-development`.
- Base: `main` con las entregas 1 y 2 ya confirmadas en la rama.
- PR #39 (notificaciones/teléfono/autenticación), PR #43 (catálogo territorial)
  y PR #2 (paquete visual) se revisaron como referencias, **no** como código
  fusionado en `main`. La implementación no las da por presentes.
- El backend ya ofrecía identidad, sesión, movimiento, economía, vida, perfil e
  inventario. No existían contratos públicos de estado, estadísticas, comunidad,
  sugerencias, reportes ni onboarding.

### Qué existía y funcionaba

- Design System, capa HTTP, sesión por cookie `__Host-` + CSRF.
- HUD del jugador, perfil e inventario.
- Movimiento autoritativo con Phaser aislado.
- Registro, verificación, login, recuperación y logout.
- E2E de navegador real con PostgreSQL.

### Qué necesitaba mejoras

- La navegación era estado local; no había URLs profundas.
- El registro y el login compartían una sola pantalla sin rutas propias.
- No existía una portada ni secciones públicas.
- El personaje no tenía nombre visible, origen ni apariencia persistidos.
- No había estado del servicio ni estadísticas públicas.

### Qué se implementó en esta entrega

- Router, layouts y 24 rutas públicas, de autenticación y privadas.
- Portal completo con portada, mundo, novedades, noticias, anuncios, eventos,
  comunidad, debates, sugerencias, reportes, estado y academia.
- Onboarding de seis pasos con catálogo territorial y apariencia validada.
- Migración aditiva `0018_public_portal.sql` y contratos `/public/*`.
- Moderación administrativa por token, sin RBAC improvisado.
- Pruebas unitarias, de API, de integración con PostgreSQL y E2E con axe-core.

### Conflictos y decisiones de integración

- No se reescribieron migraciones históricas.
- No se cambió el modelo de identidad ni la regla de un personaje por cuenta.
- No se fusionaron PR ajenas ni se forzaron ramas.
- En la Entrega 2 el contenido editorial se mantuvo en archivos; la
  consolidación de la sección 13 lo conectó al CMS editorial en PostgreSQL.
- Las notificaciones y el teléfono de la PR #39 no se presentan como
  implementados en esta entrega.

### Bloqueos externos reales

- Correo de producción: requiere `MAIL_TRANSPORT=brevo_api` con `BREVO_API_KEY`
  y `MAIL_FROM`, o SMTP con `SMTP_URL`.
- Sitemap/robots: generados por el Worker; requieren dominio canónico.
- Consola de moderación: requiere RBAC/MFA.
- Autoría web de noticias: implementada en `/admin` con CMS y auditoría.

---

## 13. Consolidación de PR #44 (2026-12-10)

### Defectos corregidos

- La portada leía noticias y eventos desde archivos estáticos; ahora usa el
  CMS editorial real (`GET /public/content/*`) con estados de carga, vacío y
  error, y conserva enlaces estables a `/novedades`, `/noticias`, `/anuncios` y
  `/eventos` aunque no haya contenido publicado.
- El editor administrativo perdía `featured`, `readingMinutes`, `priority`,
  `audience`, `expiresAt`, `features`, `fixes`, `known`, `startsAt`, `endsAt` y
  `territory` al guardar una entrada. Ahora fusiona esos metadatos y permite
  editar la imagen de portada.
- El cliente HTTP no enviaba `x-csrf-token` en `DELETE`; ahora toda petición no
  `GET` lo incluye.
- La presencia dejó de reintentar indefinidamente cuando el servidor cierra el
  socket con código 1008 (sesión inválida).
- El layout público muestra el error de cierre de sesión sin borrar la sesión
  local si el servidor no revocó la cookie.
- Las pantallas de autenticación quedaron fuera del índice (`noindex`) y
  `/verificar-correo` y `/restablecer` siguen accesibles con sesión abierta.
  Al restablecer la contraseña se limpia la sesión local antes de volver a
  `/entrar`.
- `APP_ORIGIN` rechaza rutas, consultas, fragmentos y HTTP en `staging` y
  `production`. El bypass de `localhost` solo aplica en desarrollo y pruebas.
- El despliegue de Cloudflare resuelve la cuenta desde la API si no existe
  `CLOUDFLARE_ACCOUNT_ID`; el sitemap excluye las pantallas de autenticación y
  `robots.txt` las bloquea.

### Verificación de esta consolidación

| Comprobación | Resultado |
|---|---|
| `npm run typecheck` | PASS |
| `npm test` | PASS 472/472, 65 archivos |
| `npm run test:edge` | PASS 10/10 |
| `npm run test:portal` | PASS 17/17 |
| `npm run test:admin` | PASS 17/17 |
| `npm run test:migrations` | PASS 0017 → 0019 |
| `node tools/security/scan-secrets.mjs --root .` | PASS; 828 archivos sin secretos |
| `npm run build -w @nemesis/web` | PASS; entrada 280,29 kB (86,83 kB gzip), Phaser aislado |
| `npm run test:e2e` | PASS — 5 viewports; artefactos en `artifacts/e2e/mxi5zcgl_5qvf` |

No se declara verificado el entorno remoto de Render/Cloudflare en esta pasada:
requiere secretos y autorización de despliegue del propietario.
