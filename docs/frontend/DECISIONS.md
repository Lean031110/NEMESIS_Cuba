# Decisiones de frontend — NÉMESIS CUBA

Formato breve tipo ADR. Cada decisión indica contexto, decisión y consecuencia.

---

## ADR-001 — No introducir router en la Entrega 1

**Contexto:** solo existe una superficie real (entrada + juego). El doc 47 propone portal, juego y administración, pero no hay segunda pantalla implementada.
**Decisión:** mantener una sola URL y usar `?verify=`/`?reset=` para tokens. Introducir router cuando exista una segunda superficie y una estructura de URL aprobada.
**Consecuencia:** menos dependencias y menos estados que probar; las rutas profundas llegarán con la Etapa 2.

---

## ADR-002 — Design System propio en CSS, sin librería de componentes

**Contexto:** el proyecto ya usa React y CSS global; no hay librería visual ni presupuesto para una.
**Decisión:** tokens CSS + primitivas React propias (`Button`, `Card`, `Meter`, `Field`, etc.).
**Consecuencia:** control total de la dirección «Costumbrismo Pixel Caribeño», sin dependencias extra; exige disciplina para no crear variantes ad hoc.

---

## ADR-003 — El cliente HTTP es compartido; los dominios solo declaran rutas

**Contexto:** `authApi` y `httpMovementApi` duplicaban CSRF, credenciales, JSON y errores.
**Decisión:** `ApiClient` centraliza la infraestructura; cada dominio declara rutas, tipos y traducción de errores.
**Consecuencia:** una corrección de CSRF o cancelación se hace en un solo lugar. `authApi` conserva su unión de errores porque el backend devuelve códigos propios de identidad.

---

## ADR-004 — Phaser se carga con `React.lazy`

**Contexto:** el bundle inicial era 1 631 kB y Phaser dominaba la descarga antes del login.
**Decisión:** `GameView` se importa dinámicamente y se envuelve en `Suspense` + `ErrorBoundary`.
**Consecuencia:** el bundle inicial baja a 251 kB (78,6 kB gzip); el chunk de juego se descarga solo al entrar. Si el chunk falla, el usuario ve un error con recarga.

---

## ADR-005 — El estado del jugador se consulta, no se simula

**Contexto:** el backend expone `life`, `economy/me` y `world-clock`, pero el frontend no los usaba.
**Decisión:** `PlayerStatusPanel` consulta los tres en paralelo y muestra solo lo confirmado. No hay valores por defecto si falla una sección.
**Consecuencia:** el HUD es fiel al servidor; una sección caída no oculta las demás. No hay sondeo: se actualiza al entrar y con el botón.

---

## ADR-006 — `hunger` se presenta como «Saciedad»

**Contexto:** el campo del backend se llama `hunger`, pero la escala es 100 = saciado (el ánimo `hambriento` aparece con valores bajos).
**Decisión:** etiquetar «Saciedad» y explicar que 100 significa saciado.
**Consecuencia:** se evita invertir el significado; el contrato no cambia. Se documenta en `API_INTEGRATION.md`.

---

## ADR-007 — Las monedas se formatean desde unidades menores

**Contexto:** `economy/me` devuelve enteros en unidades menores.
**Decisión:** usar `formatMinorUnits` de `@nemesis/domain`; nunca dividir a mano en cada componente.
**Consecuencia:** un saldo de `12600` se muestra `126,00 CUP`. Evita el error de mostrar 100× el valor.

---

## ADR-008 — Un 401 de feature vuelve a la entrada

**Contexto:** la sesión puede caducar mientras el jugador está en el mundo.
**Decisión:** cada feature recibe `onUnauthorized`; `App` limpia la sesión y vuelve a `AuthPanel`. El panel notifica una sola vez por carga.
**Consecuencia:** no se muestran datos de una sesión inválida ni se entra en bucles de reintento.

---

## ADR-009 — No cachear operaciones autoritativas en el cliente

**Contexto:** el juego es PWA y podría tentar a guardar compras o transferencias offline.
**Decisión:** el cliente no simula confirmaciones económicas. Cualquier operación pendiente deberá tener un contrato de servidor (outbox idempotente) antes de implementarse.
**Consecuencia:** la PWA podrá cachear shell y assets, no la verdad del jugador. Se documenta como bloqueo en `API_INTEGRATION.md`.

---

## ADR-010 — Pruebas de componente con Testing Library, sin mocks de API en E2E

**Contexto:** la UI solo estaba cubierta por E2E; el E2E usa backend real.
**Decisión:** unitarios/componentes inyectan `fetch` o `PlayerStatusApi`; E2E levanta PostgreSQL y API reales.
**Consecuencia:** se prueban rutas y estados reales sin depender de una copia. Los fixtures viven en pruebas y no se importan en producción.

---

## ADR-011 — No crear `apps/admin` todavía

**Contexto:** `apps/admin` es un esqueleto sin autenticación ni RBAC.
**Decisión:** no compartir la sesión de jugador ni inventar una administración insegura. Se pospone hasta tener `ADMIN_TOKEN`, roles y auditoría.
**Consecuencia:** se evita una superficie privilegiada frágil; queda documentada como BLOCKED.

---

## ADR-012 — Sin estado global en la Entrega 1

**Contexto:** la sesión vive en `App`; el estado del jugador se consulta por panel.
**Decisión:** no añadir Redux/Zustand. Si la Etapa 2 necesita compartir inventario, perfil y economía, se evaluará un store por dominio.
**Consecuencia:** menos complejidad ahora; se evita un store prematuro con un solo consumidor.

---

## ADR-013 — Cambio de vista local antes de introducir router

