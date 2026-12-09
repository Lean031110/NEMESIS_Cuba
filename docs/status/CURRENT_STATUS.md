# Estado actual de NÉMESIS CUBA

**Fecha de corte:** 2026-12-09.
**Rama de trabajo:** `feature/notification-system-completion`, basada en `main`
@ `38f53d2`. Integra la experiencia de dos jugadores de la PR #38 y las
correcciones de notificaciones NC-022. Ninguna de las dos ramas está fusionada
en `main`.
**Fuente de verdad:** código + pruebas ejecutadas; este documento resume, no sustituye
`docs/audit/REPOSITORY_STATUS.md`.

## 0. Entrega de notificaciones (2026-12-08)

- Centro de notificaciones persistente NC-022 implementado en
  `db/migrations/0018_notifications.sql`,
  `0019_notification_retention_and_chat_mute.sql` y `packages/notifications`.
- API Fastify con bandeja, contador, sincronización, lectura, archivo y
  preferencias; contrato en `docs/api/NOTIFICATIONS_OPENAPI.yaml`.
- Worker durable con lease, backoff, dead-letter, reintento administrativo y
  purga de 24 h. Se corrigió el temporizador de apagado que mataba el proceso a
  los pocos segundos.
- Teléfono con campana, badge, bandeja, detalle, filtros, preferencias y
  estados de carga/error/desconexión en 360×640, 768×1024 y 1280×720.
- Evidencia: pruebas de workspace, 26 pruebas de laboratorio PostgreSQL
  (`npm run test:notifications`) y E2E de navegador con dos jugadores reales y
  tres viewports (`npm run test:e2e`). El E2E de dos jugadores verifica el aviso
  persistente de un mensaje de chat, su origen, el aislamiento del emisor y la
  persistencia tras reiniciar la API.
- Primer barrio jugable: geometría autoritativa, siete lugares y escena Phaser
  (`docs/world/FIRST_NEIGHBORHOOD.md`). Es contenido ficticio `TEST_ONLY`.
- Estado detallado y limitaciones: `docs/notifications/README.md`.

## 1. Entrega actual

- Backend modular ejecutable: API Fastify, worker, kernel, runtime, dominio y
  economía/ledger.
- Migraciones 0001–0019 reproducibles desde vacío y sobre versiones anteriores.
- `npm run demo` ejecuta un flujo vertical real contra PostgreSQL y verifica
  persistencia tras reiniciar el pool.
- La experiencia de dos jugadores está cerrada en la rama: registro y login en
  dos contextos, búsqueda, amistad, chat en vivo, no leídos, bloqueo,
  desbloqueo, persistencia y reinicio de API.
- `npm run test:all` termina en 0: build, **416 pruebas de workspace**, **206
  pruebas de laboratorio PostgreSQL**, E2E de navegador (3 viewports + dos
  jugadores + barrio) y demo.
- El backend base está en `main`; esta rama añade correcciones de integración
  del teléfono y del WebSocket, aislamiento por conversación, paginación de
  backlog y cierre centralizado de sesión ante 401. Está publicada y tiene la PR **#38** en Draft:
  https://github.com/Lean031110/NEMESIS_Cuba/pull/38. No fusionar hasta que CI
  y la revisión estén en verde.

## 2. Verificado

| Área | Estado |
|---|---|
| Identidad, registro, login, sesiones | PASS (16 auth lab) |
| Movimiento autoritativo | PASS (18 P2 lab) |
| Ledger de doble partida, idempotencia, reconciliación | PASS (46 economy + 17 ledger) |
| Reloj, vida, siesta, inventario y auditoría | PASS (9 unit + 5 API + 15 game lab) |
| Administración por `ADMIN_TOKEN` | PASS (deny-by-default) |
| NPC persistido, decisión y acción | PASS (7 engine + 5 API + game lab) |
| Misiones y recompensas idempotentes | PASS (5 API + 3 game lab) |
| Eventos del mundo (lectura) | PASS (2 API + game lab) |
| Relaciones sociales | PASS (4 + 3 API + game lab) |
| Políticas versionadas y evaluables | PASS (10 engine + 5 API + 2 game lab) |
| CADECA, mercado estatal, Revolico, vivienda | PASS |
| Worker y ciclos económicos | PASS (11 unitarias + laboratorio) |
| Migraciones y bootstrap atómico | PASS |
| E2E web (3 viewports) | PASS |
| E2E dos jugadores | PASS (amistad, chat WS, no leídos, bloqueo, reinicio) |
| Demo backend | PASS |

## 3. Parcial o pendiente

- Mundo: primer barrio jugable ficticio; sin mapa nacional, interiores ni NPC
  visibles.
- Metabolismo: energía/hambre persistidos; falta alimentación y tick del worker.
- Gobierno/reglas: base económica; falta motor genérico de políticas.
- NPC: motor, persistencia y API implementados; faltan percepción automática y rutinas.
- Misiones: definiciones, progreso y reclamo idempotente; faltan expiraciones.
- Eventos: lectura del log durable. Social, chat, economía y misiones ya emiten
  eventos durables de notificación; faltan eventos de mundo y difusión
  administrativa general.
- Social: perfiles, amistad bilateral, visitas y bloqueo implementados; faltan
  reputación y juegos sociales.
- Chat: privado y avisos nacionales implementados; el WebSocket es de una sola
  instancia y el límite de búsqueda es en memoria por proceso. El backlog se
  pagina por `afterSeq` y el cliente aísla mensajes, borradores y respuestas
  tardías por conversación.
- Notificaciones: bandeja persistente, outbox, worker, API y teléfono
  integrados y verificados. El E2E de dos jugadores y la recuperación tras
  reinicio están cubiertos. Quedan pendientes la caché PWA offline y las
  instituciones sociales, que no existen como dominio.
- Phaser: una sola instancia conservada entre apps; el barrio sigue siendo
  contenido `TEST_ONLY`, no el mapa nacional.
- Políticas: motor genérico y API admin; falta aplicarlas en los flujos económicos.
- IA de gobierno, misiones, social, producción/empresas: **no implementados**.
- Cloudflare: evidencia previa de Worker `nemesis-cuba-edge` y assets; no revalidado en esta rama. El backend no tiene hosting duradero.
- Neon: evidencia previa de proyecto verificado hasta 0006; no revalidado en esta rama. Faltan migraciones posteriores, backups y hosting duradero.

## 4. Bloqueos

1. Cloudflare: Worker y assets publicados; backend enlazado temporalmente a esta sesión, sin hosting duradero.
2. Neon: base verificada hasta 0006; faltan 0007–0011, backups y hosting duradero.
3. Fases 6–7 requieren servicios nuevos (rutinas NPC, emisión de eventos, producción, reputación) y aplicar políticas.

## 5. Comandos

```bash
npm run build
npm run demo
npm run test:all
```

Guías:

- `docs/operations/LOCAL_DEVELOPMENT.md`
- `docs/architecture/FRONTEND_CONTRACT.md`
- `docs/testing/TEST_MATRIX.md`
- `docs/roadmap/PHASES_AND_ACCEPTANCE.md`
- `docs/operations/CLOUDFLARE_DEPLOYMENT.md`
- `docs/status/85_TWO_PLAYER_EXPERIENCE_CLOSURE.md`
- `docs/audit/FINAL_AUDIT_2026-12-08.md`
