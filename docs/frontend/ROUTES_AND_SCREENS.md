# Rutas y pantallas — NÉMESIS CUBA

**Última actualización:** 2026-12-10
**Implementación:** `apps/web/src/app/router.tsx` y `apps/web/src/app/routes.ts`

El frontend usa un router propio, pequeño y sin dependencias externas, basado en
History API. Todas las rutas se pueden abrir directamente y el servidor estático
devuelve `index.html` como respaldo. El motor Phaser solo se descarga al entrar a
`/juego`.

---

## 1. Superficies

| Superficie | Layout | Condición | Chunk |
|---|---|---|---|
| Portal público | `PublicLayout` | Sin sesión obligatoria | Uno por página |
| Autenticación | `AuthLayout` | Sin sesión (redirige a `/juego` si ya hay sesión) | `AuthPages` |
| Onboarding | `AppShell` | Sesión válida | `CharacterOnboardingPage` |
| Juego | `AppShell` | Sesión válida | `GameSurface` + Phaser |
| Mi personaje | `AppShell` | Sesión válida | `CharacterPage` |

`AppShell` monta la cabecera con el usuario, el personaje y el cierre de sesión.
Si no hay sesión, redirige a `/entrar?next=<ruta>`.

---

## 2. Rutas públicas

| Ruta | Pantalla | Fuente de datos |
|---|---|---|
| `/` | Portada | `content/site.ts`, `GET /public/status`, `/public/stats`, `/public/debates`, `/public/content/*` |
| `/el-juego` | Presentación del juego | `content/site.ts` |
| `/mundo` | Explorador territorial | `@nemesis/territory` |
| `/novedades` | Historial de versiones | `GET /public/content/release` |
| `/noticias` | Listado de noticias | `GET /public/content/news` |
| `/noticias/:slug` | Noticia individual | `GET /public/content/news/:slug` |
| `/anuncios` | Comunicados oficiales | `GET /public/content/announcement` |
| `/eventos` | Calendario y fichas de eventos | `GET /public/content/event` |
| `/comunidad` | Entrada a la comunidad | `GET /public/debates` |
| `/comunidad/debates` | Listado y publicación de debates | `GET/POST /public/debates` |
| `/comunidad/debates/:slug` | Detalle, respuestas y reacciones | `GET /public/debates/:slug`, `POST …/replies`, `POST …/reactions` |
| `/sugerencias` | Sugerencias públicas y propias | `GET/POST /public/suggestions`, `GET /public/suggestions/mine` |
| `/reportar` | Reporte privado con seguimiento | `POST /public/reports`, `GET /public/reports/mine` |
| `/estado` | Estado del servicio | `GET /public/status` |
| `/ayuda` | Centro de ayuda | `content/help.ts` |
| `/tutoriales` | Academia por capítulos | `content/help.ts` |
| `/documentacion` | Manuales del jugador | `content/help.ts` |
| `/preguntas-frecuentes` | FAQ | `content/help.ts` |
| `/reglas` | Reglas comunitarias | `content/help.ts` |
| `/entrar` | Inicio de sesión | `POST /auth/login`, `GET /auth/session` |
| `/registro` | Registro | `POST /auth/register` |
| `/verificar-correo` | Verificación y reenvío | `POST /auth/verify-email`, `POST /auth/resend-verification` |
| `/recuperar` | Solicitud de recuperación | `POST /auth/forgot-password` |
| `/restablecer` | Nueva contraseña con token | `POST /auth/reset-password` |
| `*` | 404 con enlaces de recuperación | — |

Los tokens de verificación y recuperación viajan en la URL, se consumen una vez
y se eliminan del historial con `history.replaceState` tras el resultado.

---

## 3. Rutas autenticadas

| Ruta | Pantalla | Contrato |
|---|---|---|
| `/crear-personaje` | Configuración inicial del personaje | `GET/PUT /worlds/:worldId/players/me/onboarding` |
| `/juego` | Mundo autoritativo | Movimiento y estado ya existentes |
| `/mi-personaje` | Perfil e inventario | `GET/PUT profile`, `GET inventory` |

`/crear-personaje` no crea personajes adicionales: configura el personaje que el
registro ya creó y queda bloqueado tras la primera confirmación.

---

## 4. Parámetros de URL

| Parámetro | Ruta | Efecto |
|---|---|---|
| `?t=<territorio>` | `/mundo` | Selecciona una provincia, municipio especial o municipio |
| `?q=`, `?cat=`, `?page=`, `?sort=` | Listados | Búsqueda, filtro y paginación |
| `?sent=1` | `/verificar-correo` | Confirma que el correo de verificación se envió |
| `?token=` | `/verificar-correo`, `/restablecer` | Token de un solo uso |
| `?ok=1`, `?error=1` | `/verificar-correo` | Resultado de la verificación |
| `?next=` | `/entrar` | Ruta interna a la que volver tras autenticar |

---

## 5. Matriz de estados

| Estado | Portal | Autenticación | Onboarding |
|---|---|---|---|
| Carga | `LoadingBlock` con `aria-live` | Botón `loading` | `Spinner` con etiqueta |
| Vacío | `EmptyBlock` honesto | — | — |
| Error | `ErrorBlock` con reintento | `StatusBanner` con el error real | `StatusBanner` y reintento |
| Éxito | Datos del servidor | Navegación a onboarding o juego | Confirmación real y bloqueo |
| Sin sesión | Lectura permitida | Formularios | Redirección a `/entrar` |
| 401 en juego | — | — | `signOut` y vuelta a `/entrar` |

---

## 6. Reglas de navegación

1. El portal nunca carga Phaser ni el chunk del juego.
2. Las páginas pesadas usan `React.lazy` y `Suspense`.
3. Las rutas privadas pasan por `ProtectedLayout`.
4. Un usuario autenticado que visita `/entrar`, `/registro` o `/verificar-correo`
   vuelve a `/juego`.
5. El menú móvil se cierra al cambiar de ruta y con `Escape`.
6. Los enlaces del pie y de la cabecera son enlaces reales, no botones con
   `onClick`.