**Contexto:** la Entrega 2 añade una segunda superficie real (perfil e inventario), pero el doc 47 todavía no fija una estructura de URL ni deep-linking.
**Decisión:** `App` mantiene `view: 'world' | 'character'` y una barra «Mundo / Mi personaje». `CharacterPage` se carga con `React.lazy` y se conserva montada tras la primera visita.
**Consecuencia:** se entrega la funcionalidad sin añadir una dependencia de routing prematura; recargar siempre vuelve al mundo y no hay enlaces profundos a una pestaña. Introducir el router exigirá definir rutas, migrar el estado de vista y ampliar el E2E.

---

## ADR-014 — Validación runtime en la capa API

**Contexto:** los tipos de TypeScript no protegen contra una respuesta con campos ausentes o de otro tipo. El HUD y el perfil podían recibir datos incompletos y fallar al renderizar.
**Decisión:** `ApiClient` acepta un `parse` por petición; cada dominio valida la forma con `api/validation.ts` antes de entregar el dato. Un fallo se convierte en `invalid_response`.
**Consecuencia:** la UI nunca presenta una respuesta inválida como si fuera real. Se añade código de validación por dominio; los esquemas externos (`zod`) siguen siendo una mejora opcional, no un requisito para operar.

---

## ADR-015 — Perfil con `expectedVersion`, no con `If-Match`

**Contexto:** el contrato de `PUT /players/me/profile` recibe la versión esperada en el cuerpo y responde `409 profile_version_conflict`.
**Decisión:** el cliente envía `expectedVersion` solo cuando el usuario editó el perfil; conserva el formulario ante un 409 y muestra un mensaje que pide recargar. No reintenta ni sobrescribe.
**Consecuencia:** se evita pisar cambios de otra sesión. El conflicto es visible y accionable; no se oculta con un valor por defecto.

---

## ADR-016 — Inventario de solo lectura

**Contexto:** `GET /players/me/inventory` devuelve unidades confirmadas, pero no existe un contrato para editar cantidades o mover objetos desde esta pantalla.
**Decisión:** mostrar `displayName`, `category`, `unit` y `units`; no ofrecer botones de edición ni simular movimientos. La acción disponible es volver a consultar.
**Consecuencia:** el inventario es fiel al servidor y no promete acciones inexistentes. Cuando exista un contrato de uso, compra o transferencia, se añadirá con idempotencia y confirmación autoritativa.


---

## ADR-017 — Router propio con History API

**Contexto:** la entrega 1 resolvió dos superficies con estado local y dejó el
router pendiente. El portal necesita rutas estables, enlaces compartibles y
recarga directa sin adoptar un framework nuevo.
**Decisión:** implementar un router mínimo (`app/router.tsx`) con `pushState`,
`popstate`, coincidencia de segmentos `:param`, búsqueda tipada y limpieza de
tokens. No se añade React Router.
**Consecuencia:** las rutas son reales y ligeras; el servidor estático debe
devolver `index.html` para rutas desconocidas. La lógica de coincidencia se prueba
de forma unitaria.

---

## ADR-018 — Portal público sin Phaser

**Contexto:** el bundle del juego incluye Phaser (≈1,4 MB) y no debe afectar a la
primera visita.
**Decisión:** `GameSurface` es el único módulo que importa `GameView` y Phaser, y
se carga con `React.lazy` solo en `/juego`. El portal, la autenticación y el
onboarding no lo importan.
**Consecuencia:** el bundle inicial queda en ~270 kB (84 kB gzip). El coste del
motor se paga después de autenticar y entrar al mundo.

---

## ADR-019 — Migración aditiva para el onboarding

**Contexto:** el registro ya crea un personaje y el modelo impone uno por cuenta.
La configuración inicial necesitaba persistir nombre visible, origen y apariencia.
**Decisión:** añadir `0018_public_portal.sql` con tablas nuevas y una fila de
onboarding por personaje. No se alteran migraciones históricas ni el modelo de
identidad. La primera confirmación bloquea cambios posteriores.
**Consecuencia:** la personalización es real y recuperable. Cambiar de idea exige
un contrato futuro explícito; no se ofrece un botón que no pueda cumplir.

---

## ADR-020 — Contenido editorial en archivos para noticias y ayuda

**Contexto:** noticias, anuncios, eventos, tutoriales y documentación necesitan
una fuente mantenible, pero no existe un CMS ni autoría desde la web.
**Decisión:** usar módulos TypeScript en `apps/web/src/content/` con fechas y
estados explícitos. Los datos dinámicos (estado, estadísticas, comunidad) vienen
siempre de la API.
**Consecuencia:** el contenido es versionado, revisable y no inventa cifras. La
publicación requiere un cambio de código; cuando exista un CMS se sustituirá la
fuente sin cambiar las páginas.

---

## ADR-021 — CMS editorial en PostgreSQL (sustituye a ADR-020)

**Contexto:** noticias, anuncios y eventos necesitan autoría, versiones y
publicación programada sin recompilar el portal. ADR-020 los mantenía en
módulos TypeScript.
**Decisión:** mover el contenido editorial a `editorial_entry` con estado
`draft/published/scheduled`, versión optimista y auditoría. La lectura pública
solo devuelve entradas publicadas o programadas ya vencidas, con HTML saneado
en el servidor. La siembra es idempotente y no sobrescribe cambios.
**Consecuencia:** el contenido se publica sin desplegar el frontend. La
moderación administrativa requiere sesión `/admin` con MFA y RBAC; no se usa un
token de jugador como permiso. La ayuda y los tutoriales pueden seguir en
archivos si no necesitan flujo editorial.
