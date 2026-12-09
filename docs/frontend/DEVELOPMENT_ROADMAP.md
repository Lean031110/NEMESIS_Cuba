# Hoja de ruta del frontend — NÉMESIS CUBA

**Criterio:** entregas verticales. Cada una deja el proyecto funcionando, probado y documentado. No se avanza con errores críticos abiertos.

---

## Etapa 0 — Auditoría y fundamentos (COMPLETED)

- Auditoría del repositorio y contratos.
- Tokens y Design System mínimo.
- Capa HTTP compartida.
- Shell responsive.
- HUD real del jugador.
- Code-splitting de Phaser.
- Pruebas de primitivas, cliente y panel.
- E2E con backend real.

**Salida:** `FRONTEND_AUDIT.md`, `ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `COMPONENT_CATALOG.md`, `API_INTEGRATION.md`, `RESPONSIVE_GUIDELINES.md`, `TESTING_STRATEGY.md`, `PROGRESS.md`, `DECISIONS.md`.

---

## Etapa 1 — Identidad completa (COMPLETED en lo esencial)

- Registro, verificación, login, recuperación y reset.
- Sesión HttpOnly y CSRF.
- Validaciones alineadas con el backend.
- Estados de carga, error y aviso.
- Logout y revocación.

Pendiente menor: pruebas de componente de `AuthPanel` y mensajes de error por campo.

---

## Etapa 2 — Perfil e inventario (PENDING)

**Objetivo:** que el jugador vea quién es y qué lleva.

Dependencias:

- `GET /worlds/:id/players/me/life` (ya usado).
- `GET /worlds/:id/players/me/inventory` (disponible, no usado).
- Datos de personaje: nombre, mundo, posición (sesión + posición).
- Catálogo de objetos del dominio (`@nemesis/domain`).

Entregables:

- Pantalla o panel de perfil.
- Inventario con estados vacío/carga/error.
- Reutilización de `Card`, `Badge`, `EmptyState`, `Meter`.
- Pruebas de contrato y componente.
- Actualización de `ROUTES_AND_SCREENS.md` y `API_INTEGRATION.md`.

Riesgo: el inventario puede tener muchos objetos; definir paginación o virtualización antes de renderizar listas largas.

---

## Etapa 3 — Economía visible (PENDING)

**Objetivo:** mostrar CUP/NEM/CUP-R y operaciones existentes sin que el cliente decida importes.

Dependencias:

- Contratos de CADECA, mercado estatal, Revolico, vivienda y transferencias.
- Decisión de producto sobre confirmaciones y recibos.
- Endpoint de movimientos del jugador (hoy no disponible).

Entregables:

- Cartera detallada (ya hay resumen).
- Catálogo de comercios con precios del servidor.
- Confirmación de compra/venta con idempotencia.
- Estados de saldo insuficiente, conflicto y sesión expirada.
- Pruebas de integración con ledger real.

Bloqueo: sin endpoint de historial, no se puede mostrar “movimientos” sin inventar datos.

---

## Etapa 4 — Mundo 2D compartido (PENDING/BLOCKED)

**Objetivo:** municipios costeros y no costeros con base visual común.

Dependencias:

- Datos de mapa/provincias/municipios (hoy solo zona de prueba).
- Perfiles visuales `INLAND`/`COASTAL` (VIS-001).
- Catálogo de edificios reutilizables.

Entregables:

- Escena base compartida.
- Variante costera justificada por datos.
- Edificios por tipo, no por provincia.
- Carga bajo demanda de assets por municipio.

Bloqueo: el backend no expone el mapa nacional. No se debe dibujar un mapa ficticio y presentarlo como real.

---

## Etapa 5 — Social, misiones y notificaciones (PENDING)

Dependencias: contratos sociales, misiones, eventos y WebSocket.

Entregables:

- Perfiles públicos y solicitudes.
- Bandeja de misiones y reclamo idempotente.
- Notificaciones con estados leído/no leído.
- Chat si el diseño de teléfono está aprobado.

---

## Etapa 6 — Administración (BLOCKED)

Dependencias: `apps/admin`, `ADMIN_TOKEN`, RBAC/MFA, auditoría.

No se comparte la sesión de jugador. Debe ser una superficie separada con su propio control de acceso.

---

## Etapa 7 — PWA y pulido (PENDING)

- Manifest, iconos y pantalla de carga.
- Service worker: cachear shell y assets con hash; **nunca** cachear respuestas autoritativas.
- Estado offline explícito; las operaciones económicas no se simulan como confirmadas.
- Actualización de la app y aviso de nueva versión.
- Auditoría axe, zoom 200 %, 320 px, safe areas.
- Presupuesto de rendimiento por ruta.

---

## Prioridad recomendada

1. **Etapa 2 (perfil + inventario):** contratos disponibles, valor visible, bajo riesgo.
2. **Etapa 3 (economía):** mayor impacto de juego, pero requiere contratos y confirmaciones.
3. **Etapa 4 (mundo):** bloqueada por datos; no forzar.
4. **Etapa 7 (PWA):** después de tener más de una pantalla que cachear.

No se debe empezar la Etapa 4 antes de resolver el mapa; sería construir sobre datos inexistentes.
