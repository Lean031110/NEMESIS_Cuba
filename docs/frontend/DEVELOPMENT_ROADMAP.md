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

## Etapa 1 — Identidad completa (COMPLETED)

- Registro, verificación, login, recuperación y reset.
- Sesión HttpOnly y CSRF.
- Validaciones alineadas con el backend.
- Estados de carga, error y aviso.
- Logout y revocación.
- Pruebas de componente de `AuthPanel` (9 casos) y de contrato de identidad.

Resultado: los flujos de cuenta se probaron con API real en E2E y con dobles inyectados en componentes. La verificación y el reset consumen el token una sola vez y limpian la URL al autenticar.

---

## Etapa 2 — Perfil e inventario (COMPLETED)

**Objetivo:** que el jugador vea quién es y qué lleva, sin editar datos que el servidor no autorice.

Dependencias utilizadas:

- `GET /worlds/:id/players/me/profile`.
- `PUT /worlds/:id/players/me/profile` con `expectedVersion`.
- `GET /worlds/:id/players/me/inventory`.
- Datos de personaje de `GET /auth/session`.

Entregables completados:

- Pantalla «Mi personaje» con pestañas Perfil e Inventario.
- Perfil público con visibilidad por campo y edición optimista.
- Inventario de solo lectura con categoría, unidad y cantidad confirmadas.
- Navegación Mundo / Mi personaje dentro del shell.
- Carga diferida de la pantalla y estados de carga, error y vacío.
- Pruebas de contrato (`characterApi`, 6), componente (`characterPanels`, 12) y E2E.
- `Avatar` y `Toggle` añadidos al Design System.

Riesgo abierto: el inventario no pagina. El contrato actual devuelve la lista completa; si crece, se añadirá paginación o virtualización con un contrato explícito, no con datos simulados.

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

1. **Etapa 3 (economía):** siguiente valor de juego; requiere contratos de operaciones, historial y confirmación idempotente.
2. **Etapa 4 (mundo):** bloqueada por datos; no forzar.
3. **Etapa 5 (social/misiones):** depende de contratos y WebSocket.
4. **Etapa 7 (PWA):** después de estabilizar las superficies que se van a cachear.

No se debe empezar la Etapa 4 antes de resolver el mapa; sería construir sobre datos inexistentes. La Etapa 3 no debe mostrar compras o transferencias como confirmadas sin respuesta autoritativa del servidor.
